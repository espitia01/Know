import { streamText, Output, type ModelMessage } from "ai";
import type { ZodType } from "zod";
import type { Capability } from "@/lib/billing/tiers";
import { getLanguageModel, getVisionModel } from "@/lib/server/ai/models";
import { releaseQuota, type QuotaReservation } from "@/lib/server/quota";

function sseEvent(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function extractReadableError(err: unknown): string {
  if (!err) return "AI generation failed. Quota has been refunded.";
  if (err instanceof Error) {
    const anyErr = err as Error & { responseBody?: string; statusCode?: number };
    if (typeof anyErr.responseBody === "string") {
      try {
        const parsed = JSON.parse(anyErr.responseBody) as {
          error?: { message?: string };
        };
        if (parsed?.error?.message) return parsed.error.message;
      } catch {
        // fall through to err.message
      }
    }
    return err.message;
  }
  return String(err);
}

export function createStructuredAiStreamResponse<T>(params: {
  capability: Capability;
  useVision?: boolean;
  system: string;
  messages: ModelMessage[];
  schema: ZodType<T>;
  reservation: QuotaReservation;
  meta: Record<string, unknown>;
  onComplete?: (finalOutput: T, modelId: string) => Promise<void>;
}): Response {
  const { model, modelId } = params.useVision
    ? getVisionModel()
    : getLanguageModel(params.capability);

  // Explicit output & reasoning budgets prevent OpenRouter from pre-reserving
  // 128k tokens (HTTP 402) or burning the entire output window on thinking tokens.
  const maxOutputTokens =
    params.capability === "deep" ? 12288 : params.capability === "balanced" ? 8192 : 6144;
  const openrouterReasoning =
    params.capability === "deep"
      ? { max_tokens: 3072 }
      : params.capability === "balanced"
        ? { max_tokens: 1024 }
        : { enabled: false };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let emittedFinal = false;
      let streamError: unknown = null;
      try {
        controller.enqueue(
          sseEvent("meta", {
            ...params.meta,
            capability: params.capability,
            model: modelId,
          })
        );

        const result = streamText({
          model,
          output: Output.object({ schema: params.schema }),
          system: params.system,
          messages: params.messages,
          maxOutputTokens,
          providerOptions: {
            openrouter: {
              reasoning: openrouterReasoning,
            },
          },
          onError: ({ error }) => {
            streamError = error;
            console.error("[AI stream error]", modelId, extractReadableError(error));
          },
        });

        for await (const partial of result.partialOutputStream) {
          controller.enqueue(sseEvent("partial", partial));
        }

        if (streamError) {
          throw streamError;
        }

        const finalOutput = await result.output;
        if (params.onComplete && finalOutput !== undefined) {
          await params.onComplete(finalOutput, modelId);
        }

        emittedFinal = true;
        controller.enqueue(
          sseEvent("final", {
            output: finalOutput,
            model: modelId,
            ...params.meta,
          })
        );
      } catch (err) {
        if (!emittedFinal) {
          await releaseQuota(params.reservation).catch(() => undefined);
        }
        const rootErr = streamError ?? err;
        controller.enqueue(
          sseEvent("error", {
            code: "ai_stream_error",
            message: extractReadableError(rootErr),
          })
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
