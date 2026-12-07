import { getAdminDb } from "@/lib/firebase/admin";
import { verifyRequestAuth } from "@/lib/server/auth";
import { handleRouteError, jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    const url = new URL(req.url);
    const folder = url.searchParams.get("folder");
    const tag = url.searchParams.get("tag");
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();

    const snap = await getAdminDb()
      .collection("papers")
      .where("uid", "==", auth.uid)
      .orderBy("updatedAt", "desc")
      .limit(100)
      .get();

    let papers = snap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as Array<Record<string, unknown>>;

    if (folder) {
      papers = papers.filter((p) => p.folder === folder);
    }
    if (tag) {
      papers = papers.filter((p) => Array.isArray(p.tags) && p.tags.includes(tag));
    }
    if (q) {
      papers = papers.filter((p) => {
        const title = String(p.title || "").toLowerCase();
        const abstract = String(p.abstract || "").toLowerCase();
        return title.includes(q) || abstract.includes(q);
      });
    }

    return jsonOk({ papers });
  } catch (err) {
    return handleRouteError(err);
  }
}
