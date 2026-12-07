import { z } from "zod";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk } from "@/lib/server/http";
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

    let returnUrl: string | undefined;
    const text = await req.text();
    if (text.trim()) {
      const parsed = portalSchema.safeParse(JSON.parse(text));
      if (parsed.success) returnUrl = parsed.data.returnUrl;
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
