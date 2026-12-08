import { normalizeMathDelimiters } from "@/lib/latex";
import { blocksToPlainText, type ExportBundleInput } from "@/lib/server/exports/types";

export function buildMarkdownExport(input: ExportBundleInput): string {
  const {
    ast,
    summary,
    preReading,
    assumptions,
    exercise,
    selectionThreads = [],
    qaTurns = [],
    figureAnalyses = [],
    references = [],
    notes,
    highlights,
  } = input;
  const parts: string[] = [`# ${ast.frontMatter.title}`];

  if (ast.frontMatter.authors.length > 0) {
    parts.push(`**Authors:** ${ast.frontMatter.authors.map((a) => a.name).join(", ")}`);
  }
  if (ast.frontMatter.venue || ast.frontMatter.year || ast.frontMatter.doi) {
    parts.push(
      [
        ast.frontMatter.venue,
        ast.frontMatter.year,
        ast.frontMatter.doi && `DOI: ${ast.frontMatter.doi}`,
      ]
        .filter(Boolean)
        .join(" • ")
    );
  }
  if (ast.frontMatter.abstract) {
    parts.push(`## Abstract\n\n${ast.frontMatter.abstract}`);
  }

  // 1. Summary Tab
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
    if (summary.limitations && summary.limitations.length > 0) {
      parts.push(
        `### Limitations\n\n${summary.limitations.map((l) => `- ${l}`).join("\n")}`
      );
    }
    if (summary.keyTakeaways.length > 0) {
      parts.push(
        `### Takeaways\n\n${summary.keyTakeaways.map((t) => `- ${t}`).join("\n")}`
      );
    }
  }

  // 2. Prepare (Pre-Reading) Tab
  if (preReading) {
    parts.push(
      `## Pre-Reading Prep\n\n- **Difficulty:** ${preReading.difficulty}\n- **Estimated Time:** ~${preReading.estimatedMinutes} min`
    );
    if (preReading.prerequisites.length > 0) {
      parts.push(
        preReading.prerequisites
          .map((p) => `### ${p.topic}\n\n${p.whyItMatters}\n\n${p.quickPrimer}`)
          .join("\n\n")
      );
    }
    if (preReading.keyNotation && preReading.keyNotation.length > 0) {
      parts.push(
        `### Key Notation\n\n${preReading.keyNotation
          .map((n) => `- $${n.symbolTex}$ — ${n.meaning}`)
          .join("\n")}`
      );
    }
    if (preReading.readingRoadmap && preReading.readingRoadmap.length > 0) {
      parts.push(
        `### Recommended Reading Roadmap\n\n${preReading.readingRoadmap
          .map((r, i) => `${i + 1}. **${r.sectionLabel}**: ${r.focus}`)
          .join("\n")}`
      );
    }
  }

  // 3. Assumptions Audit Tab
  if (assumptions) {
    const lines: string[] = [];
    for (const a of assumptions.explicitAssumptions) {
      lines.push(`- **Explicit:** ${a.statement} *(If violated: ${a.impactIfViolated})*`);
    }
    for (const a of assumptions.implicitAssumptions) {
      lines.push(`- **Implicit (${a.severity}):** ${a.statement} — ${a.reasoning}`);
    }
    if (assumptions.methodologicalLimits && assumptions.methodologicalLimits.length > 0) {
      for (const m of assumptions.methodologicalLimits) {
        lines.push(`- **Methodological Limit:** ${m}`);
      }
    }
    if (lines.length > 0) {
      parts.push(`## Assumptions Audit\n\n${lines.join("\n")}`);
    }
  }

  // 4. Selection Explanations & Derivations Tab
  if (selectionThreads.length > 0) {
    const selSections = selectionThreads.map((sel, idx) => {
      const header = `### ${idx + 1}. ${sel.title} (${sel.action.replace("_", " ")}${sel.page ? `, p.${sel.page}` : ""})`;
      const quote = `> "${sel.selectedText}"`;
      const primary = sel.turns[0] ? blocksToPlainText(sel.turns[0].blocks) : "";
      const followUps = sel.turns
        .slice(1)
        .map((fu) => `**Follow-up:** ${fu.q}\n\n${blocksToPlainText(fu.blocks)}`)
        .join("\n\n");
      return [header, quote, primary, followUps].filter(Boolean).join("\n\n");
    });
    parts.push(`## Selection Explanations & Derivations\n\n${selSections.join("\n\n")}`);
  }

  // 5. Q&A Tab
  if (qaTurns.length > 0) {
    const qaSections = qaTurns.map((turn, idx) => {
      const answer = blocksToPlainText(turn.blocks);
      return `### Q${idx + 1}: ${turn.q}\n\n${answer}`;
    });
    parts.push(`## Paper Q&A\n\n${qaSections.join("\n\n")}`);
  }

  // 6. Figures Tab
  if (figureAnalyses.length > 0) {
    const figSections = figureAnalyses.map((fig) => {
      const chunk: string[] = [`### ${fig.label} (p.${fig.page})`, `> ${fig.caption}`];
      if (fig.takeaway) chunk.push(`**Takeaway:** ${fig.takeaway}`);
      if (fig.variables && fig.variables.length > 0) {
        chunk.push(`**Variables / Axes:** ${fig.variables.join(", ")}`);
      }
      if (fig.blocks && fig.blocks.length > 0) {
        chunk.push(blocksToPlainText(fig.blocks));
      } else if (fig.visionSummary) {
        chunk.push(fig.visionSummary);
      }
      return chunk.join("\n\n");
    });
    parts.push(`## Figure Analyses\n\n${figSections.join("\n\n")}`);
  }

  // 7. Practice (Derivation Exercise) Tab
  if (exercise) {
    const exParts: string[] = [
      `## Derivation Practice: ${exercise.title}`,
      `**Goal:** ${exercise.goal}`,
    ];
    if (exercise.startingPoint && exercise.startingPoint.length > 0) {
      exParts.push(`### Starting Point\n\n${blocksToPlainText(exercise.startingPoint)}`);
    }
    for (const step of exercise.steps ?? []) {
      const stepLines = [
        `### Step ${step.stepNumber}`,
        `**Prompt:** ${step.prompt}`,
        step.hint ? `**Hint:** ${step.hint}` : "",
        step.solutionBlocks?.length ? blocksToPlainText(step.solutionBlocks) : "",
      ].filter(Boolean);
      exParts.push(stepLines.join("\n\n"));
    }
    if (exercise.takeaway) {
      exParts.push(`**Takeaway:** ${exercise.takeaway}`);
    }
    parts.push(exParts.join("\n\n"));
  }

  // 8. Personal Study Notes Tab
  if (notes.length > 0) {
    parts.push(
      `## Personal Study Notes\n\n${notes
        .map((n) => `### ${n.title}\n\n${n.content}`)
        .join("\n\n")}`
    );
  }

  // 9. PDF Highlights
  if (highlights.length > 0) {
    parts.push(
      `## Highlights\n\n${highlights.map((h) => `- (p.${h.page}) "${h.quote}"`).join("\n")}`
    );
  }

  // 10. References Cited Tab
  if (references.length > 0) {
    parts.push(
      `## References Cited\n\n${references
        .map((r, i) => `- [${i + 1}] ${r}`)
        .join("\n")}`
    );
  }

  if (ast.bibtex) {
    parts.push(`## BibTeX\n\n\`\`\`bibtex\n${ast.bibtex}\n\`\`\``);
  }

  return normalizeMathDelimiters(parts.join("\n\n")) + "\n";
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Safely renders inline bold, italic, and code spans AFTER HTML escaping so
 * untrusted tags can never be injected. Math delimiters ($...$, $$...$$) are
 * preserved verbatim for KaTeX auto-render.
 */
function formatInlineEscaped(raw: string): string {
  const escaped = escapeHtml(raw);
  const codeSpans: string[] = [];
  const withPlaceholders = escaped.replace(/`([^`\n]+)`/g, (_m, inner: string) => {
    const idx = codeSpans.push(`<code>${inner}</code>`) - 1;
    return `@@CODE_${idx}@@`;
  });
  const formatted = withPlaceholders
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  return formatted.replace(/@@CODE_(\d+)@@/g, (_m, i: string) => codeSpans[Number(i)] ?? "");
}

/**
 * Generates a self-contained printable academic HTML study handout (ready for
 * browser Print -> Save as PDF) with KaTeX auto-render, matching every tab in
 * the Analysis Pane.
 */
export function buildPrintableHtmlExport(input: ExportBundleInput): string {
  const md = buildMarkdownExport(input);
  const title = escapeHtml(input.ast.frontMatter.title);
  const paragraphs = md
    .split(/\n{2,}/)
    .map((block) => {
      if (block.startsWith("# ")) return `<h1>${formatInlineEscaped(block.slice(2))}</h1>`;
      if (block.startsWith("## ")) return `<h2>${formatInlineEscaped(block.slice(3))}</h2>`;
      if (block.startsWith("### ")) return `<h3>${formatInlineEscaped(block.slice(4))}</h3>`;
      if (block.startsWith("> ")) return `<blockquote>${formatInlineEscaped(block.slice(2))}</blockquote>`;
      if (block.startsWith("```")) {
        const inner = block.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
        return `<pre><code>${escapeHtml(inner)}</code></pre>`;
      }
      if (block.startsWith("- ")) {
        const items = block
          .split("\n")
          .map((l) => `<li>${formatInlineEscaped(l.replace(/^- /, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      if (/^\d+\.\s+/.test(block)) {
        const items = block
          .split("\n")
          .map((l) => `<li>${formatInlineEscaped(l.replace(/^\d+\.\s+/, ""))}</li>`)
          .join("");
        return `<ol>${items}</ol>`;
      }
      return `<p>${formatInlineEscaped(block).replace(/\n/g, "<br/>")}</p>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title} — Know Study Guide</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" crossorigin="anonymous" />
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.js" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/contrib/auto-render.min.js" crossorigin="anonymous"
    onload="renderMathInElement(document.body, { delimiters: [{left: '$$', right: '$$', display: true}, {left: '$', right: '$', display: false}, {left: '\\\\(', right: '\\\\)', display: false}, {left: '\\\\[', right: '\\\\]', display: true}], throwOnError: false });"></script>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; max-width: 780px; margin: 2.5rem auto; padding: 0 1.5rem; color: #1c1917; line-height: 1.7; }
    h1, h2, h3 { font-family: system-ui, -apple-system, sans-serif; color: #0c0a09; letter-spacing: -0.02em; }
    h1 { font-size: 1.9rem; border-bottom: 1px solid #e7e5e4; padding-bottom: 0.75rem; }
    h2 { font-size: 1.3rem; margin-top: 2rem; border-bottom: 1px solid #f5f5f4; padding-bottom: 0.35rem; }
    blockquote { border-left: 3px solid #78716c; margin: 1rem 0; padding: 0.25rem 1rem; color: #44403c; background: #fafaf9; }
    code { background: #f5f5f4; padding: 0.1rem 0.3rem; border-radius: 3px; font-size: 0.88em; }
    pre { background: #f5f5f4; padding: 0.85rem 1rem; border-radius: 6px; overflow-x: auto; font-size: 0.85rem; }
    pre code { background: transparent; padding: 0; }
    @media print { body { margin: 0; max-width: none; } }
  </style>
</head>
<body>
${paragraphs}
</body>
</html>`;
}
