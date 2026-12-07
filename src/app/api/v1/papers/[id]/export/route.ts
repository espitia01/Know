import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { handleRouteError, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";
import { buildLatexExport } from "@/lib/server/exports/latex";
import { buildMarkdownExport, buildPrintableHtmlExport } from "@/lib/server/exports/markdown";
import { buildPptxExport } from "@/lib/server/exports/pptx";
import type {
  AssumptionsAnalysis,
  PreReadingAnalysis,
  SummaryAnalysis,
} from "@/lib/server/ai/schemas";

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
    const [analysesSnap, notesSnap, highlightsSnap] = await Promise.all([
      paperRef.collection("analyses").get(),
      paperRef.collection("notes").orderBy("updatedAt", "desc").limit(100).get(),
      paperRef.collection("highlights").orderBy("createdAt", "desc").limit(200).get(),
    ]);

    const analyses: Record<string, unknown> = {};
    for (const d of analysesSnap.docs) {
      analyses[d.id] = d.data()?.structured;
    }

    const bundle = {
      ast,
      summary: (analyses.summary as SummaryAnalysis | undefined) ?? null,
      preReading: (analyses.pre_reading as PreReadingAnalysis | undefined) ?? null,
      assumptions: (analyses.assumptions as AssumptionsAnalysis | undefined) ?? null,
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
