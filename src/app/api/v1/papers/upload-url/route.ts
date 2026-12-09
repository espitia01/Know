import { z } from "zod";
import { nanoid } from "nanoid";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { isUsingEmulators } from "@/lib/env";
import { TIERS } from "@/lib/billing/tiers";
import { verifyOptionalAppCheck, verifyRequestAuth } from "@/lib/server/auth";
import {
  ApiHttpError,
  extractClientIp,
  handleRouteError,
  jsonOk,
  parseJsonBody,
} from "@/lib/server/http";
import {
  assertPaperCap,
  checkAnonymousIpRateLimit,
  enforceUserRateLimit,
} from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uploadUrlSchema = z.object({
  filename: z.string().min(1).max(240),
  sizeBytes: z.number().int().positive().max(50 * 1024 * 1024),
  pageCount: z.number().int().min(1).max(1000).optional(),
  folder: z.string().max(80).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const auth = await verifyRequestAuth(req);
    await verifyOptionalAppCheck(req, {
      requiredForAnonymous: true,
      isAnonymous: auth.isAnonymous,
    });

    const body = await parseJsonBody(req, uploadUrlSchema);
    const limits = TIERS[auth.tier];

    if (body.pageCount && body.pageCount > limits.maxPagesPerPaper) {
      throw new ApiHttpError(
        403,
        "page_limit_exceeded",
        auth.isAnonymous
          ? `Guest trial papers are capped at ${limits.maxPagesPerPaper} pages. Sign up free for up to 60 pages.`
          : `Your ${limits.name} plan supports papers up to ${limits.maxPagesPerPaper} pages.`,
        { maxPages: limits.maxPagesPerPaper, pageCount: body.pageCount, tier: auth.tier }
      );
    }

    await assertPaperCap(auth.uid, auth.tier);

    if (auth.isAnonymous) {
      await checkAnonymousIpRateLimit(extractClientIp(req), 3);
    } else {
      await enforceUserRateLimit({
        uid: auth.uid,
        bucket: "upload_url",
        maxPerWindow: 20,
        windowMs: 60 * 60 * 1000,
      });
    }

    const paperId = `pap_${nanoid(12)}`;
    const pdfStoragePath = `users/${auth.uid}/papers/${paperId}/source.pdf`;
    const cleanTitle = body.filename.replace(/\.pdf$/i, "").trim() || "Untitled Paper";
    const expiresAt = auth.isAnonymous ? Date.now() + 24 * 60 * 60 * 1000 : null;

    await getAdminDb()
      .collection("papers")
      .doc(paperId)
      .set({
        uid: auth.uid,
        isTrial: auth.isAnonymous,
        expiresAt,
        title: cleanTitle,
        authors: [],
        venue: null,
        year: null,
        doi: null,
        abstract: null,
        bibtex: "",
        pageCount: body.pageCount ?? 1,
        tokenCount: 0,
        status: "uploading",
        statusMessage: "Uploading PDF…",
        error: null,
        pdfStoragePath,
        astStoragePath: null,
        markdownStoragePath: null,
        tags: [],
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

    let signedUploadUrl: string | null = null;
    if (!isUsingEmulators()) {
      const [url] = await getAdminStorage()
        .bucket()
        .file(pdfStoragePath)
        .getSignedUrl({
          version: "v4",
          action: "write",
          expires: Date.now() + 15 * 60 * 1000,
          contentType: "application/pdf",
        });
      signedUploadUrl = url;
    }

    return jsonOk(
      {
        paperId,
        pdfStoragePath,
        signedUploadUrl,
        maxPages: limits.maxPagesPerPaper,
        isTrial: auth.isAnonymous,
      },
      201
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
