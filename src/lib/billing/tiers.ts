export type PlanTier = "free" | "scholar" | "researcher";
export type EffectiveTier = "trial" | PlanTier;
export type Capability = "fast" | "balanced" | "deep";
export type BillingInterval = "month" | "year";

export type StudyFeature =
  | "summary"
  | "qa"
  | "selection"
  | "pre_reading"
  | "assumptions"
  | "figures"
  | "notes"
  | "highlights"
  | "bibtex"
  | "derivation"
  | "multi_qa"
  | "export_latex"
  | "export_pptx"
  | "google_drive";

export interface TierDefinition {
  id: EffectiveTier;
  name: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  maxPapers: number; // -1 = unlimited
  maxPagesPerPaper: number;
  dailyTotalCalls: number;
  capabilityDaily: Record<Capability, number>;
  features: readonly StudyFeature[];
  summary: string;
  highlights: readonly string[];
}

export const TIER_ORDER: Record<EffectiveTier, number> = {
  trial: 0,
  free: 1,
  scholar: 2,
  researcher: 3,
};

export const TIERS: Record<EffectiveTier, TierDefinition> = {
  trial: {
    id: "trial",
    name: "Guest Trial",
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    maxPapers: 1,
    maxPagesPerPaper: 20,
    dailyTotalCalls: 5,
    capabilityDaily: { fast: 5, balanced: 0, deep: 0 },
    features: ["summary", "qa", "selection", "highlights"],
    summary: "Try Know on 1 paper (up to 20 pages) for 24 hours—no account required.",
    highlights: [
      "1 uploaded paper (up to 20 pages, kept 24h)",
      "Crisp PDF reader with persistent highlights",
      "5 Fast AI study actions",
      "Sign up anytime to keep your paper permanently",
    ],
  },
  free: {
    id: "free",
    name: "Free",
    monthlyPriceUsd: 0,
    annualPriceUsd: 0,
    maxPapers: 3,
    maxPagesPerPaper: 60,
    dailyTotalCalls: 15,
    capabilityDaily: { fast: 15, balanced: 0, deep: 0 },
    features: ["summary", "qa", "selection", "notes", "highlights", "bibtex", "google_drive"],
    summary: "Sample the full reader on a few papers before you commit.",
    highlights: [
      "Up to 3 papers in your library (60 pages each)",
      "Crisp PDF reader with persistent highlights",
      "15 Fast AI study calls per day",
      "Grounded Q&A, passage explanations, notes & BibTeX",
    ],
  },
  scholar: {
    id: "scholar",
    name: "Scholar",
    monthlyPriceUsd: 10,
    annualPriceUsd: 96,
    maxPapers: 25,
    maxPagesPerPaper: 200,
    dailyTotalCalls: 100,
    capabilityDaily: { fast: 100, balanced: 40, deep: 0 },
    features: [
      "summary",
      "qa",
      "selection",
      "pre_reading",
      "assumptions",
      "figures",
      "notes",
      "highlights",
      "bibtex",
      "derivation",
      "export_latex",
      "export_pptx",
      "google_drive",
    ],
    summary: "Higher limits, derivation exercises, exports, and figure Q&A for serious study.",
    highlights: [
      "Up to 25 papers (200 pages each)",
      "100 Fast + 40 Balanced AI calls per day",
      "Pre-reading prep, assumptions & derivation exercises",
      "Multimodal figure Q&A with cached vision analysis",
      "LaTeX, PowerPoint (.pptx), Markdown & BibTeX exports",
    ],
  },
  researcher: {
    id: "researcher",
    name: "Researcher",
    monthlyPriceUsd: 20,
    annualPriceUsd: 192,
    maxPapers: -1,
    maxPagesPerPaper: 400,
    dailyTotalCalls: 300,
    capabilityDaily: { fast: 300, balanced: 150, deep: 30 },
    features: [
      "summary",
      "qa",
      "selection",
      "pre_reading",
      "assumptions",
      "figures",
      "notes",
      "highlights",
      "bibtex",
      "derivation",
      "multi_qa",
      "export_latex",
      "export_pptx",
      "google_drive",
    ],
    summary: "Unlimited library, cross-paper workspaces, and Deep reasoning when rigor matters.",
    highlights: [
      "Unlimited papers (up to 400 pages each)",
      "300 Fast + 150 Balanced + 30 Deep calls per day",
      "Multi-paper Workspaces & cross-paper grounded synthesis",
      "Deep derivations, cached figure vision & all exports",
      "Google Drive PDF import & priority features",
    ],
  },
};

export function hasFeature(tier: EffectiveTier, feature: StudyFeature): boolean {
  return TIERS[tier].features.includes(feature);
}

export function isCapabilityAllowed(tier: EffectiveTier, capability: Capability): boolean {
  return TIERS[tier].capabilityDaily[capability] > 0;
}

export function normalizePlanTier(raw: unknown): PlanTier {
  if (raw === "scholar" || raw === "researcher") return raw;
  return "free";
}
