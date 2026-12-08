/**
 * Concise, helpful tooltips for Know's workspace controls, analysis tabs,
 * selection actions, and PDF reader tools (ported & refined from Know v1).
 */
export const FEATURE_TOOLTIPS: Record<string, string> = {
  // Analysis tabs
  Selection: "Explanations, derivations, and follow-ups for passages you highlighted in the PDF",
  Summary: "Structured overview covering motivation, methods, results, limitations, and key equations",
  Prepare: "Key definitions, concepts, and research questions to orient yourself before diving in",
  Assumptions: "Explicit and implicit assumptions behind the paper's methodology and claims",
  "Q&A": "Ask any question about the paper with answers grounded in the text and equations",
  Figures: "Inspect extracted figures with visual AI explanations and follow-up questions",
  Practice: "Generate interactive step-by-step derivation exercises with revealable hints and solutions",
  Notes: "Anchored notes tied to passages you highlighted while reading",
  References: "References cited in this paper — filter or open directly in Google Scholar / DOI",

  // Selection toolbar actions
  Explain: "Explain this passage clearly in the context of the paper",
  Derive: "Work through the mathematics or logic step by step",
  Steps: "Fill in skipped algebraic steps and missing transitions",
  Highlight: "Save a persistent colored highlight on the PDF page",
  Note: "Save this passage directly to your anchored Notes",

  // Reader chrome
  "Back to dashboard": "Return to Dashboard",
  "Toggle analysis": "Show or hide the study analysis pane (⌘\\)",
  "Paper menu": "Folder, citations, exports, focus mode, and shortcuts",
  "Focus mode": "Hide chrome and enter distraction-free reading (⌘⇧F)",
  "Zoom out": "Zoom out (−)",
  "Zoom in": "Zoom in (+)",
  "Fit width": "Fit PDF pages to the reader width",
  "Previous page": "Jump to previous page",
  "Next page": "Jump to next page",
  "Panel options": "Reasoning depth, text size, font family, and pane position",
};
