import { getServerEnv } from "@/lib/env";
import type { DatalabConvertOutput } from "@/lib/paper/astBuilder";

export interface DatalabConvertOptions {
  filename: string;
  useLlm?: boolean;
  maxPollMs?: number;
}

interface DatalabSubmitResponse {
  success?: boolean;
  error?: string;
  request_id?: string;
  request_check_url?: string;
}

interface DatalabPollResponse {
  status?: string;
  success?: boolean;
  error?: string;
  markdown?: string;
  json?: DatalabConvertOutput["json"];
  images?: Record<string, string>;
  page_count?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Calls Datalab Marker API (`/api/v1/convert`) in fast mode (`use_llm: false`)
 * to extract layout-accurate academic LaTeX Markdown, hierarchical JSON blocks,
 * and cropped figure PNGs.
 */
export async function convertPdfWithDatalab(
  pdfBytes: Buffer,
  opts: DatalabConvertOptions
): Promise<DatalabConvertOutput> {
  const env = getServerEnv();
  const apiKey = env.DATALAB_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("DATALAB_API_KEY is not configured.");
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
  form.append("file", blob, opts.filename || "paper.pdf");
  form.append("output_format", "markdown,json");
  form.append("use_llm", String(Boolean(opts.useLlm)));
  form.append("disable_image_extraction", "false");
  form.append("paginate", "false");

  const submitRes = await fetch(env.DATALAB_API_URL, {
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
    },
    body: form,
  });

  if (!submitRes.ok) {
    const body = await submitRes.text().catch(() => "");
    throw new Error(`Datalab submit failed (${submitRes.status}): ${body.slice(0, 300)}`);
  }

  const submitted = (await submitRes.json()) as DatalabSubmitResponse;
  if (!submitted.request_check_url) {
    throw new Error(submitted.error || "Datalab did not return request_check_url");
  }

  const deadline = Date.now() + (opts.maxPollMs ?? 360_000);
  let delayMs = 1500;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, delayMs));
    delayMs = Math.min(5000, Math.round(delayMs * 1.25));

    const pollRes = await fetch(submitted.request_check_url, {
      headers: { "X-API-Key": apiKey },
    });

    if (!pollRes.ok) {
      continue;
    }

    const payload = (await pollRes.json()) as DatalabPollResponse;
    if (payload.status === "complete") {
      if (payload.success === false) {
        throw new Error(payload.error || "Datalab conversion failed.");
      }
      return {
        markdown: payload.markdown || "",
        json: payload.json ?? null,
        images: payload.images ?? {},
        page_count: payload.page_count,
        metadata: payload.metadata,
      };
    }

    if (payload.status === "error" || payload.status === "failed") {
      throw new Error(payload.error || "Datalab conversion returned failed status.");
    }
  }

  throw new Error("Timed out waiting for Datalab Marker conversion.");
}
