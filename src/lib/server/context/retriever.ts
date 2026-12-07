import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { embedQueryText } from "@/lib/server/ai/models";
import type { PaperAST } from "@/lib/paper/schema";

export interface RetrievedChunk {
  sectionId: string;
  sectionTitle: string;
  pageStart: number;
  pageEnd: number;
  text: string;
  equationRefs: string[];
  figureRefs: string[];
  score?: number;
}

/**
 * Queries Firestore native vector index (`findNearest`, cosine) pre-filtered by
 * `uid` and `paperId`, falling back gracefully to keyword/section scoring when
 * running against local emulators or when embeddings are unavailable.
 */
export async function retrieveRelevantChunks(params: {
  uid: string;
  paperId: string;
  query: string;
  ast: PaperAST;
  topK?: number;
}): Promise<RetrievedChunk[]> {
  const limit = params.topK ?? 8;
  const query = params.query.trim();
  if (!query) return [];

  // 1. Try Firestore Vector Search (works in production Firestore with vector index)
  try {
    const queryVector = await embedQueryText(query);
    const db = getAdminDb();
    const vectorQuery = db
      .collection("papers")
      .doc(params.paperId)
      .collection("chunks")
      .where("uid", "==", params.uid)
      .findNearest({
        vectorField: "embedding",
        queryVector: FieldValue.vector(queryVector),
        limit,
        distanceMeasure: "COSINE",
        distanceResultField: "_distance",
      });

    const snap = await vectorQuery.get();
    if (!snap.empty) {
      return snap.docs.map((doc) => {
        const d = doc.data();
        const dist = typeof d._distance === "number" ? d._distance : null;
        return {
          sectionId: String(d.sectionId || "sec-0"),
          sectionTitle: String(d.sectionTitle || ""),
          pageStart: Number(d.pageStart || 1),
          pageEnd: Number(d.pageEnd || 1),
          text: String(d.text || ""),
          equationRefs: Array.isArray(d.equationRefs) ? d.equationRefs : [],
          figureRefs: Array.isArray(d.figureRefs) ? d.figureRefs : [],
          score: dist !== null ? Math.max(0, 1 - dist) : undefined,
        };
      });
    }
  } catch {
    // Fall back to section-level lexical scoring (e.g., local Emulator without vector index)
  }

  return lexicalSectionFallback(params.ast, query, limit);
}

export function lexicalSectionFallback(
  ast: PaperAST,
  query: string,
  limit = 6
): RetrievedChunk[] {
  const terms = Array.from(
    new Set(
      query
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3)
    )
  );

  const scored = ast.sections
    .filter((s) => !/^(references|bibliography)$/i.test(s.title))
    .map((sec) => {
      const hay = `${sec.title}\n${sec.markdown}`.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (sec.title.toLowerCase().includes(t)) score += 3;
        if (hay.includes(t)) score += 1;
      }
      return { sec, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ sec, score }) => ({
    sectionId: sec.id,
    sectionTitle: sec.title,
    pageStart: sec.pageStart,
    pageEnd: sec.pageEnd,
    text: `[Section: ${sec.number ? `${sec.number} ` : ""}${sec.title} | ${sec.id} | p.${sec.pageStart}]\n${sec.markdown.slice(0, 2600)}`,
    equationRefs: [],
    figureRefs: [],
    score,
  }));
}

export interface MultiPaperRetrievedChunk extends RetrievedChunk {
  paperId: string;
  paperTitle: string;
}

/**
 * Multi-paper retrieval across a workspace's papers using the Firestore `chunks`
 * collection-group vector index (pre-filtered by `uid`), filtered to `paperIds`,
 * with balanced lexical fallback per paper.
 */
export async function retrieveAcrossPapers(params: {
  uid: string;
  papers: Array<{ id: string; title: string; ast: PaperAST }>;
  query: string;
  topK?: number;
}): Promise<MultiPaperRetrievedChunk[]> {
  const limit = params.topK ?? 12;
  const query = params.query.trim();
  if (!query || params.papers.length === 0) return [];

  const byId = new Map(params.papers.map((p) => [p.id, p]));

  try {
    const queryVector = await embedQueryText(query);
    const db = getAdminDb();
    const snap = await db
      .collectionGroup("chunks")
      .where("uid", "==", params.uid)
      .findNearest({
        vectorField: "embedding",
        queryVector: FieldValue.vector(queryVector),
        limit: Math.min(40, limit * 3),
        distanceMeasure: "COSINE",
        distanceResultField: "_distance",
      })
      .get();

    const hits: MultiPaperRetrievedChunk[] = [];
    for (const doc of snap.docs) {
      const d = doc.data();
      const pid = String(d.paperId || "");
      const target = byId.get(pid);
      if (!target) continue;
      const dist = typeof d._distance === "number" ? d._distance : null;
      hits.push({
        paperId: pid,
        paperTitle: target.title,
        sectionId: String(d.sectionId || "sec-0"),
        sectionTitle: String(d.sectionTitle || ""),
        pageStart: Number(d.pageStart || 1),
        pageEnd: Number(d.pageEnd || 1),
        text: String(d.text || ""),
        equationRefs: Array.isArray(d.equationRefs) ? d.equationRefs : [],
        figureRefs: Array.isArray(d.figureRefs) ? d.figureRefs : [],
        score: dist !== null ? Math.max(0, 1 - dist) : undefined,
      });
      if (hits.length >= limit) break;
    }

    if (hits.length > 0) return hits;
  } catch {
    // Graceful fallback when running locally on Emulator or without embeddings
  }

  // Balanced lexical fallback: top chunks from every paper in the workspace
  const perPaper = Math.max(2, Math.ceil(limit / params.papers.length));
  const combined: MultiPaperRetrievedChunk[] = [];
  for (const p of params.papers) {
    const localHits = lexicalSectionFallback(p.ast, query, perPaper);
    for (const h of localHits) {
      combined.push({
        ...h,
        paperId: p.id,
        paperTitle: p.title,
      });
    }
  }
  return combined.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, limit);
}

