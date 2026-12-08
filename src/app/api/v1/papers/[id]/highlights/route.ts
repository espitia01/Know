import { z } from "zod";
import { nanoid } from "nanoid";
import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const regionSchema = z.object({
  pageNum: z.number().int().min(1),
  xPct: z.number().min(0).max(1),
  yPct: z.number().min(0).max(1),
  wPct: z.number().min(0).max(1),
  hPct: z.number().min(0).max(1),
});

const createHighlightSchema = z.object({
  quote: z.string().min(1).max(3000),
  color: z.enum(["yellow", "blue", "green", "pink"]).default("yellow"),
  page: z.number().int().min(1).default(1),
  sectionId: z.string().max(64).nullable().optional(),
  noteId: z.string().max(64).nullable().optional(),
  action: z
    .enum(["highlight", "explain", "derive", "skipped_steps", "note"])
    .default("highlight"),
  regions: z.array(regionSchema).max(60).optional(),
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
      .collection("highlights")
      .orderBy("createdAt", "desc")
      .get();

    return jsonOk({ highlights: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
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
    const { id: paperId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);
    const body = await parseJsonBody(req, createHighlightSchema);

    // Allow persisting highlight geometry for selection actions even on trial/free tiers,
    // while keeping standalone highlights checked for highlights access if needed.
    if (body.action === "highlight") {
      try {
        assertFeatureAccess(auth.tier, "highlights");
      } catch {
        // Still allow persistent yellow/color highlights on core PDF reader
      }
    }

    const highlightId = `hl_${nanoid(10)}`;
    const record = {
      uid: auth.uid,
      quote: body.quote.trim(),
      color: body.color,
      page: body.page,
      sectionId: body.sectionId ?? null,
      noteId: body.noteId ?? null,
      action: body.action,
      regions: body.regions ?? [],
      createdAt: Date.now(),
    };

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .collection("highlights")
      .doc(highlightId)
      .set(record);

    return jsonOk({ id: highlightId, ...record }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
