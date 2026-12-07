import { z } from "zod";
import type { ModelMessage } from "ai";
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
import { appendThreadTurn, ensureThread } from "@/lib/server/context/threadMemory";
import { studyAnswerSchema } from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const qaRequestSchema = z.object({
  question: z.string().min(1).max(3000),
  threadId: z.string().max(64).optional(),
  capability: z.enum(["fast", "balanced", "deep"]).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const body = await parseJsonBody(req, qaRequestSchema);
    const capability = body.capability ?? auth.user.preferences.defaultCapability ?? "fast";

    const paper = await loadOwnedPaper(paperId, auth.uid);
    const ast = await loadPaperAst(paper);

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability,
      feature: "qa",
    });

    const anchor = resolveAnchorContext(ast, { text: body.question });
    const retrievedChunks =
      ast.tokenCount > FULL_PAPER_CACHE_TOKEN_THRESHOLD
        ? await retrieveRelevantChunks({
            uid: auth.uid,
            paperId,
            query: body.question,
            ast,
          })
        : undefined;

    const { mode, systemPrefix } = buildPaperSystemPrompt(ast, { retrievedChunks });

    const thread = await ensureThread({
      paperId,
      uid: auth.uid,
      threadId: body.threadId,
      kind: "qa",
      title: body.question.slice(0, 100),
    });

    const userContent = anchor.renderedContext
      ? `Question: ${body.question}\n\nResolved Cross-References:\n${anchor.renderedContext}`
      : body.question;

    const messages: ModelMessage[] = [
      ...thread.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userContent },
    ];

    return createStructuredAiStreamResponse({
      capability,
      system: systemPrefix,
      messages,
      schema: studyAnswerSchema,
      reservation,
      meta: { threadId: thread.threadId, contextMode: mode },
      onComplete: async (finalOutput, modelId) => {
        await appendThreadTurn({
          paperId,
          threadId: thread.threadId,
          userText: body.question,
          assistantBlocks: finalOutput.blocks,
          citations: finalOutput.citations,
          title: finalOutput.title,
          capability,
          model: modelId,
        });
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
