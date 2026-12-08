#!/usr/bin/env node
/**
 * Admin helper to grant or change any user's subscription tier in Firestore (`know`)
 * and Firebase Auth custom claims without going through Stripe.
 *
 * Usage:
 *   node scripts/set-user-tier.mjs user@example.com researcher
 *
 * Requires either FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.
 */
import { initializeApp, applicationDefault, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const ALLOWED_TIERS = new Set(["free", "scholar", "researcher"]);

const [, , email, tier] = process.argv;
if (!email || !tier || !ALLOWED_TIERS.has(tier)) {
  console.error("Usage: node scripts/set-user-tier.mjs <email> <free|scholar|researcher>");
  process.exit(1);
}

const credential = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  ? cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON))
  : applicationDefault();

initializeApp({ credential });

const auth = getAuth();
const db = getFirestore(process.env.FIREBASE_FIRESTORE_DATABASE_ID || "know");

const user = await auth.getUserByEmail(email);
await db
  .collection("users")
  .doc(user.uid)
  .set(
    {
      tier,
      subscriptionStatus: tier === "free" ? null : "active",
      billingInterval: null,
      cancelAtPeriodEnd: false,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

await auth.setCustomUserClaims(user.uid, { tier });
console.log(`Updated ${user.email} (${user.uid}) -> tier="${tier}"`);
