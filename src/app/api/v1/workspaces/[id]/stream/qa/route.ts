import { z } from "zod";
import { nanoid } from "nanoid";
import type { ModelMessage } from "ai";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, parseJsonBody } from "@/lib/server/http";
import { reserveQuota } from "@/lib/server/quota";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { retrieveAcrossPapers } from "@/lib/server/context/retriever";
import { GROUNDED_STRUCTURED_RULES } from "@/lib/server/ai/prompts";
import { multiPaperAnswerSchema, type MultiPaperAnswer } from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";
import { blocksToPlainText } from "@/lib/server/exports/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const multiQaSchema = z.object({
  question: z.string().min(1).max(3000),
  threadId: z.string().max(64).optional(),
  capability: z.enum(["fast", "balanced", "deep"]).optional(),
});

/**
 * Multi-Paper Synthesis Q&A:
 * Uses the Firestore `chunks` collection-group vector index across all ready papers
 * in the workspace + per-paper manifests + persisted thread history to compare,
 * contrast, and synthesize answers with per-paper clickable citations.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: workspaceId } = await context.params;
    const body = await parseJsonBody(req, multiQaSchema);
    const capability = body.capability ?? auth.user.preferences.defaultCapability ?? "balanced";

    const db = getAdminDb();
    const wsRef = db.collection("workspaces").doc(workspaceId);
    const wsSnap = await wsRef.get();
    if (!wsSnap.exists || wsSnap.data()?.uid !== auth.uid) {
      throw new ApiHttpError(404, "workspace_not_found", "Workspace not found.");
    }

    const paperIds: string[] = Array.isArray(wsSnap.data()?.paperIds)
      ? wsSnap.data()!.paperIds
      : [];
    if (paperIds.length === 0) {
      throw new ApiHttpError(
        400,
        "empty_workspace",
        "Add at least one processed paper to this workspace before asking questions."
      );
    }

    // Load paper ASTs in parallel (capped to 15 papers per workspace synthesis)
    const paperResults = await Promise.all(
      paperIds.slice(0, 15).map(async (pid) => {
        try {
          const paper = await loadOwnedPaper(pid, auth.uid);
          if (paper.status !== "ready") return null;
          const ast = await loadPaperAst(paper);
          return { id: paper.id, title: ast.frontMatter.title, ast };
        } catch {
          return null;
        }
      })
    );
    const loadedPapers = paperResults.filter(
      (p): p is { id: string; title: string; ast: Awaited<ReturnType<typeof loadPaperAst>> } =>
        p !== null
    );

    if (loadedPapers.length === 0) {
      throw new ApiHttpError(
        409,
        "no_ready_papers",
        "None of the papers in this workspace have finished OCR processing yet."
      );
    }

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability,
      feature: "multi_qa",
    });

    // Load prior multi-turn thread history if continuing an existing workspace thread
    let threadId = `wsthr_${nanoid(10)}`;
    const priorMessages: ModelMessage[] = [];
    if (body.threadId && /^[a-zA-Z0-9_-]{3,64}$/.test(body.threadId)) {
      const existingThreadRef = wsRef.collection("threads").doc(body.threadId);
      const existingSnap = await existingThreadRef.get();
      if (existingSnap.exists && existingSnap.data()?.uid === auth.uid) {
        threadId = body.threadId;
        const msgSnap = await existingThreadRef
          .collection("messages")
          .orderBy("createdAt", "desc")
          .limit(8)
          .get();
        for (const doc of msgSnap.docs.reverse()) {
          const d = doc.data();
          if (d.role === "user" && typeof d.text === "string" && d.text.trim()) {
            priorMessages.push({ role: "user", content: d.text });
          } else if (d.role === "assistant" && d.output) {
            const out = d.output as Partial<MultiPaperAnswer>;
            const summaryText = [
              out.title ? `# ${out.title}` : "",
              blocksToPlainText(out.blocks),
            ]
              .filter(Boolean)
              .join("\n\n")
              .slice(0, 2600);
            if (summaryText) {
              priorMessages.push({ role: "assistant", content: summaryText });
            }
          }
        }
      }
    }

    const chunks = await retrieveAcrossPapers({
      uid: auth.uid,
      papers: loadedPapers,
      query: body.question,
      topK: 16,
    });

    const manifestBlock = loadedPapers
      .map(
        (p, idx) =>
          `### Paper ${idx + 1}: "${p.title}" (paperId: ${p.id})\n` +
          (p.ast.frontMatter.authors.length > 0
            ? `Authors: ${p.ast.frontMatter.authors.map((a) => a.name).slice(0, 5).join(", ")}${p.ast.frontMatter.year ? ` (${p.ast.frontMatter.year})` : ""}\n`
            : "") +
          (p.ast.frontMatter.abstract ? `Abstract: ${p.ast.frontMatter.abstract.slice(0, 650)}\n` : "") +
          `Sections: ${p.ast.sections.map((s) => `[${s.id}] ${s.title}`).slice(0, 14).join(", ")}`
      )
      .join("\n\n");

    const chunksBlock = chunks
      .map(
        (c) =>
          `[Paper: "${c.paperTitle}" (${c.paperId}) | ${c.sectionId} | p.${c.pageStart}]\n${c.text}`
      )
      .join("\n\n---\n\n");

    const systemPrompt = [
      "You are Know, a cross-paper research synthesis assistant comparing multiple scientific manuscripts at a graduate literature-review level.",
      GROUNDED_STRUCTURED_RULES,
      "Provide a deep, comparative synthesis across all relevant papers in the workspace. Always include exact `paperId`, `paperTitle`, and `refId` in `citations` for every paper referenced. Clearly detail where papers agree (`agreements`), where they diverge in assumptions, methodology, or empirical outcomes (`tensionsOrDifferences`), and propose 2–3 sharp `followUpSuggestions`.",
      "## Workspace Papers",
      manifestBlock,
      "## Retrieved Cross-Paper Passages",
      chunksBlock,
    ].join("\n\n");

    return createStructuredAiStreamResponse({
      capability,
      system: systemPrompt,
      messages: [...priorMessages, { role: "user", content: body.question }],
      schema: multiPaperAnswerSchema,
      reservation,
      meta: {
        workspaceId,
        threadId,
        paperCount: loadedPapers.length,
        retrievedCount: chunks.length,
      },
      onComplete: async (finalOutput, modelId) => {
        const threadRef = wsRef.collection("threads").doc(threadId);
        const now = Date.now();
        const batch = db.batch();
        batch.set(
          threadRef,
          {
            uid: auth.uid,
            title: body.question.slice(0, 120),
            updatedAt: now,
            serverUpdatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        batch.set(threadRef.collection("messages").doc(`msg_${now}_u`), {
          role: "user",
          text: body.question,
          createdAt: now,
        });
        batch.set(threadRef.collection("messages").doc(`msg_${now + 1}_a`), {
          role: "assistant",
          output: finalOutput,
          capability,
          model: modelId,
          createdAt: now + 1,
        });
        batch.update(wsRef, {
          updatedAt: now,
          serverUpdatedAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
