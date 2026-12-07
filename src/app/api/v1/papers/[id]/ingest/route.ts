import { after } from "next/server";
import { PDFDocument } from "pdf-lib";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { TIERS } from "@/lib/billing/tiers";
import { getServerEnv } from "@/lib/env";
import { verifyRequestAuth } from "@/lib/server/auth";
import { loadOwnedPaper } from "@/lib/server/context/loader";
import { ApiHttpError, handleRouteError, jsonOk } from "@/lib/server/http";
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

    // Verify actual PDF structure and enforce tier page limit server-side
    const [pdfBytes] = await file.download();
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

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .update({
        pageCount,
        status: "queued",
        statusMessage: "Queued for academic OCR…",
        updatedAt: FieldValue.serverTimestamp(),
      });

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
