import { estimateTokens } from "@/lib/utils";
import { generateBibtex } from "@/lib/paper/bibtex";
import {
  extractPaperReferences,
  isBibliographyHeading,
  parseReferenceEntries,
} from "@/lib/latex";
import type {
  PaperAST,
  PaperEquation,
  PaperFigure,
  PaperFrontMatter,
  PaperSection,
  PaperTable,
} from "@/lib/paper/schema";

export interface DatalabBlock {
  id?: string;
  block_type?: string;
  html?: string;
  markdown?: string;
  text?: string;
  bbox?: number[];
  page?: number;
  children?: DatalabBlock[] | null;
}

export interface DatalabConvertOutput {
  markdown: string;
  json?: DatalabBlock | { children?: DatalabBlock[] } | null;
  images?: Record<string, string>; // filename -> base64 image
  page_count?: number;
  metadata?: Record<string, unknown>;
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*$/;
// Supports "1 Introduction", "1. Introduction", "2.1.3 Method", "A.1 Proofs", "VI. References"
const SECTION_NUM_RE = /^(\d+(?:\.\d+)*|[IVXLCDM]+|[A-Z](?:\.\d+)?)\.?\s+(.+)$/;
const DISPLAY_EQ_RE = /\$\$([\s\S]+?)\$\$/g;
const EQ_TAG_RE = /\\tag\{([^}]+)\}|\((\d+(?:\.\d+)?)\)\s*$/;
const IMG_MD_RE = /!\[([^\]]*)\]\(([^)]+)\)/g;
const IMG_HTML_RE = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
const FIG_CAPTION_RE =
  /^(?:Figure|Fig\.?|Extended Data Fig\.?|Supplementary Fig(?:ure)?\.?|Scheme|Chart)\s*([A-Z]?\d+[a-zA-Z]?)\s*(?:[:.|—–-]|\s+)\s*(.*)$/i;
const TABLE_CAPTION_RE =
  /^(?:Table|Extended Data Table|Supplementary Table)\s*([A-Z]?\d+[a-zA-Z]?)\s*(?:[:.|—–-]|\s+)\s*(.*)$/i;
const DOI_RE = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/;
const YEAR_RE = /\b(19\d{2}|20[0-3]\d)\b/;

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

function normalizeImageKeyStem(key: string): string {
  const base = key
    .replace(/^\.\//, "")
    .split("/")
    .pop() || key;
  return base
    .replace(/\.[a-z0-9]+$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function blockIdToStem(id: string): string {
  return id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

interface JsonFigureMeta {
  page: number;
  bbox: [number, number, number, number] | null;
  caption: string;
}

function collectJsonFigureMetadata(
  root: DatalabConvertOutput["json"]
): Map<string, JsonFigureMeta> {
  const map = new Map<string, JsonFigureMeta>();
  if (!root || typeof root !== "object") return map;

  let figSeq = 0;

  function toBbox(raw?: number[]): [number, number, number, number] | null {
    if (!Array.isArray(raw) || raw.length !== 4) return null;
    return [Number(raw[0]), Number(raw[1]), Number(raw[2]), Number(raw[3])];
  }

  function extractCaptionText(node: DatalabBlock): string {
    return stripHtmlTags(node.markdown || node.text || node.html || "");
  }

  function registerMeta(node: DatalabBlock, page: number, captionOverride?: string) {
    figSeq += 1;
    const bbox = toBbox(node.bbox);
    const caption = (captionOverride || extractCaptionText(node)).trim();
    const meta: JsonFigureMeta = { page: Math.max(1, page), bbox, caption };

    map.set(`seq:${figSeq}`, meta);
    if (node.id) {
      map.set(node.id, meta);
      const stem = blockIdToStem(node.id);
      if (stem) map.set(`stem:${stem}`, meta);
    }
  }

  function walk(node: DatalabBlock, currentPage: number) {
    const blockType = (node.block_type || "").toLowerCase();
    const page =
      typeof node.page === "number"
        ? node.page + 1
        : blockType === "page"
          ? currentPage + 1
          : currentPage;

    // FigureGroup often pairs a Figure/Picture child with a sibling Caption child
    if (blockType === "figuregroup" && Array.isArray(node.children) && node.children.length > 0) {
      const captionChildren = node.children.filter(
        (c) => (c.block_type || "").toLowerCase() === "caption"
      );
      const groupCaption = captionChildren
        .map(extractCaptionText)
        .filter(Boolean)
        .join(" ")
        .trim();
      const imageChildren = node.children.filter((c) => {
        const t = (c.block_type || "").toLowerCase();
        return t === "figure" || t === "picture";
      });

      if (imageChildren.length > 0) {
        for (const imgChild of imageChildren) {
          const childPage = typeof imgChild.page === "number" ? imgChild.page + 1 : page;
          registerMeta(imgChild, childPage, groupCaption || extractCaptionText(imgChild));
        }
        return;
      }

      // FigureGroup with no nested Figure/Picture child: treat group itself as figure
      registerMeta(node, page, groupCaption || extractCaptionText(node));
      return;
    }

    if (blockType === "figure" || blockType === "picture") {
      registerMeta(node, page);
    }

    if (Array.isArray(node.children)) {
      let pageIdx = currentPage;
      for (let idx = 0; idx < node.children.length; idx++) {
        const child = node.children[idx];
        const childType = (child.block_type || "").toLowerCase();
        if (childType === "page") {
          pageIdx += 1;
          walk(child, pageIdx);
        } else if (childType === "figure" || childType === "picture") {
          // Check immediately adjacent Caption sibling on the same page
          const nextSibling = node.children[idx + 1];
          const prevSibling = idx > 0 ? node.children[idx - 1] : undefined;
          let siblingCaption = "";
          if (nextSibling && (nextSibling.block_type || "").toLowerCase() === "caption") {
            siblingCaption = extractCaptionText(nextSibling);
          } else if (prevSibling && (prevSibling.block_type || "").toLowerCase() === "caption") {
            siblingCaption = extractCaptionText(prevSibling);
          }
          const childPage = typeof child.page === "number" ? child.page + 1 : page;
          registerMeta(child, childPage, siblingCaption || undefined);
        } else {
          walk(child, page);
        }
      }
    }
  }

  walk(root as DatalabBlock, 0);
  return map;
}

/**
 * Infers the 1-indexed PDF page number encoded in Datalab Marker filenames such as
 * `_page_0_Figure_1.jpeg` or `page_3_Picture_2.png`.
 */
function inferPageFromImageKey(
  imageKey: string,
  pageCount: number,
  usesZeroIndexedPages: boolean
): number | null {
  const m = imageKey.match(/(?:^|[/_-])page[/_-]?(\d+)(?:[/_.-]|$)/i);
  if (!m) return null;
  const raw = Number(m[1]);
  if (!Number.isFinite(raw)) return null;
  const adjusted = usesZeroIndexedPages ? raw + 1 : Math.max(1, raw);
  return Math.min(pageCount, Math.max(1, adjusted));
}

function matchFigureCaption(
  lines: string[],
  anchorIdx: number
): { figNum?: string; caption: string } | null {
  const tryAt = (startIdx: number): { figNum: string; caption: string } | null => {
    const cleaned = stripInlineFormatting(lines[startIdx] || "");
    const m = cleaned.match(FIG_CAPTION_RE);
    if (!m) return null;

    // Collect wrapped multi-line caption continuation until blank line, heading, or another image
    const acc = [cleaned];
    for (let k = startIdx + 1; k < Math.min(lines.length, startIdx + 5); k++) {
      const nextRaw = lines[k].trim();
      if (
        !nextRaw ||
        HEADING_RE.test(nextRaw) ||
        nextRaw.startsWith("![") ||
        nextRaw.startsWith("<img") ||
        nextRaw.startsWith("$$") ||
        nextRaw.startsWith("|") ||
        FIG_CAPTION_RE.test(stripInlineFormatting(nextRaw)) ||
        TABLE_CAPTION_RE.test(stripInlineFormatting(nextRaw))
      ) {
        break;
      }
      acc.push(stripInlineFormatting(nextRaw));
    }
    return { figNum: m[1], caption: acc.join(" ").replace(/\s+/g, " ").trim() };
  };

  // Prefer caption immediately below image (skipping up to 2 blank lines)
  for (let look = anchorIdx + 1; look <= Math.min(lines.length - 1, anchorIdx + 5); look++) {
    if (!lines[look].trim()) continue;
    const hit = tryAt(look);
    if (hit) return hit;
    // Stop scanning below if we hit a non-caption paragraph
    if (lines[look].trim().length > 10 && !lines[look].trim().startsWith("![")) break;
  }

  // Fallback: caption placed above image (common in IEEE/ACM/Physics templates)
  for (let back = anchorIdx - 1; back >= Math.max(0, anchorIdx - 4); back--) {
    if (!lines[back].trim()) continue;
    const hit = tryAt(back);
    if (hit) return hit;
    break;
  }

  return null;
}

function inferFrontMatter(markdown: string, fallbackTitle: string): PaperFrontMatter {
  const lines = markdown.split("\n");
  let title = fallbackTitle.replace(/\.pdf$/i, "").trim() || "Untitled Paper";
  let abstract: string | undefined;

  for (const line of lines.slice(0, 40)) {
    const m = line.trim().match(/^#\s+(.+)$/);
    if (m && m[1].trim().length > 4) {
      title = m[1].replace(/\*\*/g, "").trim();
      break;
    }
  }

  const abstractIdx = lines.findIndex((l) =>
    /^#{1,4}\s+abstract\b/i.test(l.trim()) || /^\*\*abstract\b/i.test(l.trim())
  );
  if (abstractIdx !== -1) {
    const acc: string[] = [];
    for (let i = abstractIdx + 1; i < Math.min(lines.length, abstractIdx + 25); i++) {
      const t = lines[i].trim();
      if (/^#{1,4}\s+/.test(t)) break;
      if (t) acc.push(t);
      else if (acc.length > 0) break;
    }
    if (acc.length > 0) {
      abstract = acc.join(" ").slice(0, 2400);
    }
  }

  const headerSlice = lines.slice(0, 50).join("\n");
  const doiMatch = headerSlice.match(DOI_RE);
  const yearMatch = headerSlice.match(YEAR_RE);

  return {
    title,
    authors: [],
    doi: doiMatch?.[1],
    year: yearMatch ? Number(yearMatch[1]) : undefined,
    abstract,
  };
}

/**
 * Parses Datalab Marker `/api/v1/convert` output into a clean, canonical PaperAST
 * with hierarchical sections, numbered equations, figures (with bbox/caption/page),
 * tables, bibliography references, and BibTeX.
 */
export function buildPaperAst(
  datalab: DatalabConvertOutput,
  opts: { fallbackTitle?: string; paperId?: string } = {}
): PaperAST {
  const rawMarkdown = (datalab.markdown || "").replace(/\r\n/g, "\n").trim();
  const pageCount = Math.max(
    1,
    Number(datalab.page_count || 0) ||
      (Array.isArray((datalab.json as { children?: unknown[] } | null)?.children)
        ? ((datalab.json as { children?: unknown[] }).children?.length ?? 1)
        : 1)
  );

  const jsonFigures = collectJsonFigureMetadata(datalab.json);
  const lines = rawMarkdown.split("\n");

  const allImageKeys = Object.keys(datalab.images || {});
  const usesZeroIndexedPages = allImageKeys.some((k) => /(?:^|[/_-])page[/_-]?0(?:[/_.-]|$)/i.test(k));

  const sections: PaperSection[] = [];
  const equations: PaperEquation[] = [];
  const figures: PaperFigure[] = [];
  const tables: PaperTable[] = [];

  let currentSection: {
    id: string;
    level: number;
    number?: string;
    title: string;
    startLine: number;
    lines: string[];
  } = {
    id: "sec-0",
    level: 1,
    title: "Front Matter",
    startLine: 0,
    lines: [],
  };

  const estimatePageForLine = (lineIdx: number): number => {
    if (lines.length <= 1) return 1;
    return Math.min(
      pageCount,
      Math.max(1, Math.floor((lineIdx / lines.length) * pageCount) + 1)
    );
  };

  let sectionSeq = 0;

  const flushSection = (endLine: number) => {
    const body = currentSection.lines.join("\n").trim();
    if (!body && currentSection.id === "sec-0") return;
    const pageStart = estimatePageForLine(currentSection.startLine);
    const pageEnd = Math.max(pageStart, estimatePageForLine(endLine));
    sections.push({
      id: currentSection.id,
      level: currentSection.level,
      number: currentSection.number,
      title: currentSection.title,
      pageStart,
      pageEnd,
      markdown: body,
      tokenCount: estimateTokens(body),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      flushSection(Math.max(0, i - 1));
      sectionSeq += 1;
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2].replace(/\*\*/g, "").trim();
      const numMatch = rawTitle.match(SECTION_NUM_RE);
      currentSection = {
        id: `sec-${sectionSeq}`,
        level,
        number: numMatch?.[1],
        title: numMatch ? numMatch[2].trim() : rawTitle,
        startLine: i,
        lines: [line],
      };
    } else {
      currentSection.lines.push(line);
    }
  }
  flushSection(lines.length - 1);

  const lookupJsonFigure = (
    imageKey: string,
    seq: number,
    inferredPage: number | null
  ): JsonFigureMeta | undefined => {
    const stem = normalizeImageKeyStem(imageKey);
    const byStem = jsonFigures.get(`stem:${stem}`);
    if (byStem) return byStem;
    const bySeq = jsonFigures.get(`seq:${seq}`);
    if (bySeq && (inferredPage === null || bySeq.page === inferredPage)) {
      return bySeq;
    }
    return undefined;
  };

  // Collect all standalone Figure captions across the markdown as a fallback index
  // for Datalab images that weren't embedded inline with `![](...)`.
  const captionsByNumber = new Map<string, { caption: string; page: number }>();
  for (let i = 0; i < lines.length; i++) {
    const cleaned = stripInlineFormatting(lines[i]);
    const m = cleaned.match(FIG_CAPTION_RE);
    if (m && !captionsByNumber.has(m[1].toLowerCase())) {
      const full = matchFigureCaption(lines, i - 1);
      captionsByNumber.set(m[1].toLowerCase(), {
        caption: full?.caption || cleaned,
        page: estimatePageForLine(i),
      });
    }
  }

  // Extract equations, figures, tables, and references per section
  let eqCounter = 0;
  let figCounter = 0;
  let tableCounter = 0;
  const seenImageKeys = new Set<string>();
  const seenNormalizedKeys = new Set<string>();
  const usedCaptionNums = new Set<string>();

  const registerImageKey = (rawKey: string): string | null => {
    const cleaned = rawKey.trim().replace(/^["']|["']$/g, "").replace(/^\.\//, "");
    if (!cleaned || /^https?:\/\//i.test(cleaned) || cleaned.startsWith("data:")) return null;
    const norm = normalizeImageKeyStem(cleaned);
    if (seenImageKeys.has(cleaned) || seenNormalizedKeys.has(norm)) return null;
    seenImageKeys.add(cleaned);
    seenNormalizedKeys.add(norm);
    return cleaned;
  };

  for (const sec of sections) {
    // 1. Equations
    const eqRegex = new RegExp(DISPLAY_EQ_RE.source, "g");
    let eqMatch: RegExpExecArray | null;
    while ((eqMatch = eqRegex.exec(sec.markdown)) !== null) {
      const texRaw = eqMatch[1].trim();
      if (!texRaw) continue;
      eqCounter += 1;
      const tagMatch = texRaw.match(EQ_TAG_RE);
      const eqNum = tagMatch?.[1] || tagMatch?.[2] || String(eqCounter);
      const snippetStart = Math.max(0, eqMatch.index - 180);
      const snippetEnd = Math.min(sec.markdown.length, eqMatch.index + eqMatch[0].length + 180);
      equations.push({
        id: `eq-${eqCounter}`,
        label: `Eq. (${eqNum})`,
        number: eqNum,
        tex: texRaw.replace(/\\tag\{[^}]+\}/g, "").trim(),
        page: sec.pageStart,
        sectionId: sec.id,
        contextSnippet: sec.markdown.slice(snippetStart, snippetEnd).trim(),
      });
    }

    // 2. Figures & nearby captions (supports both Markdown ![alt](src) and HTML <img>)
    const secLines = sec.markdown.split("\n");
    for (let li = 0; li < secLines.length; li++) {
      const line = secLines[li];
      const extractedImages: Array<{ alt: string; src: string }> = [];

      const imgRegex = new RegExp(IMG_MD_RE.source, "g");
      let imgMatch: RegExpExecArray | null;
      while ((imgMatch = imgRegex.exec(line)) !== null) {
        extractedImages.push({ alt: imgMatch[1].trim(), src: imgMatch[2].trim() });
      }

      const htmlRegex = new RegExp(IMG_HTML_RE.source, "gi");
      let htmlMatch: RegExpExecArray | null;
      while ((htmlMatch = htmlRegex.exec(line)) !== null) {
        const tag = htmlMatch[0];
        const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
        extractedImages.push({ alt: (altMatch?.[1] || "").trim(), src: htmlMatch[1].trim() });
      }

      for (const item of extractedImages) {
        const imageKey = registerImageKey(item.src);
        if (!imageKey) continue;
        figCounter += 1;

        const inferredPage = inferPageFromImageKey(imageKey, pageCount, usesZeroIndexedPages);
        const matchedCap = matchFigureCaption(secLines, li);
        const jsonMeta = lookupJsonFigure(imageKey, figCounter, inferredPage);

        // Also check if JSON caption itself contains "Figure N:"
        let figNum = matchedCap?.figNum || String(figCounter);
        let caption = matchedCap?.caption || item.alt || jsonMeta?.caption || "";
        if (!matchedCap && jsonMeta?.caption) {
          const jMatch = stripInlineFormatting(jsonMeta.caption).match(FIG_CAPTION_RE);
          if (jMatch) {
            figNum = jMatch[1];
            caption = jsonMeta.caption;
          }
        }
        usedCaptionNums.add(figNum.toLowerCase());

        figures.push({
          id: `fig-${figCounter}`,
          figureNumber: figNum,
          label: `Figure ${figNum}`,
          page: jsonMeta?.page ?? inferredPage ?? sec.pageStart,
          bbox: jsonMeta?.bbox ?? null,
          caption: caption || `Figure ${figNum}`,
          imageKey,
          visionStatus: "idle",
        });
      }
    }

    // 3. Markdown Tables
    let li = 0;
    while (li < secLines.length) {
      const line = secLines[li];
      if (
        /^\s*\|.*\|\s*$/.test(line) &&
        li + 1 < secLines.length &&
        /^\s*\|?\s*:?-{2,}/.test(secLines[li + 1])
      ) {
        const tableLines = [line, secLines[li + 1]];
        let k = li + 2;
        while (k < secLines.length && /^\s*\|.*\|\s*$/.test(secLines[k])) {
          tableLines.push(secLines[k]);
          k += 1;
        }
        tableCounter += 1;
        let caption = "";
        let label = `Table ${tableCounter}`;
        // Look above table first, then below
        for (let back = Math.max(0, li - 4); back < li; back++) {
          const cleaned = stripInlineFormatting(secLines[back]);
          const m = cleaned.match(TABLE_CAPTION_RE);
          if (m) {
            label = `Table ${m[1]}`;
            caption = cleaned;
            break;
          }
        }
        if (!caption) {
          for (let fwd = k; fwd < Math.min(secLines.length, k + 3); fwd++) {
            const cleaned = stripInlineFormatting(secLines[fwd]);
            const m = cleaned.match(TABLE_CAPTION_RE);
            if (m) {
              label = `Table ${m[1]}`;
              caption = cleaned;
              break;
            }
          }
        }
        tables.push({
          id: `table-${tableCounter}`,
          label,
          page: sec.pageStart,
          sectionId: sec.id,
          caption: caption || label,
          markdown: tableLines.join("\n"),
        });
        li = k;
        continue;
      }
      li += 1;
    }
  }

  // Also include any Datalab-extracted images not referenced in markdown,
  // matching them to JSON figure metadata and unmatched captions on the same page.
  for (const imageKey of allImageKeys) {
    const cleanKey = registerImageKey(imageKey);
    if (!cleanKey) continue;
    figCounter += 1;
    const inferredPage = inferPageFromImageKey(cleanKey, pageCount, usesZeroIndexedPages);
    const jsonMeta = lookupJsonFigure(cleanKey, figCounter, inferredPage);
    const page = jsonMeta?.page ?? inferredPage ?? 1;

    let figNum = String(figCounter);
    let caption = jsonMeta?.caption || "";
    if (caption) {
      const m = stripInlineFormatting(caption).match(FIG_CAPTION_RE);
      if (m) figNum = m[1];
    } else {
      // Try matching an unused markdown caption on the same page
      for (const [numKey, info] of captionsByNumber.entries()) {
        if (!usedCaptionNums.has(numKey) && Math.abs(info.page - page) <= 1) {
          figNum = numKey.toUpperCase();
          caption = info.caption;
          usedCaptionNums.add(numKey);
          break;
        }
      }
    }

    figures.push({
      id: `fig-${figCounter}`,
      figureNumber: figNum,
      label: `Figure ${figNum}`,
      page,
      bbox: jsonMeta?.bbox ?? null,
      caption: caption || `Figure ${figNum}`,
      imageKey: cleanKey,
      visionStatus: "idle",
    });
  }

  // Extract bibliography references using the unified multi-format extractor
  const referencesFromSections: string[] = [];
  for (const sec of sections) {
    if (isBibliographyHeading(sec.title)) {
      referencesFromSections.push(...parseReferenceEntries(sec.markdown));
    }
  }
  const references =
    referencesFromSections.length > 0
      ? referencesFromSections.slice(0, 300)
      : extractPaperReferences({ sections, fullMarkdown: rawMarkdown });

  const frontMatter = inferFrontMatter(rawMarkdown, opts.fallbackTitle || "Untitled Paper");
  const bibtex = generateBibtex(frontMatter);
  const fullMarkdown = rawMarkdown;

  return {
    version: 2,
    frontMatter,
    bibtex,
    pageCount,
    tokenCount: estimateTokens(fullMarkdown),
    fullMarkdown,
    sections,
    equations,
    figures,
    tables,
    glossary: [],
    references,
  };
}
