import { createAlibaba, type AlibabaProvider } from "@ai-sdk/alibaba";
import { embed, embedMany } from "ai";
import { getServerEnv } from "@/lib/env";
import type { Capability } from "@/lib/billing/tiers";
import { ApiHttpError } from "@/lib/server/http";

export const EMBEDDING_DIMENSIONS = 1024;

let cachedProvider: AlibabaProvider | null = null;
let cachedKey: string | null = null;

export function getAlibabaProvider(): AlibabaProvider {
  const env = getServerEnv();
  const apiKey = env.ALIBABA_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiHttpError(
      503,
      "ai_unconfigured",
      "Alibaba Cloud Model Studio API key (ALIBABA_API_KEY) is not configured."
    );
  }
  if (!cachedProvider || cachedKey !== apiKey) {
    cachedProvider = createAlibaba({
      apiKey,
      baseURL: env.ALIBABA_BASE_URL,
      embeddingBaseURL: env.ALIBABA_EMBEDDING_BASE_URL,
      includeUsage: true,
    });
    cachedKey = apiKey;
  }
  return cachedProvider;
}

export function resolveModelId(capability: Capability): string {
  const env = getServerEnv();
  switch (capability) {
    case "fast":
      return env.MODEL_FAST;
    case "balanced":
      return env.MODEL_BALANCED;
    case "deep":
      return env.MODEL_DEEP;
  }
}

export function getLanguageModel(capability: Capability) {
  const provider = getAlibabaProvider();
  const modelId = resolveModelId(capability);
  return {
    modelId,
    model: provider(modelId),
  };
}

export function getVisionModel() {
  const env = getServerEnv();
  const provider = getAlibabaProvider();
  return {
    modelId: env.MODEL_VISION,
    model: provider(env.MODEL_VISION),
  };
}

export function alibabaContextCacheOptions(capability: Capability) {
  return {
    alibaba: {
      promptCacheOptions: {
        mode: "explicit" as const,
        ttl: "5m" as const,
      },
      ...(capability === "deep" ? { reasoningEffort: "medium" as const } : {}),
    },
  };
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const env = getServerEnv();
  const provider = getAlibabaProvider();
  const embeddingModel = provider.embedding(env.MODEL_EMBEDDING);

  const batchSize = 10;
  const results: number[][] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize);
    const { embeddings } = await embedMany({
      model: embeddingModel,
      values: slice,
      providerOptions: {
        alibaba: {
          dimension: EMBEDDING_DIMENSIONS,
          textType: "document",
        },
      },
    });
    results.push(...embeddings);
  }
  return results;
}

export async function embedQueryText(query: string): Promise<number[]> {
  const env = getServerEnv();
  const provider = getAlibabaProvider();
  const { embedding } = await embed({
    model: provider.embedding(env.MODEL_EMBEDDING),
    value: query,
    providerOptions: {
      alibaba: {
        dimension: EMBEDDING_DIMENSIONS,
        textType: "query",
      },
    },
  });
  return embedding;
}
