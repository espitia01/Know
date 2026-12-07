import { FieldValue } from "firebase-admin/firestore";
import { getAdminAppCheck, getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import {
  normalizePlanTier,
  type BillingInterval,
  type Capability,
  type EffectiveTier,
  type PlanTier,
} from "@/lib/billing/tiers";
import { isUsingEmulators } from "@/lib/env";

export interface UserPreferences {
  theme: "system" | "light" | "dark";
  readerMode: "markdown" | "pdf" | "split";
  readerFont: "serif" | "sans";
  defaultCapability: Capability;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: "system",
  readerMode: "markdown",
  readerFont: "serif",
  defaultCapability: "fast",
};

export interface UserRecord {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
  tier: PlanTier;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  billingInterval: BillingInterval | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
  preferences: UserPreferences;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuthContext {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
  tier: EffectiveTier;
  planTier: PlanTier;
  user: UserRecord;
}

export class AuthError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 401, code = "unauthorized") {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }
}

export async function ensureUserDocument(params: {
  uid: string;
  email: string | null;
  displayName: string | null;
  isAnonymous: boolean;
}): Promise<UserRecord> {
  const db = getAdminDb();
  const ref = db.collection("users").doc(params.uid);
  const snap = await ref.get();

  if (!snap.exists) {
    const initial: UserRecord = {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName,
      isAnonymous: params.isAnonymous,
      tier: "free",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      billingInterval: null,
      subscriptionStatus: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      preferences: DEFAULT_PREFERENCES,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    await ref.set(initial, { merge: true });
    return initial;
  }

  const data = snap.data() as Partial<UserRecord>;
  const updates: Record<string, unknown> = {};
  if (data.isAnonymous && !params.isAnonymous) {
    updates.isAnonymous = false;
  }
  if (params.email && data.email !== params.email) {
    updates.email = params.email;
  }
  if (params.displayName && data.displayName !== params.displayName) {
    updates.displayName = params.displayName;
  }
  if (Object.keys(updates).length > 0) {
    updates.updatedAt = FieldValue.serverTimestamp();
    await ref.set(updates, { merge: true });
  }

  return {
    uid: params.uid,
    email: params.email ?? data.email ?? null,
    displayName: params.displayName ?? data.displayName ?? null,
    isAnonymous: params.isAnonymous,
    tier: normalizePlanTier(data.tier),
    stripeCustomerId: data.stripeCustomerId ?? null,
    stripeSubscriptionId: data.stripeSubscriptionId ?? null,
    billingInterval: (data.billingInterval as BillingInterval | null) ?? null,
    subscriptionStatus: data.subscriptionStatus ?? null,
    currentPeriodEnd: data.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: Boolean(data.cancelAtPeriodEnd),
    preferences: {
      ...DEFAULT_PREFERENCES,
      ...(data.preferences ?? {}),
    },
  };
}

export async function verifyRequestAuth(req: Request): Promise<AuthContext> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new AuthError("Missing Authorization Bearer token", 401, "missing_token");
  }

  let decoded;
  try {
    decoded = await getAdminAuth().verifyIdToken(match[1]);
  } catch {
    throw new AuthError("Invalid or expired session token", 401, "invalid_token");
  }

  const isAnonymous = decoded.firebase?.sign_in_provider === "anonymous";
  const email = typeof decoded.email === "string" ? decoded.email : null;
  const displayName = typeof decoded.name === "string" ? decoded.name : null;

  const user = await ensureUserDocument({
    uid: decoded.uid,
    email,
    displayName,
    isAnonymous,
  });

  const planTier = user.tier;
  const effectiveTier: EffectiveTier = isAnonymous ? "trial" : planTier;

  return {
    uid: decoded.uid,
    email: user.email,
    displayName: user.displayName,
    isAnonymous,
    tier: effectiveTier,
    planTier,
    user,
  };
}

export async function verifyOptionalAppCheck(
  req: Request,
  opts: { requiredForAnonymous?: boolean; isAnonymous?: boolean } = {}
): Promise<void> {
  if (isUsingEmulators() || process.env.NODE_ENV !== "production") {
    return;
  }
  const siteKeyConfigured = Boolean(process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY);
  if (!siteKeyConfigured) return;

  const token = req.headers.get("x-firebase-appcheck");
  if (!token) {
    if (opts.requiredForAnonymous && opts.isAnonymous) {
      throw new AuthError(
        "App Check verification is required for guest uploads.",
        403,
        "app_check_required"
      );
    }
    return;
  }

  try {
    await getAdminAppCheck().verifyToken(token);
  } catch {
    throw new AuthError("Invalid App Check token.", 403, "invalid_app_check");
  }
}
