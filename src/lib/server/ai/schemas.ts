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
        "Plain markdown prose WITHOUT raw LaTeX delimiters ($ or \\(). Put every math symbol or equation in a 'math' block."
      ),
  }),
  z.object({
    type: z.literal("math"),
    display: z.boolean().describe("true for display block equation, false for inline symbol/expression"),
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
  title: z.string().describe("Short headline summarizing the answer"),
  blocks: z.array(contentBlockSchema).min(1),
  citations: z.array(citationRefSchema).default([]),
  followUpSuggestions: z.array(z.string()).max(3).default([]),
});
export type StudyAnswer = z.infer<typeof studyAnswerSchema>;

export const summaryAnalysisSchema = z.object({
  oneLiner: z.string().describe("Single crisp sentence stating the paper's main contribution"),
  problemStatement: z.array(contentBlockSchema),
  coreMethod: z.array(contentBlockSchema),
  keyResults: z.array(contentBlockSchema),
  limitations: z.array(z.string()),
  keyTakeaways: z.array(z.string()).min(2).max(6),
  citations: z.array(citationRefSchema).default([]),
});
export type SummaryAnalysis = z.infer<typeof summaryAnalysisSchema>;

export const preReadingAnalysisSchema = z.object({
  difficulty: z.enum(["introductory", "intermediate", "advanced"]),
  estimatedMinutes: z.number().int().min(5).max(240),
  prerequisites: z.array(
    z.object({
      topic: z.string(),
      whyItMatters: z.string(),
      quickPrimer: z.string(),
    })
  ),
  keyNotation: z.array(
    z.object({
      symbolTex: z.string(),
      meaning: z.string(),
    })
  ),
  readingRoadmap: z.array(
    z.object({
      sectionLabel: z.string(),
      sectionId: z.string().optional(),
      focus: z.string(),
    })
  ),
});
export type PreReadingAnalysis = z.infer<typeof preReadingAnalysisSchema>;

export const assumptionsAnalysisSchema = z.object({
  explicitAssumptions: z.array(
    z.object({
      statement: z.string(),
      citation: citationRefSchema.optional(),
      impactIfViolated: z.string(),
    })
  ),
  implicitAssumptions: z.array(
    z.object({
      statement: z.string(),
      reasoning: z.string(),
      severity: z.enum(["low", "medium", "high"]),
    })
  ),
  methodologicalLimits: z.array(z.string()),
});
export type AssumptionsAnalysis = z.infer<typeof assumptionsAnalysisSchema>;

export const figureAnalysisSchema = z.object({
  title: z.string(),
  visionSummary: z.string().describe("Concise 2-3 sentence summary of what the figure shows"),
  variables: z.array(z.string()).describe("Axes, curves, legends, or visual variables shown"),
  takeaway: z.string().describe("Primary scientific takeaway from this figure"),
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
  hint: z.string().describe("A concise nudge without giving away the full derivation"),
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

