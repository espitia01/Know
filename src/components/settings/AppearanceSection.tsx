"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import {
  BACKGROUND_PRESETS,
  type BackgroundPresetId,
  type BackgroundState,
  DEFAULT_BACKGROUND_STATE,
  applyBackgroundState,
  presetDisplayImage,
  readBackgroundCache,
  writeBackgroundCache,
} from "@/lib/backgroundImage";
import type { EffectiveTier } from "@/lib/billing/tiers";

type Props = {
  tier: EffectiveTier;
};

export function AppearanceSection({ tier }: Props) {
  const entitled = tier === "scholar" || tier === "researcher";
  const { firebaseUser } = useAuth();
  const { resolvedTheme } = useTheme();
  const userId = firebaseUser?.uid ?? null;

  const [state, setState] = useState<BackgroundState>(DEFAULT_BACKGROUND_STATE);

  useEffect(() => {
    if (!userId) return;
    setState(readBackgroundCache(userId));
  }, [userId]);

  const persist = useCallback(
    (next: BackgroundState) => {
      if (!userId) return;
      setState(next);
      writeBackgroundCache(next, userId);
      applyBackgroundState(next, resolvedTheme === "dark");
    },
    [userId, resolvedTheme]
  );

  const selectPreset = useCallback(
    (id: BackgroundPresetId) => {
      if (!entitled) return;
      persist({ ...state, presetId: id });
    },
    [entitled, state, persist]
  );

  const setOpacity = useCallback(
    (value: number) => {
      persist({ ...state, opacity: value });
    },
    [state, persist]
  );

  const resetAll = useCallback(() => {
    persist(DEFAULT_BACKGROUND_STATE);
  }, [persist]);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-[15px] font-semibold tracking-[-0.02em] text-foreground">
          Appearance
        </h2>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Pick a subtle background for the dashboard and library.
        </p>
      </div>

      <div className="space-y-5 rounded-xl border border-border/50 bg-card/30 p-5 dark:bg-card/25">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13.5px] font-semibold text-foreground">Workspace backdrop</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground/85">
              Applies gently behind the dashboard, library, and settings.
            </p>
          </div>
          {!entitled && (
            <span className="rounded-md border border-border/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Scholar+
            </span>
          )}
        </div>

        {!entitled ? (
          <div className="space-y-2 rounded-lg border border-border/50 px-4 py-4">
            <p className="text-[12.5px] text-foreground/90">
              Choose a curated background for your dashboard and library.
            </p>
            <p className="text-[11.5px] text-muted-foreground">
              Available on Scholar and Researcher plans.
            </p>
            <div className="pt-1">
              <Link
                href="/#pricing"
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-foreground transition-colors hover:text-foreground/80"
              >
                View plans <span aria-hidden>→</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {BACKGROUND_PRESETS.map((p) => {
                const active = state.presetId === p.id;
                const swatchImage = presetDisplayImage(p, resolvedTheme === "dark");
                const swatchStyle: React.CSSProperties =
                  p.id === "none"
                    ? { background: "var(--background)" }
                    : {
                        backgroundImage: swatchImage,
                        backgroundSize: p.size ?? "cover",
                        backgroundRepeat: p.repeat ?? "no-repeat",
                        backgroundPosition: p.position ?? "center",
                        backgroundColor: "var(--background)",
                      };
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPreset(p.id)}
                    className={`group relative aspect-[4/3] overflow-hidden rounded-xl border transition-all ring-focus ${
                      active
                        ? "border-foreground/50 shadow-[var(--shadow-sm)]"
                        : "border-border hover:border-border-strong"
                    }`}
                    aria-pressed={active}
                    aria-label={`Use ${p.label} background`}
                  >
                    <div className="absolute inset-0" style={swatchStyle} />
                    <div className="pointer-events-none absolute inset-0 flex items-end justify-start p-1.5">
                      <span className="rounded-md bg-background/90 px-1.5 py-0.5 text-[10px] font-medium text-foreground/90">
                        {p.label}
                      </span>
                    </div>
                    {active && (
                      <div className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-foreground text-background">
                        <svg
                          className="h-2.5 w-2.5"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={3}
                          aria-hidden
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <label htmlFor="bg-opacity">Intensity</label>
                <span className="tabular-nums">{Math.round(state.opacity * 100)}%</span>
              </div>
              <input
                id="bg-opacity"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.opacity}
                onChange={(e) => setOpacity(parseFloat(e.target.value))}
                className="w-full accent-foreground"
                disabled={state.presetId === "none"}
              />
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={resetAll}
                className="text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
              >
                Reset to default
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
