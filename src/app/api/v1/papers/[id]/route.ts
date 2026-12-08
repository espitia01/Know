import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { isUsingEmulators } from "@/lib/env";
import { verifyRequestAuth } from "@/lib/server/auth";
import { invalidateAstCache, loadOwnedPaper, loadPaperAst } from "@/lib/server/context/loader";
import { handleRouteError, jsonOk, parseJsonBody } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchPaperSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  folder: z.string().max(80).nullable().optional(),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
  readingState: z
    .object({
      mode: z.enum(["markdown", "pdf", "split"]),
      page: z.number().int().min(1),
      scrollRatio: z.number().min(0).max(1),
    })
    .optional(),
});

async function signedReadUrl(storagePath: string | null | undefined): Promise<string | null> {
  if (!storagePath) return null;
  const bucket = getAdminStorage().bucket();
  if (isUsingEmulators()) {
    const encoded = encodeURIComponent(storagePath);
    return `http://127.0.0.1:9199/v0/b/${bucket.name}/o/${encoded}?alt=media`;
  }
  const [url] = await bucket.file(storagePath).getSignedUrl({
    version: "v4",
    action: "read",
    expires: Date.now() + 60 * 60 * 1000,
  });
  return url;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const paper = await loadOwnedPaper(paperId, auth.uid);

    const pdfUrl = await signedReadUrl(paper.pdfStoragePath);
    let ast = null;
    const figureUrls: Record<string, string> = {};

    if (paper.status === "ready" && paper.astStoragePath) {
      ast = await loadPaperAst(paper);
      await Promise.all(
        ast.figures.map(async (fig) => {
          if (fig.storagePath) {
            const url = await signedReadUrl(fig.storagePath);
            if (url) figureUrls[fig.id] = url;
          }
        })
      );
    }

    const db = getAdminDb();
    const paperRef = db.collection("papers").doc(paperId);
    const [analysesSnap, threadsSnap, notesSnap, highlightsSnap, figuresSnap] = await Promise.all([
      paperRef.collection("analyses").get(),
      paperRef.collection("threads").orderBy("updatedAt", "desc").limit(20).get(),
      paperRef.collection("notes").orderBy("updatedAt", "desc").limit(100).get(),
      paperRef.collection("highlights").orderBy("createdAt", "desc").limit(200).get(),
      paperRef.collection("figures").get(),
    ]);

    const analyses: Record<string, unknown> = {};
    for (const d of analysesSnap.docs) {
      analyses[d.id] = d.data();
    }

    const figureAnalyses: Record<string, unknown> = {};
    for (const d of figuresSnap.docs) {
      figureAnalyses[d.id] = { id: d.id, ...d.data() };
    }

    // Hydrate ordered messages for recent threads so selections, Q&A, and figure Q&A persist across reloads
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

    return jsonOk({
      paper,
      pdfUrl,
      ast,
      figureUrls,
      figureAnalyses,
      analyses,
      threads,
      notes: notesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
      highlights: highlightsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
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
    const { id: paperId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);
    const body = await parseJsonBody(req, patchPaperSchema);

    const updates: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (body.title !== undefined) updates.title = body.title;
    if (body.folder !== undefined) updates.folder = body.folder;
    if (body.tags !== undefined) updates.tags = body.tags;
    if (body.readingState !== undefined) updates.readingState = body.readingState;

    await getAdminDb().collection("papers").doc(paperId).update(updates);
    return jsonOk({ id: paperId, updated: true });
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
    const { id: paperId } = await context.params;
    await loadOwnedPaper(paperId, auth.uid);

    const db = getAdminDb();
    const paperRef = db.collection("papers").doc(paperId);
    await db.recursiveDelete(paperRef);

    // Clean up all Firebase Storage objects under this paper's prefix
    try {
      await getAdminStorage()
        .bucket()
        .deleteFiles({ prefix: `users/${auth.uid}/papers/${paperId}/` });
    } catch {
      // Non-fatal if files were already removed
    }

    invalidateAstCache(paperId);
    return jsonOk({ id: paperId, deleted: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
