import { z } from "zod";
import { nanoid } from "nanoid";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createWorkspaceSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(600).optional(),
  paperIds: z.array(z.string().min(1).max(64)).max(25).default([]),
});

export async function GET(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    const snap = await getAdminDb()
      .collection("workspaces")
      .where("uid", "==", auth.uid)
      .orderBy("updatedAt", "desc")
      .limit(50)
      .get();

    return jsonOk({
      workspaces: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "multi_qa");

    const body = await parseJsonBody(req, createWorkspaceSchema);
    const db = getAdminDb();

    // Batch-verify all referenced papers belong to the authenticated user (no N+1)
    const uniqueIds = Array.from(new Set(body.paperIds));
    const validPaperIds: string[] = [];
    if (uniqueIds.length > 0) {
      const refs = uniqueIds.map((pid) => db.collection("papers").doc(pid));
      const snaps = await db.getAll(...refs);
      for (const snap of snaps) {
        if (snap.exists && snap.data()?.uid === auth.uid) {
          validPaperIds.push(snap.id);
        }
      }
    }

    const workspaceId = `ws_${nanoid(12)}`;
    const now = Date.now();
    const record = {
      uid: auth.uid,
      name: body.name.trim(),
      description: body.description?.trim() || "",
      paperIds: validPaperIds,
      createdAt: now,
      updatedAt: now,
      serverUpdatedAt: FieldValue.serverTimestamp(),
    };

    await db.collection("workspaces").doc(workspaceId).set(record);
    return jsonOk({ id: workspaceId, ...record }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
