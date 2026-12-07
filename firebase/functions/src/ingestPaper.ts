import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { getApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { generateText, Output } from "ai";
import { z } from "zod";

const datalabApiKey = defineSecret("DATALAB_API_KEY");
const openrouterApiKey = defineSecret("OPENROUTER_API_KEY");

const FIRESTORE_DATABASE_ID = process.env.FIREBASE_DATABASE_ID || "know";
const DATALAB_URL = process.env.DATALAB_API_URL || "https://www.datalab.to/api/v1/convert";
const OPENROUTER_BASE_URL = process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1";
const MODEL_FAST = process.env.MODEL_FAST || "qwen/qwen3.8-flash";
const MODEL_EMBEDDING = process.env.MODEL_EMBEDDING || "openai/text-embedding-3-small";
const EMBEDDING_DIMS = 1024;

const enrichmentSchema = z.object({
  title: z.string(),
  authors: z.array(z.object({ name: z.string(), affiliation: z.string().optional() })).default([]),
  venue: z.string().optional(),
  year: z.number().int().optional(),
  doi: z.string().optional(),
  abstract: z.string().optional(),
  glossary: z
    .array(z.object({ symbol: z.string(), meaning: z.string() }))
    .max(25)
    .default([]),
});

interface DatalabPollPayload {
  status?: string;
  success?: boolean;
  error?: string;
  markdown?: string;
  json?: unknown;
  images?: Record<string, string>;
  page_count?: number;
}

async function runDatalabConvert(
  pdfBytes: Buffer,
  filename: string,
  apiKey: string
): Promise<DatalabPollPayload> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" }), filename);
  form.append("output_format", "markdown,json");
  form.append("use_llm", "false");
  form.append("disable_image_extraction", "false");

  const submitRes = await fetch(DATALAB_URL, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
    body: form,
  });
  if (!submitRes.ok) {
    throw new Error(`Datalab submit failed (${submitRes.status})`);
  }
  const submitted = (await submitRes.json()) as {
    request_check_url?: string;
    error?: string;
  };
  if (!submitted.request_check_url) {
    throw new Error(submitted.error || "Missing request_check_url from Datalab");
  }

  const deadline = Date.now() + 420_000;
  let delayMs = 2000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, delayMs));
    delayMs = Math.min(5000, Math.round(delayMs * 1.2));

    const pollRes = await fetch(submitted.request_check_url, {
      headers: { "X-API-Key": apiKey },
    });
    if (!pollRes.ok) continue;
    const payload = (await pollRes.json()) as DatalabPollPayload;
    if (payload.status === "complete") {
      if (payload.success === false) {
        throw new Error(payload.error || "Datalab conversion failed");
      }
      return payload;
    }
    if (payload.status === "error" || payload.status === "failed") {
      throw new Error(payload.error || "Datalab conversion errored");
    }
  }
  throw new Error("Timed out waiting for Datalab Marker OCR");
}

async function embedWithOpenRouter(texts: string[], apiKey: string): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 20) {
    const res = await fetch(`${OPENROUTER_BASE_URL.replace(/\/$/, "")}/embeddings`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "Know Academic Paper Reader",
      },
      body: JSON.stringify({
        model: MODEL_EMBEDDING,
        input: texts.slice(i, i + 20),
        dimensions: EMBEDDING_DIMS,
      }),
    });
    if (!res.ok) {
      throw new Error(`OpenRouter embeddings failed (${res.status})`);
    }
    const payload = (await res.json()) as {
      data?: Array<{ index: number; embedding: number[] }>;
    };
    const sorted = (payload.data || []).sort((a, b) => a.index - b.index);
    out.push(...sorted.map((item) => item.embedding.slice(0, EMBEDDING_DIMS)));
  }
  return out;
}

function estimateTokens(text: string): number {
  return Math.ceil((text || "").length / 3.8);
}

function buildBibtex(fm: {
  title: string;
  authors: Array<{ name: string }>;
  year?: number;
  venue?: string;
  doi?: string;
}): string {
  const lastName =
    (fm.authors[0]?.name || "unknown")
      .trim()
      .split(/\s+/)
      .at(-1)
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "author";
  const year = fm.year || new Date().getUTCFullYear();
  const key = `${lastName}${year}`;
  const fields: Array<[string, string]> = [["title", `{${fm.title.replace(/[{}]/g, "")}}`]];
  if (fm.authors.length > 0) {
    fields.push(["author", fm.authors.map((a) => a.name).join(" and ")]);
  }
  if (fm.year) fields.push(["year", String(fm.year)]);
  if (fm.venue) fields.push(["booktitle", fm.venue]);
  if (fm.doi) fields.push(["doi", fm.doi]);
  return `@inproceedings{${key},\n${fields.map(([k, v]) => `  ${k} = {${v}}`).join(",\n")}\n}`;
}

function parseSectionsAndArtifacts(markdown: string, pageCount: number, fallbackTitle: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const sections: Array<{
    id: string;
    level: number;
    number?: string;
    title: string;
    pageStart: number;
    pageEnd: number;
    markdown: string;
    tokenCount: number;
  }> = [];
  const equations: Array<{
    id: string;
    label: string;
    number?: string;
    tex: string;
    page: number;
    sectionId: string;
    contextSnippet: string;
  }> = [];
  const figures: Array<{
    id: string;
    figureNumber: string;
    label: string;
    page: number;
    bbox: [number, number, number, number] | null;
    caption: string;
    imageKey: string;
    storagePath?: string;
    visionStatus: "idle";
  }> = [];
  const tables: Array<{
    id: string;
    label: string;
    page: number;
    sectionId: string;
    caption: string;
    markdown: string;
  }> = [];

  const pageForLine = (idx: number) =>
    lines.length <= 1
      ? 1
      : Math.min(pageCount, Math.max(1, Math.floor((idx / lines.length) * pageCount) + 1));

  let cur = {
    id: "sec-0",
    level: 1,
    number: undefined as string | undefined,
    title: "Front Matter",
    start: 0,
    lines: [] as string[],
  };
  let secSeq = 0;

  const flush = (endIdx: number) => {
    const md = cur.lines.join("\n").trim();
    if (!md && cur.id === "sec-0") return;
    const pStart = pageForLine(cur.start);
    const pEnd = Math.max(pStart, pageForLine(endIdx));
    sections.push({
      id: cur.id,
      level: cur.level,
      number: cur.number,
      title: cur.title,
      pageStart: pStart,
      pageEnd: pEnd,
      markdown: md,
      tokenCount: estimateTokens(md),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,6})\s+(.+?)\s*$/);
    if (m) {
      flush(Math.max(0, i - 1));
      secSeq += 1;
      const raw = m[2].replace(/\*\*/g, "").trim();
      const nm = raw.match(/^(\d+(?:\.\d+)*|[A-Z]\.\d*)\s+(.+)$/);
      cur = {
        id: `sec-${secSeq}`,
        level: m[1].length,
        number: nm?.[1],
        title: nm ? nm[2].trim() : raw,
        start: i,
        lines: [lines[i]],
      };
    } else {
      cur.lines.push(lines[i]);
    }
  }
  flush(lines.length - 1);

  let eqSeq = 0;
  let figSeq = 0;
  let tblSeq = 0;
  const seenImg = new Set<string>();

  for (const s of sections) {
    const eqRe = /\$\$([\s\S]+?)\$\$/g;
    let em: RegExpExecArray | null;
    while ((em = eqRe.exec(s.markdown)) !== null) {
      const tex = em[1].trim();
      if (!tex) continue;
      eqSeq += 1;
      const tag = tex.match(/\\tag\{([^}]+)\}|\((\d+(?:\.\d+)?)\)\s*$/);
      const num = tag?.[1] || tag?.[2] || String(eqSeq);
      equations.push({
        id: `eq-${eqSeq}`,
        label: `Eq. (${num})`,
        number: num,
        tex: tex.replace(/\\tag\{[^}]+\}/g, "").trim(),
        page: s.pageStart,
        sectionId: s.id,
        contextSnippet: s.markdown.slice(
          Math.max(0, em.index - 150),
          em.index + em[0].length + 150
        ),
      });
    }

    const sLines = s.markdown.split("\n");
    for (let li = 0; li < sLines.length; li++) {
      const imgRe = /!\[([^\]]*)\]\(([^)]+)\)/g;
      let im: RegExpExecArray | null;
      while ((im = imgRe.exec(sLines[li])) !== null) {
        const key = im[2].trim().replace(/^\.\//, "");
        if (!key || seenImg.has(key)) continue;
        seenImg.add(key);
        figSeq += 1;
        let caption = im[1].trim();
        let fNum = String(figSeq);
        for (let k = li + 1; k <= Math.min(sLines.length - 1, li + 3); k++) {
          const cm = sLines[k]
            .trim()
            .match(/^(?:Figure|Fig\.?)\s*(\d+[a-zA-Z]?)\s*[:.]\s*(.+)$/i);
          if (cm) {
            fNum = cm[1];
            caption = sLines[k].trim();
            break;
          }
        }
        figures.push({
          id: `fig-${figSeq}`,
          figureNumber: fNum,
          label: `Figure ${fNum}`,
          page: s.pageStart,
          bbox: null,
          caption: caption || `Figure ${fNum}`,
          imageKey: key,
          visionStatus: "idle",
        });
      }
    }

    let li = 0;
    while (li < sLines.length) {
      if (
        /^\s*\|.*\|\s*$/.test(sLines[li]) &&
        li + 1 < sLines.length &&
        /^\s*\|?\s*:?-{2,}/.test(sLines[li + 1])
      ) {
        const tLines = [sLines[li], sLines[li + 1]];
        let k = li + 2;
        while (k < sLines.length && /^\s*\|.*\|\s*$/.test(sLines[k])) {
          tLines.push(sLines[k]);
          k += 1;
        }
        tblSeq += 1;
        tables.push({
          id: `table-${tblSeq}`,
          label: `Table ${tblSeq}`,
          page: s.pageStart,
          sectionId: s.id,
          caption: `Table ${tblSeq}`,
          markdown: tLines.join("\n"),
        });
        li = k;
        continue;
      }
      li += 1;
    }
  }

  return {
    frontMatter: {
      title: fallbackTitle,
      authors: [] as Array<{ name: string; affiliation?: string }>,
      venue: undefined as string | undefined,
      year: undefined as number | undefined,
      doi: undefined as string | undefined,
      abstract: undefined as string | undefined,
    },
    sections,
    equations,
    figures,
    tables,
  };
}

/**
 * Cloud Function v2: triggers asynchronously whenever a paper transitions to `status: 'queued'`
 * inside the Firestore database `know`.
 */
export const onPaperQueued = onDocumentUpdated(
  {
    document: "papers/{paperId}",
    database: FIRESTORE_DATABASE_ID,
    region: "us-central1",
    timeoutSeconds: 540,
    memory: "1GiB",
    secrets: [datalabApiKey, openrouterApiKey],
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after || before?.status === "queued" || after.status !== "queued") {
      return;
    }

    const paperId = event.params.paperId;
    const uid = String(after.uid);
    const pdfStoragePath = String(after.pdfStoragePath);
    const fallbackTitle = String(after.title || "Untitled Paper");
    const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
    const bucket = getStorage().bucket();
    const paperRef = db.collection("papers").doc(paperId);

    try {
      await paperRef.update({
        status: "parsing",
        statusMessage: "Running Datalab Marker OCR…",
        error: null,
        updatedAt: FieldValue.serverTimestamp(),
      });

      const [pdfBytes] = await bucket.file(pdfStoragePath).download();
      const datalab = await runDatalabConvert(
        pdfBytes,
        `${fallbackTitle}.pdf`,
        datalabApiKey.value()
      );

      const rawMarkdown = (datalab.markdown || "").trim();
      const pageCount = Math.max(1, Number(datalab.page_count || after.pageCount || 1));
      const parsed = parseSectionsAndArtifacts(rawMarkdown, pageCount, fallbackTitle);

      const provider = createOpenAICompatible({
        name: "openrouter",
        apiKey: openrouterApiKey.value(),
        baseURL: OPENROUTER_BASE_URL,
        headers: { "X-Title": "Know Academic Paper Reader" },
      });

      let glossary: Array<{ symbol: string; meaning: string }> = [];
      try {
        const res = await generateText({
          model: provider.chatModel(MODEL_FAST),
          output: Output.object({ schema: enrichmentSchema }),
          prompt: `Extract bibliographic metadata (title, authors, venue, year, doi, abstract) and up to 20 mathematical notation glossary terms from:\n\n${rawMarkdown.slice(0, 14_000)}`,
        });
        if (res.output) {
          if (res.output.title.length > 3) parsed.frontMatter.title = res.output.title;
          if (res.output.authors.length > 0) parsed.frontMatter.authors = res.output.authors;
          if (res.output.venue) parsed.frontMatter.venue = res.output.venue;
          if (res.output.year) parsed.frontMatter.year = res.output.year;
          if (res.output.doi) parsed.frontMatter.doi = res.output.doi;
          if (res.output.abstract) parsed.frontMatter.abstract = res.output.abstract;
          glossary = res.output.glossary;
        }
      } catch (e) {
        logger.warn("Front-matter enrichment failed, continuing with heuristic metadata", e);
      }

      let rewrittenMd = rawMarkdown;
      const images = datalab.images || {};
      const figBatch = db.batch();
      for (const fig of parsed.figures) {
        const b64 = images[fig.imageKey];
        const storagePath = `users/${uid}/papers/${paperId}/figures/${fig.id}.png`;
        if (b64) {
          const clean = b64.includes(",") ? b64.split(",", 2)[1] : b64;
          await bucket.file(storagePath).save(Buffer.from(clean.trim(), "base64"), {
            contentType: "image/png",
            resumable: false,
          });
          fig.storagePath = storagePath;
        }
        rewrittenMd = rewrittenMd
          .replaceAll(`](./${fig.imageKey})`, `](know-figure://${fig.id})`)
          .replaceAll(`](${fig.imageKey})`, `](know-figure://${fig.id})`);

        figBatch.set(paperRef.collection("figures").doc(fig.id), {
          uid,
          figureNumber: fig.figureNumber,
          label: fig.label,
          page: fig.page,
          bbox: fig.bbox,
          caption: fig.caption,
          storagePath: fig.storagePath ?? null,
          visionStatus: "idle",
          visionSummary: null,
          variables: [],
          takeaway: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await figBatch.commit();

      const bibtex = buildBibtex(parsed.frontMatter);
      const ast = {
        version: 2 as const,
        frontMatter: parsed.frontMatter,
        bibtex,
        pageCount,
        tokenCount: estimateTokens(rewrittenMd),
        fullMarkdown: rewrittenMd,
        sections: parsed.sections,
        equations: parsed.equations,
        figures: parsed.figures,
        tables: parsed.tables,
        glossary,
        references: [],
      };

      const astStoragePath = `users/${uid}/papers/${paperId}/ast.json`;
      const markdownStoragePath = `users/${uid}/papers/${paperId}/paper.md`;
      await Promise.all([
        bucket.file(astStoragePath).save(Buffer.from(JSON.stringify(ast), "utf8"), {
          contentType: "application/json",
          resumable: false,
        }),
        bucket.file(markdownStoragePath).save(Buffer.from(rewrittenMd, "utf8"), {
          contentType: "text/markdown; charset=utf-8",
          resumable: false,
        }),
      ]);

      await paperRef.update({
        status: "indexing",
        statusMessage: "Indexing sections for semantic search…",
        updatedAt: FieldValue.serverTimestamp(),
      });

      const chunks: Array<{
        chunkIndex: number;
        sectionId: string;
        sectionTitle: string;
        pageStart: number;
        pageEnd: number;
        text: string;
      }> = [];
      let idx = 0;
      for (const sec of parsed.sections) {
        if (/^(references|bibliography)$/i.test(sec.title)) continue;
        for (let offset = 0; offset < sec.markdown.length; offset += 1600) {
          const piece = sec.markdown.slice(offset, offset + 1800).trim();
          if (!piece) continue;
          chunks.push({
            chunkIndex: idx++,
            sectionId: sec.id,
            sectionTitle: sec.title,
            pageStart: sec.pageStart,
            pageEnd: sec.pageEnd,
            text: `[Section: ${sec.title} | p.${sec.pageStart}]\n${piece}`,
          });
        }
      }

      let vectors: number[][] = [];
      try {
        vectors = await embedWithOpenRouter(
          chunks.map((c) => c.text),
          openrouterApiKey.value()
        );
      } catch (e) {
        logger.warn("Chunk embeddings skipped", e);
      }

      for (let i = 0; i < chunks.length; i += 200) {
        const batch = db.batch();
        for (let j = 0; j < Math.min(200, chunks.length - i); j++) {
          const c = chunks[i + j];
          const vec = vectors[i + j];
          batch.set(paperRef.collection("chunks").doc(`chunk_${c.chunkIndex}`), {
            uid,
            paperId,
            ...c,
            equationRefs: [],
            figureRefs: [],
            ...(vec ? { embedding: FieldValue.vector(vec) } : {}),
          });
        }
        await batch.commit();
      }

      await paperRef.update({
        title: parsed.frontMatter.title,
        authors: parsed.frontMatter.authors,
        venue: parsed.frontMatter.venue ?? null,
        year: parsed.frontMatter.year ?? null,
        doi: parsed.frontMatter.doi ?? null,
        abstract: parsed.frontMatter.abstract ?? null,
        bibtex,
        pageCount,
        tokenCount: ast.tokenCount,
        astStoragePath,
        markdownStoragePath,
        stats: {
          sectionCount: parsed.sections.length,
          figureCount: parsed.figures.length,
          equationCount: parsed.equations.length,
          tableCount: parsed.tables.length,
        },
        status: "ready",
        statusMessage: "Ready to study",
        error: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      logger.error("onPaperQueued failed", { paperId, err });
      await paperRef.update({
        status: "failed",
        statusMessage: "OCR failed",
        error: err instanceof Error ? err.message.slice(0, 500) : "Unknown error",
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }
);
