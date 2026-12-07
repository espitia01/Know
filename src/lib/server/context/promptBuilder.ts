import type { PaperAST } from "@/lib/paper/schema";
import { GROUNDED_STRUCTURED_RULES } from "@/lib/server/ai/prompts";
import type { RetrievedChunk } from "@/lib/server/context/retriever";

export const FULL_PAPER_CACHE_TOKEN_THRESHOLD = 100_000;

export interface BuiltPaperPrompt {
  mode: "full_paper_cache" | "section_rag";
  systemPrefix: string;
}

function buildManifestBlock(ast: PaperAST): string {
  const fm = ast.frontMatter;
  const lines: string[] = [
    `# Paper Metadata`,
    `Title: ${fm.title}`,
  ];
  if (fm.authors.length > 0) {
    lines.push(`Authors: ${fm.authors.map((a) => a.name).join(", ")}`);
  }
  if (fm.venue || fm.year) {
    lines.push(`Venue/Year: ${[fm.venue, fm.year].filter(Boolean).join(" • ")}`);
  }
  if (fm.abstract) {
    lines.push(`Abstract: ${fm.abstract}`);
  }

  if (ast.sections.length > 0) {
    lines.push(
      "\n## Table of Contents (use exact IDs in citations)\n" +
        ast.sections
          .map(
            (s) =>
              `- [${s.id}] ${s.number ? `${s.number} ` : ""}${s.title} (p.${s.pageStart}–${s.pageEnd})`
          )
          .join("\n")
    );
  }

  if (ast.glossary.length > 0) {
    lines.push(
      "\n## Notation Glossary\n" +
        ast.glossary.map((g) => `- ${g.symbol}: ${g.meaning}`).join("\n")
    );
  }

  if (ast.figures.length > 0) {
    lines.push(
      "\n## Figure Catalog\n" +
        ast.figures
          .map(
            (f) =>
              `- [${f.id}] ${f.label} (p.${f.page}): ${f.caption}` +
              (f.visionSummary ? ` | Visual summary: ${f.visionSummary}` : "")
          )
          .join("\n")
    );
  }

  if (ast.equations.length > 0) {
    lines.push(
      "\n## Equation Index\n" +
        ast.equations
          .slice(0, 60)
          .map((e) => `- [${e.id}] ${e.label} (${e.sectionId}, p.${e.page}): ${e.tex.slice(0, 140)}`)
          .join("\n")
    );
  }

  return lines.join("\n");
}

/**
 * Builds a deterministic, cache-optimized system prompt for a paper:
 * - Tier 1 (<= 100k tokens, ~95% of papers): sends the ENTIRE structured paper in a
 *   byte-identical prefix so Alibaba Qwen Context Caching hits across all follow-up
 *   selections, summaries, and Q&A turns (~80–90% cheaper, zero context loss).
 * - Tier 3 (> 100k tokens, e.g., theses/books): sends the full manifest + TOC + glossary
 *   + top retrieved section-aware chunks.
 */
export function buildPaperSystemPrompt(
  ast: PaperAST,
  opts: { retrievedChunks?: RetrievedChunk[] } = {}
): BuiltPaperPrompt {
  const manifest = buildManifestBlock(ast);

  if (ast.tokenCount <= FULL_PAPER_CACHE_TOKEN_THRESHOLD) {
    const body = ast.sections
      .map(
        (s) =>
          `<!-- ${s.id} | p.${s.pageStart}-${s.pageEnd} -->\n${s.markdown}`
      )
      .join("\n\n");

    return {
      mode: "full_paper_cache",
      systemPrefix: [
        "You are Know, a rigorous academic study assistant helping a reader deeply understand a scientific paper.",
        GROUNDED_STRUCTURED_RULES,
        manifest,
        "## Full Structured Paper",
        body,
      ].join("\n\n"),
    };
  }

  const chunksText =
    opts.retrievedChunks && opts.retrievedChunks.length > 0
      ? opts.retrievedChunks.map((c) => c.text).join("\n\n---\n\n")
      : ast.sections
          .slice(0, 5)
          .map((s) => s.markdown.slice(0, 3000))
          .join("\n\n---\n\n");

  return {
    mode: "section_rag",
    systemPrefix: [
      "You are Know, a rigorous academic study assistant helping a reader deeply understand a long scientific document.",
      GROUNDED_STRUCTURED_RULES,
      manifest,
      "## Retrieved Relevant Sections",
      chunksText,
    ].join("\n\n"),
  };
}
