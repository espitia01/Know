import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { utcDateKey } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FEEDBACK_PER_DAY = 10;

const feedbackSchema = z.object({
  message: z.string().trim().min(2).max(4000),
  page: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    const body = await parseJsonBody(req, feedbackSchema);

    const db = getAdminDb();
    const rateRef = db
      .collection("rateLimits")
      .doc(`feedback_${utcDateKey()}_${auth.uid}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(rateRef);
      const count = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
      if (count >= MAX_FEEDBACK_PER_DAY) {
        throw new ApiHttpError(
          429,
          "rate_limited",
          "Daily feedback submission limit reached. Thank you for sharing your thoughts!"
        );
      }
      tx.set(
        rateRef,
        {
          count: count + 1,
          updatedAt: FieldValue.serverTimestamp(),
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        },
        { merge: true }
      );
    });

    await db.collection("feedback").add({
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
