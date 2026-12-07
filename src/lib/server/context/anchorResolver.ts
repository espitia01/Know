import type { PaperAST, PaperEquation, PaperFigure, PaperSection, PaperTable } from "@/lib/paper/schema";

export interface ResolvedAnchorContext {
  section: PaperSection | null;
  equations: PaperEquation[];
  figures: PaperFigure[];
  tables: PaperTable[];
  glossaryMatches: Array<{ symbol: string; meaning: string }>;
  renderedContext: string;
}

const EQ_REF_RE = /\b(?:Eq\.?|Equations?|Eqs\.?)\s*\(?(\d+(?:\.\d+)?)\)?/gi;
const FIG_REF_RE = /\b(?:Fig\.?|Figures?|Figs\.?)\s*(\d+[a-zA-Z]?)\b/gi;
const TABLE_REF_RE = /\b(?:Table|Tables)\s*(\d+[a-zA-Z]?)\b/gi;
const SEC_REF_RE = /\b(?:Section|Sec\.?)\s*(\d+(?:\.\d+)*)\b/gi;

function collectMatches(text: string, re: RegExp): string[] {
  const out = new Set<string>();
  const r = new RegExp(re.source, re.flags);
  let m: RegExpExecArray | null;
  while ((m = r.exec(text)) !== null) {
    if (m[1]) out.add(m[1].toLowerCase());
  }
  return Array.from(out);
}

/**
 * Automatically resolves cross-references inside a user's selected passage or question
 * (`Eq. (4)`, `Fig. 2`, `Table 1`, `Section 3`, plus Notation Glossary symbols)
 * directly against the PaperAST so the model receives exact grounded targets.
 */
export function resolveAnchorContext(
  ast: PaperAST,
  params: {
    text: string;
    sectionId?: string;
    page?: number;
    figureId?: string;
  }
): ResolvedAnchorContext {
  const needle = (params.text || "").trim();

  // 1. Locate containing section
  let section: PaperSection | null = null;
  if (params.sectionId) {
    section = ast.sections.find((s) => s.id === params.sectionId) ?? null;
  }
  if (!section && needle.length >= 16) {
    const probe = needle.slice(0, 80).toLowerCase();
    section = ast.sections.find((s) => s.markdown.toLowerCase().includes(probe)) ?? null;
  }
  if (!section && params.page) {
    section =
      ast.sections.find((s) => params.page! >= s.pageStart && params.page! <= s.pageEnd) ??
      null;
  }

  // 2. Resolve cited equations
  const eqNums = collectMatches(needle, EQ_REF_RE);
  const equations = ast.equations.filter((eq) => {
    const n = (eq.number || "").toLowerCase();
    return eqNums.includes(n) || eqNums.some((q) => eq.label.toLowerCase().includes(`(${q})`));
  });

  // 3. Resolve cited figures (plus explicit figureId)
  const figNums = collectMatches(needle, FIG_REF_RE);
  const figures = ast.figures.filter((fig) => {
    if (params.figureId && fig.id === params.figureId) return true;
    const n = fig.figureNumber.toLowerCase();
    return figNums.includes(n) || figNums.some((q) => q.startsWith(n));
  });

  // 4. Resolve cited tables
  const tableNums = collectMatches(needle, TABLE_REF_RE);
  const tables = ast.tables.filter((t) =>
    tableNums.some((n) => t.label.toLowerCase().includes(`table ${n}`))
  );

  // 5. Referenced sections
  const secNums = collectMatches(needle, SEC_REF_RE);
  const referencedSections = ast.sections.filter(
    (s) => s.number && secNums.includes(s.number.toLowerCase()) && s.id !== section?.id
  );

  // 6. Glossary symbol matches
  const glossaryMatches = ast.glossary
    .filter((term) => term.symbol.length >= 1 && needle.includes(term.symbol))
    .slice(0, 12);

  // Build crisp context addendum for the user turn
  const parts: string[] = [];
  if (section) {
    parts.push(
      `### Active Section (${section.id}: ${section.number ? `${section.number} ` : ""}${section.title}, p.${section.pageStart}–${section.pageEnd})\n${section.markdown.slice(0, 3500)}`
    );
  }
  if (equations.length > 0) {
    parts.push(
      "### Referenced Equations\n" +
        equations
          .slice(0, 6)
          .map(
            (e) =>
              `- **${e.label}** [${e.id}, p.${e.page}]: \`${e.tex}\`\n  Context: ${e.contextSnippet.slice(0, 260)}`
          )
          .join("\n")
    );
  }
  if (figures.length > 0) {
    parts.push(
      "### Referenced Figures\n" +
        figures
          .slice(0, 4)
          .map(
            (f) =>
              `- **${f.label}** [${f.id}, p.${f.page}]: ${f.caption}` +
              (f.visionSummary ? `\n  Cached visual analysis: ${f.visionSummary}` : "")
          )
          .join("\n")
    );
  }
  if (tables.length > 0) {
    parts.push(
      "### Referenced Tables\n" +
        tables
          .slice(0, 3)
          .map((t) => `#### ${t.label} [${t.id}, p.${t.page}]\n${t.caption}\n${t.markdown.slice(0, 1200)}`)
          .join("\n\n")
    );
  }
  if (referencedSections.length > 0) {
    parts.push(
      "### Cross-Referenced Sections\n" +
        referencedSections
          .slice(0, 2)
          .map((s) => `#### ${s.number} ${s.title} [${s.id}, p.${s.pageStart}]\n${s.markdown.slice(0, 1600)}`)
          .join("\n\n")
    );
  }
  if (glossaryMatches.length > 0) {
    parts.push(
      "### Matching Notation\n" +
        glossaryMatches.map((g) => `- \`${g.symbol}\`: ${g.meaning}`).join("\n")
    );
  }

  return {
    section,
    equations,
    figures,
    tables,
    glossaryMatches,
    renderedContext: parts.join("\n\n"),
  };
}
