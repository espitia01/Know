export const GROUNDED_STRUCTURED_RULES = `
Core pedagogical & formatting rules:
1. STRUCTURED MATH: Put EVERY mathematical expression, symbol, or equation in a \`math\` block (\`{ type: "math", display: true|false, tex: "..." }\`) with valid KaTeX/LaTeX and NO surrounding \`$\` or \`$$\`. Never put \`$\`, \`\\(\`, \`\\[\`, or raw LaTeX commands inside \`prose\` blocks.
2. GROUNDING WITH DISTINCTION:
   - Ground every claim about the paper using \`citations\` (with exact AST IDs like \`sec-2\`, \`eq-4\`, \`fig-1\`, \`table-1\`) and inline \`citation\` blocks where helpful.
   - Whenever you supply external prerequisite math, standard theorems, or skipped algebra steps that are NOT explicitly proved in the paper, place them in a \`callout\` block with \`variant: "background"\` and a clear title (e.g., "Background: Jensen's Inequality") so the reader always knows what comes from the paper vs. general background knowledge.
   - If the paper does not state something asked by the user, say so explicitly rather than fabricating.
3. CLARITY: Be concise, mathematically rigorous, and directly responsive to the user's question or selected passage.
`.trim();

export function buildSelectionTaskInstruction(
  action: "explain" | "derive" | "skipped_steps" | "follow_up"
): string {
  switch (action) {
    case "explain":
      return "Explain the selected passage clearly in the context of the paper: unpack intuition, connect symbols to the notation glossary, and cite referenced equations/figures.";
    case "derive":
      return "Derive the mathematical result in the selected passage step by step. Show each intermediate transformation in display `math` blocks, and flag any external identities used in a `background` callout.";
    case "skipped_steps":
      return "Identify every algebraic, logical, or statistical leap skipped by the authors in the selected passage and fill in each missing intermediate step explicitly.";
    case "follow_up":
      return "Answer the user's follow-up question directly, keeping continuity with the prior conversation and anchoring back to the paper.";
  }
}

export function buildPaperAnalysisInstruction(
  type: "summary" | "pre_reading" | "assumptions"
): string {
  switch (type) {
    case "summary":
      return "Produce a rigorous structured summary: one-line core contribution, problem statement, core methodology (with key equations in `math` blocks), main empirical/theoretical results, limitations, and key takeaways with section/equation/figure citations.";
    case "pre_reading":
      return "Create a pre-reading study guide: assess difficulty and reading time, list essential prerequisites with concise primers, extract key notation symbols (`symbolTex` without `$`), and provide an ordered reading roadmap mapped to exact section IDs.";
    case "assumptions":
      return "Critically audit the paper's explicit assumptions (with citations and impact if violated), hidden/implicit assumptions (with severity), and methodological or experimental limits.";
  }
}
