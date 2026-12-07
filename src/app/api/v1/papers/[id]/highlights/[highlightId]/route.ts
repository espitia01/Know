import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { handleRouteError, jsonOk } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; highlightId: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "highlights");
    const { id: paperId, highlightId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("highlights")
      .doc(highlightId)
      .delete();

    return jsonOk({ id: highlightId, deleted: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
