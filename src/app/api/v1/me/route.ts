import { getAdminDb } from "@/lib/firebase/admin";
import { TIERS } from "@/lib/billing/tiers";
import { verifyRequestAuth } from "@/lib/server/auth";
import { handleRouteError, jsonOk } from "@/lib/server/http";
import { getDailyUsage } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    const [usage, paperCountSnap] = await Promise.all([
      getDailyUsage(auth.uid),
      getAdminDb().collection("papers").where("uid", "==", auth.uid).count().get(),
    ]);

    return jsonOk({
      user: {
        uid: auth.uid,
        email: auth.email,
        displayName: auth.displayName,
        isAnonymous: auth.isAnonymous,
        tier: auth.tier,
        planTier: auth.planTier,
        billingInterval: auth.user.billingInterval,
        subscriptionStatus: auth.user.subscriptionStatus,
        currentPeriodEnd: auth.user.currentPeriodEnd,
        cancelAtPeriodEnd: auth.user.cancelAtPeriodEnd,
        hasBillingAccount: Boolean(auth.user.stripeCustomerId),
        preferences: auth.user.preferences,
      },
      limits: TIERS[auth.tier],
      usage: {
        ...usage,
        paperCount: paperCountSnap.data().count,
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
