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
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-foreground/70" />
        Thinking…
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
                className="max-w-full overflow-x-auto rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-center"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return (
            <span
              key={idx}
              className="inline-block rounded bg-muted/45 px-1.5 py-0.5 align-middle"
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
              className="overflow-x-auto rounded-lg border border-border/60 bg-muted/60 p-3 font-mono text-xs"
            >
              <code>{block.code}</code>
            </pre>
          );
        }

        if (block.type === "quote" && block.text) {
          return (
            <blockquote
              key={idx}
              className="rounded-lg border border-border/60 bg-muted/35 px-3.5 py-2.5 font-serif text-sm italic text-muted-foreground"
            >
              {block.text}
            </blockquote>
          );
        }

        if (block.type === "callout" && block.text) {
          const variant = block.variant || "paper";
          const styles =
            variant === "background"
              ? "border-background-note-border bg-background-note text-foreground"
              : variant === "warning"
                ? "border-highlight-border bg-highlight-wash text-foreground"
                : "border-border/70 bg-secondary/50 text-foreground";
          const Icon =
            variant === "background"
              ? Compass
              : variant === "warning"
                ? AlertTriangle
                : BookOpen;
          const badge =
            variant === "background"
              ? "Outside paper · Prerequisite"
              : variant === "warning"
                ? "Caveat"
                : "From the paper";

          return (
            <div key={idx} className={`rounded-lg border p-3.5 text-xs ${styles}`}>
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{block.title || badge}</span>
                {variant === "background" && (
                  <span className="ml-auto rounded-full border border-background-note-border bg-surface/80 px-2 py-0.5 font-mono text-[11px] font-medium text-background-note-accent">
                    Background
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
              className="mr-1 inline-flex items-center rounded-md border border-border bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-secondary-foreground transition-colors hover:bg-accent"
            >
              {ref.label}
            </button>
          );
        }

        return null;
      })}

      {streaming && (
        <div className="flex items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-foreground/70" />
          Streaming…
        </div>
      )}

      {citations && citations.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
          <span className="text-[11px] font-medium text-muted-foreground">Sources:</span>
          {citations.map((c, idx) => {
            if (!c.kind || !c.refId || !c.label) return null;
            const ref: CitationRef = { kind: c.kind, refId: c.refId, label: c.label };
            return (
              <button
                key={`${ref.refId}-${idx}`}
                type="button"
                onClick={() => onNavigateCitation?.(ref)}
                className="inline-flex items-center rounded-full border border-border bg-secondary/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-secondary-foreground transition-colors hover:bg-accent"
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
