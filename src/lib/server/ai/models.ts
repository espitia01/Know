import {
  createOpenAICompatible,
  type OpenAICompatibleProvider,
} from "@ai-sdk/openai-compatible";
import { getServerEnv } from "@/lib/env";
import type { Capability } from "@/lib/billing/tiers";
import { ApiHttpError } from "@/lib/server/http";

export const EMBEDDING_DIMENSIONS = 1024;

let cachedProvider: OpenAICompatibleProvider | null = null;
let cachedKey: string | null = null;

export function getOpenRouterProvider(): OpenAICompatibleProvider {
  const env = getServerEnv();
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiHttpError(
      503,
      "ai_unconfigured",
      "OpenRouter API key (OPENROUTER_API_KEY) is not configured."
    );
  }
  if (!cachedProvider || cachedKey !== apiKey) {
    cachedProvider = createOpenAICompatible({
      name: "openrouter",
      apiKey,
      baseURL: env.OPENROUTER_BASE_URL,
      headers: {
        "HTTP-Referer": env.NEXT_PUBLIC_APP_URL,
        "X-Title": "Know Academic Paper Reader",
      },
      includeUsage: true,
      supportsStructuredOutputs: true,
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
  const provider = getOpenRouterProvider();
  const modelId = resolveModelId(capability);
  return {
    modelId,
    model: provider.chatModel(modelId),
  };
}

export function getVisionModel() {
  const env = getServerEnv();
  const provider = getOpenRouterProvider();
  return {
    modelId: env.MODEL_VISION,
    model: provider.chatModel(env.MODEL_VISION),
  };
}

async function callOpenRouterEmbeddings(inputs: string[]): Promise<number[][]> {
  const env = getServerEnv();
  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiHttpError(
      503,
      "ai_unconfigured",
      "OpenRouter API key (OPENROUTER_API_KEY) is not configured."
    );
  }

  const res = await fetch(`${env.OPENROUTER_BASE_URL.replace(/\/$/, "")}/embeddings`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": env.NEXT_PUBLIC_APP_URL,
      "X-Title": "Know Academic Paper Reader",
    },
    body: JSON.stringify({
      model: env.MODEL_EMBEDDING,
      input: inputs,
      dimensions: EMBEDDING_DIMENSIONS,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenRouter embeddings failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const payload = (await res.json()) as {
    data?: Array<{ index: number; embedding: number[] }>;
  };
  const items = (payload.data || []).sort((a, b) => a.index - b.index);
  return items.map((item) => item.embedding.slice(0, EMBEDDING_DIMENSIONS));
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const batchSize = 20;
  const results: number[][] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const slice = texts.slice(i, i + batchSize);
    const vecs = await callOpenRouterEmbeddings(slice);
    results.push(...vecs);
  }
  return results;
}

export async function embedQueryText(query: string): Promise<number[]> {
  const [vec] = await callOpenRouterEmbeddings([query]);
  if (!vec) throw new Error("Empty embedding response from OpenRouter.");
  return vec;
}
