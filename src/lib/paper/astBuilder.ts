import { estimateTokens } from "@/lib/utils";
import { generateBibtex } from "@/lib/paper/bibtex";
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
const SECTION_NUM_RE = /^(\d+(?:\.\d+)*|[A-Z]\.\d*)\s+(.+)$/;
const DISPLAY_EQ_RE = /\$\$([\s\S]+?)\$\$/g;
const EQ_TAG_RE = /\\tag\{([^}]+)\}|\((\d+(?:\.\d+)?)\)\s*$/;
const IMG_MD_RE = /!\[([^\]]*)\]\(([^)]+)\)/g;
const FIG_CAPTION_RE = /^(?:Figure|Fig\.?)\s*(\d+[a-zA-Z]?)\s*[:.]\s*(.+)$/i;
const TABLE_CAPTION_RE = /^(?:Table)\s*(\d+[a-zA-Z]?)\s*[:.]\s*(.+)$/i;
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

function collectJsonFigureMetadata(
  root: DatalabConvertOutput["json"]
): Map<string, { page: number; bbox: [number, number, number, number] | null; caption: string }> {
  const map = new Map<
    string,
    { page: number; bbox: [number, number, number, number] | null; caption: string }
  >();
  if (!root || typeof root !== "object") return map;

  let figSeq = 0;

  function walk(node: DatalabBlock, currentPage: number) {
    const blockType = (node.block_type || "").toLowerCase();
    const page =
      typeof node.page === "number"
        ? node.page + 1
        : blockType === "page"
          ? currentPage + 1
          : currentPage;

    if (blockType === "figure" || blockType === "picture" || blockType === "figuregroup") {
      figSeq += 1;
      const bbox =
        Array.isArray(node.bbox) && node.bbox.length === 4
          ? ([
              Number(node.bbox[0]),
              Number(node.bbox[1]),
              Number(node.bbox[2]),
              Number(node.bbox[3]),
            ] as [number, number, number, number])
          : null;
      const caption = stripHtmlTags(node.markdown || node.text || node.html || "");
      map.set(`seq:${figSeq}`, { page: Math.max(1, page), bbox, caption });
      if (node.id) {
        map.set(node.id, { page: Math.max(1, page), bbox, caption });
      }
    }

    if (Array.isArray(node.children)) {
      let pageIdx = currentPage;
      for (const child of node.children) {
        if ((child.block_type || "").toLowerCase() === "page") {
          pageIdx += 1;
          walk(child, pageIdx);
        } else {
          walk(child, page);
        }
      }
    }
  }

  walk(root as DatalabBlock, 0);
  return map;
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
 * with hierarchical sections, numbered equations, figures (with bbox/caption),
 * tables, references, and BibTeX.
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

  const sections: PaperSection[] = [];
  const equations: PaperEquation[] = [];
  const figures: PaperFigure[] = [];
  const tables: PaperTable[] = [];
  const references: string[] = [];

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

  // Extract equations, figures, tables, and references per section
  let eqCounter = 0;
  let figCounter = 0;
  let tableCounter = 0;
  const seenImageKeys = new Set<string>();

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

    // 2. Figures & nearby captions
    const secLines = sec.markdown.split("\n");
    for (let li = 0; li < secLines.length; li++) {
      const line = secLines[li];
      const imgRegex = new RegExp(IMG_MD_RE.source, "g");
      let imgMatch: RegExpExecArray | null;
      while ((imgMatch = imgRegex.exec(line)) !== null) {
        const alt = imgMatch[1].trim();
        const imageKey = imgMatch[2].trim().replace(/^\.\//, "");
        if (!imageKey || seenImageKeys.has(imageKey)) continue;
        seenImageKeys.add(imageKey);
        figCounter += 1;

        let caption = alt;
        let figNum = String(figCounter);
        for (let look = li + 1; look <= Math.min(secLines.length - 1, li + 4); look++) {
          const candidate = secLines[look].trim();
          const capMatch = candidate.match(FIG_CAPTION_RE);
          if (capMatch) {
            figNum = capMatch[1];
            caption = candidate;
            break;
          }
        }

        const jsonMeta = jsonFigures.get(`seq:${figCounter}`);
        figures.push({
          id: `fig-${figCounter}`,
          figureNumber: figNum,
          label: `Figure ${figNum}`,
          page: jsonMeta?.page ?? sec.pageStart,
          bbox: jsonMeta?.bbox ?? null,
          caption: caption || jsonMeta?.caption || `Figure ${figNum}`,
          imageKey,
          visionStatus: "idle",
        });
      }
    }

    // 3. Markdown Tables
    let li = 0;
    while (li < secLines.length) {
      const line = secLines[li];
      if (/^\s*\|.*\|\s*$/.test(line) && li + 1 < secLines.length && /^\s*\|?\s*:?-{2,}/.test(secLines[li + 1])) {
        const tableLines = [line, secLines[li + 1]];
        let k = li + 2;
        while (k < secLines.length && /^\s*\|.*\|\s*$/.test(secLines[k])) {
          tableLines.push(secLines[k]);
          k += 1;
        }
        tableCounter += 1;
        let caption = "";
        let label = `Table ${tableCounter}`;
        for (let back = Math.max(0, li - 3); back < li; back++) {
          const m = secLines[back].trim().match(TABLE_CAPTION_RE);
          if (m) {
            label = `Table ${m[1]}`;
            caption = secLines[back].trim();
            break;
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

    // 4. References section entries
    if (
      /^(references|bibliography|works cited|literature cited|notes and references)\b/i.test(
        sec.title.trim()
      )
    ) {
      const cleaned = sec.markdown
        .replace(/^#{1,4}\s+.*$/gm, "")
        .replace(/\r\n/g, "\n")
        .trim();
      let refEntries = cleaned
        .split(/\n(?=\s*(?:\[\d+\]|\d+\.\s+|- ))/)
        .map((r) => r.replace(/\s+/g, " ").trim())
        .filter((r) => r.length > 20);
      if (refEntries.length <= 1) {
        refEntries = cleaned
          .split(/\n{2,}/)
          .map((r) => r.replace(/\s+/g, " ").trim())
          .filter((r) => r.length > 20);
      }
      references.push(
        ...refEntries
          .map((r) => r.replace(/^(?:\[\d+\]|\d+\.|-)\s*/, "").trim())
          .filter((r) => r.length > 15)
          .slice(0, 250)
      );
    }
  }

  // Also include any Datalab-extracted images not referenced in markdown
  for (const imageKey of Object.keys(datalab.images || {})) {
    if (seenImageKeys.has(imageKey)) continue;
    seenImageKeys.add(imageKey);
    figCounter += 1;
    const jsonMeta = jsonFigures.get(`seq:${figCounter}`);
    figures.push({
      id: `fig-${figCounter}`,
      figureNumber: String(figCounter),
      label: `Figure ${figCounter}`,
      page: jsonMeta?.page ?? 1,
      bbox: jsonMeta?.bbox ?? null,
      caption: jsonMeta?.caption || `Figure ${figCounter}`,
      imageKey,
      visionStatus: "idle",
    });
  }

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
