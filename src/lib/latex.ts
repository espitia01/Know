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
 * Extracts a clean list of references from an already-parsed PaperAST,
 * falling back to scanning bibliography-like sections if `ast.references`
 * was empty on older ingested papers.
 */
export function extractPaperReferences(ast: {
  references?: string[];
  sections?: Array<{ title: string; markdown: string }>;
}): string[] {
  if (ast.references && ast.references.length > 0) {
    return ast.references;
  }
  const sections = ast.sections ?? [];
  const refSection = sections.find((s) =>
    /^(references|bibliography|works cited|literature cited|notes and references)\b/i.test(
      s.title.trim()
    )
  );
  if (!refSection) return [];
  return parseReferenceEntries(refSection.markdown);
}

/**
 * Splits a markdown bibliography section into individual reference strings,
 * handling [1], 1., bulleted, and blank-line separated Nature/PRL formats.
 */
export function parseReferenceEntries(markdown: string): string[] {
  const cleaned = markdown
    .replace(/^#{1,4}\s+.*$/gm, "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!cleaned) return [];

  // Try numbered/bracketed split first: [1], 1. , -
  let entries = cleaned
    .split(/\n(?=\s*(?:\[\d+\]|\d+\.\s+|- ))/)
    .map((r) => r.replace(/\s+/g, " ").trim())
    .filter((r) => r.length > 20);

  // Fallback for blank-line-separated citations (common in Nature/Science OCR)
  if (entries.length <= 1) {
    entries = cleaned
      .split(/\n{2,}/)
      .map((r) => r.replace(/\s+/g, " ").trim())
      .filter((r) => r.length > 20);
  }

  return entries
    .map((r) => r.replace(/^(?:\[\d+\]|\d+\.|-)\s*/, "").trim())
    .filter((r) => r.length > 15)
    .slice(0, 250);
}
