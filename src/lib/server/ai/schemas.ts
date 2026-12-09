import { z } from "zod";

export const citationRefSchema = z.object({
  kind: z.enum(["section", "equation", "figure", "table", "page"]),
  refId: z.string().describe("Exact AST id such as sec-3, eq-4, fig-2, table-1, or page number"),
  label: z.string().describe("Human-readable short chip label, e.g. 'Sec. 3.2', 'Eq. (4)', 'Fig. 2'"),
});
export type CitationRef = z.infer<typeof citationRefSchema>;

export const contentBlockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("prose"),
    text: z
      .string()
      .describe(
        "Rich Markdown prose supporting inline LaTeX wrapped in single dollar signs $...$ (e.g., $\\nabla_x \\log p_t(x)$). Put standalone or numbered display equations in a 'math' block with display: true. NEVER write raw JSON literals inside text."
      ),
  }),
  z.object({
    type: z.literal("math"),
    display: z.boolean().describe("true for standalone display block equation, false for inline expression"),
    tex: z.string().describe("Valid KaTeX/LaTeX expression WITHOUT surrounding $ or $$ delimiters"),
  }),
  z.object({
    type: z.literal("heading"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("list"),
    ordered: z.boolean().default(false),
    items: z.array(z.string()),
  }),
  z.object({
    type: z.literal("code"),
    language: z.string().default("text"),
    code: z.string(),
  }),
  z.object({
    type: z.literal("quote"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("callout"),
    variant: z.enum(["paper", "background", "warning"]),
    title: z.string(),
    text: z.string(),
  }),
  z.object({
    type: z.literal("citation"),
    kind: z.enum(["section", "equation", "figure", "table", "page"]),
    refId: z.string(),
    label: z.string(),
  }),
]);
export type ContentBlock = z.infer<typeof contentBlockSchema>;

export const studyAnswerSchema = z.object({
  title: z.string().describe("Clear, informative headline summarizing the answer"),
  blocks: z.array(contentBlockSchema).min(1),
  citations: z.array(citationRefSchema).default([]),
  followUpSuggestions: z
    .array(z.string())
    .max(3)
    .default([])
    .describe("Up to 3 specific, high-value follow-up questions grounded in this paper"),
});
export type StudyAnswer = z.infer<typeof studyAnswerSchema>;

export const summaryAnalysisSchema = z.object({
  oneLiner: z
    .string()
    .describe("Crisp 1-2 sentence synthesis stating the paper's central scientific or engineering contribution"),
  contributions: z
    .array(z.string())
    .max(6)
    .optional()
    .describe("3-5 concrete technical contributions claimed and substantiated by the paper"),
  problemStatement: z
    .array(contentBlockSchema)
    .describe("Substantive multi-paragraph analysis of the research problem, prior bottlenecks, and why existing approaches fall short"),
  coreMethod: z
    .array(contentBlockSchema)
    .describe("Detailed technical walkthrough of the methodology, architecture/formulation, key equations (in display math blocks), and mechanisms"),
  experimentalSetup: z
    .array(contentBlockSchema)
    .optional()
    .describe("Datasets, experimental apparatus, baselines, hyperparameters, or theoretical proof strategy used to validate the method"),
  keyResults: z
    .array(contentBlockSchema)
    .describe("Thorough quantitative and theoretical findings citing exact metrics, tables, figures, ablations, and comparisons against baselines"),
  limitations: z
    .array(z.string())
    .describe("3-5 explicit or observable limitations, edge cases, and failure modes"),
  openQuestions: z
    .array(z.string())
    .max(5)
    .optional()
    .describe("2-4 open questions or natural next directions raised by this work"),
  keyTakeaways: z.array(z.string()).min(3).max(8),
  citations: z.array(citationRefSchema).default([]),
});
export type SummaryAnalysis = z.infer<typeof summaryAnalysisSchema>;

export const preReadingAnalysisSchema = z.object({
  difficulty: z.enum(["introductory", "intermediate", "advanced"]),
  estimatedMinutes: z.number().int().min(5).max(240),
  overview: z
    .string()
    .optional()
    .describe("Rich 2-paragraph conceptual orientation explaining the big picture and how the paper fits into its broader field"),
  prerequisites: z.array(
    z.object({
      topic: z.string(),
      whyItMatters: z.string().describe("Specifically where and how this concept appears in the paper"),
      quickPrimer: z
        .string()
        .describe("Thorough 3-5 sentence self-contained primer with intuition and key formula ($...$)"),
    })
  ),
  keyNotation: z.array(
    z.object({
      symbolTex: z.string().describe("Valid LaTeX symbol WITHOUT surrounding $ delimiters"),
      meaning: z.string().describe("Precise definition, dimensions/units if applicable, and role in the paper"),
    })
  ),
  readingRoadmap: z.array(
    z.object({
      sectionLabel: z.string(),
      sectionId: z.string().optional(),
      focus: z.string().describe("What to look for, which equations/figures matter most, and what can be skimmed vs read closely"),
    })
  ),
});
export type PreReadingAnalysis = z.infer<typeof preReadingAnalysisSchema>;

export const assumptionsAnalysisSchema = z.object({
  explicitAssumptions: z.array(
    z.object({
      statement: z.string().describe("Detailed statement of the assumption as stated in the paper"),
      citation: citationRefSchema.optional(),
      impactIfViolated: z
        .string()
        .describe("Concrete theoretical or empirical consequence if this assumption fails in practice"),
    })
  ),
  implicitAssumptions: z.array(
    z.object({
      statement: z.string().describe("Hidden or unstated assumption embedded in the formulation, data, or evaluation"),
      reasoning: z
        .string()
        .describe("Detailed justification showing where this assumption enters and why it matters"),
      severity: z.enum(["low", "medium", "high"]),
    })
  ),
  methodologicalLimits: z
    .array(z.string())
    .describe("Concrete experimental, statistical, or modeling boundaries and threats to validity"),
  reproducibilityNotes: z
    .string()
    .optional()
    .describe("Assessment of what details, hyperparameters, code, or proofs are provided vs missing for reproduction"),
});
export type AssumptionsAnalysis = z.infer<typeof assumptionsAnalysisSchema>;

export const figureAnalysisSchema = z.object({
  title: z.string(),
  visionSummary: z
    .string()
    .describe("Thorough 3-5 sentence visual summary of what is plotted or depicted across all panels"),
  variables: z.array(z.string()).describe("All axes (with units), curves, legends, annotations, or architectural components shown"),
  takeaway: z.string().describe("Primary quantitative/scientific takeaway and how it supports the paper's claim"),
  blocks: z.array(contentBlockSchema).min(1),
  citations: z.array(citationRefSchema).default([]),
});
export type FigureAnalysis = z.infer<typeof figureAnalysisSchema>;

export const paperEnrichmentSchema = z.object({
  title: z.string(),
  authors: z.array(z.object({ name: z.string(), affiliation: z.string().optional() })).default([]),
  venue: z.string().optional(),
  year: z.number().int().optional(),
  doi: z.string().optional(),
  abstract: z.string().optional(),
  glossary: z
    .array(
      z.object({
        symbol: z.string(),
        meaning: z.string(),
      })
    )
    .max(25)
    .default([]),
});
export type PaperEnrichment = z.infer<typeof paperEnrichmentSchema>;

export const derivationStepSchema = z.object({
  stepNumber: z.number().int().min(1),
  prompt: z.string().describe("What the student should show or compute in this step"),
  hint: z.string().describe("A substantive nudge without giving away the full derivation"),
  solutionBlocks: z.array(contentBlockSchema).min(1),
});

export const derivationExerciseSchema = z.object({
  title: z.string(),
  difficulty: z.enum(["guided", "standard", "rigorous"]),
  goal: z.string().describe("Clear statement of what is to be derived"),
  startingPoint: z.array(contentBlockSchema).min(1),
  steps: z.array(derivationStepSchema).min(2).max(6),
  takeaway: z.string(),
  citations: z.array(citationRefSchema).default([]),
});
export type DerivationExercise = z.infer<typeof derivationExerciseSchema>;

export const multiPaperCitationSchema = z.object({
  paperId: z.string(),
  paperTitle: z.string(),
  kind: z.enum(["section", "equation", "figure", "table", "page"]),
  refId: z.string(),
  label: z.string(),
});
export type MultiPaperCitation = z.infer<typeof multiPaperCitationSchema>;

export const multiPaperAnswerSchema = z.object({
  title: z.string(),
  blocks: z.array(contentBlockSchema).min(1),
  citations: z.array(multiPaperCitationSchema).default([]),
  agreements: z.array(z.string()).default([]),
  tensionsOrDifferences: z.array(z.string()).default([]),
  followUpSuggestions: z.array(z.string()).max(3).default([]),
});
export type MultiPaperAnswer = z.infer<typeof multiPaperAnswerSchema>;
