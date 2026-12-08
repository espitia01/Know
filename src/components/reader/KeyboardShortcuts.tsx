"use client";

import { useEffect, useState } from "react";
import type { AnalysisTab } from "@/components/analysis/AnalysisPane";

const TAB_KEYS: Record<string, AnalysisTab> = {
  "1": "summary",
  "2": "pre_reading",
  "3": "assumptions",
  "4": "qa",
  "5": "figures",
  "6": "references",
  "7": "practice",
  "8": "notes",
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

interface KeyboardShortcutsProps {
  onSelectTab: (tab: AnalysisTab) => void;
  onTogglePanel: () => void;
  onToggleFocusMode: () => void;
}

export function KeyboardShortcuts({
  onSelectTab,
  onTogglePanel,
  onToggleFocusMode,
}: KeyboardShortcutsProps) {
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;

      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }

      if (mod && e.key === "\\") {
        e.preventDefault();
        onTogglePanel();
        return;
      }

      if (mod && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        onToggleFocusMode();
        return;
      }

      const tab = TAB_KEYS[e.key];
      if (!mod && !e.altKey && !e.shiftKey && tab) {
        e.preventDefault();
        onSelectTab(tab);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onSelectTab, onTogglePanel, onToggleFocusMode]);

  if (!helpOpen) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[70] w-64 rounded-lg border border-border/60 bg-popover p-3 text-popover-foreground shadow-[var(--shadow-md)]">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-2">
        <p className="text-[11px] font-medium text-muted-foreground">Keyboard shortcuts</p>
        <button
          type="button"
          onClick={() => setHelpOpen(false)}
          className="text-muted-foreground/60 transition-colors hover:text-foreground"
          aria-label="Close shortcuts"
        >
          ×
        </button>
      </div>
      <div className="space-y-1.5 pt-2 text-[11px]">
        <Shortcut keys="⌘/Ctrl + \\" label="Toggle analysis pane" />
        <Shortcut keys="⌘/Ctrl + ⇧ + F" label="Focus mode" />
        <Shortcut keys="1–8" label="Switch analysis tabs" />
        <Shortcut keys="?" label="Show / hide this help" />
      </div>
    </div>
  );
}

function Shortcut({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <kbd className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground/80">
        {keys}
      </kbd>
    </div>
  );
}
