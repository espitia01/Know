import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { handleRouteError, parseJsonBody } from "@/lib/server/http";
import { reserveQuota } from "@/lib/server/quota";
import { loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import {
  buildPaperSystemPrompt,
  FULL_PAPER_CACHE_TOKEN_THRESHOLD,
} from "@/lib/server/context/promptBuilder";
import { retrieveRelevantChunks } from "@/lib/server/context/retriever";
import { buildPaperAnalysisInstruction } from "@/lib/server/ai/prompts";
import {
  assumptionsAnalysisSchema,
  preReadingAnalysisSchema,
  summaryAnalysisSchema,
} from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const analyzeRequestSchema = z.object({
  type: z.enum(["summary", "pre_reading", "assumptions"]),
  capability: z.enum(["fast", "balanced", "deep"]).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const body = await parseJsonBody(req, analyzeRequestSchema);
    const capability = body.capability ?? auth.user.preferences.defaultCapability ?? "fast";

    const paper = await loadOwnedPaper(paperId, auth.uid);
    const ast = await loadPaperAst(paper);

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability,
      feature: body.type,
    });

    const retrievedChunks =
      ast.tokenCount > FULL_PAPER_CACHE_TOKEN_THRESHOLD
        ? await retrieveRelevantChunks({
            uid: auth.uid,
            paperId,
            query: `${body.type} abstract introduction method results assumptions conclusion`,
            ast,
            topK: 12,
          })
        : undefined;

    const { mode, systemPrefix } = buildPaperSystemPrompt(ast, { retrievedChunks });
    const instruction = buildPaperAnalysisInstruction(body.type);

    const persistAnalysis = async (output: unknown, modelId: string) => {
      await getAdminDb()
        .collection("papers")
        .doc(paperId)
        .collection("analyses")
        .doc(body.type)
        .set({
          uid: auth.uid,
          type: body.type,
          capability,
          model: modelId,
          structured: output,
          updatedAt: Date.now(),
          serverUpdatedAt: FieldValue.serverTimestamp(),
        });
    };

    if (body.type === "summary") {
      return createStructuredAiStreamResponse({
        capability,
        system: systemPrefix,
        messages: [{ role: "user", content: instruction }],
        schema: summaryAnalysisSchema,
        reservation,
        meta: { type: body.type, contextMode: mode },
        onComplete: persistAnalysis,
      });
    }

    if (body.type === "pre_reading") {
      return createStructuredAiStreamResponse({
        capability,
        system: systemPrefix,
        messages: [{ role: "user", content: instruction }],
        schema: preReadingAnalysisSchema,
        reservation,
        meta: { type: body.type, contextMode: mode },
        onComplete: persistAnalysis,
      });
    }

    return createStructuredAiStreamResponse({
      capability,
      system: systemPrefix,
      messages: [{ role: "user", content: instruction }],
      schema: assumptionsAnalysisSchema,
      reservation,
      meta: { type: body.type, contextMode: mode },
      onComplete: persistAnalysis,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
