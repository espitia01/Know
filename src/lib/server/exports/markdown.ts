import { blocksToPlainText, type ExportBundleInput } from "@/lib/server/exports/types";

export function buildMarkdownExport(input: ExportBundleInput): string {
  const { ast, summary, preReading, assumptions, notes, highlights } = input;
  const parts: string[] = [`# ${ast.frontMatter.title}`];

  if (ast.frontMatter.authors.length > 0) {
    parts.push(`**Authors:** ${ast.frontMatter.authors.map((a) => a.name).join(", ")}`);
  }
  if (ast.frontMatter.venue || ast.frontMatter.year || ast.frontMatter.doi) {
    parts.push(
      [ast.frontMatter.venue, ast.frontMatter.year, ast.frontMatter.doi && `DOI: ${ast.frontMatter.doi}`]
        .filter(Boolean)
        .join(" • ")
    );
  }
  if (ast.frontMatter.abstract) {
    parts.push(`## Abstract\n\n${ast.frontMatter.abstract}`);
  }

  if (summary) {
    parts.push(`## Structured Summary\n\n> ${summary.oneLiner}`);
    if (summary.problemStatement.length > 0) {
      parts.push(`### Problem\n\n${blocksToPlainText(summary.problemStatement)}`);
    }
    if (summary.coreMethod.length > 0) {
      parts.push(`### Core Method\n\n${blocksToPlainText(summary.coreMethod)}`);
    }
    if (summary.keyResults.length > 0) {
      parts.push(`### Key Results\n\n${blocksToPlainText(summary.keyResults)}`);
    }
    if (summary.keyTakeaways.length > 0) {
      parts.push(
        `### Takeaways\n\n${summary.keyTakeaways.map((t) => `- ${t}`).join("\n")}`
      );
    }
  }

  if (preReading) {
    parts.push(
      `## Pre-Reading Prep\n\n- **Difficulty:** ${preReading.difficulty}\n- **Estimated Time:** ~${preReading.estimatedMinutes} min`
    );
    if (preReading.prerequisites.length > 0) {
      parts.push(
        preReading.prerequisites
          .map((p) => `### ${p.topic}\n${p.whyItMatters}\n\n${p.quickPrimer}`)
          .join("\n\n")
      );
    }
  }

  if (assumptions) {
    const lines: string[] = [];
    for (const a of assumptions.explicitAssumptions) {
      lines.push(`- **Explicit:** ${a.statement} *(If violated: ${a.impactIfViolated})*`);
    }
    for (const a of assumptions.implicitAssumptions) {
      lines.push(`- **Implicit (${a.severity}):** ${a.statement} — ${a.reasoning}`);
    }
    if (lines.length > 0) {
      parts.push(`## Assumptions Audit\n\n${lines.join("\n")}`);
    }
  }

  if (notes.length > 0) {
    parts.push(
      `## Personal Study Notes\n\n${notes.map((n) => `### ${n.title}\n\n${n.content}`).join("\n\n")}`
    );
  }

  if (highlights.length > 0) {
    parts.push(
      `## Highlights\n\n${highlights.map((h) => `- (p.${h.page}) "${h.quote}"`).join("\n")}`
    );
  }

  if (ast.bibtex) {
    parts.push(`## BibTeX\n\n\`\`\`bibtex\n${ast.bibtex}\n\`\`\``);
  }

  return parts.join("\n\n") + "\n";
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Generates a self-contained printable academic HTML study handout (ready for
 * browser Print -> Save as PDF) with KaTeX auto-render.
 */
export function buildPrintableHtmlExport(input: ExportBundleInput): string {
  const md = buildMarkdownExport(input);
  const title = escapeHtml(input.ast.frontMatter.title);
  const paragraphs = md
    .split(/\n{2,}/)
    .map((block) => {
      if (block.startsWith("# ")) return `<h1>${escapeHtml(block.slice(2))}</h1>`;
      if (block.startsWith("## ")) return `<h2>${escapeHtml(block.slice(3))}</h2>`;
      if (block.startsWith("### ")) return `<h3>${escapeHtml(block.slice(4))}</h3>`;
      if (block.startsWith("> ")) return `<blockquote>${escapeHtml(block.slice(2))}</blockquote>`;
      if (block.startsWith("```")) {
        const inner = block.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
        return `<pre><code>${escapeHtml(inner)}</code></pre>`;
      }
      if (block.startsWith("- ")) {
        const items = block
          .split("\n")
          .map((l) => `<li>${escapeHtml(l.replace(/^- /, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      return `<p>${escapeHtml(block).replace(/\n/g, "<br/>")}</p>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title} — Know Study Guide</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" />
  <style>
    body { font-family: Georgia, "Times New Roman", serif; max-width: 780px; margin: 2.5rem auto; padding: 0 1.5rem; color: #1c1917; line-height: 1.7; }
    h1, h2, h3 { font-family: system-ui, -apple-system, sans-serif; color: #0c0a09; letter-spacing: -0.02em; }
    h1 { font-size: 1.9rem; border-bottom: 1px solid #e7e5e4; padding-bottom: 0.75rem; }
    h2 { font-size: 1.3rem; margin-top: 2rem; }
    blockquote { border-left: 3px solid #78716c; margin: 1rem 0; padding: 0.25rem 1rem; color: #44403c; background: #fafaf9; }
    pre { background: #f5f5f4; padding: 0.85rem 1rem; border-radius: 6px; overflow-x: auto; font-size: 0.85rem; }
    @media print { body { margin: 0; max-width: none; } }
  </style>
</head>
<body>
${paragraphs}
</body>
</html>`;
}
