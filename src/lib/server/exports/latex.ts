import { normalizeMathDelimiters } from "@/lib/latex";
import type { ContentBlock } from "@/lib/server/ai/schemas";
import type { ExportBundleInput } from "@/lib/server/exports/types";

function escapeLatexRaw(text: string): string {
  return text
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([#$%&_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

/**
 * Escapes prose for LaTeX while preserving inline `$...$` and display `$$...$$`
 * math expressions and converting basic Markdown bold/italic cleanly.
 */
function escapeLatexPreservingMath(raw: string): string {
  const normalized = normalizeMathDelimiters(raw || "");
  const segments = normalized.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) {
        if (seg.startsWith("$$") && seg.endsWith("$$")) {
          return `\\[\n${seg.slice(2, -2).trim()}\n\\]`;
        }
        return seg; // Keep inline $...$ verbatim for LaTeX math mode
      }
      const escaped = escapeLatexRaw(seg);
      return escaped
        .replace(/\*\*([^*\n]+)\*\*/g, "\\textbf{$1}")
        .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1\\emph{$2}");
    })
    .join("");
}

function blocksToLatex(blocks: ContentBlock[] | undefined): string {
  if (!blocks || blocks.length === 0) return "";
  return blocks
    .map((b) => {
      switch (b.type) {
        case "heading":
          return `\\subsection*{${escapeLatexPreservingMath(b.text)}}`;
        case "prose":
          return escapeLatexPreservingMath(b.text);
        case "math":
          return b.display ? `\\[\n${b.tex}\n\\]` : `$${b.tex}$`;
        case "list": {
          const env = b.ordered ? "enumerate" : "itemize";
          const items = b.items
            .map((i) => `  \\item ${escapeLatexPreservingMath(i)}`)
            .join("\n");
          return `\\begin{${env}}\n${items}\n\\end{${env}}`;
        }
        case "quote":
          return `\\begin{quote}\n${escapeLatexPreservingMath(b.text)}\n\\end{quote}`;
        case "code":
          return `\\begin{verbatim}\n${b.code}\n\\end{verbatim}`;
        case "callout":
          return `\\paragraph{${escapeLatexPreservingMath(b.title)}} ${escapeLatexPreservingMath(b.text)}`;
        case "citation":
          return `(\\emph{${escapeLatexRaw(b.label)}})`;
      }
    })
    .join("\n\n");
}

/**
 * Generates a standalone, compilable LaTeX (.tex) study guide containing every
 * populated tab from the Analysis Pane consistently.
 */
export function buildLatexExport(input: ExportBundleInput): string {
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

  const authors =
    ast.frontMatter.authors.length > 0
      ? ast.frontMatter.authors.map((a) => escapeLatexRaw(a.name)).join(" \\and ")
      : "Unknown Authors";

  const sections: string[] = [
    `\\documentclass[11pt]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath,amssymb}
\\usepackage{hyperref}
\\usepackage{parskip}

\\title{Study Guide: ${escapeLatexPreservingMath(ast.frontMatter.title)}}
\\author{${authors}}
\\date{${ast.frontMatter.year || "\\today"}}

\\begin{document}
\\maketitle
`,
  ];

  if (ast.frontMatter.abstract) {
    sections.push(
      `\\begin{abstract}\n${escapeLatexPreservingMath(ast.frontMatter.abstract)}\n\\end{abstract}`
    );
  }

  // 1. Summary
  if (summary) {
    sections.push(
      `\\section{Structured Summary}\n\\textbf{One-Line Contribution:} ${escapeLatexPreservingMath(summary.oneLiner)}`
    );
    if (summary.problemStatement.length > 0) {
      sections.push(`\\subsection{Problem Statement}\n${blocksToLatex(summary.problemStatement)}`);
    }
    if (summary.coreMethod.length > 0) {
      sections.push(`\\subsection{Core Methodology}\n${blocksToLatex(summary.coreMethod)}`);
    }
    if (summary.keyResults.length > 0) {
      sections.push(`\\subsection{Key Results}\n${blocksToLatex(summary.keyResults)}`);
    }
    if (summary.limitations && summary.limitations.length > 0) {
      sections.push(
        `\\subsection{Limitations}\n\\begin{itemize}\n${summary.limitations
          .map((l) => `  \\item ${escapeLatexPreservingMath(l)}`)
          .join("\n")}\n\\end{itemize}`
      );
    }
    if (summary.keyTakeaways.length > 0) {
      sections.push(
        `\\subsection{Key Takeaways}\n\\begin{itemize}\n${summary.keyTakeaways
          .map((t) => `  \\item ${escapeLatexPreservingMath(t)}`)
          .join("\n")}\n\\end{itemize}`
      );
    }
  }

  // 2. Pre-Reading Prep & Notation
  if (preReading) {
    const prepParts: string[] = [
      `\\section{Pre-Reading Prep}\n\\textbf{Difficulty:} ${escapeLatexRaw(preReading.difficulty)} \\quad \\textbf{Estimated Time:} ~${preReading.estimatedMinutes} min`,
    ];
    if (preReading.prerequisites.length > 0) {
      prepParts.push(
        preReading.prerequisites
          .map(
            (p) =>
              `\\subsection*{${escapeLatexPreservingMath(p.topic)}}\n\\emph{${escapeLatexPreservingMath(p.whyItMatters)}}\n\n${escapeLatexPreservingMath(p.quickPrimer)}`
          )
          .join("\n\n")
      );
    }
    if (preReading.keyNotation.length > 0) {
      const rows = preReading.keyNotation
        .map((n) => `  \\item $${n.symbolTex}$: ${escapeLatexPreservingMath(n.meaning)}`)
        .join("\n");
      prepParts.push(`\\subsection{Notation Glossary}\n\\begin{itemize}\n${rows}\n\\end{itemize}`);
    }
    sections.push(prepParts.join("\n\n"));
  } else if (ast.glossary.length > 0) {
    const rows = ast.glossary
      .map((g) => `  \\item \\texttt{${escapeLatexRaw(g.symbol)}}: ${escapeLatexPreservingMath(g.meaning)}`)
      .join("\n");
    sections.push(`\\section{Notation Glossary}\n\\begin{itemize}\n${rows}\n\\end{itemize}`);
  }

  // 3. Assumptions Audit
  if (
    assumptions &&
    (assumptions.explicitAssumptions.length > 0 || assumptions.implicitAssumptions.length > 0)
  ) {
    const lines: string[] = [];
    for (const a of assumptions.explicitAssumptions) {
      lines.push(
        `  \\item \\textbf{Explicit:} ${escapeLatexPreservingMath(a.statement)} (\\emph{Impact: ${escapeLatexPreservingMath(a.impactIfViolated)}})`
      );
    }
    for (const a of assumptions.implicitAssumptions) {
      lines.push(
        `  \\item \\textbf{Implicit [${escapeLatexRaw(a.severity)}]:} ${escapeLatexPreservingMath(a.statement)} --- ${escapeLatexPreservingMath(a.reasoning)}`
      );
    }
    sections.push(`\\section{Assumptions Audit}\n\\begin{itemize}\n${lines.join("\n")}\n\\end{itemize}`);
  }

  // 4. Selection Explanations & Derivations
  if (selectionThreads.length > 0) {
    const body = selectionThreads
      .map((sel, idx) => {
        const heading = `\\subsection{${idx + 1}. ${escapeLatexPreservingMath(sel.title)} (${escapeLatexRaw(sel.action.replace("_", " "))}${sel.page ? `, p. ${sel.page}` : ""})}`;
        const quote = `\\begin{quote}\n\`\`${escapeLatexPreservingMath(sel.selectedText)}''\n\\end{quote}`;
        const primary = sel.turns[0] ? blocksToLatex(sel.turns[0].blocks) : "";
        const followUps = sel.turns
          .slice(1)
          .map(
            (fu) =>
              `\\paragraph{Follow-up: ${escapeLatexPreservingMath(fu.q)}}\n${blocksToLatex(fu.blocks)}`
          )
          .join("\n\n");
        return [heading, quote, primary, followUps].filter(Boolean).join("\n\n");
      })
      .join("\n\n");
    sections.push(`\\section{Selection Explanations \\& Derivations}\n${body}`);
  }

  // 5. Paper Q&A
  if (qaTurns.length > 0) {
    const body = qaTurns
      .map(
        (turn, idx) =>
          `\\subsection*{Q${idx + 1}: ${escapeLatexPreservingMath(turn.q)}}\n${blocksToLatex(turn.blocks)}`
      )
      .join("\n\n");
    sections.push(`\\section{Paper Q\\&A}\n${body}`);
  }

  // 6. Figure Analyses
  if (figureAnalyses.length > 0) {
    const body = figureAnalyses
      .map((fig) => {
        const lines: string[] = [
          `\\subsection*{${escapeLatexRaw(fig.label)} (p. ${fig.page})}`,
          `\\emph{${escapeLatexPreservingMath(fig.caption)}}`,
        ];
        if (fig.takeaway) {
          lines.push(`\\textbf{Takeaway:} ${escapeLatexPreservingMath(fig.takeaway)}`);
        }
        if (fig.blocks?.length) {
          lines.push(blocksToLatex(fig.blocks));
        } else if (fig.visionSummary) {
          lines.push(escapeLatexPreservingMath(fig.visionSummary));
        }
        return lines.join("\n\n");
      })
      .join("\n\n");
    sections.push(`\\section{Figure Analyses}\n${body}`);
  }

  // 7. Derivation Practice Exercise
  if (exercise) {
    const parts: string[] = [
      `\\section{Derivation Practice: ${escapeLatexPreservingMath(exercise.title)}}`,
      `\\textbf{Goal:} ${escapeLatexPreservingMath(exercise.goal)}`,
    ];
    if (exercise.startingPoint?.length) {
      parts.push(`\\subsection*{Starting Point}\n${blocksToLatex(exercise.startingPoint)}`);
    }
    for (const step of exercise.steps ?? []) {
      const s = [
        `\\subsection*{Step ${step.stepNumber}}`,
        `\\textbf{Prompt:} ${escapeLatexPreservingMath(step.prompt)}`,
        step.hint ? `\\emph{Hint: ${escapeLatexPreservingMath(step.hint)}}` : "",
        step.solutionBlocks?.length ? blocksToLatex(step.solutionBlocks) : "",
      ].filter(Boolean);
      parts.push(s.join("\n\n"));
    }
    if (exercise.takeaway) {
      parts.push(`\\textbf{Takeaway:} ${escapeLatexPreservingMath(exercise.takeaway)}`);
    }
    sections.push(parts.join("\n\n"));
  }

  // Key Equations from Paper AST
  if (ast.equations.length > 0) {
    const eqLines = ast.equations
      .slice(0, 20)
      .map((eq) => `\\paragraph{${escapeLatexRaw(eq.label)} (p. ${eq.page})}\n\\[\n${eq.tex}\n\\]`)
      .join("\n\n");
    sections.push(`\\section{Key Equations}\n${eqLines}`);
  }

  // 8. Notes
  if (notes.length > 0) {
    const noteBody = notes
      .map((n) => `\\subsection*{${escapeLatexPreservingMath(n.title)}}\n${escapeLatexPreservingMath(n.content)}`)
      .join("\n\n");
    sections.push(`\\section{Personal Study Notes}\n${noteBody}`);
  }

  // 9. Highlights
  if (highlights.length > 0) {
    const hlBody = highlights
      .map((h) => `  \\item (p. ${h.page}) \`\`${escapeLatexPreservingMath(h.quote)}''`)
      .join("\n");
    sections.push(`\\section{Highlights}\n\\begin{itemize}\n${hlBody}\n\\end{itemize}`);
  }

  // 10. References Cited
  if (references.length > 0) {
    const refBody = references
      .map((r, i) => `  \\item[${i + 1}.] ${escapeLatexPreservingMath(r)}`)
      .join("\n");
    sections.push(`\\section{References Cited}\n\\begin{itemize}\n${refBody}\n\\end{itemize}`);
  }

  if (ast.bibtex) {
    sections.push(`\\section{BibTeX Citation}\n\\begin{verbatim}\n${ast.bibtex}\n\\end{verbatim}`);
  }

  sections.push("\\end{document}\n");
  return sections.join("\n\n");
}
