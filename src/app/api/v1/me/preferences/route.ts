import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isCapabilityAllowed } from "@/lib/billing/tiers";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const preferencesPatchSchema = z.object({
  theme: z.enum(["system", "light", "dark"]).optional(),
  readerMode: z.enum(["markdown", "pdf", "split"]).optional(),
  readerFont: z.enum(["serif", "sans"]).optional(),
  defaultCapability: z.enum(["fast", "balanced", "deep"]).optional(),
});

export async function PATCH(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    const body = await parseJsonBody(req, preferencesPatchSchema);

    if (body.defaultCapability && !isCapabilityAllowed(auth.tier, body.defaultCapability)) {
      throw new ApiHttpError(
        403,
        "capability_locked",
        `Your ${auth.tier} plan does not include '${body.defaultCapability}' mode.`
      );
    }

    const nextPreferences = {
      ...auth.user.preferences,
      ...body,
    };

    await getAdminDb().collection("users").doc(auth.uid).set(
      {
        preferences: nextPreferences,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return jsonOk({ preferences: nextPreferences });
  } catch (err) {
    return handleRouteError(err);
  }
}
