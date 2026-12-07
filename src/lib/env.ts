import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().default("demo-know"),
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: z.string().default("demo-know.appspot.com"),
  NEXT_PUBLIC_FIREBASE_DATABASE_ID: z.string().optional(),

  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_STORAGE_BUCKET: z.string().optional(),
  FIREBASE_DATABASE_ID: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_SCHOLAR_MONTHLY: z.string().optional(),
  STRIPE_PRICE_SCHOLAR_ANNUAL: z.string().optional(),
  STRIPE_PRICE_RESEARCHER_MONTHLY: z.string().optional(),
  STRIPE_PRICE_RESEARCHER_ANNUAL: z.string().optional(),

  DATALAB_API_KEY: z.string().optional(),
  DATALAB_API_URL: z.string().url().default("https://www.datalab.to/api/v1/convert"),

  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  MODEL_FAST: z.string().default("qwen/qwen3.8-flash"),
  MODEL_BALANCED: z.string().default("qwen/qwen3.7-plus"),
  MODEL_DEEP: z.string().default("qwen/qwen3.8-max-0902"),
  MODEL_VISION: z.string().default("qwen/qwen3.8-omni-flash"),
  MODEL_EMBEDDING: z.string().default("openai/text-embedding-3-small"),

  KNOW_INLINE_INGEST_FALLBACK: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse(process.env);
}

export function isUsingEmulators(): boolean {
  return (
    process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true" ||
    Boolean(process.env.FIRESTORE_EMULATOR_HOST) ||
    Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST)
  );
}
