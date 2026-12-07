import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { ApiHttpError, handleRouteError, jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; threadId: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId, threadId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);

    const threadRef = getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("threads")
      .doc(threadId);
    const threadSnap = await threadRef.get();
    if (!threadSnap.exists) {
      throw new ApiHttpError(404, "thread_not_found", "Thread not found.");
    }

    const msgSnap = await threadRef
      .collection("messages")
      .orderBy("createdAt", "asc")
      .limit(100)
      .get();

    return jsonOk({
      thread: { id: threadSnap.id, ...threadSnap.data() },
      messages: msgSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; threadId: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId, threadId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);

    const db = getAdminDb();
    await db.recursiveDelete(
      db.collection("papers").doc(paperId).collection("threads").doc(threadId)
    );
    return jsonOk({ id: threadId, deleted: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
