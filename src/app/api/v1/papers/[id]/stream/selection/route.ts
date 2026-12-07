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
import { buildSelectionTaskInstruction } from "@/lib/server/ai/prompts";
import { studyAnswerSchema } from "@/lib/server/ai/schemas";
import { createStructuredAiStreamResponse } from "@/lib/server/ai/streamResponse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const selectionRequestSchema = z.object({
  action: z.enum(["explain", "derive", "skipped_steps", "follow_up"]).default("explain"),
  selectedText: z.string().min(1).max(6000),
  question: z.string().max(2000).optional(),
  sectionId: z.string().max(64).optional(),
  page: z.number().int().min(1).optional(),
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
    const body = await parseJsonBody(req, selectionRequestSchema);
    const capability = body.capability ?? auth.user.preferences.defaultCapability ?? "fast";

    const paper = await loadOwnedPaper(paperId, auth.uid);
    const ast = await loadPaperAst(paper);

    const reservation = await reserveQuota({
      uid: auth.uid,
      tier: auth.tier,
      capability,
      feature: "selection",
    });

    const anchorQuery = `${body.selectedText}\n${body.question || ""}`.trim();
    const anchor = resolveAnchorContext(ast, {
      text: anchorQuery,
      sectionId: body.sectionId,
      page: body.page,
    });

    const retrievedChunks =
      ast.tokenCount > FULL_PAPER_CACHE_TOKEN_THRESHOLD
        ? await retrieveRelevantChunks({
            uid: auth.uid,
            paperId,
            query: anchorQuery,
            ast,
          })
        : undefined;

    const { mode, systemPrefix } = buildPaperSystemPrompt(ast, { retrievedChunks });

    const thread = await ensureThread({
      paperId,
      uid: auth.uid,
      threadId: body.threadId,
      kind: "selection",
      title: body.question || `${body.action}: ${body.selectedText.slice(0, 80)}`,
      anchor: {
        quote: body.selectedText.slice(0, 600),
        sectionId: anchor.section?.id ?? body.sectionId ?? null,
        page: body.page ?? anchor.section?.pageStart ?? 1,
        action: body.action,
      },
    });

    const userPromptParts = [
      `Task: ${buildSelectionTaskInstruction(body.action)}`,
      `Selected passage:\n"""\n${body.selectedText}\n"""`,
    ];
    if (body.question) {
      userPromptParts.push(`User follow-up question: ${body.question}`);
    }
    if (anchor.renderedContext) {
      userPromptParts.push(`Resolved Cross-References & Anchor Context:\n${anchor.renderedContext}`);
    }

    const userTurnText = body.question || `${body.action.replace("_", " ")}: "${body.selectedText.slice(0, 180)}"`;
    const messages: ModelMessage[] = [
      ...thread.messages.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userPromptParts.join("\n\n") },
    ];

    return createStructuredAiStreamResponse({
      capability,
      system: systemPrefix,
      messages,
      schema: studyAnswerSchema,
      reservation,
      meta: {
        threadId: thread.threadId,
        contextMode: mode,
        resolvedRefs: {
          equations: anchor.equations.map((e) => e.id),
          figures: anchor.figures.map((f) => f.id),
          tables: anchor.tables.map((t) => t.id),
        },
      },
      onComplete: async (finalOutput, modelId) => {
        await appendThreadTurn({
          paperId,
          threadId: thread.threadId,
          userText: userTurnText,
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
