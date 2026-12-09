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

interface DatalabBlock {
  id?: string;
  block_type?: string;
  html?: string;
  markdown?: string;
  text?: string;
  bbox?: number[];
  page?: number;
  children?: DatalabBlock[] | null;
}

interface DatalabPollPayload {
  status?: string;
  success?: boolean;
  error?: string;
  markdown?: string;
  json?: DatalabBlock | { children?: DatalabBlock[] } | null;
  images?: Record<string, string>;
  page_count?: number;
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*$/;
const SECTION_NUM_RE = /^(\d+(?:\.\d+)*|[IVXLCDM]+|[A-Z](?:\.\d+)?)\.?\s+(.+)$/;
const FIG_CAPTION_RE =
  /^(?:Figure|Fig\.?|Extended Data Fig\.?|Supplementary Fig(?:ure)?\.?|Scheme|Chart)\s*([A-Z]?\d+[a-zA-Z]?)\s*(?:[:.|—–-]|\s+)\s*(.*)$/i;
const TABLE_CAPTION_RE =
  /^(?:Table|Extended Data Table|Supplementary Table)\s*([A-Z]?\d+[a-zA-Z]?)\s*(?:[:.|—–-]|\s+)\s*(.*)$/i;
const BIB_HEADING_RE =
  /^(?:references|bibliography|works cited|literature cited|literature|cited works|notes and references|references and notes|references & notes|selected references|reference list|citations)\b/i;
const AUTHOR_START_RE =
  /^(?:[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'\-]{1,28}(?:\s+(?:van|von|de|del|der|la|le|da|di|du))?(?:\s+[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'\-]{1,28})?,\s*(?:[A-Z]\.|\b[A-Z][a-z]+)|[A-Z]\.\s*[A-Z]?\.\s*[A-Z][a-z]{2,})/;

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripInlineFormatting(line: string): string {
  return line
    .replace(/<\/?(?:b|strong|i|em|span|p)[^>]*>/gi, "")
    .replace(/^\*{1,2}([^*]+?)\*{1,2}/, "$1")
    .replace(/\*\*/g, "")
    .replace(/^__([^_]+?)__/, "$1")
    .trim();
}

function normalizeHeadingTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/<[^>]+>/g, "")
    .trim()
    .replace(/^(?:(?:\d+(?:\.\d+)*)|(?:[IVXLCDM]+)|(?:[A-Z](?:\.\d+)?))\.?\s+/, "")
    .replace(/[:.\s]+$/, "")
    .trim();
}

function normalizeImageKeyStem(key: string): string {
  const base = key.replace(/^\.\//, "").split("/").pop() || key;
  return base
    .replace(/\.[a-z0-9]+$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function detectImageMimeAndExt(
  buf: Buffer,
  hintFilename?: string
): { mimeType: string; ext: string } {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mimeType: "image/png", ext: "png" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", ext: "webp" };
  }
  const lower = (hintFilename || "").toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return { mimeType: "image/jpeg", ext: "jpg" };
  if (lower.endsWith(".webp")) return { mimeType: "image/webp", ext: "webp" };
  return { mimeType: "image/png", ext: "png" };
}

function resolveDatalabImage(
  images: Record<string, string>,
  imageKey: string
): string | undefined {
  if (images[imageKey]) return images[imageKey];
  const stripped = imageKey.replace(/^\.\//, "");
  if (images[stripped]) return images[stripped];
  try {
    const decoded = decodeURIComponent(stripped);
    if (images[decoded]) return images[decoded];
  } catch {
    // ignore
  }
  const base = stripped.split("/").pop()?.toLowerCase();
  if (!base) return undefined;
  for (const [k, v] of Object.entries(images)) {
    const kBase = k.replace(/^\.\//, "").split("/").pop()?.toLowerCase();
    if (kBase === base) return v;
  }
  return undefined;
}

function parseReferenceEntries(markdown: string): string[] {
  const preCleaned = markdown
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}\s+.*$/gm, "")
    .replace(/^\*{2}(?:references|bibliography|works cited|literature cited)\*{2}\s*$/gim, "")
    .replace(/<\/?(?:ol|ul)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<\/?(?:p|div)[^>]*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, (tag) => (/^<\/?(?:sub|sup|i|em|b|strong)>$/i.test(tag) ? tag : ""))
    .trim();

  if (!preCleaned) return [];

  const cleaned = preCleaned
    .split("\n")
    .filter((l) => !/^\s*(?:[-–—]?\s*\d{1,3}\s*[-–—]?)\s*$/.test(l))
    .join("\n")
    .trim();
  if (!cleaned) return [];

  let entries = cleaned
    .split(/\n(?=\s*(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)]\s+|[-*•]\s+))/)
    .map((r) => r.replace(/\s+/g, " ").trim())
    .filter((r) => r.length > 20);

  if (entries.length <= 1) {
    entries = cleaned
      .split(/\n{2,}/)
      .map((r) => r.replace(/\s+/g, " ").trim())
      .filter((r) => r.length > 20);
  }

  if (entries.length <= 1 && /\[\d{1,3}\]\s+[A-Z]/.test(cleaned)) {
    const inlineBracketed = cleaned
      .split(/(?=\[\d{1,3}\]\s+[A-Z])/)
      .map((r) => r.replace(/\s+/g, " ").trim())
      .filter((r) => r.length > 20);
    if (inlineBracketed.length > entries.length) entries = inlineBracketed;
  }

  if (entries.length <= 1) {
    const rawLines = cleaned
      .split("\n")
      .map((l) => l.replace(/^\s*[-*•]\s+/, "").trim())
      .filter((l) => l.length > 0);
    if (rawLines.length >= 2) {
      const grouped: string[] = [];
      for (const line of rawLines) {
        const prev = grouped[grouped.length - 1];
        const prevLooksComplete =
          !prev ||
          /(?:\.|(?:\b(?:19|20)\d{2}\)?\.?)|https?:\/\/\S+|10\.\d{4,9}\/\S+|arXiv:\S+)$/i.test(prev);
        if (prev && !(prevLooksComplete && AUTHOR_START_RE.test(line))) {
          grouped[grouped.length - 1] = `${prev.replace(/-$/, "")} ${line}`.replace(/\s+/g, " ");
        } else {
          grouped.push(line);
        }
      }
      const authorEntries = grouped.filter((r) => r.length > 24);
      if (authorEntries.length > entries.length) entries = authorEntries;
    }
  }

  return entries
    .map((r) =>
      r
        .replace(/^(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)]|[-*•])\s*/, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((r) => r.length > 15)
    .slice(0, 300);
}

function collectJsonFigureMetadata(
  root: DatalabPollPayload["json"]
): Map<string, { page: number; bbox: [number, number, number, number] | null; caption: string }> {
  const map = new Map<
    string,
    { page: number; bbox: [number, number, number, number] | null; caption: string }
  >();
  if (!root || typeof root !== "object") return map;

  let figSeq = 0;

  const toBbox = (raw?: number[]): [number, number, number, number] | null =>
    Array.isArray(raw) && raw.length === 4
      ? [Number(raw[0]), Number(raw[1]), Number(raw[2]), Number(raw[3])]
      : null;

  const extractText = (n: DatalabBlock) => stripHtmlTags(n.markdown || n.text || n.html || "");

  const register = (node: DatalabBlock, page: number, captionOverride?: string) => {
    figSeq += 1;
    const meta = {
      page: Math.max(1, page),
      bbox: toBbox(node.bbox),
      caption: (captionOverride || extractText(node)).trim(),
    };
    map.set(`seq:${figSeq}`, meta);
    if (node.id) {
      map.set(node.id, meta);
      const stem = node.id
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
      if (stem) map.set(`stem:${stem}`, meta);
    }
  };

  function walk(node: DatalabBlock, currentPage: number) {
    const bt = (node.block_type || "").toLowerCase();
    const page =
      typeof node.page === "number" ? node.page + 1 : bt === "page" ? currentPage + 1 : currentPage;

    if (bt === "figuregroup" && Array.isArray(node.children) && node.children.length > 0) {
      const cap = node.children
        .filter((c) => (c.block_type || "").toLowerCase() === "caption")
        .map(extractText)
        .filter(Boolean)
        .join(" ")
        .trim();
      const imgs = node.children.filter((c) => {
        const t = (c.block_type || "").toLowerCase();
        return t === "figure" || t === "picture";
      });
      if (imgs.length > 0) {
        for (const ic of imgs) {
          register(ic, typeof ic.page === "number" ? ic.page + 1 : page, cap || extractText(ic));
        }
        return;
      }
      register(node, page, cap || extractText(node));
      return;
    }

    if (bt === "figure" || bt === "picture") {
      register(node, page);
    }

    if (Array.isArray(node.children)) {
      let pageIdx = currentPage;
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        const ct = (child.block_type || "").toLowerCase();
        if (ct === "page") {
          pageIdx += 1;
          walk(child, pageIdx);
        } else if (ct === "figure" || ct === "picture") {
          const next = node.children[i + 1];
          const prev = i > 0 ? node.children[i - 1] : undefined;
          let sibCap = "";
          if (next && (next.block_type || "").toLowerCase() === "caption") sibCap = extractText(next);
          else if (prev && (prev.block_type || "").toLowerCase() === "caption") sibCap = extractText(prev);
          register(child, typeof child.page === "number" ? child.page + 1 : page, sibCap || undefined);
        } else {
          walk(child, page);
        }
      }
    }
  }

  walk(root as DatalabBlock, 0);
  return map;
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
  const titleWord =
    fm.title
      .split(/\s+/)
      .find((w) => w.replace(/[^a-zA-Z]/g, "").length >= 4)
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 16) || "paper";
  const key = `${lastName}${year}${titleWord}`;
  const fields: Array<[string, string]> = [["title", `{${fm.title.replace(/[{}]/g, "")}}`]];
  if (fm.authors.length > 0) {
    fields.push(["author", fm.authors.map((a) => a.name).join(" and ")]);
  }
  if (fm.year) fields.push(["year", String(fm.year)]);
  if (fm.venue) fields.push(["booktitle", fm.venue]);
  if (fm.doi) fields.push(["doi", fm.doi]);
  const entryType = fm.venue?.toLowerCase().includes("journal")
    ? "article"
    : fm.venue
      ? "inproceedings"
      : "misc";
  return `@${entryType}{${key},\n${fields.map(([k, v]) => `  ${k} = {${v}}`).join(",\n")}\n}`;
}

function parseSectionsAndArtifacts(
  datalab: DatalabPollPayload,
  pageCount: number,
  fallbackTitle: string
) {
  const markdown = (datalab.markdown || "").replace(/\r\n/g, "\n").trim();
  const lines = markdown.split("\n");
  const jsonFigures = collectJsonFigureMetadata(datalab.json);
  const allImageKeys = Object.keys(datalab.images || {});
  const usesZeroIndexedPages = allImageKeys.some((k) => /(?:^|[/_-])page[/_-]?0(?:[/_.-]|$)/i.test(k));

  const inferPageFromKey = (key: string): number | null => {
    const m = key.match(/(?:^|[/_-])page[/_-]?(\d+)(?:[/_.-]|$)/i);
    if (!m) return null;
    const raw = Number(m[1]);
    if (!Number.isFinite(raw)) return null;
    return Math.min(pageCount, Math.max(1, usesZeroIndexedPages ? raw + 1 : Math.max(1, raw)));
  };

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
    mimeType?: string;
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
    const m = lines[i].match(HEADING_RE);
    if (m) {
      flush(Math.max(0, i - 1));
      secSeq += 1;
      const raw = m[2].replace(/\*\*/g, "").trim();
      const nm = raw.match(SECTION_NUM_RE);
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

  const matchCaption = (sLines: string[], anchorIdx: number) => {
    const tryAt = (idx: number) => {
      const cleaned = stripInlineFormatting(sLines[idx] || "");
      const m = cleaned.match(FIG_CAPTION_RE);
      if (!m) return null;
      const acc = [cleaned];
      for (let k = idx + 1; k < Math.min(sLines.length, idx + 5); k++) {
        const nextRaw = sLines[k].trim();
        if (
          !nextRaw ||
          HEADING_RE.test(nextRaw) ||
          nextRaw.startsWith("![") ||
          nextRaw.startsWith("<img") ||
          nextRaw.startsWith("$$") ||
          nextRaw.startsWith("|") ||
          FIG_CAPTION_RE.test(stripInlineFormatting(nextRaw))
        ) {
          break;
        }
        acc.push(stripInlineFormatting(nextRaw));
      }
      return { figNum: m[1], caption: acc.join(" ").replace(/\s+/g, " ").trim() };
    };
    for (let look = anchorIdx + 1; look <= Math.min(sLines.length - 1, anchorIdx + 5); look++) {
      if (!sLines[look].trim()) continue;
      const hit = tryAt(look);
      if (hit) return hit;
      if (sLines[look].trim().length > 10 && !sLines[look].trim().startsWith("![")) break;
    }
    for (let back = anchorIdx - 1; back >= Math.max(0, anchorIdx - 4); back--) {
      if (!sLines[back].trim()) continue;
      const hit = tryAt(back);
      if (hit) return hit;
      break;
    }
    return null;
  };

  let eqSeq = 0;
  let figSeq = 0;
  let tblSeq = 0;
  const seenImg = new Set<string>();
  const seenNorm = new Set<string>();
  const references: string[] = [];

  const regKey = (raw: string): string | null => {
    const clean = raw.trim().replace(/^["']|["']$/g, "").replace(/^\.\//, "");
    if (!clean || /^https?:\/\//i.test(clean) || clean.startsWith("data:")) return null;
    const norm = normalizeImageKeyStem(clean);
    if (seenImg.has(clean) || seenNorm.has(norm)) return null;
    seenImg.add(clean);
    seenNorm.add(norm);
    return clean;
  };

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
        contextSnippet: s.markdown.slice(Math.max(0, em.index - 150), em.index + em[0].length + 150),
      });
    }

    const sLines = s.markdown.split("\n");
    for (let li = 0; li < sLines.length; li++) {
      const line = sLines[li];
      const extracted: Array<{ alt: string; src: string }> = [];
      const imgRe = /!\[([^\]]*)\]\(([^)]+)\)/g;
      let im: RegExpExecArray | null;
      while ((im = imgRe.exec(line)) !== null) {
        extracted.push({ alt: im[1].trim(), src: im[2].trim() });
      }
      const htmlRe = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
      let hm: RegExpExecArray | null;
      while ((hm = htmlRe.exec(line)) !== null) {
        const altM = hm[0].match(/\balt=["']([^"']*)["']/i);
        extracted.push({ alt: (altM?.[1] || "").trim(), src: hm[1].trim() });
      }

      for (const item of extracted) {
        const key = regKey(item.src);
        if (!key) continue;
        figSeq += 1;
        const inferredPage = inferPageFromKey(key);
        const cap = matchCaption(sLines, li);
        const seqMeta = jsonFigures.get(`seq:${figSeq}`);
        const jsonMeta =
          jsonFigures.get(`stem:${normalizeImageKeyStem(key)}`) ??
          (seqMeta && (inferredPage === null || seqMeta.page === inferredPage)
            ? seqMeta
            : undefined);
        let fNum = cap?.figNum || String(figSeq);
        let caption = cap?.caption || item.alt || jsonMeta?.caption || "";
        if (!cap && jsonMeta?.caption) {
          const jm = stripInlineFormatting(jsonMeta.caption).match(FIG_CAPTION_RE);
          if (jm) {
            fNum = jm[1];
            caption = jsonMeta.caption;
          }
        }
        figures.push({
          id: `fig-${figSeq}`,
          figureNumber: fNum,
          label: `Figure ${fNum}`,
          page: jsonMeta?.page ?? inferredPage ?? s.pageStart,
          bbox: jsonMeta?.bbox ?? null,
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
        let label = `Table ${tblSeq}`;
        let caption = "";
        for (let back = Math.max(0, li - 4); back < li; back++) {
          const c = stripInlineFormatting(sLines[back]);
          const m = c.match(TABLE_CAPTION_RE);
          if (m) {
            label = `Table ${m[1]}`;
            caption = c;
            break;
          }
        }
        tables.push({
          id: `table-${tblSeq}`,
          label,
          page: s.pageStart,
          sectionId: s.id,
          caption: caption || label,
          markdown: tLines.join("\n"),
        });
        li = k;
        continue;
      }
      li += 1;
    }

    if (BIB_HEADING_RE.test(normalizeHeadingTitle(s.title))) {
      references.push(...parseReferenceEntries(s.markdown));
    }
  }

  // Include any unreferenced Datalab images
  for (const key of allImageKeys) {
    const clean = regKey(key);
    if (!clean) continue;
    figSeq += 1;
    const jsonMeta =
      jsonFigures.get(`stem:${normalizeImageKeyStem(clean)}`) ?? jsonFigures.get(`seq:${figSeq}`);
    let fNum = String(figSeq);
    const caption = jsonMeta?.caption || "";
    if (caption) {
      const m = stripInlineFormatting(caption).match(FIG_CAPTION_RE);
      if (m) fNum = m[1];
    }
    figures.push({
      id: `fig-${figSeq}`,
      figureNumber: fNum,
      label: `Figure ${fNum}`,
      page: jsonMeta?.page ?? inferPageFromKey(clean) ?? 1,
      bbox: jsonMeta?.bbox ?? null,
      caption: caption || `Figure ${fNum}`,
      imageKey: clean,
      visionStatus: "idle",
    });
  }

  // Fallback bibliography scan on raw markdown if no heading matched
  if (references.length === 0) {
    const tailMatch = markdown.match(
      /(?:^|\n)\s*(?:#{1,6}\s+|\*{2}|__)?(?:(?:\d+|[IVXLCDM]+)\.?\s+)?(?:references|bibliography|works cited|literature cited|notes and references)(?:\*{2}|__)?\s*:?\s*\n([\s\S]+)$/i
    );
    if (tailMatch?.[1]) {
      const tail = tailMatch[1].split(
        /\n#{1,4}\s+(?:[A-Z]\.?\s+)?(?:appendix|appendices|supplementary|supplemental|extended data|acknowledg)/i
      )[0];
      references.push(...parseReferenceEntries(tail));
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
    references: references.slice(0, 300),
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
      const parsed = parseSectionsAndArtifacts(datalab, pageCount, fallbackTitle);

      const provider = createOpenAICompatible({
        name: "openrouter",
        apiKey: openrouterApiKey.value(),
        baseURL: OPENROUTER_BASE_URL,
        headers: { "X-Title": "Know Academic Paper Reader" },
        supportsStructuredOutputs: true,
      });

      let glossary: Array<{ symbol: string; meaning: string }> = [];
      try {
        const res = await generateText({
          model: provider.chatModel(MODEL_FAST),
          output: Output.object({ schema: enrichmentSchema }),
          maxOutputTokens: 2048,
          providerOptions: {
            openrouter: {
              reasoning: { enabled: false },
            },
          },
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

      const images = datalab.images || {};
      const UPLOAD_CONCURRENCY = 5;
      for (let i = 0; i < parsed.figures.length; i += UPLOAD_CONCURRENCY) {
        await Promise.all(
          parsed.figures.slice(i, i + UPLOAD_CONCURRENCY).map(async (fig) => {
            const b64 = resolveDatalabImage(images, fig.imageKey);
            if (!b64) return;
            try {
              const clean = b64.includes(",") ? b64.split(",", 2)[1] : b64;
              const imgBuf = Buffer.from(clean.trim(), "base64");
              if (imgBuf.length === 0) return;
              const { mimeType, ext } = detectImageMimeAndExt(imgBuf, fig.imageKey);
              const storagePath = `users/${uid}/papers/${paperId}/figures/${fig.id}.${ext}`;
              await bucket.file(storagePath).save(imgBuf, {
                contentType: mimeType,
                resumable: false,
              });
              fig.storagePath = storagePath;
              fig.mimeType = mimeType;
            } catch (err) {
              logger.warn(`Failed uploading figure ${fig.id}`, err);
            }
          })
        );
      }

      let rewrittenMd = rawMarkdown;
      const rewriteRefs = (text: string, imageKey: string, figId: string) =>
        text
          .replaceAll(`](./${imageKey})`, `](know-figure://${figId})`)
          .replaceAll(`](${imageKey})`, `](know-figure://${figId})`)
          .replaceAll(`src="./${imageKey}"`, `src="know-figure://${figId}"`)
          .replaceAll(`src="${imageKey}"`, `src="know-figure://${figId}"`);

      const figBatch = db.batch();
      for (const fig of parsed.figures) {
        rewrittenMd = rewriteRefs(rewrittenMd, fig.imageKey, fig.id);
        for (const sec of parsed.sections) {
          if (sec.markdown.includes(fig.imageKey)) {
            sec.markdown = rewriteRefs(sec.markdown, fig.imageKey, fig.id);
          }
        }
        figBatch.set(paperRef.collection("figures").doc(fig.id), {
          uid,
          figureNumber: fig.figureNumber,
          label: fig.label,
          page: fig.page,
          bbox: fig.bbox,
          caption: fig.caption,
          storagePath: fig.storagePath ?? null,
          mimeType: fig.mimeType ?? null,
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
        references: parsed.references,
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
        if (BIB_HEADING_RE.test(normalizeHeadingTitle(sec.title))) continue;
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
