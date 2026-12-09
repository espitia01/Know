import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, assertSafeDocId, handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchWorkspaceSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(600).optional(),
  paperIds: z.array(z.string().min(1).max(64)).max(25).optional(),
});

async function loadOwnedWorkspace(
  workspaceId: string,
  uid: string
): Promise<Record<string, unknown> & { id: string }> {
  assertSafeDocId(workspaceId, "workspaceId");
  const snap = await getAdminDb().collection("workspaces").doc(workspaceId).get();
  if (!snap.exists || snap.data()?.uid !== uid) {
    throw new ApiHttpError(404, "workspace_not_found", "Workspace not found.");
  }
  return { ...(snap.data() as Record<string, unknown>), id: snap.id };
}

async function fetchOwnedPapersByIds(paperIds: string[], uid: string) {
  if (paperIds.length === 0) return [];
  const db = getAdminDb();
  const refs = paperIds.map((pid) => db.collection("papers").doc(pid));
  const snaps = await db.getAll(...refs);
  return snaps
    .filter((s) => s.exists && s.data()?.uid === uid)
    .map((s) => ({ id: s.id, ...s.data() }));
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: workspaceId } = await context.params;
    const workspace = await loadOwnedWorkspace(workspaceId, auth.uid);

    const db = getAdminDb();
    const paperIds = Array.isArray(workspace.paperIds) ? (workspace.paperIds as string[]) : [];

    const [papers, threadsSnap] = await Promise.all([
      fetchOwnedPapersByIds(paperIds, auth.uid),
      db
        .collection("workspaces")
        .doc(workspaceId)
        .collection("threads")
        .orderBy("updatedAt", "desc")
        .limit(15)
        .get(),
    ]);

    const threads = await Promise.all(
      threadsSnap.docs.map(async (d) => {
        const msgSnap = await d.ref
          .collection("messages")
          .orderBy("createdAt", "asc")
          .limit(30)
          .get();
        return {
          id: d.id,
          ...d.data(),
          messages: msgSnap.docs.map((m) => ({ id: m.id, ...m.data() })),
        };
      })
    );

    return jsonOk({ workspace, papers, threads });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "multi_qa");
    const { id: workspaceId } = await context.params;
    const existing = await loadOwnedWorkspace(workspaceId, auth.uid);

    const body = await parseJsonBody(req, patchWorkspaceSchema);
    const db = getAdminDb();
    const updates: Record<string, unknown> = {
      updatedAt: Date.now(),
      serverUpdatedAt: FieldValue.serverTimestamp(),
    };

    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.description !== undefined) updates.description = body.description.trim();

    let nextPaperIds = Array.isArray(existing.paperIds) ? (existing.paperIds as string[]) : [];
    if (body.paperIds !== undefined) {
      const uniqueIds = Array.from(new Set(body.paperIds));
      const ownedPapers = await fetchOwnedPapersByIds(uniqueIds, auth.uid);
      nextPaperIds = ownedPapers.map((p) => p.id);
      updates.paperIds = nextPaperIds;
    }

    await db.collection("workspaces").doc(workspaceId).update(updates);
    const papers = await fetchOwnedPapersByIds(nextPaperIds, auth.uid);

    return jsonOk({
      id: workspaceId,
      updated: true,
      workspace: {
        ...existing,
        ...updates,
        paperIds: nextPaperIds,
      },
      papers,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: workspaceId } = await context.params;
    await loadOwnedWorkspace(workspaceId, auth.uid);

    const db = getAdminDb();
    await db.recursiveDelete(db.collection("workspaces").doc(workspaceId));
    return jsonOk({ id: workspaceId, deleted: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
