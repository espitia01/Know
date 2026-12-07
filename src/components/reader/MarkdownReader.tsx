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
      <header className="mb-9 border-b border-border pb-7">
        <div className="mb-3 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground tabular-nums">
          <span>MANUSCRIPT</span>
          {ast.frontMatter.year && (
            <>
              <span>·</span>
              <span>{ast.frontMatter.year}</span>
            </>
          )}
          {ast.frontMatter.venue && (
            <>
              <span>·</span>
              <span className="text-foreground">{ast.frontMatter.venue}</span>
            </>
          )}
          {ast.frontMatter.doi && (
            <>
              <span>·</span>
              <a
                href={`https://doi.org/${ast.frontMatter.doi}`}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-3 hover:text-foreground"
              >
                DOI: {ast.frontMatter.doi}
              </a>
            </>
          )}
        </div>

        <h1 className="font-sans text-2xl font-bold leading-tight tracking-[-0.025em] text-foreground sm:text-3xl">
          {ast.frontMatter.title}
        </h1>
        {ast.frontMatter.authors.length > 0 && (
          <p className="mt-3 font-sans text-sm leading-relaxed text-muted-foreground">
            {ast.frontMatter.authors.map((a) => a.name).join(", ")}
          </p>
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
              className={`scroll-mt-20 transition-colors ${
                isHighlighted
                  ? "border border-amber-border bg-amber-wash/70 px-4 py-3 -mx-4"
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
                        className="my-7 overflow-hidden border border-border bg-surface font-sans"
                      >
                        <div className="bg-card/60 p-4">
                          {resolvedUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={resolvedUrl}
                              alt={alt || figMeta?.label || "Paper figure"}
                              className="mx-auto max-h-[460px] object-contain"
                            />
                          ) : (
                            <div className="flex h-36 items-center justify-center bg-muted text-xs text-muted-foreground">
                              <ImageIcon className="mr-2 h-4 w-4" />
                              {figMeta?.label || alt || "Extracted figure"}
                            </div>
                          )}
                        </div>
                        <figcaption className="flex items-start justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
                          <span className="leading-relaxed">
                            {figMeta?.label && (
                              <span className="mr-1.5 font-mono text-[11px] font-semibold text-foreground">
                                [{figMeta.label}]
                              </span>
                            )}
                            {figMeta?.caption || alt || "Figure"}
                          </span>
                          {figId && (
                            <button
                              type="button"
                              onClick={() => onInspectFigure(figId)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-blueprint hover:text-blueprint-foreground"
                            >
                              <MessageSquare className="h-3 w-3" />
                              Inspect figure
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
