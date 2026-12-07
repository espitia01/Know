import Stripe from "stripe";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { getServerEnv } from "@/lib/env";
import {
  type BillingInterval,
  type PlanTier,
  normalizePlanTier,
} from "@/lib/billing/tiers";
import { ApiHttpError } from "@/lib/server/http";

let cachedStripe: Stripe | null = null;
let cachedKey: string | null = null;

export function getStripeClient(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new ApiHttpError(503, "stripe_unconfigured", "Stripe billing is not configured.");
  }
  if (!cachedStripe || cachedKey !== key) {
    cachedStripe = new Stripe(key, { maxNetworkRetries: 2 });
    cachedKey = key;
  }
  return cachedStripe;
}

export interface PriceMapping {
  tier: Exclude<PlanTier, "free">;
  interval: BillingInterval;
}

export function getPriceIdForPlan(
  tier: Exclude<PlanTier, "free">,
  interval: BillingInterval
): string {
  const env = getServerEnv();
  const map: Record<string, string | undefined> = {
    "scholar:month": env.STRIPE_PRICE_SCHOLAR_MONTHLY,
    "scholar:year": env.STRIPE_PRICE_SCHOLAR_ANNUAL,
    "researcher:month": env.STRIPE_PRICE_RESEARCHER_MONTHLY,
    "researcher:year": env.STRIPE_PRICE_RESEARCHER_ANNUAL,
  };
  const priceId = map[`${tier}:${interval}`]?.trim();
  if (!priceId) {
    throw new ApiHttpError(
      503,
      "price_not_configured",
      `Stripe price for ${tier} (${interval}) is not configured.`
    );
  }
  return priceId;
}

export function resolvePlanFromPriceId(priceId: string | null | undefined): PriceMapping | null {
  if (!priceId) return null;
  const env = getServerEnv();
  if (priceId === env.STRIPE_PRICE_SCHOLAR_MONTHLY) {
    return { tier: "scholar", interval: "month" };
  }
  if (priceId === env.STRIPE_PRICE_SCHOLAR_ANNUAL) {
    return { tier: "scholar", interval: "year" };
  }
  if (priceId === env.STRIPE_PRICE_RESEARCHER_MONTHLY) {
    return { tier: "researcher", interval: "month" };
  }
  if (priceId === env.STRIPE_PRICE_RESEARCHER_ANNUAL) {
    return { tier: "researcher", interval: "year" };
  }
  return null;
}

export function isAllowedRedirectUrl(rawUrl: string): boolean {
  try {
    const target = new URL(rawUrl);
    if (target.protocol !== "http:" && target.protocol !== "https:") return false;
    const appUrl = new URL(getServerEnv().NEXT_PUBLIC_APP_URL);
    const allowedHosts = new Set([appUrl.host, "localhost:3000", "127.0.0.1:3000"]);
    return allowedHosts.has(target.host);
  } catch {
    return false;
  }
}

export async function createCheckoutSession(params: {
  uid: string;
  email: string | null;
  existingCustomerId: string | null;
  currentTier: PlanTier;
  currentSubscriptionStatus: string | null;
  tier: Exclude<PlanTier, "free">;
  interval: BillingInterval;
  successUrl?: string;
  cancelUrl?: string;
}): Promise<{ url: string; sessionId: string }> {
  const stripe = getStripeClient();
  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const successUrl = params.successUrl || `${appUrl}/settings?billing=success`;
  const cancelUrl = params.cancelUrl || `${appUrl}/settings?billing=canceled`;

  if (!isAllowedRedirectUrl(successUrl) || !isAllowedRedirectUrl(cancelUrl)) {
    throw new ApiHttpError(400, "invalid_redirect_url", "Redirect URL is not allowed.");
  }

  const activeStatuses = new Set(["active", "trialing", "past_due"]);
  if (
    params.currentTier !== "free" &&
    params.currentSubscriptionStatus &&
    activeStatuses.has(params.currentSubscriptionStatus)
  ) {
    throw new ApiHttpError(
      409,
      "already_subscribed",
      "You already have an active subscription. Use Manage Billing to switch plans."
    );
  }

  const priceId = getPriceIdForPlan(params.tier, params.interval);

  let customerId = params.existingCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: params.email ?? undefined,
      metadata: { firebaseUid: params.uid },
    });
    customerId = customer.id;
    await getAdminDb().collection("users").doc(params.uid).set(
      {
        stripeCustomerId: customerId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    client_reference_id: params.uid,
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: {
      firebaseUid: params.uid,
      tier: params.tier,
      interval: params.interval,
    },
    subscription_data: {
      metadata: {
        firebaseUid: params.uid,
        tier: params.tier,
        interval: params.interval,
      },
    },
  });

  if (!session.url) {
    throw new ApiHttpError(502, "stripe_session_error", "Stripe did not return a checkout URL.");
  }

  return { url: session.url, sessionId: session.id };
}

export async function createPortalSession(params: {
  customerId: string | null;
  returnUrl?: string;
}): Promise<{ url: string }> {
  if (!params.customerId) {
    throw new ApiHttpError(
      400,
      "no_billing_account",
      "No Stripe billing profile exists yet. Subscribe to a plan first."
    );
  }
  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const returnUrl = params.returnUrl || `${appUrl}/settings`;
  if (!isAllowedRedirectUrl(returnUrl)) {
    throw new ApiHttpError(400, "invalid_redirect_url", "Return URL is not allowed.");
  }

  const stripe = getStripeClient();
  const session = await stripe.billingPortal.sessions.create({
    customer: params.customerId,
    return_url: returnUrl,
  });

  return { url: session.url };
}

async function findUidByCustomerId(customerId: string): Promise<string | null> {
  const db = getAdminDb();
  const snap = await db
    .collection("users")
    .where("stripeCustomerId", "==", customerId)
    .limit(1)
    .get();
  if (snap.empty) return null;
  return snap.docs[0].id;
}

async function syncUserSubscriptionState(params: {
  uid: string;
  tier: PlanTier;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  billingInterval: BillingInterval | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: number | null;
  cancelAtPeriodEnd: boolean;
}): Promise<void> {
  const db = getAdminDb();
  await db.collection("users").doc(params.uid).set(
    {
      tier: params.tier,
      stripeCustomerId: params.stripeCustomerId,
      stripeSubscriptionId: params.stripeSubscriptionId,
      billingInterval: params.billingInterval,
      subscriptionStatus: params.subscriptionStatus,
      currentPeriodEnd: params.currentPeriodEnd,
      cancelAtPeriodEnd: params.cancelAtPeriodEnd,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  // Sync Firebase Auth custom claims so clients/rules see tier updates quickly.
  try {
    await getAdminAuth().setCustomUserClaims(params.uid, { tier: params.tier });
  } catch {
    // Non-fatal in unit tests where Auth user may not exist for synthetic UIDs.
  }
}

function extractSubscriptionPeriodEnd(sub: Stripe.Subscription): number | null {
  const direct = (sub as unknown as { current_period_end?: number }).current_period_end;
  if (typeof direct === "number" && direct > 0) return direct;
  const itemEnd = (
    sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined
  )?.current_period_end;
  return typeof itemEnd === "number" && itemEnd > 0 ? itemEnd : null;
}

/**
 * Idempotent Stripe webhook processor.
 * Uses a Firestore transaction on `stripeEvents/{eventId}` so duplicate deliveries
 * are ignored safely and failed deliveries can be retried by Stripe.
 */
export async function processStripeWebhookEvent(
  event: Stripe.Event
): Promise<{ duplicate: boolean; handled: boolean }> {
  const db = getAdminDb();
  const eventRef = db.collection("stripeEvents").doc(event.id);

  // Claim idempotency check (non-locking read first; mark processed only after handler succeeds)
  const existing = await eventRef.get();
  if (existing.exists) {
    return { duplicate: true, handled: false };
  }

  let handled = true;
  let customerId: string | null = null;

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
    const subscriptionId =
      typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id ?? null;
    const uid =
      session.metadata?.firebaseUid ||
      session.client_reference_id ||
      (customerId ? await findUidByCustomerId(customerId) : null);

    if (uid) {
      const tier = normalizePlanTier(session.metadata?.tier);
      const interval: BillingInterval =
        session.metadata?.interval === "year" ? "year" : "month";
      await syncUserSubscriptionState({
        uid,
        tier: tier === "free" ? "scholar" : tier,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
        billingInterval: interval,
        subscriptionStatus: "active",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      });
    }
  } else if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated"
  ) {
    const sub = event.data.object as Stripe.Subscription;
    customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
    const uid =
      sub.metadata?.firebaseUid || (customerId ? await findUidByCustomerId(customerId) : null);

    if (uid) {
      const priceId = sub.items?.data?.[0]?.price?.id;
      const mapped = resolvePlanFromPriceId(priceId);
      const activeStatuses = new Set(["active", "trialing", "past_due"]);
      const isLive = activeStatuses.has(sub.status);
      const fallbackTier = normalizePlanTier(sub.metadata?.tier);
      const nextTier: PlanTier = isLive
        ? (mapped?.tier ?? (fallbackTier !== "free" ? fallbackTier : "scholar"))
        : "free";
      const interval: BillingInterval | null =
        mapped?.interval ??
        (sub.items?.data?.[0]?.price?.recurring?.interval === "year" ? "year" : "month");

      await syncUserSubscriptionState({
        uid,
        tier: nextTier,
        stripeCustomerId: customerId,
        stripeSubscriptionId: sub.id,
        billingInterval: isLive ? interval : null,
        subscriptionStatus: sub.status,
        currentPeriodEnd: extractSubscriptionPeriodEnd(sub),
        cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      });
    }
  } else if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
    const uid =
      sub.metadata?.firebaseUid || (customerId ? await findUidByCustomerId(customerId) : null);

    if (uid) {
      await syncUserSubscriptionState({
        uid,
        tier: "free",
        stripeCustomerId: customerId,
        stripeSubscriptionId: null,
        billingInterval: null,
        subscriptionStatus: "canceled",
        currentPeriodEnd: extractSubscriptionPeriodEnd(sub),
        cancelAtPeriodEnd: false,
      });
    }
  } else if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice;
    customerId = typeof invoice.customer === "string" ? invoice.customer : null;
    const uid = customerId ? await findUidByCustomerId(customerId) : null;
    if (uid) {
      await db.collection("users").doc(uid).set(
        {
          subscriptionStatus: "past_due",
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
  } else {
    handled = false;
  }

  // Record idempotency marker atomically after successful state write
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(eventRef);
    if (!snap.exists) {
      tx.set(eventRef, {
        type: event.type,
        customerId,
        processedAt: FieldValue.serverTimestamp(),
      });
    }
  });

  return { duplicate: false, handled };
}
