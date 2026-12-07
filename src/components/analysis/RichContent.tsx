"use client";

import katex from "katex";
import { AlertTriangle, BookOpen, Compass } from "lucide-react";
import type { CitationRef, ContentBlock } from "@/lib/server/ai/schemas";

export function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return tex;
  }
}

interface RichContentProps {
  blocks: Array<Partial<ContentBlock>> | undefined;
  citations?: Array<Partial<CitationRef>>;
  streaming?: boolean;
  onNavigateCitation?: (citation: CitationRef) => void;
}

export function RichContent({
  blocks,
  citations,
  streaming = false,
  onNavigateCitation,
}: RichContentProps) {
  if (!blocks || blocks.length === 0) {
    return streaming ? (
      <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
        <span className="inline-block h-2 w-2 animate-pulse bg-amber" />
        Resolving context…
      </div>
    ) : null;
  }

  return (
    <div className="space-y-3 text-sm leading-relaxed text-foreground">
      {blocks.map((block, idx) => {
        if (!block || !block.type) return null;

        if (block.type === "heading" && block.text) {
          return (
            <h4 key={idx} className="pt-1.5 text-sm font-semibold tracking-tight text-foreground">
              {block.text}
            </h4>
          );
        }

        if (block.type === "prose" && block.text) {
          return (
            <p key={idx} className="whitespace-pre-wrap text-foreground/95">
              {block.text}
            </p>
          );
        }

        if (block.type === "math" && block.tex) {
          const isDisplay = Boolean(block.display);
          const html = renderKatexSafe(block.tex, isDisplay);
          if (isDisplay) {
            return (
              <div
                key={idx}
                className="max-w-full overflow-x-auto border border-border bg-card px-3 py-2.5 text-center"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return (
            <span
              key={idx}
              className="inline-block bg-muted/60 px-1.5 py-0.5 align-middle"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        if (block.type === "list" && Array.isArray(block.items)) {
          const Tag = block.ordered ? "ol" : "ul";
          return (
            <Tag
              key={idx}
              className={
                block.ordered
                  ? "list-decimal space-y-1.5 pl-5"
                  : "list-disc space-y-1.5 pl-5"
              }
            >
              {block.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </Tag>
          );
        }

        if (block.type === "code" && block.code) {
          return (
            <pre
              key={idx}
              className="overflow-x-auto border border-border bg-muted/60 p-3 font-mono text-xs"
            >
              <code>{block.code}</code>
            </pre>
          );
        }

        if (block.type === "quote" && block.text) {
          return (
            <blockquote
              key={idx}
              className="border border-border bg-card/80 px-3.5 py-2.5 font-serif text-sm italic text-muted-foreground"
            >
              {block.text}
            </blockquote>
          );
        }

        if (block.type === "callout" && block.text) {
          const variant = block.variant || "paper";
          const styles =
            variant === "background"
              ? "border-blueprint/35 bg-secondary/70 text-foreground dark:border-amber-border dark:bg-secondary/50"
              : variant === "warning"
                ? "border-amber-border bg-amber-wash/70 text-foreground"
                : "border-border bg-card text-foreground";
          const Icon =
            variant === "background"
              ? Compass
              : variant === "warning"
                ? AlertTriangle
                : BookOpen;
          const badge =
            variant === "background"
              ? "Prerequisite derivation"
              : variant === "warning"
                ? "Caveat"
                : "From the paper";

          return (
            <div key={idx} className={`border p-3 text-xs ${styles}`}>
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{block.title || badge}</span>
                {variant === "background" && (
                  <span className="ml-auto border border-blueprint/30 bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-blueprint dark:border-amber-border dark:text-amber">
                    Outside paper
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">{block.text}</p>
            </div>
          );
        }

        if (block.type === "citation" && block.kind && block.refId && block.label) {
          const ref: CitationRef = {
            kind: block.kind,
            refId: block.refId,
            label: block.label,
          };
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onNavigateCitation?.(ref)}
              className="mr-1 inline-flex items-center border border-amber-border bg-amber-wash px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-amber hover:text-amber-foreground"
            >
              {ref.label}
            </button>
          );
        }

        return null;
      })}

      {streaming && (
        <div className="flex items-center gap-1.5 pt-1 font-mono text-[11px] text-muted-foreground">
          <span className="inline-block h-1.5 w-1.5 animate-pulse bg-amber" />
          Streaming…
        </div>
      )}

      {citations && citations.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Anchors:
          </span>
          {citations.map((c, idx) => {
            if (!c.kind || !c.refId || !c.label) return null;
            const ref: CitationRef = { kind: c.kind, refId: c.refId, label: c.label };
            return (
              <button
                key={`${ref.refId}-${idx}`}
                type="button"
                onClick={() => onNavigateCitation?.(ref)}
                className="inline-flex items-center border border-amber-border bg-amber-wash px-2 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-amber hover:text-amber-foreground"
              >
                {ref.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
