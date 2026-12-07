import { streamText, Output, type ModelMessage } from "ai";
import type { ZodType } from "zod";
import type { Capability } from "@/lib/billing/tiers";
import { alibabaContextCacheOptions, getLanguageModel, getVisionModel } from "@/lib/server/ai/models";
import { releaseQuota, type QuotaReservation } from "@/lib/server/quota";

function sseEvent(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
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

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let emittedFinal = false;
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
          providerOptions: alibabaContextCacheOptions(params.capability),
        });

        for await (const partial of result.partialOutputStream) {
          controller.enqueue(sseEvent("partial", partial));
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
        const message =
          err instanceof Error ? err.message : "AI generation failed. Quota has been refunded.";
        controller.enqueue(
          sseEvent("error", {
            code: "ai_stream_error",
            message,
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
