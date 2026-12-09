import { z } from "zod";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { enforceUserRateLimit } from "@/lib/server/quota";
import { createCheckoutSession } from "@/lib/server/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkoutSchema = z.object({
  tier: z.enum(["scholar", "researcher"]),
  interval: z.enum(["month", "year"]).default("month"),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    if (auth.isAnonymous) {
      throw new ApiHttpError(
        403,
        "account_required",
        "Create a free account before upgrading to a paid plan."
      );
    }

    await enforceUserRateLimit({
      uid: auth.uid,
      bucket: "billing_checkout",
      maxPerWindow: 10,
      windowMs: 10 * 60 * 1000,
    });

    const body = await parseJsonBody(req, checkoutSchema);
    const result = await createCheckoutSession({
      uid: auth.uid,
      email: auth.email,
      existingCustomerId: auth.user.stripeCustomerId,
      currentTier: auth.planTier,
      currentSubscriptionStatus: auth.user.subscriptionStatus,
      tier: body.tier,
      interval: body.interval,
      successUrl: body.successUrl,
      cancelUrl: body.cancelUrl,
    });

    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
