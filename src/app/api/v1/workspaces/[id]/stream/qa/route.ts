import { z } from "zod";
import { nanoid } from "nanoid";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, parseJsonBody } from "@/lib/server/http";
import { reserveQuota } from "@/lib/server/quota";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { retrieveAcrossPapers } from "@/lib/server/context/retriever";
import { GROUNDED_STRUCTURED_RULES } from "@/lib/server/ai/prompts";
import { multiPaperAnswerSchema } from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";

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
 * in the workspace + per-paper manifests to compare, contrast, and synthesize answers
 * with per-paper clickable citations.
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
    const wsSnap = await db.collection("workspaces").doc(workspaceId).get();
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

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability,
      feature: "multi_qa",
    });

    const loadedPapers: Array<{ id: string; title: string; ast: Awaited<ReturnType<typeof loadPaperAst>> }> = [];
    for (const pid of paperIds.slice(0, 15)) {
      try {
        const paper = await loadOwnedPaper(pid, auth.uid);
        if (paper.status === "ready") {
          const ast = await loadPaperAst(paper);
          loadedPapers.push({ id: paper.id, title: ast.frontMatter.title, ast });
        }
      } catch {
        // Skip papers that were deleted or not yet ready
      }
    }

    if (loadedPapers.length === 0) {
      throw new ApiHttpError(
        409,
        "no_ready_papers",
        "None of the papers in this workspace have finished OCR processing yet."
      );
    }

    const chunks = await retrieveAcrossPapers({
      uid: auth.uid,
      papers: loadedPapers,
      query: body.question,
      topK: 14,
    });

    const manifestBlock = loadedPapers
      .map(
        (p, idx) =>
          `### Paper ${idx + 1}: "${p.title}" (paperId: ${p.id})\n` +
          (p.ast.frontMatter.abstract ? `Abstract: ${p.ast.frontMatter.abstract.slice(0, 500)}\n` : "") +
          `Sections: ${p.ast.sections.map((s) => `[${s.id}] ${s.title}`).slice(0, 12).join(", ")}`
      )
      .join("\n\n");

    const chunksBlock = chunks
      .map(
        (c) =>
          `[Paper: "${c.paperTitle}" (${c.paperId}) | ${c.sectionId} | p.${c.pageStart}]\n${c.text}`
      )
      .join("\n\n---\n\n");

    const systemPrompt = [
      "You are Know, a cross-paper research synthesis assistant comparing multiple scientific manuscripts.",
      GROUNDED_STRUCTURED_RULES,
      "Always include exact `paperId`, `paperTitle`, and `refId` in `citations` for every paper referenced. Clearly highlight where papers agree (`agreements`) and where they diverge or use conflicting assumptions (`tensionsOrDifferences`).",
      "## Workspace Papers",
      manifestBlock,
      "## Retrieved Cross-Paper Passages",
      chunksBlock,
    ].join("\n\n");

    const threadId = body.threadId || `wsthr_${nanoid(10)}`;

    return createStructuredAiStreamResponse({
      capability,
      system: systemPrompt,
      messages: [{ role: "user", content: body.question }],
      schema: multiPaperAnswerSchema,
      reservation,
      meta: {
        workspaceId,
        threadId,
        paperCount: loadedPapers.length,
        retrievedCount: chunks.length,
      },
      onComplete: async (finalOutput, modelId) => {
        const wsRef = db.collection("workspaces").doc(workspaceId);
        const threadRef = wsRef.collection("threads").doc(threadId);
        const now = Date.now();
        const batch = db.batch();
        batch.set(
          threadRef,
          {
            uid: auth.uid,
            title: body.question.slice(0, 120),
            updatedAt: FieldValue.serverTimestamp(),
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
        await batch.commit();
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
