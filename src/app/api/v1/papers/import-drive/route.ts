import { after } from "next/server";
import { z } from "zod";
import { nanoid } from "nanoid";
import { PDFDocument } from "pdf-lib";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { TIERS } from "@/lib/billing/tiers";
import { getServerEnv } from "@/lib/env";
import { verifyRequestAuth } from "@/lib/server/auth";
import { ApiHttpError, handleRouteError, hasPdfMagicHeader, jsonOk, parseJsonBody } from "@/lib/server/http";
import { assertFeatureAccess, assertPaperCap, enforceUserRateLimit } from "@/lib/server/quota";
import { runPaperIngestion } from "@/lib/server/ingest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function scheduleBackground(task: () => Promise<void>) {
  try {
    after(async () => {
      await task().catch((err) => console.error("[drive ingest background] failed:", err));
    });
  } catch {
    void task().catch((err) => console.error("[drive ingest background] failed:", err));
  }
}

const MAX_DRIVE_PDF_BYTES = 50 * 1024 * 1024;

async function readBoundedBuffer(res: Response, maxBytes: number): Promise<Buffer> {
  const contentLen = Number(res.headers.get("content-length") || 0);
  if (contentLen > maxBytes) {
    throw new ApiHttpError(
      400,
      "invalid_file_size",
      "Google Drive PDF must be 50 MB or smaller."
    );
  }
  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > maxBytes) {
      throw new ApiHttpError(
        400,
        "invalid_file_size",
        "Google Drive PDF must be between 1 byte and 50 MB."
      );
    }
    return Buffer.from(ab);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ApiHttpError(
          400,
          "invalid_file_size",
          "Google Drive PDF must be 50 MB or smaller."
        );
      }
      chunks.push(value);
    }
  }
  if (total === 0) {
    throw new ApiHttpError(
      400,
      "invalid_file_size",
      "Google Drive file is empty."
    );
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)), total);
}

const driveImportSchema = z.object({
  fileId: z.string().min(4).max(200).regex(/^[a-zA-Z0-9_-]+$/),
  accessToken: z.string().min(10).max(4096),
  filename: z.string().min(1).max(240).optional(),
  mimeType: z.string().max(120).optional(),
  folder: z.string().max(80).nullable().optional(),
});

/**
 * Streams a PDF or Google Doc (exported as PDF) selected from Google Workspace
 * Drive directly into Firebase Storage with strict 50 MB stream bounds,
 * enforces tier paper/page caps, and queues OCR.
 */
export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    assertFeatureAccess(auth.tier, "google_drive");
    await assertPaperCap(auth.uid, auth.tier);
    await enforceUserRateLimit({
      uid: auth.uid,
      bucket: "import_drive",
      maxPerWindow: 20,
      windowMs: 60 * 60 * 1000,
    });

    const body = await parseJsonBody(req, driveImportSchema);
    const isGoogleDoc = body.mimeType === "application/vnd.google-apps.document";
    const driveUrl = isGoogleDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(body.fileId)}/export?mimeType=application/pdf`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(body.fileId)}?alt=media&supportsAllDrives=true`;

    const driveRes = await fetch(driveUrl, {
      headers: {
        Authorization: `Bearer ${body.accessToken}`,
      },
    });

    if (!driveRes.ok) {
      throw new ApiHttpError(
        driveRes.status === 401 || driveRes.status === 403 ? 401 : 502,
        "drive_download_failed",
        "Could not download the selected file from Google Workspace."
      );
    }

    const pdfBytes = await readBoundedBuffer(driveRes, MAX_DRIVE_PDF_BYTES);
    if (!hasPdfMagicHeader(pdfBytes)) {
      throw new ApiHttpError(400, "invalid_pdf", "Selected Google Drive file is not a valid PDF.");
    }
    let pageCount = 1;
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      pageCount = pdfDoc.getPageCount();
    } catch {
      throw new ApiHttpError(400, "invalid_pdf", "Selected Google Drive file is not a valid PDF.");
    }

    const maxPages = TIERS[auth.tier].maxPagesPerPaper;
    if (pageCount > maxPages) {
      throw new ApiHttpError(
        403,
        "page_limit_exceeded",
        `This PDF has ${pageCount} pages, exceeding your ${TIERS[auth.tier].name} limit of ${maxPages} pages.`,
        { pageCount, maxPages }
      );
    }

    const paperId = `pap_${nanoid(12)}`;
    const pdfStoragePath = `users/${auth.uid}/papers/${paperId}/source.pdf`;
    const cleanTitle =
      (body.filename || "Google Drive Paper").replace(/\.pdf$/i, "").trim() || "Untitled Paper";

    await getAdminStorage().bucket().file(pdfStoragePath).save(pdfBytes, {
      contentType: "application/pdf",
      resumable: false,
    });

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .set({
        uid: auth.uid,
        isTrial: false,
        expiresAt: null,
        title: cleanTitle,
        authors: [],
        venue: null,
        year: null,
        doi: null,
        abstract: null,
        bibtex: "",
        pageCount,
        tokenCount: 0,
        status: "queued",
        statusMessage: "Imported from Google Drive — queued for OCR…",
        error: null,
        pdfStoragePath,
        astStoragePath: null,
        markdownStoragePath: null,
        tags: ["google-drive"],
        folder: body.folder ?? null,
        readingState: {
          mode: auth.user.preferences.readerMode || "markdown",
          page: 1,
          scrollRatio: 0,
        },
        stats: {
          sectionCount: 0,
          figureCount: 0,
          equationCount: 0,
          tableCount: 0,
        },
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

    const env = getServerEnv();
    if (env.KNOW_INLINE_INGEST_FALLBACK === "true" && Boolean(env.DATALAB_API_KEY)) {
      scheduleBackground(() =>
        runPaperIngestion({
          paperId,
          uid: auth.uid,
          pdfStoragePath,
          fallbackTitle: cleanTitle,
        })
      );
    }

    return jsonOk({ paperId, pageCount, status: "queued" }, 201);
  } catch (err) {
    return handleRouteError(err);
  }
}
