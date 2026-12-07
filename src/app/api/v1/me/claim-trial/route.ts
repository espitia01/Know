import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Called right after Firebase client `linkWithCredential` upgrades an anonymous
 * guest account into a permanent account. Marks all trial papers permanent.
 */
export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    if (auth.isAnonymous) {
      throw new ApiHttpError(
        400,
        "still_anonymous",
        "Complete account sign-up before claiming trial papers."
      );
    }

    const db = getAdminDb();
    const snap = await db
      .collection("papers")
      .where("uid", "==", auth.uid)
      .where("isTrial", "==", true)
      .get();

    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.update(doc.ref, {
        isTrial: false,
        expiresAt: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    batch.set(
      db.collection("users").doc(auth.uid),
      {
        isAnonymous: false,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit();

    return jsonOk({ claimedCount: snap.size });
  } catch (err) {
    return handleRouteError(err);
  }
}
