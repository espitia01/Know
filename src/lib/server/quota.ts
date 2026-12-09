import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  TIERS,
  hasFeature,
  isCapabilityAllowed,
  type Capability,
  type EffectiveTier,
  type StudyFeature,
} from "@/lib/billing/tiers";
import { ApiHttpError } from "@/lib/server/http";
import { utcDateKey } from "@/lib/utils";

export interface DailyUsageSnapshot {
  date: string;
  totalCalls: number;
  fastCalls: number;
  balancedCalls: number;
  deepCalls: number;
}

export interface QuotaReservation {
  uid: string;
  dateKey: string;
  capability: Capability;
}

const CAPABILITY_FIELD: Record<Capability, "fastCalls" | "balancedCalls" | "deepCalls"> = {
  fast: "fastCalls",
  balanced: "balancedCalls",
  deep: "deepCalls",
};

export function assertFeatureAccess(tier: EffectiveTier, feature: StudyFeature): void {
  if (!hasFeature(tier, feature)) {
    throw new ApiHttpError(
      403,
      "feature_locked",
      `The '${feature}' tool requires an upgraded plan.`,
      { feature, tier }
    );
  }
}

export function resolveEffectiveCapability(
  tier: EffectiveTier,
  requested?: Capability
): Capability {
  const target: Capability = requested ?? "fast";
  if (isCapabilityAllowed(tier, target)) {
    return target;
  }
  throw new ApiHttpError(
    403,
    "capability_locked",
    `The '${target}' reasoning level requires a higher plan.`,
    { capability: target, tier }
  );
}

export async function getDailyUsage(uid: string, dateKey = utcDateKey()): Promise<DailyUsageSnapshot> {
  const db = getAdminDb();
  const snap = await db.collection("users").doc(uid).collection("usage").doc(dateKey).get();
  const data = snap.exists ? (snap.data() as Partial<DailyUsageSnapshot>) : {};
  return {
    date: dateKey,
    totalCalls: Number(data.totalCalls ?? 0),
    fastCalls: Number(data.fastCalls ?? 0),
    balancedCalls: Number(data.balancedCalls ?? 0),
    deepCalls: Number(data.deepCalls ?? 0),
  };
}

/**
 * Atomically checks and increments daily total + per-capability counters inside a
 * Firestore transaction so concurrent bursts can never race past plan limits.
 */
export async function reserveQuota(params: {
  uid: string;
  tier: EffectiveTier;
  capability: Capability;
  feature?: StudyFeature;
  dateKey?: string;
}): Promise<QuotaReservation> {
  const { uid, tier, capability, feature } = params;
  if (feature) {
    assertFeatureAccess(tier, feature);
  }
  resolveEffectiveCapability(tier, capability);

  const limits = TIERS[tier];
  const dateKey = params.dateKey ?? utcDateKey();
  const db = getAdminDb();
  const ref = db.collection("users").doc(uid).collection("usage").doc(dateKey);
  const capField = CAPABILITY_FIELD[capability];
  const capLimit = limits.capabilityDaily[capability];

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? (snap.data() as Partial<DailyUsageSnapshot>) : {};
    const total = Number(data.totalCalls ?? 0);
    const capCount = Number(data[capField] ?? 0);

    if (total >= limits.dailyTotalCalls) {
      throw new ApiHttpError(
        429,
        "daily_quota_exceeded",
        `Daily study call limit (${limits.dailyTotalCalls}) reached for your ${limits.name} plan.`,
        { limit: limits.dailyTotalCalls, used: total, tier }
      );
    }

    if (capCount >= capLimit) {
      throw new ApiHttpError(
        429,
        "capability_quota_exceeded",
        `Daily '${capability}' limit (${capLimit}) reached for your ${limits.name} plan.`,
        { capability, limit: capLimit, used: capCount, tier }
      );
    }

    tx.set(
      ref,
      {
        date: dateKey,
        totalCalls: total + 1,
        fastCalls: Number(data.fastCalls ?? 0) + (capability === "fast" ? 1 : 0),
        balancedCalls: Number(data.balancedCalls ?? 0) + (capability === "balanced" ? 1 : 0),
        deepCalls: Number(data.deepCalls ?? 0) + (capability === "deep" ? 1 : 0),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  return { uid, dateKey, capability };
}

/**
 * Compensating refund when an upstream LLM call fails before producing output.
 */
export async function releaseQuota(reservation: QuotaReservation): Promise<void> {
  const db = getAdminDb();
  const ref = db
    .collection("users")
    .doc(reservation.uid)
    .collection("usage")
    .doc(reservation.dateKey);
  const capField = CAPABILITY_FIELD[reservation.capability];

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const data = snap.data() as Partial<DailyUsageSnapshot>;
    const nextTotal = Math.max(0, Number(data.totalCalls ?? 0) - 1);
    const nextCap = Math.max(0, Number(data[capField] ?? 0) - 1);
    tx.update(ref, {
      totalCalls: nextTotal,
      [capField]: nextCap,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

export async function assertPaperCap(uid: string, tier: EffectiveTier): Promise<number> {
  const limits = TIERS[tier];
  const db = getAdminDb();
  const snap = await db.collection("papers").where("uid", "==", uid).count().get();
  const currentCount = snap.data().count;

  if (limits.maxPapers !== -1 && currentCount >= limits.maxPapers) {
    throw new ApiHttpError(
      403,
      "paper_limit_reached",
      tier === "trial"
        ? "Guest trials include 1 paper. Sign up free to keep this paper and upload more."
        : `You have reached the ${limits.maxPapers}-paper limit on your ${limits.name} plan.`,
      { limit: limits.maxPapers, current: currentCount, tier }
    );
  }
  return currentCount;
}

/**
 * IP-based sliding window limiter for anonymous trial uploads (max 3 per IP per 24h).
 */
export async function checkAnonymousIpRateLimit(
  ip: string,
  maxUploadsPerDay = 3
): Promise<void> {
  if (!ip || ip === "unknown" || ip === "127.0.0.1" || ip === "::1") return;
  const hash = createHash("sha256").update(ip).digest("hex").slice(0, 24);
  const key = `trial_upload_${utcDateKey()}_${hash}`;
  const db = getAdminDb();
  const ref = db.collection("rateLimits").doc(key);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
    if (count >= maxUploadsPerDay) {
      throw new ApiHttpError(
        429,
        "trial_rate_limited",
        "Guest upload limit reached for today. Sign up free to continue.",
        { limit: maxUploadsPerDay }
      );
    }
    tx.set(
      ref,
      {
        count: count + 1,
        updatedAt: FieldValue.serverTimestamp(),
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      },
      { merge: true }
    );
  });
}

/**
 * Atomic per-user fixed-window rate limiter for high-cost / billing endpoints
 * (checkout, portal, exports, uploads) backed by the server-only `rateLimits` collection.
 */
export async function enforceUserRateLimit(params: {
  uid: string;
  bucket: string;
  maxPerWindow: number;
  windowMs: number;
}): Promise<void> {
  const now = Date.now();
  const windowId = Math.floor(now / params.windowMs);
  const key = `rl_${params.bucket}_${params.uid}_${windowId}`;
  const db = getAdminDb();
  const ref = db.collection("rateLimits").doc(key);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
    if (count >= params.maxPerWindow) {
      throw new ApiHttpError(
        429,
        "rate_limited",
        "Too many requests. Please wait a moment and try again.",
        { bucket: params.bucket, limit: params.maxPerWindow }
      );
    }
    tx.set(
      ref,
      {
        count: count + 1,
        updatedAt: FieldValue.serverTimestamp(),
        expiresAt: (windowId + 1) * params.windowMs + 60_000,
      },
      { merge: true }
    );
  });
}

