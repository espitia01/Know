export const GROUNDED_STRUCTURED_RULES = `
Core pedagogical, depth, and formatting rules:
1. SCHOLARLY DEPTH (NEVER BE SUPERFICIAL):
   - Write at a graduate-researcher level with substantive, concrete technical detail—never vague 1-sentence summaries.
   - Cite specific numbers, metrics, datasets, physical constants, theorem conditions, hyperparameter choices, and equation symbols directly from the paper whenever they exist.
   - Use structured \`heading\`, \`prose\`, display \`math\`, \`list\`, and \`callout\` blocks so long explanations remain scannable, dense with insight, and easy to study.
2. CLEAN MATH FORMATTING:
   - For standalone/centered equations in \`blocks\` arrays, use display \`math\` blocks (\`{ type: "math", display: true, tex: "..." }\`) with valid KaTeX/LaTeX and NO surrounding \`$\` or \`$$\`.
   - Inside string fields (\`prose.text\`, \`list.items\`, \`callout.text\`, \`oneLiner\`, \`keyTakeaways\`, \`prompt\`, \`hint\`, \`statement\`, \`reasoning\`, \`quickPrimer\`), use standard inline LaTeX wrapped in single dollar signs \`$...$\` (e.g. \`$v_s = 3,500 \\pm 130 \\text{ m s}^{-1}$\`, \`WSe$_2$\`). NEVER write raw JSON object syntax like \`{ type: "math", ... }\` inside a string.
3. GROUNDING WITH DISTINCTION:
   - Ground every claim about the paper using \`citations\` (with exact AST IDs like \`sec-2\`, \`eq-4\`, \`fig-1\`, \`table-1\`) and inline \`citation\` blocks where helpful.
   - Whenever you supply external prerequisite math, standard theorems, or skipped algebra steps that are NOT explicitly proved in the paper, place them in a \`callout\` block with \`variant: "background"\` and a clear title (e.g., "Background: Jensen's Inequality") so the reader always knows what comes from the paper vs. general background knowledge.
   - If the paper does not state something asked by the user, state that explicitly rather than fabricating.
4. FOLLOW-UP CONTINUITY:
   - When returning \`followUpSuggestions\`, propose 2–3 sharp, paper-specific next questions a researcher would naturally ask next.
`.trim();

export function buildSelectionTaskInstruction(
  action: "explain" | "derive" | "skipped_steps" | "follow_up"
): string {
  switch (action) {
    case "explain":
      return [
        "Explain the selected passage thoroughly in the context of the full paper:",
        "1. Unpack the physical, mathematical, or conceptual intuition in clear prose.",
        "2. Define every key symbol or technical term appearing in the passage, linking to the paper's notation glossary and earlier sections.",
        "3. Explain how this passage connects to the paper's broader methodology, main theorem, or empirical results, citing exact referenced equations, figures, or tables.",
        "4. Include a `background` callout if understanding the passage depends on an external prerequisite concept not defined in the paper.",
      ].join("\n");
    case "derive":
      return [
        "Derive the mathematical result in the selected passage step by step with complete rigor:",
        "1. State the exact starting equations, definitions, and assumptions from the paper (with citations).",
        "2. Show every intermediate algebraic, calculus, or probabilistic transformation explicitly using display `math` blocks interleaved with brief justifications.",
        "3. Flag any external identities, theorems, or approximations not proved in the paper inside a `background` callout.",
        "4. Conclude by interpreting the final expression (limiting cases, scaling, or physical/algorithmic meaning).",
      ].join("\n");
    case "skipped_steps":
      return [
        "Audit the selected passage for every algebraic, logical, statistical, or methodological leap skipped by the authors:",
        "1. Explicitly list each jump ('From X to Y') and fill in every missing intermediate transformation in display `math` blocks.",
        "2. Note any hidden regularity conditions, sign conventions, approximations, or boundary conditions required for each step to hold.",
        "3. Place external identities or standard lemmas used to bridge the gaps inside `background` callouts.",
      ].join("\n");
    case "follow_up":
      return "Answer the user's follow-up question thoroughly and directly, maintaining continuity with the prior turns, unpacking technical details with equations where helpful, and anchoring every paper claim to exact section/equation/figure citations.";
  }
}

export function buildPaperAnalysisInstruction(
  type: "summary" | "pre_reading" | "assumptions"
): string {
  switch (type) {
    case "summary":
      return [
        "Produce a comprehensive, graduate-level structured research summary (NOT a brief abstract paraphrase):",
        "- `oneLiner`: A precise 1–2 sentence distillation of the paper's core scientific contribution and key finding.",
        "- `contributions`: 3–5 concrete technical or empirical contributions substantiated by the paper.",
        "- `problemStatement`: 2–3 substantive blocks explaining the scientific/technical gap, why prior baselines or theories fail, and the exact problem formulation.",
        "- `coreMethod`: A thorough technical breakdown (4–6 blocks) covering the model/algorithm/experimental design, core mathematical equations in display `math` blocks, and why each design choice matters.",
        "- `experimentalSetup`: 2–3 blocks summarizing datasets, apparatus, baselines, evaluation protocol, or proof structure.",
        "- `keyResults`: 3–5 blocks detailing exact quantitative metrics, improvements over baselines, ablation findings, and references to key Tables/Figures.",
        "- `limitations`: 3–5 concrete limitations, failure modes, or scope boundaries.",
        "- `openQuestions`: 2–4 natural follow-up research questions or extensions.",
        "- `keyTakeaways`: 4–6 sharp, memorable takeaways for a practicing researcher.",
        "- `citations`: Exhaustive clickable citations to the exact sections, equations, figures, and tables referenced.",
      ].join("\n");
    case "pre_reading":
      return [
        "Create a deep, self-contained pre-reading study guide so a reader can enter this paper with complete confidence:",
        "- Assess `difficulty` and realistic `estimatedMinutes` for a careful close read.",
        "- `overview`: 2 substantial paragraphs orienting the reader to the paper's motivation, central idea, and place in the literature.",
        "- `prerequisites`: 4–6 essential mathematical, physical, or domain prerequisites. For each, explain specifically where it appears in the paper (`whyItMatters`) and provide a rich 3–5 sentence `quickPrimer` with intuition and inline `$LaTeX$` formulas.",
        "- `keyNotation`: 8–16 of the paper's most important mathematical symbols (`symbolTex` WITHOUT surrounding `$`), with precise meanings, domains/dimensions, and roles.",
        "- `readingRoadmap`: Ordered section-by-section roadmap mapped to exact `sectionId` values (e.g. `sec-1`, `sec-2`), telling the reader what to focus on closely, which equations/figures are pivotal, and what can be skimmed on a first pass.",
      ].join("\n");
    case "assumptions":
      return [
        "Perform a rigorous critical assumptions & validity audit of this paper:",
        "- `explicitAssumptions`: 4–7 explicitly stated mathematical, physical, or modeling assumptions. Include exact `citation` (section/equation ID) and a concrete explanation of `impactIfViolated`.",
        "- `implicitAssumptions`: 4–7 unstated or hidden assumptions (e.g., data distribution, noise model, asymptotic regime, hardware/scale, baseline fairness, measurement calibration) with `severity` (`low` | `medium` | `high`) and detailed technical `reasoning`.",
        "- `methodologicalLimits`: 4–6 specific experimental, statistical, or theoretical boundaries and threats to validity.",
        "- `reproducibilityNotes`: A candid paragraph evaluating what implementation details, hyperparameters, proofs, or datasets are clearly specified vs. underspecified.",
      ].join("\n");
  }
}
