import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { paperAstSchema, type PaperAST, type PaperDoc } from "@/lib/paper/schema";
import { ApiHttpError, assertSafeDocId } from "@/lib/server/http";

interface CachedAstEntry {
  ast: PaperAST;
  loadedAt: number;
  byteSize: number;
}

const AST_CACHE_MAX = 64;
const AST_CACHE_MAX_BYTES = 48 * 1024 * 1024; // 48 MB heap cap for multi-tenant scalability
const AST_CACHE_TTL_MS = 5 * 60 * 1000;
const astCache = new Map<string, CachedAstEntry>();
let astCacheBytes = 0;

function evictEntry(key: string): void {
  const existing = astCache.get(key);
  if (existing) {
    astCacheBytes = Math.max(0, astCacheBytes - existing.byteSize);
    astCache.delete(key);
  }
}

export function invalidateAstCache(paperId: string): void {
  evictEntry(paperId);
}

export function getAstCacheStats(): { entries: number; bytes: number } {
  return { entries: astCache.size, bytes: astCacheBytes };
}

export async function loadOwnedPaper(
  paperId: string,
  uid: string
): Promise<PaperDoc> {
  assertSafeDocId(paperId, "paperId");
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
  if (cached) {
    if (Date.now() - cached.loadedAt < AST_CACHE_TTL_MS) {
      // Refresh LRU recency on hit
      astCache.delete(paper.id);
      astCache.set(paper.id, cached);
      return cached.ast;
    }
    evictEntry(paper.id);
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

  const entrySize = bytes.byteLength;
  if (entrySize <= AST_CACHE_MAX_BYTES / 2) {
    while (
      astCache.size >= AST_CACHE_MAX ||
      (astCache.size > 0 && astCacheBytes + entrySize > AST_CACHE_MAX_BYTES)
    ) {
      const oldestKey = astCache.keys().next().value;
      if (!oldestKey) break;
      evictEntry(oldestKey);
    }
    astCache.set(paper.id, { ast: parsed, loadedAt: Date.now(), byteSize: entrySize });
    astCacheBytes += entrySize;
  }

  return parsed;
}
