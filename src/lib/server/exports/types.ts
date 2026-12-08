import type { PaperAST } from "@/lib/paper/schema";
import type {
  AssumptionsAnalysis,
  ContentBlock,
  DerivationExercise,
  PreReadingAnalysis,
  SummaryAnalysis,
} from "@/lib/server/ai/schemas";

export interface ExportThreadTurn {
  q: string;
  title?: string;
  blocks: ContentBlock[];
}

export interface ExportSelectionThread {
  title: string;
  selectedText: string;
  action: string;
  page?: number;
  turns: ExportThreadTurn[];
}

export interface ExportFigureAnalysis {
  id: string;
  label: string;
  page: number;
  caption: string;
  takeaway?: string;
  visionSummary?: string;
  variables?: string[];
  blocks?: ContentBlock[];
}

export interface ExportBundleInput {
  ast: PaperAST;
  summary?: SummaryAnalysis | null;
  preReading?: PreReadingAnalysis | null;
  assumptions?: AssumptionsAnalysis | null;
  exercise?: DerivationExercise | null;
  selectionThreads?: ExportSelectionThread[];
  qaTurns?: ExportThreadTurn[];
  figureAnalyses?: ExportFigureAnalysis[];
  references?: string[];
  notes: Array<{ title: string; content: string }>;
  highlights: Array<{ quote: string; page: number }>;
}

export function blocksToPlainText(blocks: ContentBlock[] | undefined): string {
  if (!blocks || blocks.length === 0) return "";
  return blocks
    .map((b) => {
      switch (b.type) {
        case "prose":
        case "heading":
        case "quote":
          return b.text;
        case "math":
          return b.display ? `$$${b.tex}$$` : `$${b.tex}$`;
        case "code":
          return `\`\`\`${b.language}\n${b.code}\n\`\`\``;
        case "list":
          return b.items.map((item) => `- ${item}`).join("\n");
        case "callout":
          return `[${b.title}] ${b.text}`;
        case "citation":
          return `[${b.label}]`;
      }
    })
    .join("\n\n");
}
