"use client";

import { useState } from "react";
import { Download, FileCode2, FileText, Loader2, Lock, Presentation, Printer } from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { hasFeature, type EffectiveTier } from "@/lib/billing/tiers";

interface ExportMenuProps {
  paperId: string;
  paperTitle: string;
  tier: EffectiveTier;
}

type ExportFormat = "pptx" | "latex" | "markdown" | "html" | "bibtex";

export function ExportMenu({ paperId, paperTitle, tier }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [busyFormat, setBusyFormat] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items: Array<{
    format: ExportFormat;
    label: string;
    ext: string;
    icon: typeof FileText;
    locked: boolean;
  }> = [
    {
      format: "pptx",
      label: "Slide Deck (.pptx)",
      ext: "pptx",
      icon: Presentation,
      locked: !hasFeature(tier, "export_pptx"),
    },
    {
      format: "latex",
      label: "LaTeX Guide (.tex)",
      ext: "tex",
      icon: FileCode2,
      locked: !hasFeature(tier, "export_latex"),
    },
    {
      format: "markdown",
      label: "Study Markdown (.md)",
      ext: "md",
      icon: FileText,
      locked: false,
    },
    {
      format: "html",
      label: "Printable PDF/HTML",
      ext: "html",
      icon: Printer,
      locked: false,
    },
    {
      format: "bibtex",
      label: "BibTeX (.bib)",
      ext: "bib",
      icon: FileCode2,
      locked: !hasFeature(tier, "bibtex"),
    },
  ];

  const handleExport = async (format: ExportFormat, ext: string) => {
    setBusyFormat(format);
    setError(null);
    try {
      const { auth } = getFirebaseClient();
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/v1/papers/${paperId}/export`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ format }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.message || `Export failed (${res.status})`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug =
        paperTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 48) || "paper";
      a.href = url;
      a.download = `${slug}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        {busyFormat ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">Export</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-lg">
          {error && (
            <div className="mb-1 rounded-md bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
              {error}
            </div>
          )}
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.format}
                type="button"
                disabled={item.locked || busyFormat !== null}
                onClick={() => void handleExport(item.format, item.ext)}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                  {item.label}
                </span>
                {item.locked && <Lock className="h-3 w-3 text-muted-foreground" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
