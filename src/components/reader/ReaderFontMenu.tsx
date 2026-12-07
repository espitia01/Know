"use client";

import { useEffect, useRef, useState } from "react";

export type ReaderFontFamily = "serif" | "sans" | "mono";
export type ReaderLayoutWidth = "compact" | "standard" | "wide";
export type ReaderLayoutStyle = "journal" | "modern" | "plain";

export interface ReaderPrefs {
  fontScale: number;
  fontFamily: ReaderFontFamily;
  layoutWidth: ReaderLayoutWidth;
  layoutStyle: ReaderLayoutStyle;
}

export const DEFAULT_READER_PREFS: ReaderPrefs = {
  fontScale: 1,
  fontFamily: "serif",
  layoutWidth: "standard",
  layoutStyle: "journal",
};

const SCALES = [0.85, 0.92, 1, 1.08, 1.16, 1.25];
const FAMILIES: { id: ReaderFontFamily; label: string; familyVar: string }[] = [
  { id: "serif", label: "Serif", familyVar: "var(--font-serif)" },
  { id: "sans", label: "Sans", familyVar: "var(--font-sans)" },
  { id: "mono", label: "Mono", familyVar: "var(--font-mono)" },
];
const WIDTHS: { id: ReaderLayoutWidth; label: string }[] = [
  { id: "compact", label: "Compact" },
  { id: "standard", label: "Standard" },
  { id: "wide", label: "Wide" },
];
const STYLES: { id: ReaderLayoutStyle; label: string; hint: string }[] = [
  { id: "journal", label: "Journal", hint: "Uppercase section headings" },
  { id: "modern", label: "Modern", hint: "Clean title-case headings" },
  { id: "plain", label: "Plain", hint: "No section underlines" },
];

export function bumpScale(current: number, delta: -1 | 1): number {
  let closestIdx = 2;
  let minDiff = Infinity;
  SCALES.forEach((s, i) => {
    const d = Math.abs(s - current);
    if (d < minDiff) {
      minDiff = d;
      closestIdx = i;
    }
  });
  const nextIdx = Math.max(0, Math.min(SCALES.length - 1, closestIdx + delta));
  return SCALES[nextIdx];
}

function MenuLabel({ children }: { children: string }) {
  return (
    <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
      {children}
    </p>
  );
}

interface ReaderFontMenuProps {
  prefs: ReaderPrefs;
  onChange: (next: ReaderPrefs) => void;
}

export function ReaderFontMenu({ prefs, onChange }: ReaderFontMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Reader appearance"
        aria-expanded={open}
        title="Reader typography & width"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border/50 bg-muted/[0.08] text-foreground/90 transition-colors hover:bg-accent/50 ring-focus"
      >
        <span className="text-[11.5px] font-semibold tracking-tight text-muted-foreground/90">
          Aa
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1.5 w-[18rem] rounded-xl border border-border/60 bg-popover p-3.5 text-popover-foreground shadow-[var(--shadow-lg)]">
          <div className="space-y-3.5">
            <div>
              <MenuLabel>Size</MenuLabel>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...prefs, fontScale: bumpScale(prefs.fontScale, -1) })
                  }
                  className="flex-1 rounded-md border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/40"
                  aria-label="Decrease reader font size"
                >
                  A−
                </button>
                <span className="min-w-[2.75rem] text-center text-[10.5px] tabular-nums text-muted-foreground">
                  {Math.round(prefs.fontScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...prefs, fontScale: bumpScale(prefs.fontScale, 1) })
                  }
                  className="flex-1 rounded-md border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/40"
                  aria-label="Increase reader font size"
                >
                  A+
                </button>
              </div>
            </div>

            <div>
              <MenuLabel>Width</MenuLabel>
              <div className="grid grid-cols-3 gap-1.5">
                {WIDTHS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChange({ ...prefs, layoutWidth: w.id })}
                    className={`rounded-md border px-2 py-1.5 text-[11px] font-medium leading-none transition-colors hover:bg-accent/40 ${
                      prefs.layoutWidth === w.id
                        ? "border-foreground/45 bg-accent/40 text-foreground"
                        : "border-border/45 text-muted-foreground"
                    }`}
                    aria-pressed={prefs.layoutWidth === w.id}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <MenuLabel>Style</MenuLabel>
              <div className="space-y-0.5">
                {STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onChange({ ...prefs, layoutStyle: st.id })}
                    title={st.hint}
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11.5px] hover:bg-accent/40 ${
                      prefs.layoutStyle === st.id ? "bg-accent/35 font-medium" : ""
                    }`}
                    aria-pressed={prefs.layoutStyle === st.id}
                  >
                    <span>{st.label}</span>
                    {prefs.layoutStyle === st.id && (
                      <span className="text-muted-foreground" aria-hidden>
                        ✓
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <MenuLabel>Family</MenuLabel>
              <div className="space-y-0.5">
                {FAMILIES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChange({ ...prefs, fontFamily: f.id })}
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11.5px] hover:bg-accent/40 ${
                      prefs.fontFamily === f.id ? "bg-accent/35 font-medium" : ""
                    }`}
                    style={{ fontFamily: f.familyVar }}
                    aria-pressed={prefs.fontFamily === f.id}
                  >
                    <span>{f.label}</span>
                    {prefs.fontFamily === f.id && (
                      <span className="text-muted-foreground" aria-hidden>
                        ✓
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
