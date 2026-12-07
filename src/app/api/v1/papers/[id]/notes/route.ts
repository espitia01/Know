import { z } from "zod";
import { nanoid } from "nanoid";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createNoteSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(20_000),
  anchor: z
    .object({
      quote: z.string().max(2000).optional(),
      sectionId: z.string().max(64).optional(),
      page: z.number().int().min(1).optional(),
    })
    .nullable()
    .optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);

    const snap = await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("notes")
      .orderBy("updatedAt", "desc")
      .get();

    return jsonOk({ notes: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "notes");
    const { id: paperId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);
    const body = await parseJsonBody(req, createNoteSchema);

    const noteId = `note_${nanoid(10)}`;
    const now = Date.now();
    const record = {
      uid: auth.uid,
      title: body.title.trim(),
      content: body.content.trim(),
      anchor: body.anchor ?? null,
      createdAt: now,
      updatedAt: now,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    };

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("notes")
      .doc(noteId)
      .set(record);

    return jsonOk({ id: noteId, ...record }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
