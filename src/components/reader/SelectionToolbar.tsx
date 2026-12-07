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
      className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border-strong bg-surface/95 px-2 py-1.5 shadow-[var(--shadow-lg)] backdrop-blur-md"
    >
      <button
        type="button"
        onClick={() => onAction("explain")}
        className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90"
      >
        <Sparkles className="h-3.5 w-3.5" />
        Explain
      </button>
      <button
        type="button"
        onClick={() => onAction("derive")}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
      >
        <Calculator className="h-3.5 w-3.5" />
        Derive
      </button>
      <button
        type="button"
        onClick={() => onAction("skipped_steps")}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
      >
        <ListChecks className="h-3.5 w-3.5" />
        Skipped Steps
      </button>
      <div className="mx-1 h-4 w-px bg-border" />
      <button
        type="button"
        onClick={onHighlight}
        title="Save highlight"
        aria-label="Save highlight"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Highlighter className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onSaveNote}
        title="Save to notes"
        aria-label="Save to notes"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <BookMarked className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss"
        aria-label="Dismiss selection toolbar"
        className="inline-flex items-center rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
