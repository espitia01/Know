import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { getApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

const FIRESTORE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || "know";

/**
 * Runs every hour to delete expired anonymous trial papers (> 24h old)
 * along with all Firestore subcollections and Firebase Storage artifacts.
 */
export const cleanupExpiredTrials = onSchedule(
  { schedule: "every 60 minutes", region: "us-central1" },
  async () => {
    const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
    const bucket = getStorage().bucket();
    const now = Date.now();

    const expiredSnap = await db
      .collection("papers")
      .where("isTrial", "==", true)
      .where("expiresAt", "<=", now)
      .limit(100)
      .get();

    let deletedCount = 0;
    for (const doc of expiredSnap.docs) {
      const uid = String(doc.data().uid || "");
      try {
        await db.recursiveDelete(doc.ref);
        if (uid) {
          await bucket.deleteFiles({ prefix: `users/${uid}/papers/${doc.id}/` });
        }
        deletedCount += 1;
      } catch (err) {
        logger.warn("Failed cleaning up expired trial paper", { paperId: doc.id, err });
      }
    }

    const rateSnap = await db
      .collection("rateLimits")
      .where("expiresAt", "<=", now)
      .limit(200)
      .get();
    if (!rateSnap.empty) {
      const batch = db.batch();
      for (const d of rateSnap.docs) batch.delete(d.ref);
      await batch.commit();
    }

    logger.info("cleanupExpiredTrials completed", {
      deletedPapers: deletedCount,
      deletedRateLimits: rateSnap.size,
    });
  }
);
