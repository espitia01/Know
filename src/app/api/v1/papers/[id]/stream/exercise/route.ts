import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { handleRouteError, parseJsonBody } from "@/lib/server/http";
import { reserveQuota } from "@/lib/server/quota";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { resolveAnchorContext } from "@/lib/server/context/anchorResolver";
import {
  buildPaperSystemPrompt,
  FULL_PAPER_CACHE_TOKEN_THRESHOLD,
} from "@/lib/server/context/promptBuilder";
import { retrieveRelevantChunks } from "@/lib/server/context/retriever";
import { derivationExerciseSchema } from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const exerciseRequestSchema = z.object({
  topic: z.string().max(1500).optional(),
  equationId: z.string().max(64).optional(),
  difficulty: z.enum(["guided", "standard", "rigorous"]).default("standard"),
  capability: z.enum(["fast", "balanced", "deep"]).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const body = await parseJsonBody(req, exerciseRequestSchema);
    const capability = body.capability ?? auth.user.preferences.defaultCapability ?? "balanced";

    const paper = await loadOwnedPaper(paperId, auth.uid);
    const ast = await loadPaperAst(paper);

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability: auth.tier === "scholar" && capability === "deep" ? "balanced" : capability,
      feature: "derivation",
    });

    const targetEq = body.equationId
      ? ast.equations.find((e) => e.id === body.equationId)
      : ast.equations[0];

    const focusText =
      body.topic?.trim() ||
      (targetEq
        ? `Derive ${targetEq.label}: ${targetEq.tex}`
        : "Derive the central mathematical or methodological result of this paper.");

    const anchor = resolveAnchorContext(ast, { text: focusText });
    const retrievedChunks =
      ast.tokenCount > FULL_PAPER_CACHE_TOKEN_THRESHOLD
        ? await retrieveRelevantChunks({
            uid: auth.uid,
            paperId,
            query: focusText,
            ast,
          })
        : undefined;

    const { mode, systemPrefix } = buildPaperSystemPrompt(ast, { retrievedChunks });

    const userPrompt = [
      `Design a ${body.difficulty}-level interactive step-by-step derivation exercise based on this paper.`,
      `Focus: ${focusText}`,
      "Break the derivation into 3 to 5 logical steps. For each step, provide a crisp student prompt, a non-spoiling hint, and complete mathematical solution blocks (using `math` blocks for every equation/symbol).",
      anchor.renderedContext ? `Anchor Context:\n${anchor.renderedContext}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    return createStructuredAiStreamResponse({
      capability: reservation.capability,
      system: systemPrefix,
      messages: [{ role: "user", content: userPrompt }],
      schema: derivationExerciseSchema,
      reservation,
      meta: { type: "derivation_exercise", contextMode: mode },
      onComplete: async (finalOutput, modelId) => {
        await getAdminDb()
          .collection("papers")
          .doc(paperId)
          .collection("analyses")
          .doc("derivation_exercise")
          .set({
            uid: auth.uid,
            type: "derivation_exercise",
            capability: reservation.capability,
            model: modelId,
            structured: finalOutput,
            updatedAt: Date.now(),
            serverUpdatedAt: FieldValue.serverTimestamp(),
          });
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
