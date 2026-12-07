"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Download, X } from "lucide-react";

interface BibtexModalProps {
  open: boolean;
  onClose: () => void;
  bibtex: string;
  label?: string;
  count?: number;
}

export function BibtexModal({ open, onClose, bibtex, label, count }: BibtexModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleCopy = useCallback(() => {
    if (!bibtex) return;
    navigator.clipboard.writeText(bibtex).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [bibtex]);

  const handleDownload = useCallback(() => {
    if (!bibtex) return;
    const blob = new Blob([bibtex], { type: "application/x-bibtex;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "know-citations.bib";
    a.click();
    URL.revokeObjectURL(url);
  }, [bibtex]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="BibTeX export"
    >
      <div className="absolute inset-0 bg-foreground/25 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-xl border border-border/60 bg-popover text-popover-foreground shadow-[var(--shadow-lg)]">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0 pr-3">
            <h3 className="text-[14px] font-semibold text-foreground">BibTeX Export</h3>
            {label && (
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {label}
                {typeof count === "number" ? ` · ${count} citation${count === 1 ? "" : "s"}` : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground ring-focus"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {bibtex ? (
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/35 p-4 font-mono text-[11.5px] leading-relaxed text-foreground/90">
              {bibtex}
            </pre>
          ) : (
            <p className="py-8 text-center text-[13px] text-muted-foreground">
              No BibTeX entries available for this selection yet.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
          <button
            type="button"
            onClick={handleDownload}
            disabled={!bibtex}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            Download .bib
          </button>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!bibtex}
            className="btn-primary-glass inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-40"
          >
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
            {copied ? "Copied" : "Copy BibTeX"}
          </button>
        </div>
      </div>
    </div>
  );
}
