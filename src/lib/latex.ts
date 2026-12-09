/**
 * Normalizes LaTeX math delimiters in LLM-generated markdown so `remark-math`
 * + `rehype-katex` renders every equation cleanly while preserving fenced code
 * blocks and inline code spans untouched.
 */
function tightenInlineDollarPairs(text: string): string {
  // Split around display math $$...$$ first so we only inspect prose & single-$ spans
  const parts = text.split(/(\$\$[\s\S]*?\$\$)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // display math block
      // Match sequential single unescaped $...$ pairs left-to-right on the same line
      return part.replace(
        /(?<!\\)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\$)/g,
        (full, inner: string) => {
          // Do not mutate currency ranges like "$5 and $10"
          if (/^\d[\d,.]*(?:\s+\w)/.test(inner.trim())) return full;
          return `$${inner.trim()}$`;
        }
      );
    })
    .join("");
}

export function normalizeMathDelimiters(input: string): string {
  if (!input) return "";

  // Split around fenced code blocks and inline code spans so we never touch code
  const segments = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // code block or inline code
      const converted = seg
        // Recover accidental LLM-leaked `{ type: "math", display: false, tex: "..." }` inside strings
        .replace(
          /\{\s*"?type"?\s*:\s*"math"\s*,\s*"?display"?\s*:\s*(true|false)\s*,\s*"?tex"?\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g,
          (_m, displayFlag: string, rawTex: string) => {
            const tex = rawTex.replace(/\\\\/g, "\\").replace(/\\"/g, '"').trim();
            return displayFlag === "true" ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
          }
        )
        // Convert harmless OCR HTML sub/sup/italic/bold tags (e.g. MoS<sub>2</sub>, m s<sup>-1</sup>)
        // strictly when inner content has no nested tags, preserving XSS safety.
        .replace(/<sub>([^<>]{1,24})<\/sub>/gi, (_m, inner: string) => `$_{${inner.trim()}}$`)
        .replace(/<sup>([^<>]{1,24})<\/sup>/gi, (_m, inner: string) => `$^{${inner.trim()}}$`)
        .replace(/<(?:i|em)>([^<>]{1,160})<\/(?:i|em)>/gi, (_m, inner: string) => `*${inner}*`)
        .replace(/<(?:b|strong)>([^<>]{1,160})<\/(?:b|strong)>/gi, (_m, inner: string) => `**${inner}**`)
        // Convert \[ ... \] display math to $$ ... $$
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `\n$$\n${inner.trim()}\n$$\n`)
        // Convert \( ... \) inline math to $ ... $
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `$${inner.trim()}$`);
      return tightenInlineDollarPairs(converted);
    })
    .join("");
}

/**
 * Strips leading section numbers (Arabic, dotted, Roman numerals, or appendix letters)
 * and formatting wrappers so bibliography / appendix headings are detected reliably.
 */
export function normalizeHeadingTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/<[^>]+>/g, "")
    .trim()
    .replace(/^(?:(?:\d+(?:\.\d+)*)|(?:[IVXLCDM]+)|(?:[A-Z](?:\.\d+)?))\.?\s+/, "")
    .replace(/[:.\s]+$/, "")
    .trim();
}

const BIBLIOGRAPHY_HEADING_RE =
  /^(?:references|bibliography|works cited|literature cited|literature|cited works|notes and references|references and notes|references & notes|selected references|reference list|citations)\b/i;

const POST_BIBLIOGRAPHY_HEADING_RE =
  /^(?:appendix|appendices|supplementary|supplemental|extended data|acknowledg(?:e)?ments?|author contributions|competing interests|ethics statement|broader impact|reproducibility|checklist|biography|biographies|about the authors)\b/i;

export function isBibliographyHeading(title: string): boolean {
  const normalized = normalizeHeadingTitle(title);
  return BIBLIOGRAPHY_HEADING_RE.test(normalized);
}

export function isPostBibliographyHeading(title: string): boolean {
  const normalized = normalizeHeadingTitle(title);
  return POST_BIBLIOGRAPHY_HEADING_RE.test(normalized);
}

/**
 * Extracts structured linkable metadata (DOI, arXiv ID, URL, year) from a single
 * bibliography reference string.
 */
export interface ParsedReferenceMetadata {
  doi: string | null;
  arxivId: string | null;
  url: string | null;
  year: string | null;
}

export function parseReferenceMetadata(ref: string): ParsedReferenceMetadata {
  const doiMatch = ref.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/i);
  const doi = doiMatch ? doiMatch[1].replace(/[.,;)\]]+$/, "") : null;

  const arxivMatch = ref.match(/\barXiv(?:\s*preprint)?\s*(?:arXiv)?\s*:?\s*(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})\b/i);
  const arxivId = arxivMatch ? arxivMatch[1].replace(/[.,;)\]]+$/, "") : null;

  const urlMatch = ref.match(/https?:\/\/[^\s)\]>"']+/i);
  let url = urlMatch ? urlMatch[0].replace(/[.,;)\]]+$/, "") : null;
  // Avoid duplicating DOI/arXiv URLs as generic URLs
  if (url && ((doi && url.includes(doi)) || (arxivId && url.toLowerCase().includes(arxivId.toLowerCase())))) {
    url = null;
  }

  const yearMatch = ref.match(/\((19\d{2}|20[0-3]\d)[a-z]?\)|\b(19\d{2}|20[0-3]\d)\b/);
  const year = yearMatch ? (yearMatch[1] || yearMatch[2] || null) : null;

  return { doi, arxivId, url, year };
}

/**
 * Heuristic check for whether a line begins a new Author-Year bibliography entry
 * (e.g., APA, NeurIPS, ICML, ACL, ACM styles like "Vaswani, A., Shazeer, N. (2017)...").
 */
const AUTHOR_START_RE =
  /^(?:[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'\-]{1,28}(?:\s+(?:van|von|de|del|der|la|le|da|di|du))?(?:\s+[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'\-]{1,28})?,\s*(?:[A-Z]\.|\b[A-Z][a-z]+)|[A-Z]\.\s*[A-Z]?\.\s*[A-Z][a-z]{2,})/;

function cleanReferenceLine(line: string): string {
  return line
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:li|p|div|ol|ul|span)[^>]*>/gi, "\n")
    .replace(/<\/?a[^>]*>/gi, "")
    .replace(/^\s*[-*•]\s+/, "")
    .trim();
}

/**
 * Splits a markdown bibliography section into individual reference strings,
 * handling [1], 1., (1), 1), bulleted, blank-line separated Nature/PRL,
 * HTML list OCR, and single-newline APA/NeurIPS author-year formats.
 */
export function parseReferenceEntries(markdown: string): string[] {
  const preCleaned = markdown
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}\s+.*$/gm, "")
    .replace(/^\*{2}(?:references|bibliography|works cited|literature cited)\*{2}\s*$/gim, "")
    .replace(/<\/?(?:ol|ul)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<\/?(?:p|div)[^>]*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, (tag) => {
      // Preserve harmless sub/sup/i/b tags handled by normalizeMathDelimiters
      return /^<\/?(?:sub|sup|i|em|b|strong)>$/i.test(tag) ? tag : "";
    })
    .trim();

  if (!preCleaned) return [];

  // Remove standalone page-number lines (e.g. "14" or "- 14 -")
  const filteredLines = preCleaned
    .split("\n")
    .filter((l) => !/^\s*(?:[-–—]?\s*\d{1,3}\s*[-–—]?)\s*$/.test(l));
  const cleaned = filteredLines.join("\n").trim();
  if (!cleaned) return [];

  // Strategy 1: Explicit numbered/bracketed/bulleted markers at start of line
  // Matches: [1], [12], 1. , 1) , (1) , - , * , •
  // Deliberately avoids splitting on 4-digit years like "2017."
  let entries = cleaned
    .split(/\n(?=\s*(?:\[\d{1,3}\]|\(\d{1,3}\)|\d{1,3}[.)]\s+|[-*•]\s+))/)
    .map((r) => r.replace(/\s+/g, " ").trim())
    .filter((r) => r.length > 20);

  // Strategy 2: Blank-line-separated citations (Nature / Science / PRL / NeurIPS)
  if (entries.length <= 1) {
    entries = cleaned
      .split(/\n{2,}/)
      .map((r) => r.replace(/\s+/g, " ").trim())
      .filter((r) => r.length > 20);
  }

  // Strategy 3: Inline numbered entries collapsed onto a single paragraph (e.g. "[1] ... [2] ...")
  if (entries.length <= 1 && /\[\d{1,3}\]\s+[A-Z]/.test(cleaned)) {
    const inlineBracketed = cleaned
      .split(/(?=\[\d{1,3}\]\s+[A-Z])/)
      .map((r) => r.replace(/\s+/g, " ").trim())
      .filter((r) => r.length > 20);
    if (inlineBracketed.length > entries.length) {
      entries = inlineBracketed;
    }
  }

  // Strategy 4: Single-newline APA / ICML / ACL author-year bibliography
  if (entries.length <= 1) {
    const rawLines = cleaned
      .split("\n")
      .map((l) => cleanReferenceLine(l))
      .filter((l) => l.length > 0);
    if (rawLines.length >= 2) {
      const grouped: string[] = [];
      for (const line of rawLines) {
        const prev = grouped[grouped.length - 1];
        const prevLooksComplete =
          !prev ||
          /(?:\.|(?:\b(?:19|20)\d{2}\)?\.?)|https?:\/\/\S+|10\.\d{4,9}\/\S+|arXiv:\S+)$/i.test(
            prev
          );
        if (prev && !(prevLooksComplete && AUTHOR_START_RE.test(line))) {
          // Join wrapped continuation line
          grouped[grouped.length - 1] = `${prev.replace(/-$/, "")} ${line}`.replace(/\s+/g, " ");
        } else {
          grouped.push(line);
        }
      }
      const authorEntries = grouped.filter((r) => r.length > 24);
      if (authorEntries.length > entries.length) {
        entries = authorEntries;
      }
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

/**
 * Extracts a clean list of references from an already-parsed PaperAST,
 * falling back to scanning bibliography-like sections or raw fullMarkdown if
 * `ast.references` was empty (including on older ingested papers).
 */
export function extractPaperReferences(ast: {
  references?: string[];
  sections?: Array<{ title: string; number?: string; markdown: string }>;
  fullMarkdown?: string;
}): string[] {
  if (ast.references && ast.references.length > 0) {
    return ast.references;
  }

  const sections = ast.sections ?? [];
  const startIdx = sections.findIndex((s) => isBibliographyHeading(s.title));
  if (startIdx !== -1) {
    const collected: string[] = [sections[startIdx].markdown];
    // Include continuation blocks if references were split across headers before an Appendix
    for (let i = startIdx + 1; i < sections.length; i++) {
      const nextTitle = sections[i].title.trim();
      if (isPostBibliographyHeading(nextTitle)) break;
      // Stop if another top-level numbered section begins (not a continuation)
      if (/^(?:\d+|[A-Z])\b/.test(sections[i].number || "")) break;
      if (isBibliographyHeading(nextTitle)) {
        collected.push(sections[i].markdown);
      } else {
        break;
      }
    }
    const parsed = parseReferenceEntries(collected.join("\n\n"));
    if (parsed.length > 0) return parsed;
  }

  // Fallback: scan fullMarkdown for bold or standalone "References" / "Bibliography" header
  if (ast.fullMarkdown) {
    const match = ast.fullMarkdown.match(
      /(?:^|\n)\s*(?:#{1,6}\s+|\*{2}|__)?(?:(?:\d+|[IVXLCDM]+)\.?\s+)?(?:references|bibliography|works cited|literature cited|notes and references)(?:\*{2}|__)?\s*:?\s*\n([\s\S]+)$/i
    );
    if (match?.[1]) {
      // Stop before any Appendix / Supplementary section heading
      const tail = match[1].split(
        /\n#{1,4}\s+(?:[A-Z]\.?\s+)?(?:appendix|appendices|supplementary|supplemental|extended data|acknowledg)/i
      )[0];
      const parsed = parseReferenceEntries(tail);
      if (parsed.length > 0) return parsed;
    }
  }

  return [];
}
