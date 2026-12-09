import { z } from "zod";
import type { ModelMessage } from "ai";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, parseJsonBody } from "@/lib/server/http";
import { reserveQuota } from "@/lib/server/quota";
import { invalidateAstCache, loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { resolveAnchorContext } from "@/lib/server/context/anchorResolver";
import { buildPaperSystemPrompt } from "@/lib/server/context/promptBuilder";
import { appendThreadTurn, ensureThread } from "@/lib/server/context/threadMemory";
import { figureAnalysisSchema } from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const figureQaSchema = z.object({
  figureId: z.string().min(1).max(64),
  question: z.string().max(2000).optional(),
  threadId: z.string().max(64).optional(),
  capability: z.enum(["fast", "balanced", "deep"]).optional(),
});

/**
 * Lazy Multimodal Figure Q&A:
 * Sends the cropped figure image to Qwen Vision alongside full-paper context,
 * streams the explanation/answer, and caches `visionSummary`, `variables`, and
 * `takeaway` on `papers/{id}/figures/{figureId}` so future Q&A turns know the
 * figure's visual content for free.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const body = await parseJsonBody(req, figureQaSchema);
    const capability = body.capability ?? "balanced";

    const paper = await loadOwnedPaper(paperId, auth.uid);
    const ast = await loadPaperAst(paper);
    const figure = ast.figures.find((f) => f.id === body.figureId);
    if (!figure) {
      throw new ApiHttpError(404, "figure_not_found", "Figure not found in this paper.");
    }

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability: auth.tier === "scholar" && capability === "deep" ? "balanced" : capability,
      feature: "figures",
    });

    let imageDataUrl: string | null = null;
    if (figure.storagePath) {
      try {
        const [imgBytes] = await getAdminStorage().bucket().file(figure.storagePath).download();
        const mime =
          figure.mimeType ||
          (imgBytes.length >= 3 && imgBytes[0] === 0xff && imgBytes[1] === 0xd8
            ? "image/jpeg"
            : imgBytes.length >= 12 && imgBytes.subarray(8, 12).toString("ascii") === "WEBP"
              ? "image/webp"
              : "image/png");
        imageDataUrl = `data:${mime};base64,${imgBytes.toString("base64")}`;
      } catch {
        imageDataUrl = null;
      }
    }

    const questionText =
      body.question?.trim() ||
      `Analyze ${figure.label} in thorough graduate-level detail: explain every panel/sub-figure, axes and units, plotted curves or architectural blocks, quantitative trends and inflection points, statistical error bars or baselines, and exactly how this figure supports (or qualifies) the paper's main claims.`;

    const anchor = resolveAnchorContext(ast, {
      text: `${figure.label} ${figure.caption} ${questionText}`,
      figureId: figure.id,
      page: figure.page,
    });
    const { mode, systemPrefix } = buildPaperSystemPrompt(ast);

    const thread = await ensureThread({
      paperId,
      uid: auth.uid,
      threadId: body.threadId,
      kind: "figure",
      title: `${figure.label}: ${questionText.slice(0, 70)}`,
      anchor: {
        figureId: figure.id,
        page: figure.page,
      },
    });

    const textPrompt = [
      `Figure: ${figure.label} (page ${figure.page})`,
      `Caption: ${figure.caption}`,
      `Question: ${questionText}`,
      anchor.renderedContext ? `Paper context:\n${anchor.renderedContext}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const userContent: ModelMessage["content"] = imageDataUrl
      ? [
          { type: "text", text: textPrompt },
          { type: "image", image: imageDataUrl },
        ]
      : textPrompt;

    const messages: ModelMessage[] = [
      ...thread.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userContent },
    ];

    return createStructuredAiStreamResponse({
      capability: reservation.capability,
      useVision: Boolean(imageDataUrl),
      system: systemPrefix,
      messages,
      schema: figureAnalysisSchema,
      reservation,
      meta: {
        threadId: thread.threadId,
        figureId: figure.id,
        contextMode: mode,
      },
      onComplete: async (finalOutput, modelId) => {
        // Cache lazy vision enrichment back to Firestore for future Q&A context
        await getAdminDb()
          .collection("papers")
          .doc(paperId)
          .collection("figures")
          .doc(figure.id)
          .set(
            {
              visionStatus: "ready",
              visionSummary: finalOutput.visionSummary,
              variables: finalOutput.variables,
              takeaway: finalOutput.takeaway,
              enrichedAt: Date.now(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        invalidateAstCache(paperId);

        await appendThreadTurn({
          paperId,
          threadId: thread.threadId,
          userText: questionText,
          assistantBlocks: finalOutput.blocks,
          citations: finalOutput.citations,
          title: finalOutput.title,
          capability: reservation.capability,
          model: modelId,
        });
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
