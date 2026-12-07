import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const feedbackSchema = z.object({
  message: z.string().trim().min(2).max(4000),
  page: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    const body = await parseJsonBody(req, feedbackSchema);
    await getAdminDb().collection("feedback").add({
      uid: auth.uid,
      email: auth.email ?? null,
      message: body.message,
      page: body.page ?? null,
      createdAt: FieldValue.serverTimestamp(),
    });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
