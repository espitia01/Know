import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { ApiHttpError, handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchNoteSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).max(20_000).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; noteId: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "notes");
    const { id: paperId, noteId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);
    const body = await parseJsonBody(req, patchNoteSchema);

    const ref = getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("notes")
      .doc(noteId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new ApiHttpError(404, "note_not_found", "Note not found.");
    }

    await ref.update({
      ...(body.title !== undefined ? { title: body.title.trim() } : {}),
      ...(body.content !== undefined ? { content: body.content.trim() } : {}),
      updatedAt: Date.now(),
      serverUpdatedAt: FieldValue.serverTimestamp(),
    });

    return jsonOk({ id: noteId, updated: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; noteId: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "notes");
    const { id: paperId, noteId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("notes")
      .doc(noteId)
      .delete();

    return jsonOk({ id: noteId, deleted: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
