import { getServerEnv, isUsingEmulators } from "@/lib/env";
import { jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const env = getServerEnv();
  return jsonOk({
    ok: true,
    service: "know-v2",
    emulators: isUsingEmulators(),
    databaseId: env.FIREBASE_DATABASE_ID || env.NEXT_PUBLIC_FIREBASE_DATABASE_ID || "(default)",
    configured: {
      stripe: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET),
      datalab: Boolean(env.DATALAB_API_KEY),
      openrouter: Boolean(env.OPENROUTER_API_KEY),
    },
    models: {
      fast: env.MODEL_FAST,
      balanced: env.MODEL_BALANCED,
      deep: env.MODEL_DEEP,
      vision: env.MODEL_VISION,
      embedding: env.MODEL_EMBEDDING,
    },
  });
}
