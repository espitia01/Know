import { after } from "next/server";
import { PDFDocument } from "pdf-lib";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { TIERS } from "@/lib/billing/tiers";
import { getServerEnv } from "@/lib/env";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { ApiHttpError, handleRouteError, hasPdfMagicHeader, jsonOk } from "@/lib/server/http";
import { runPaperIngestion } from "@/lib/server/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function scheduleBackground(task: () => Promise<void>) {
  try {
    after(async () => {
      await task().catch((err) => console.error("[ingest background] failed:", err));
    });
  } catch {
    void task().catch((err) => console.error("[ingest background] failed:", err));
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyRequestAuth(req);
    const { id: paperId } = await context.params;
    const paper = await loadOwnedPaper(paperId, auth.uid);

    if (paper.status === "ready") {
      return jsonOk({ paperId, status: "ready" });
    }
    if (
      paper.status === "queued" ||
      paper.status === "parsing" ||
      paper.status === "indexing"
    ) {
      return jsonOk({ paperId, status: paper.status }, 202);
    }

    const bucket = getAdminStorage().bucket();
    const file = bucket.file(paper.pdfStoragePath);
    const [exists] = await file.exists();
    if (!exists) {
      throw new ApiHttpError(
        400,
        "pdf_missing",
        "PDF file has not finished uploading to storage."
      );
    }

    // Verify actual PDF magic header, size bound, and tier page limit server-side
    const [pdfBytes] = await file.download();
    if (pdfBytes.length === 0 || pdfBytes.length > 50 * 1024 * 1024 || !hasPdfMagicHeader(pdfBytes)) {
      throw new ApiHttpError(400, "invalid_pdf", "Uploaded file is not a valid PDF document.");
    }
    let pageCount = 1;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      pageCount = pdfDoc.getPageCount();
    } catch {
      throw new ApiHttpError(400, "invalid_pdf", "Uploaded file is not a valid PDF document.");
    }

    const maxPages = TIERS[auth.tier].maxPagesPerPaper;
    if (pageCount > maxPages) {
      await file.delete({ ignoreNotFound: true });
      await getAdminDb().collection("papers").doc(paperId).delete();
      throw new ApiHttpError(
        403,
        "page_limit_exceeded",
        auth.isAnonymous
          ? `This PDF has ${pageCount} pages; guest trials are limited to ${maxPages} pages. Sign up free to upload longer papers.`
          : `This PDF has ${pageCount} pages, exceeding the ${maxPages}-page limit on your ${TIERS[auth.tier].name} plan.`,
        { pageCount, maxPages, tier: auth.tier }
      );
    }

    // Atomically transition uploading/failed -> queued to prevent duplicate OCR runs
    const db = getAdminDb();
    const paperRef = db.collection("papers").doc(paperId);
    const claimResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(paperRef);
      if (!snap.exists) {
        throw new ApiHttpError(404, "paper_not_found", "Paper not found.");
      }
      const currentStatus = String(snap.data()?.status || "uploading");
      if (
        currentStatus === "ready" ||
        currentStatus === "queued" ||
        currentStatus === "parsing" ||
        currentStatus === "indexing"
      ) {
        return { claimed: false as const, status: currentStatus };
      }
      tx.update(paperRef, {
        pageCount,
        status: "queued",
        statusMessage: "Queued for academic OCR…",
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { claimed: true as const, status: "queued" };
    });

    if (!claimResult.claimed) {
      return jsonOk(
        { paperId, pageCount, status: claimResult.status },
        claimResult.status === "ready" ? 200 : 202
      );
    }

    // When inline ingestion is enabled (local dev or Cloud Run with --no-cpu-throttling),
    // schedule OCR + glossary + vector indexing via Next.js after() so responses return immediately.
    const env = getServerEnv();
    const shouldRunInline =
      env.KNOW_INLINE_INGEST_FALLBACK === "true" && Boolean(env.DATALAB_API_KEY);

    if (shouldRunInline) {
      scheduleBackground(() =>
        runPaperIngestion({
          paperId,
          uid: auth.uid,
          pdfStoragePath: paper.pdfStoragePath,
          fallbackTitle: paper.title,
        })
      );
    }

    return jsonOk({ paperId, pageCount, status: "queued" }, 202);
  } catch (err) {
    return handleRouteError(err);
  }
}
