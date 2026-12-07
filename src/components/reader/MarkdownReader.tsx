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
      className={`mx-auto max-w-[74ch] px-6 py-10 pb-28 sm:px-10 ${
        fontFamily === "serif" ? "font-serif" : "font-sans"
      }`}
    >
      {/* Paper Front Matter Header */}
      <header className="mb-9 border-b border-border/60 pb-7">
        <h1 className="font-sans text-2xl font-semibold leading-tight tracking-[-0.03em] text-foreground sm:text-3xl">
          {ast.frontMatter.title}
        </h1>
        {ast.frontMatter.authors.length > 0 && (
          <p className="mt-3 font-sans text-sm leading-relaxed text-muted-foreground">
            {ast.frontMatter.authors.map((a) => a.name).join(", ")}
          </p>
        )}
        {(ast.frontMatter.venue || ast.frontMatter.year || ast.frontMatter.doi) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 font-sans text-xs text-muted-foreground tabular-nums">
            {ast.frontMatter.venue && (
              <span className="rounded-md border border-border/70 bg-secondary/70 px-2 py-0.5 font-medium text-secondary-foreground">
                {ast.frontMatter.venue}
              </span>
            )}
            {ast.frontMatter.year && <span>{ast.frontMatter.year}</span>}
            {ast.frontMatter.doi && (
              <a
                href={`https://doi.org/${ast.frontMatter.doi}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[11px] underline underline-offset-3 transition-colors hover:text-foreground"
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
                isHighlighted
                  ? "border border-highlight-border bg-highlight-wash px-4 py-3 -mx-4"
                  : ""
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
                        className="my-7 overflow-hidden rounded-xl border border-border/70 bg-surface font-sans shadow-[var(--shadow-xs)]"
                      >
                        <div className="bg-card/50 p-4">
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
                        </div>
                        <figcaption className="flex items-start justify-between gap-3 border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
                          <span className="leading-relaxed">
                            {figMeta?.label && (
                              <span className="mr-1.5 font-mono text-[11px] font-medium text-foreground">
                                {figMeta.label}
                              </span>
                            )}
                            {figMeta?.caption || alt || "Figure"}
                          </span>
                          {figId && (
                            <button
                              type="button"
                              onClick={() => onInspectFigure(figId)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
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
