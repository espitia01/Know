import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { handleRouteError, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess, enforceUserRateLimit } from "@/lib/server/quota";
import { buildLatexExport } from "@/lib/server/exports/latex";
import { buildMarkdownExport, buildPrintableHtmlExport } from "@/lib/server/exports/markdown";
import { buildPptxExport } from "@/lib/server/exports/pptx";
import type {
  ExportBundleInput,
  ExportFigureAnalysis,
  ExportSelectionThread,
  ExportThreadTurn,
} from "@/lib/server/exports/types";
import type {
  AssumptionsAnalysis,
  ContentBlock,
  DerivationExercise,
  PreReadingAnalysis,
  SummaryAnalysis,
} from "@/lib/server/ai/schemas";
import { extractPaperReferences } from "@/lib/latex";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const exportRequestSchema = z.object({
  format: z.enum(["pptx", "latex", "markdown", "html", "bibtex"]),
});

function safeSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "paper"
  );
}

interface RawMessage {
  role?: string;
  text?: string;
  title?: string | null;
  blocks?: ContentBlock[];
}

function pairMessagesToTurns(messages: RawMessage[]): ExportThreadTurn[] {
  const turns: ExportThreadTurn[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === "user") {
      const next = messages[i + 1];
      if (next && next.role === "assistant") {
        turns.push({
          q: String(msg.text || ""),
          title: next.title ? String(next.title) : undefined,
          blocks: Array.isArray(next.blocks) ? next.blocks : [],
        });
        i++;
      }
    }
  }
  return turns;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const body = await parseJsonBody(req, exportRequestSchema);

    if (body.format === "pptx") assertFeatureAccess(auth.tier, "export_pptx");
    else if (body.format === "latex") assertFeatureAccess(auth.tier, "export_latex");
    else if (body.format === "bibtex") assertFeatureAccess(auth.tier, "bibtex");

    await enforceUserRateLimit({
      uid: auth.uid,
      bucket: "paper_export",
      maxPerWindow: 30,
      windowMs: 10 * 60 * 1000,
    });

    const paper = await loadOwnedPaper(paperId, auth.uid);
    const ast = await loadPaperAst(paper);
    const slug = safeSlug(ast.frontMatter.title);

    if (body.format === "bibtex") {
      return new Response(ast.bibtex + "\n", {
        status: 200,
        headers: {
          "Content-Type": "application/x-bibtex; charset=utf-8",
          "Content-Disposition": `attachment; filename="${slug}.bib"`,
        },
      });
    }

    const db = getAdminDb();
    const paperRef = db.collection("papers").doc(paperId);
    const [analysesSnap, threadsSnap, figuresSnap, notesSnap, highlightsSnap] = await Promise.all([
      paperRef.collection("analyses").get(),
      paperRef.collection("threads").orderBy("updatedAt", "desc").limit(25).get(),
      paperRef.collection("figures").get(),
      paperRef.collection("notes").orderBy("updatedAt", "desc").limit(100).get(),
      paperRef.collection("highlights").orderBy("createdAt", "desc").limit(200).get(),
    ]);

    const analyses: Record<string, unknown> = {};
    for (const d of analysesSnap.docs) {
      analyses[d.id] = d.data()?.structured;
    }

    // Hydrate thread messages so Selection explanations, Q&A turns, and Figure Q&A export consistently
    const threadsWithMessages = await Promise.all(
      threadsSnap.docs.map(async (d) => {
        const msgSnap = await d.ref
          .collection("messages")
          .orderBy("createdAt", "asc")
          .limit(30)
          .get();
        return {
          id: d.id,
          data: d.data(),
          messages: msgSnap.docs.map((m) => m.data() as RawMessage),
        };
      })
    );

    const selectionThreads: ExportSelectionThread[] = [];
    const qaTurns: ExportThreadTurn[] = [];
    const figureThreadBlocks = new Map<string, ContentBlock[]>();

    for (const t of threadsWithMessages) {
      const kind = String(t.data.kind || "");
      const turns = pairMessagesToTurns(t.messages);
      if (turns.length === 0) continue;

      if (kind === "selection") {
        const anchor = (t.data.anchor ?? {}) as {
          quote?: string;
          action?: string;
          page?: number;
        };
        selectionThreads.push({
          title: turns[0].title || String(t.data.title || "Selection Analysis"),
          selectedText: String(anchor.quote || t.data.title || ""),
          action: String(anchor.action || "explain"),
          page: typeof anchor.page === "number" ? anchor.page : undefined,
          turns,
        });
      } else if (kind === "qa" && qaTurns.length === 0) {
        qaTurns.push(...turns);
      } else if (kind === "figure") {
        const anchor = (t.data.anchor ?? {}) as { figureId?: string };
        if (anchor.figureId && !figureThreadBlocks.has(anchor.figureId)) {
          const last = turns[turns.length - 1];
          if (last?.blocks?.length) {
            figureThreadBlocks.set(anchor.figureId, last.blocks);
          }
        }
      }
    }

    const figureCache = new Map<string, Record<string, unknown>>();
    for (const d of figuresSnap.docs) {
      figureCache.set(d.id, d.data());
    }

    // Download up to 6 cropped figure images (bounded to 2 MB each) for PPTX & Printable HTML
    const shouldEmbedImages = body.format === "pptx" || body.format === "html";
    const figureDataUris = new Map<string, string>();
    if (shouldEmbedImages && ast.figures.length > 0) {
      const { getAdminStorage } = await import("@/lib/firebase/admin");
      const bucket = getAdminStorage().bucket();
      await Promise.all(
        ast.figures.slice(0, 6).map(async (fig) => {
          if (!fig.storagePath) return;
          try {
            const [imgBytes] = await bucket.file(fig.storagePath).download();
            if (imgBytes.length === 0 || imgBytes.length > 2 * 1024 * 1024) return;
            const mime =
              fig.mimeType ||
              (imgBytes.length >= 3 && imgBytes[0] === 0xff && imgBytes[1] === 0xd8
                ? "image/jpeg"
                : imgBytes.length >= 12 && imgBytes.subarray(8, 12).toString("ascii") === "WEBP"
                  ? "image/webp"
                  : "image/png");
            figureDataUris.set(fig.id, `data:${mime};base64,${imgBytes.toString("base64")}`);
          } catch {
            // Non-fatal: fall back to caption/text-only figure export
          }
        })
      );
    }

    const figureAnalyses: ExportFigureAnalysis[] = [];
    for (const fig of ast.figures) {
      const cached = figureCache.get(fig.id);
      const threadBlocks = figureThreadBlocks.get(fig.id);
      const imageDataUri = figureDataUris.get(fig.id);
      if (!cached && !threadBlocks && !imageDataUri) continue;
      figureAnalyses.push({
        id: fig.id,
        label: fig.label,
        page: fig.page,
        caption: fig.caption,
        imageDataUri,
        takeaway: typeof cached?.takeaway === "string" ? cached.takeaway : undefined,
        visionSummary:
          typeof cached?.visionSummary === "string" ? cached.visionSummary : undefined,
        variables: Array.isArray(cached?.variables)
          ? (cached.variables as unknown[]).map((v) => String(v))
          : undefined,
        blocks: threadBlocks,
      });
    }

    const bundle: ExportBundleInput = {
      ast,
      summary: (analyses.summary as SummaryAnalysis | undefined) ?? null,
      preReading: (analyses.pre_reading as PreReadingAnalysis | undefined) ?? null,
      assumptions: (analyses.assumptions as AssumptionsAnalysis | undefined) ?? null,
      exercise: (analyses.derivation_exercise as DerivationExercise | undefined) ?? null,
      selectionThreads,
      qaTurns,
      figureAnalyses,
      references: extractPaperReferences(ast),
      notes: notesSnap.docs.map((d) => ({
        title: String(d.data().title || "Note"),
        content: String(d.data().content || ""),
      })),
      highlights: highlightsSnap.docs.map((d) => ({
        quote: String(d.data().quote || ""),
        page: Number(d.data().page || 1),
      })),
    };

    if (body.format === "pptx") {
      const buf = await buildPptxExport(bundle);
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "Content-Disposition": `attachment; filename="${slug}-deck.pptx"`,
        },
      });
    }

    if (body.format === "latex") {
      const tex = buildLatexExport(bundle);
      return new Response(tex, {
        status: 200,
        headers: {
          "Content-Type": "application/x-tex; charset=utf-8",
          "Content-Disposition": `attachment; filename="${slug}-guide.tex"`,
        },
      });
    }

    if (body.format === "html") {
      const html = buildPrintableHtmlExport(bundle);
      return new Response(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="${slug}-guide.html"`,
        },
      });
    }

    const md = buildMarkdownExport(bundle);
    return new Response(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-guide.md"`,
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
