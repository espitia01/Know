"use client";

import { useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { Image as ImageIcon, MessageSquare } from "lucide-react";
import type { PaperAST } from "@/lib/paper/schema";

interface MarkdownReaderProps {
  ast: PaperAST;
  figureUrls: Record<string, string>;
  fontFamily: "serif" | "sans";
  highlightedSectionId?: string | null;
  onTextSelected: (selection: { text: string; sectionId?: string }) => void;
  onInspectFigure: (figureId: string) => void;
}

export function MarkdownReader({
  ast,
  figureUrls,
  fontFamily,
  highlightedSectionId,
  onTextSelected,
  onInspectFigure,
}: MarkdownReaderProps) {
  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    const text = sel?.toString().trim() || "";
    if (text.length < 4) return;

    let sectionId: string | undefined;
    let node: Node | null = sel?.anchorNode ?? null;
    while (node && node instanceof Node) {
      if (node instanceof HTMLElement && node.dataset.sectionId) {
        sectionId = node.dataset.sectionId;
        break;
      }
      node = node.parentNode;
    }

    onTextSelected({ text: text.slice(0, 6000), sectionId });
  }, [onTextSelected]);

  return (
    <article
      onMouseUp={handleMouseUp}
      className={`mx-auto max-w-3xl px-6 py-8 pb-28 sm:px-10 ${
        fontFamily === "serif" ? "font-serif" : "font-sans"
      }`}
    >
      {/* Paper Front Matter Header */}
      <header className="mb-8 border-b border-border pb-6">
        <h1 className="font-sans text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {ast.frontMatter.title}
        </h1>
        {ast.frontMatter.authors.length > 0 && (
          <p className="mt-3 font-sans text-sm text-muted-foreground">
            {ast.frontMatter.authors.map((a) => a.name).join(", ")}
          </p>
        )}
        {(ast.frontMatter.venue || ast.frontMatter.year || ast.frontMatter.doi) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 font-sans text-xs text-muted-foreground">
            {ast.frontMatter.venue && (
              <span className="rounded-md bg-secondary px-2 py-0.5">{ast.frontMatter.venue}</span>
            )}
            {ast.frontMatter.year && <span>{ast.frontMatter.year}</span>}
            {ast.frontMatter.doi && (
              <a
                href={`https://doi.org/${ast.frontMatter.doi}`}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                DOI: {ast.frontMatter.doi}
              </a>
            )}
          </div>
        )}
      </header>

      {/* Sections */}
      <div className="know-prose space-y-6">
        {ast.sections.map((section) => {
          const isHighlighted = highlightedSectionId === section.id;
          return (
            <section
              key={section.id}
              id={section.id}
              data-section-id={section.id}
              className={`scroll-mt-20 rounded-lg transition-colors ${
                isHighlighted ? "bg-accent/40 p-3 -mx-3" : ""
              }`}
            >
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
                components={{
                  img({ src, alt }) {
                    const srcStr = typeof src === "string" ? src : "";
                    const figId = srcStr.startsWith("know-figure://")
                      ? srcStr.replace("know-figure://", "")
                      : null;
                    const resolvedUrl = figId ? figureUrls[figId] : srcStr;
                    const figMeta = figId ? ast.figures.find((f) => f.id === figId) : null;

                    return (
                      <figure
                        id={figId || undefined}
                        className="my-6 overflow-hidden rounded-xl border border-border bg-surface p-3 font-sans"
                      >
                        {resolvedUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={resolvedUrl}
                            alt={alt || figMeta?.label || "Paper figure"}
                            className="mx-auto max-h-[460px] rounded-md object-contain"
                          />
                        ) : (
                          <div className="flex h-36 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">
                            <ImageIcon className="mr-2 h-4 w-4" />
                            {figMeta?.label || alt || "Extracted figure"}
                          </div>
                        )}
                        <figcaption className="mt-3 flex items-start justify-between gap-3 text-xs text-muted-foreground">
                          <span>{figMeta?.caption || alt || "Figure"}</span>
                          {figId && (
                            <button
                              type="button"
                              onClick={() => onInspectFigure(figId)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
                            >
                              <MessageSquare className="h-3 w-3" />
                              Ask figure
                            </button>
                          )}
                        </figcaption>
                      </figure>
                    );
                  },
                }}
              >
                {section.markdown}
              </ReactMarkdown>
            </section>
          );
        })}
      </div>
    </article>
  );
}
