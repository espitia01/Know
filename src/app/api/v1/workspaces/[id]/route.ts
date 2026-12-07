import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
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
  const snap = await getAdminDb().collection("workspaces").doc(workspaceId).get();
  if (!snap.exists || snap.data()?.uid !== uid) {
    throw new ApiHttpError(404, "workspace_not_found", "Workspace not found.");
  }
  return { ...(snap.data() as Record<string, unknown>), id: snap.id };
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
    const paperSnaps = await Promise.all(
      paperIds.map((pid) => db.collection("papers").doc(pid).get())
    );
    const papers = paperSnaps
      .filter((s) => s.exists && s.data()?.uid === auth.uid)
      .map((s) => ({ id: s.id, ...s.data() }));

    return jsonOk({ workspace, papers });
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
    await loadOwnedWorkspace(workspaceId, auth.uid);

    const body = await parseJsonBody(req, patchWorkspaceSchema);
    const db = getAdminDb();
    const updates: Record<string, unknown> = {
      updatedAt: Date.now(),
      serverUpdatedAt: FieldValue.serverTimestamp(),
    };

    if (body.name !== undefined) updates.name = body.name.trim();
    if (body.description !== undefined) updates.description = body.description.trim();
    if (body.paperIds !== undefined) {
      const valid: string[] = [];
      for (const pid of Array.from(new Set(body.paperIds))) {
        const snap = await db.collection("papers").doc(pid).get();
        if (snap.exists && snap.data()?.uid === auth.uid) {
          valid.push(pid);
        }
      }
      updates.paperIds = valid;
    }

    await db.collection("workspaces").doc(workspaceId).update(updates);
    return jsonOk({ id: workspaceId, updated: true });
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
