"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookMarked, Calculator, ListChecks, Sparkles, X } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { FEATURE_TOOLTIPS } from "@/lib/tooltips";

export type SelectionAction = "explain" | "derive" | "skipped_steps";
export type HighlightColor = "yellow" | "green" | "blue" | "pink";

interface SelectionToolbarProps {
  selectedText: string;
  hasMath?: boolean;
  rect?: { top: number; left: number; width: number; bottom: number } | null;
  onAction: (action: SelectionAction) => void;
  onHighlight: (color: HighlightColor) => void;
  onSaveNote: () => void;
  onDismiss: () => void;
}

const SWATCH_CLASS: Record<HighlightColor, string> = {
  yellow: "bg-yellow-200/95",
  green: "bg-emerald-200/95",
  blue: "bg-sky-200/95",
  pink: "bg-pink-200/95",
};

export function SelectionToolbar({
  selectedText,
  hasMath = false,
  rect,
  onAction,
  onHighlight,
  onSaveNote,
  onDismiss,
}: SelectionToolbarProps) {
  const [portalReady, setPortalReady] = useState(false);
  const [highlightColor, setHighlightColor] = useState<HighlightColor>("yellow");
  const [swatchOpen, setSwatchOpen] = useState(false);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    setSwatchOpen(false);
  }, [selectedText]);

  if (!selectedText || !portalReady || typeof document === "undefined") return null;

  let style: React.CSSProperties;
  if (rect && typeof window !== "undefined") {
    const centerX = rect.left + rect.width / 2;
    const clampedX = Math.max(200, Math.min(window.innerWidth - 200, centerX));
    const placeAbove = rect.top > 76;
    const top = placeAbove ? rect.top - 50 : Math.min(window.innerHeight - 60, rect.bottom + 10);
    style = {
      position: "fixed",
      left: clampedX,
      top,
      transform: "translateX(-50%)",
    };
  } else {
    style = {
      position: "fixed",
      bottom: 24,
      left: "50%",
      transform: "translateX(-50%)",
    };
  }

  const toolbar = (
    <div
      role="toolbar"
      aria-label="Selection actions"
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className="z-[85] flex items-center gap-0.5 rounded-xl border border-border-strong/90 bg-popover/98 px-1.5 py-1 text-popover-foreground shadow-[var(--shadow-lg)] backdrop-blur-md"
    >
      <Tooltip content={FEATURE_TOOLTIPS.Explain} side="bottom">
        <button
          type="button"
          onClick={() => onAction("explain")}
          className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-2.5 py-1.5 text-[11.5px] font-medium text-background transition-opacity hover:opacity-90"
        >
          <Sparkles className="h-3 w-3" aria-hidden />
          Explain
        </button>
      </Tooltip>

      {hasMath && (
        <>
          <Tooltip content={FEATURE_TOOLTIPS.Derive} side="bottom">
            <button
              type="button"
              onClick={() => onAction("derive")}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
            >
              <Calculator className="h-3 w-3" aria-hidden />
              Derive
            </button>
          </Tooltip>

          <Tooltip content={FEATURE_TOOLTIPS.Steps} side="bottom">
            <button
              type="button"
              onClick={() => onAction("skipped_steps")}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
            >
              <ListChecks className="h-3 w-3" aria-hidden />
              Steps
            </button>
          </Tooltip>
        </>
      )}

      <div className="mx-1 h-4 w-px bg-border/80" />

      <div className="relative flex items-center">
        <Tooltip content={FEATURE_TOOLTIPS.Highlight} side="bottom">
          <button
            type="button"
            onClick={() => onHighlight(highlightColor)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
          >
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ring-1 ring-border/50 ${SWATCH_CLASS[highlightColor]}`}
            />
            Highlight
          </button>
        </Tooltip>
        <button
          type="button"
          aria-label="Choose highlight color"
          onClick={() => setSwatchOpen((v) => !v)}
          className="rounded-lg px-1 py-1.5 text-[10px] text-muted-foreground transition-colors hover:bg-accent"
        >
          ▾
        </button>
        {swatchOpen && (
          <div className="absolute bottom-full left-0 mb-1.5 flex gap-1.5 rounded-lg border border-border/70 bg-popover p-1.5 shadow-[var(--shadow-md)]">
            {(["yellow", "green", "blue", "pink"] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Highlight ${c}`}
                onClick={() => {
                  setHighlightColor(c);
                  setSwatchOpen(false);
                }}
                className={`h-5 w-5 rounded-full ring-1 ring-border/50 transition-transform hover:scale-110 ${SWATCH_CLASS[c]}`}
              />
            ))}
          </div>
        )}
      </div>

      <Tooltip content={FEATURE_TOOLTIPS.Note} side="bottom">
        <button
          type="button"
          onClick={onSaveNote}
          aria-label="Save to notes"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
        >
          <BookMarked className="h-3 w-3" aria-hidden />
          Note
        </button>
      </Tooltip>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss selection toolbar"
        className="inline-flex items-center rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="h-3 w-3" aria-hidden />
      </button>
    </div>
  );

  return createPortal(toolbar, document.body);
}
