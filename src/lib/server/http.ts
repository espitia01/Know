import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AuthError } from "@/lib/server/auth";

export class ApiHttpError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    },
    { status }
  );
}

export async function parseJsonBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiHttpError(400, "invalid_json", "Request body must be valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiHttpError(400, "validation_error", "Invalid request parameters.", {
      issues: parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
  }
  return parsed.data;
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof ApiHttpError) {
    return jsonError(err.status, err.code, err.message, err.details);
  }
  if (err instanceof AuthError) {
    return jsonError(err.status, err.code, err.message);
  }
  if (err instanceof ZodError) {
    return jsonError(400, "validation_error", "Invalid request parameters.", {
      issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
  }
  console.error("[api] unhandled error:", err);
  return jsonError(500, "internal_error", "An unexpected error occurred.");
}

export function extractClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 64 && /^[0-9a-fA-F:.]+$/.test(s));
    if (parts.length > 0) {
      return parts[0];
    }
  }
  const realIp = req.headers.get("x-real-ip")?.trim() || "";
  if (realIp && realIp.length <= 64 && /^[0-9a-fA-F:.]+$/.test(realIp)) {
    return realIp;
  }
  return "unknown";
}

/**
 * Validates that a client-supplied redirect URL matches the allowed app origin
 * (strict scheme + host + port) to prevent open redirects.
 */
export function isSameOriginRedirectUrl(
  rawUrl: string,
  appUrlRaw: string,
  allowLocalDev = process.env.NODE_ENV !== "production"
): boolean {
  try {
    const target = new URL(rawUrl);
    if (target.protocol !== "http:" && target.protocol !== "https:") return false;
    if (target.username || target.password) return false;
    const appUrl = new URL(appUrlRaw);
    if (target.origin === appUrl.origin) return true;
    if (
      allowLocalDev &&
      (target.origin === "http://localhost:3000" || target.origin === "http://127.0.0.1:3000")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/;

/**
 * Validates that a route document ID parameter is a clean Firestore document ID
 * with no path traversal segments or control characters.
 */
export function assertSafeDocId(rawId: string, fieldName = "id"): string {
  const id = (rawId || "").trim();
  if (!SAFE_DOC_ID_RE.test(id)) {
    throw new ApiHttpError(400, "invalid_id", `Invalid ${fieldName} format.`);
  }
  return id;
}

/**
 * Verifies the uploaded binary starts with a standard PDF header (`%PDF-`)
 * within the first 1024 bytes (per PDF 1.7 spec).
 */
export function hasPdfMagicHeader(buf: Buffer): boolean {
  if (!buf || buf.length < 5) return false;
  const head = buf.subarray(0, Math.min(buf.length, 1024)).toString("latin1");
  return head.includes("%PDF-");
}


