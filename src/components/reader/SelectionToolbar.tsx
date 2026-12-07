"use client";

import { BookMarked, Calculator, Highlighter, ListChecks, Sparkles, X } from "lucide-react";

export type SelectionAction = "explain" | "derive" | "skipped_steps";

interface SelectionToolbarProps {
  selectedText: string;
  onAction: (action: SelectionAction) => void;
  onHighlight: () => void;
  onSaveNote: () => void;
  onDismiss: () => void;
}

export function SelectionToolbar({
  selectedText,
  onAction,
  onHighlight,
  onSaveNote,
  onDismiss,
}: SelectionToolbarProps) {
  if (!selectedText) return null;

  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-sm border border-blueprint-rule bg-blueprint px-2 py-1.5 text-blueprint-foreground shadow-[0_10px_28px_rgba(12,22,48,0.28)]"
    >
      <button
        type="button"
        onClick={() => onAction("explain")}
        className="inline-flex items-center gap-1.5 rounded-sm bg-amber px-3 py-1.5 text-xs font-semibold text-amber-foreground transition-colors hover:bg-amber-hover"
      >
        <Sparkles className="h-3.5 w-3.5" />
        Explain
      </button>
      <button
        type="button"
        onClick={() => onAction("derive")}
        className="inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-xs font-medium text-blueprint-foreground transition-colors hover:bg-blueprint-deep"
      >
        <Calculator className="h-3.5 w-3.5" />
        Derive
      </button>
      <button
        type="button"
        onClick={() => onAction("skipped_steps")}
        className="inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-xs font-medium text-blueprint-foreground transition-colors hover:bg-blueprint-deep"
      >
        <ListChecks className="h-3.5 w-3.5" />
        Skipped Steps
      </button>
      <div className="mx-1 h-4 w-px bg-blueprint-rule" />
      <button
        type="button"
        onClick={onHighlight}
        title="Save highlight"
        aria-label="Save highlight"
        className="inline-flex items-center gap-1 rounded-sm px-2 py-1.5 text-xs font-medium text-blueprint-muted transition-colors hover:bg-blueprint-deep hover:text-blueprint-foreground"
      >
        <Highlighter className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onSaveNote}
        title="Save to notes"
        aria-label="Save to notes"
        className="inline-flex items-center gap-1 rounded-sm px-2 py-1.5 text-xs font-medium text-blueprint-muted transition-colors hover:bg-blueprint-deep hover:text-blueprint-foreground"
      >
        <BookMarked className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss"
        aria-label="Dismiss selection toolbar"
        className="inline-flex items-center rounded-sm p-1.5 text-blueprint-muted transition-colors hover:bg-blueprint-deep hover:text-blueprint-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
