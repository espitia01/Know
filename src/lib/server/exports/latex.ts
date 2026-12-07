import type { ContentBlock } from "@/lib/server/ai/schemas";
import type { ExportBundleInput } from "@/lib/server/exports/types";

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([#$%&_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function blocksToLatex(blocks: ContentBlock[] | undefined): string {
  if (!blocks || blocks.length === 0) return "";
  return blocks
    .map((b) => {
      switch (b.type) {
        case "heading":
          return `\\subsection*{${escapeLatex(b.text)}}`;
        case "prose":
          return escapeLatex(b.text);
        case "math":
          return b.display ? `\\[\n${b.tex}\n\\]` : `$${b.tex}$`;
        case "list": {
          const env = b.ordered ? "enumerate" : "itemize";
          const items = b.items.map((i) => `  \\item ${escapeLatex(i)}`).join("\n");
          return `\\begin{${env}}\n${items}\n\\end{${env}}`;
        }
        case "quote":
          return `\\begin{quote}\n${escapeLatex(b.text)}\n\\end{quote}`;
        case "code":
          return `\\begin{verbatim}\n${b.code}\n\\end{verbatim}`;
        case "callout":
          return `\\paragraph{${escapeLatex(b.title)}} ${escapeLatex(b.text)}`;
        case "citation":
          return `(\\emph{${escapeLatex(b.label)}})`;
      }
    })
    .join("\n\n");
}

/**
 * Generates a standalone, compilable LaTeX (.tex) study guide containing paper metadata,
 * structured summary, key equations, notation glossary, assumptions, notes, and BibTeX.
 */
export function buildLatexExport(input: ExportBundleInput): string {
  const { ast, summary, preReading, assumptions, notes, highlights } = input;
  const authors =
    ast.frontMatter.authors.length > 0
      ? ast.frontMatter.authors.map((a) => escapeLatex(a.name)).join(" \\and ")
      : "Unknown Authors";

  const sections: string[] = [
    `\\documentclass[11pt]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath,amssymb}
\\usepackage{hyperref}
\\usepackage{parskip}

\\title{Study Guide: ${escapeLatex(ast.frontMatter.title)}}
\\author{${authors}}
\\date{${ast.frontMatter.year || "\\today"}}

\\begin{document}
\\maketitle
`,
  ];

  if (ast.frontMatter.abstract) {
    sections.push(`\\begin{abstract}\n${escapeLatex(ast.frontMatter.abstract)}\n\\end{abstract}`);
  }

  if (summary) {
    sections.push(`\\section{Structured Summary}\n\\textbf{One-Line Contribution:} ${escapeLatex(summary.oneLiner)}`);
    if (summary.problemStatement.length > 0) {
      sections.push(`\\subsection{Problem Statement}\n${blocksToLatex(summary.problemStatement)}`);
    }
    if (summary.coreMethod.length > 0) {
      sections.push(`\\subsection{Core Methodology}\n${blocksToLatex(summary.coreMethod)}`);
    }
    if (summary.keyResults.length > 0) {
      sections.push(`\\subsection{Key Results}\n${blocksToLatex(summary.keyResults)}`);
    }
    if (summary.keyTakeaways.length > 0) {
      sections.push(
        `\\subsection{Key Takeaways}\n\\begin{itemize}\n${summary.keyTakeaways
          .map((t) => `  \\item ${escapeLatex(t)}`)
          .join("\n")}\n\\end{itemize}`
      );
    }
  }

  if (ast.equations.length > 0) {
    const eqLines = ast.equations
      .slice(0, 20)
      .map((eq) => `\\paragraph{${escapeLatex(eq.label)} (p. ${eq.page})}\n\\[\n${eq.tex}\n\\]`)
      .join("\n\n");
    sections.push(`\\section{Key Equations}\n${eqLines}`);
  }

  if (preReading && preReading.keyNotation.length > 0) {
    const rows = preReading.keyNotation
      .map((n) => `  \\item $${n.symbolTex}$: ${escapeLatex(n.meaning)}`)
      .join("\n");
    sections.push(`\\section{Notation Glossary}\n\\begin{itemize}\n${rows}\n\\end{itemize}`);
  } else if (ast.glossary.length > 0) {
    const rows = ast.glossary
      .map((g) => `  \\item \\texttt{${escapeLatex(g.symbol)}}: ${escapeLatex(g.meaning)}`)
      .join("\n");
    sections.push(`\\section{Notation Glossary}\n\\begin{itemize}\n${rows}\n\\end{itemize}`);
  }

  if (assumptions && (assumptions.explicitAssumptions.length > 0 || assumptions.implicitAssumptions.length > 0)) {
    const lines: string[] = [];
    for (const a of assumptions.explicitAssumptions) {
      lines.push(`  \\item \\textbf{Explicit:} ${escapeLatex(a.statement)} (\\emph{Impact: ${escapeLatex(a.impactIfViolated)}})`);
    }
    for (const a of assumptions.implicitAssumptions) {
      lines.push(`  \\item \\textbf{Implicit [${a.severity}]:} ${escapeLatex(a.statement)} — ${escapeLatex(a.reasoning)}`);
    }
    sections.push(`\\section{Assumptions Audit}\n\\begin{itemize}\n${lines.join("\n")}\n\\end{itemize}`);
  }

  if (notes.length > 0) {
    const noteBody = notes
      .map((n) => `\\subsection*{${escapeLatex(n.title)}}\n${escapeLatex(n.content)}`)
      .join("\n\n");
    sections.push(`\\section{Personal Study Notes}\n${noteBody}`);
  }

  if (highlights.length > 0) {
    const hlBody = highlights
      .map((h) => `  \\item (p. ${h.page}) \`\`${escapeLatex(h.quote)}''`)
      .join("\n");
    sections.push(`\\section{Highlights}\n\\begin{itemize}\n${hlBody}\n\\end{itemize}`);
  }

  if (ast.bibtex) {
    sections.push(`\\section{BibTeX Citation}\n\\begin{verbatim}\n${ast.bibtex}\n\\end{verbatim}`);
  }

  sections.push("\\end{document}\n");
  return sections.join("\n\n");
}
