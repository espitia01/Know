import { jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return jsonOk({
    ok: true,
    service: "know",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
}
