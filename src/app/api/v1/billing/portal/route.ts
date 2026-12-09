import { z } from "zod";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk } from "@/lib/server/http";
import { enforceUserRateLimit } from "@/lib/server/quota";
import { createPortalSession } from "@/lib/server/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const portalSchema = z.object({
  returnUrl: z.string().url().optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    if (auth.isAnonymous) {
      throw new ApiHttpError(403, "account_required", "Sign in to manage billing.");
    }

    await enforceUserRateLimit({
      uid: auth.uid,
      bucket: "billing_portal",
      maxPerWindow: 15,
      windowMs: 10 * 60 * 1000,
    });

    let returnUrl: string | undefined;
    const text = await req.text();
    if (text.trim()) {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new ApiHttpError(400, "invalid_json", "Request body must be valid JSON.");
      }
      const parsed = portalSchema.safeParse(raw);
      if (!parsed.success) {
        throw new ApiHttpError(400, "validation_error", "Invalid returnUrl parameter.");
      }
      returnUrl = parsed.data.returnUrl;
    }

    const result = await createPortalSession({
      customerId: auth.user.stripeCustomerId,
      returnUrl,
    });

    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
