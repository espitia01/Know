import { z } from "zod";

export const paperStatusSchema = z.enum([
  "uploading",
  "queued",
  "parsing",
  "indexing",
  "ready",
  "failed",
]);
export type PaperStatus = z.infer<typeof paperStatusSchema>;

export const paperAuthorSchema = z.object({
  name: z.string(),
  affiliation: z.string().optional(),
});

export const paperSectionSchema = z.object({
  id: z.string(),
  level: z.number().int().min(1).max(6),
  number: z.string().optional(),
  title: z.string(),
  pageStart: z.number().int().min(1),
  pageEnd: z.number().int().min(1),
  markdown: z.string(),
  tokenCount: z.number().int().min(0),
});
export type PaperSection = z.infer<typeof paperSectionSchema>;

export const paperEquationSchema = z.object({
  id: z.string(),
  label: z.string(), // e.g. "Eq. (4)" or "eq-4"
  number: z.string().optional(),
  tex: z.string(),
  page: z.number().int().min(1),
  sectionId: z.string(),
  contextSnippet: z.string(),
});
export type PaperEquation = z.infer<typeof paperEquationSchema>;

export const paperFigureSchema = z.object({
  id: z.string(),
  figureNumber: z.string(),
  label: z.string(), // e.g. "Figure 2"
  page: z.number().int().min(1),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
  caption: z.string(),
  imageKey: z.string(), // filename returned by Datalab / Storage leaf
  storagePath: z.string().optional(),
  mimeType: z.string().optional(),
  visionStatus: z.enum(["idle", "ready", "failed"]).default("idle"),
  visionSummary: z.string().optional(),
  variables: z.array(z.string()).optional(),
  takeaway: z.string().optional(),
});
export type PaperFigure = z.infer<typeof paperFigureSchema>;

export const paperTableSchema = z.object({
  id: z.string(),
  label: z.string(),
  page: z.number().int().min(1),
  sectionId: z.string(),
  caption: z.string(),
  markdown: z.string(),
});
export type PaperTable = z.infer<typeof paperTableSchema>;

export const paperGlossaryTermSchema = z.object({
  symbol: z.string(),
  meaning: z.string(),
  sectionId: z.string().optional(),
});
export type PaperGlossaryTerm = z.infer<typeof paperGlossaryTermSchema>;

export const paperFrontMatterSchema = z.object({
  title: z.string(),
  authors: z.array(paperAuthorSchema).default([]),
  venue: z.string().optional(),
  year: z.number().int().optional(),
  doi: z.string().optional(),
  abstract: z.string().optional(),
});
export type PaperFrontMatter = z.infer<typeof paperFrontMatterSchema>;

export const paperAstSchema = z.object({
  version: z.literal(2),
  frontMatter: paperFrontMatterSchema,
  bibtex: z.string(),
  pageCount: z.number().int().min(1),
  tokenCount: z.number().int().min(0),
  fullMarkdown: z.string(),
  sections: z.array(paperSectionSchema),
  equations: z.array(paperEquationSchema),
  figures: z.array(paperFigureSchema),
  tables: z.array(paperTableSchema),
  glossary: z.array(paperGlossaryTermSchema).default([]),
  references: z.array(z.string()).default([]),
});
export type PaperAST = z.infer<typeof paperAstSchema>;

export interface PaperChunk {
  chunkIndex: number;
  sectionId: string;
  sectionTitle: string;
  pageStart: number;
  pageEnd: number;
  text: string;
  equationRefs: string[];
  figureRefs: string[];
  tokenCount: number;
}

export interface PaperDoc {
  id: string;
  uid: string;
  isTrial: boolean;
  expiresAt: number | null;
  title: string;
  authors: Array<{ name: string; affiliation?: string }>;
  venue: string | null;
  year: number | null;
  doi: string | null;
  abstract: string | null;
  bibtex: string;
  pageCount: number;
  tokenCount: number;
  status: PaperStatus;
  statusMessage: string;
  error: string | null;
  pdfStoragePath: string;
  astStoragePath: string | null;
  markdownStoragePath: string | null;
  tags: string[];
  folder: string | null;
  readingState: {
    mode: "markdown" | "pdf" | "split";
    page: number;
    scrollRatio: number;
  };
  stats: {
    sectionCount: number;
    figureCount: number;
    equationCount: number;
    tableCount: number;
  };
  createdAt?: unknown;
  updatedAt?: unknown;
}
