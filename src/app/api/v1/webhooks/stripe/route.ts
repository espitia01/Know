import { getServerEnv } from "@/lib/env";
import { ApiHttpError, handleRouteError, jsonOk } from "@/lib/server/http";
import { getStripeClient, processStripeWebhookEvent } from "@/lib/server/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getServerEnv();
    const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      throw new ApiHttpError(
        503,
        "webhook_unconfigured",
        "Stripe webhook secret is not configured."
      );
    }

    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      throw new ApiHttpError(400, "missing_signature", "Missing stripe-signature header.");
    }

    const rawBody = await req.text();
    const stripe = getStripeClient();

    let event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch {
      throw new ApiHttpError(400, "invalid_signature", "Stripe webhook signature verification failed.");
    }

    const result = await processStripeWebhookEvent(event);
    return jsonOk({ received: true, ...result });
  } catch (err) {
    return handleRouteError(err);
  }
}
