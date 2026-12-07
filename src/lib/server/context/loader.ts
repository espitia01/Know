import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { paperAstSchema, type PaperAST, type PaperDoc } from "@/lib/paper/schema";
import { ApiHttpError } from "@/lib/server/http";

interface CachedAstEntry {
  ast: PaperAST;
  loadedAt: number;
}

const AST_CACHE_MAX = 64;
const AST_CACHE_TTL_MS = 5 * 60 * 1000;
const astCache = new Map<string, CachedAstEntry>();

export function invalidateAstCache(paperId: string): void {
  astCache.delete(paperId);
}

export async function loadOwnedPaper(
  paperId: string,
  uid: string
): Promise<PaperDoc> {
  const db = getAdminDb();
  const snap = await db.collection("papers").doc(paperId).get();
  if (!snap.exists) {
    throw new ApiHttpError(404, "paper_not_found", "Paper not found.");
  }
  const data = snap.data() as Omit<PaperDoc, "id">;
  if (data.uid !== uid) {
    throw new ApiHttpError(404, "paper_not_found", "Paper not found.");
  }
  return { id: snap.id, ...data };
}

export async function loadPaperAst(paper: PaperDoc): Promise<PaperAST> {
  if (paper.status !== "ready" || !paper.astStoragePath) {
    throw new ApiHttpError(
      409,
      "paper_not_ready",
      "Paper is still processing. Wait until OCR completes."
    );
  }

  const cached = astCache.get(paper.id);
  if (cached && Date.now() - cached.loadedAt < AST_CACHE_TTL_MS) {
    return cached.ast;
  }

  const bucket = getAdminStorage().bucket();
  const [bytes] = await bucket.file(paper.astStoragePath).download();
  const parsed = paperAstSchema.parse(JSON.parse(bytes.toString("utf8")));

  // Merge any lazily enriched figure vision summaries from Firestore subcollection
  const figSnap = await getAdminDb()
    .collection("papers")
    .doc(paper.id)
    .collection("figures")
    .get();

  if (!figSnap.empty) {
    const byId = new Map(figSnap.docs.map((d) => [d.id, d.data()]));
    for (const fig of parsed.figures) {
      const fresh = byId.get(fig.id);
      if (fresh) {
        fig.visionStatus = fresh.visionStatus ?? fig.visionStatus;
        fig.visionSummary = fresh.visionSummary ?? fig.visionSummary;
        fig.variables = fresh.variables ?? fig.variables;
        fig.takeaway = fresh.takeaway ?? fig.takeaway;
      }
    }
  }

  if (astCache.size >= AST_CACHE_MAX) {
    const oldestKey = astCache.keys().next().value;
    if (oldestKey) astCache.delete(oldestKey);
  }
  astCache.set(paper.id, { ast: parsed, loadedAt: Date.now() });
  return parsed;
}
