"use client";

import { useMemo, useState } from "react";
import katex from "katex";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Compass,
  Image as ImageIcon,
  ListChecks,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

type SpecimenMode = "explain" | "derive" | "skipped_steps" | "assumptions" | "figure";

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return tex;
  }
}

const MODES: Array<{
  id: SpecimenMode;
  label: string;
  icon: typeof Sparkles;
}> = [
  { id: "explain", label: "Explain", icon: Sparkles },
  { id: "derive", label: "Derive", icon: Calculator },
  { id: "skipped_steps", label: "Skipped steps", icon: ListChecks },
  { id: "assumptions", label: "Assumptions", icon: ShieldAlert },
  { id: "figure", label: "Figure", icon: ImageIcon },
];

export function LivePaperSpecimen() {
  const [mode, setMode] = useState<SpecimenMode>("explain");
  const [flashedAnchor, setFlashedAnchor] = useState<string | null>(null);

  const eq1Html = useMemo(
    () =>
      renderMath(
        "d\\mathbf{x} = \\mathbf{f}(\\mathbf{x}, t)\\,dt + g(t)\\,d\\mathbf{w}",
        true
      ),
    []
  );
  const eq2Html = useMemo(
    () =>
      renderMath(
        "d\\mathbf{x} = \\Big[\\mathbf{f}(\\mathbf{x}, t) - g(t)^2 \\nabla_{\\mathbf{x}} \\log p_t(\\mathbf{x})\\Big]\\,dt + g(t)\\,d\\bar{\\mathbf{w}}",
        true
      ),
    []
  );
  const odeHtml = useMemo(
    () =>
      renderMath(
        "d\\mathbf{x} = \\Big[\\mathbf{f}(\\mathbf{x}, t) - \\tfrac{1}{2} g(t)^2 \\nabla_{\\mathbf{x}} \\log p_t(\\mathbf{x})\\Big]\\,dt",
        true
      ),
    []
  );
  const fpHtml = useMemo(
    () =>
      renderMath(
        "\\frac{\\partial p_t}{\\partial t} = -\\nabla_{\\mathbf{x}} \\cdot \\big(\\mathbf{f} p_t\\big) + \\frac{1}{2} g(t)^2 \\Delta_{\\mathbf{x}} p_t",
        true
      ),
    []
  );
  const scoreInlineHtml = useMemo(
    () => renderMath("\\nabla_{\\mathbf{x}} \\log p_t(\\mathbf{x})", false),
    []
  );
  const marginalHtml = useMemo(() => renderMath("p_t(\\mathbf{x})", false), []);
  const halfFactorHtml = useMemo(() => renderMath("\\tfrac{1}{2} g(t)^2", false), []);
  const identityHtml = useMemo(
    () => renderMath("\\Delta p_t = \\nabla \\cdot (\\nabla p_t) = \\nabla \\cdot (p_t \\nabla \\log p_t)", true),
    []
  );

  const flashAnchor = (anchorId: string) => {
    setFlashedAnchor(anchorId);
    window.setTimeout(() => {
      setFlashedAnchor((cur) => (cur === anchorId ? null : cur));
    }, 1500);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border/75 bg-surface shadow-[var(--shadow-md)]">
      {/* Studio chrome header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 text-[12px]">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            Illustrative excerpt
          </span>
          <span className="h-3.5 w-px bg-border" />
          <span className="truncate font-medium text-foreground">
            Score-Based Generative Modeling through SDEs
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
            p. 3 / 12
          </span>
          <span className="rounded-md border border-border/70 bg-foreground px-2 py-0.5 font-mono text-[10.5px] font-medium text-background">
            Balanced
          </span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.05fr_1fr]">
        {/* Left: Authentic Paper Excerpt with Highlighted Equation */}
        <div className="border-b border-border/60 bg-background/60 p-5 sm:p-7 lg:border-b-0 lg:border-r">
          <div className="mx-auto max-w-prose space-y-4 font-serif text-[14.5px] leading-[1.78] text-foreground/90">
            <div
              className={`rounded-lg px-2 py-1 transition-colors duration-300 ${
                flashedAnchor === "sec-3.1" ? "bg-highlight-wash ring-1 ring-highlight-border" : ""
              }`}
            >
              <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                3.1 Perturbing Data with an SDE
              </p>
              <p className="mt-1.5">
                We model the continuous-time noising process as the solution to an Itô stochastic
                differential equation driven by a standard Wiener process:
              </p>
            </div>

            <div
              className={`relative rounded-lg border px-3 py-2.5 transition-all duration-300 ${
                flashedAnchor === "eq-1"
                  ? "border-highlight-border bg-highlight-wash"
                  : "border-border/60 bg-muted/35"
              }`}
            >
              <div
                className="overflow-x-auto text-center text-[13.5px]"
                dangerouslySetInnerHTML={{ __html: eq1Html }}
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10.5px] text-muted-foreground">
                (1)
              </span>
            </div>

            <p className="px-2">
              By reversing the diffusion in time, samples from the prior can be mapped back onto the
              data distribution through the reverse-time SDE:
            </p>

            {/* Selected / Highlighted Equation */}
            <div
              className={`relative rounded-lg border px-3 py-3 transition-all duration-300 ${
                flashedAnchor === "eq-2"
                  ? "border-foreground/50 bg-highlight-wash ring-1 ring-foreground/20"
                  : "border-highlight-border bg-highlight-wash/80"
              }`}
            >
              <div className="mb-1 flex items-center justify-between font-sans text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                <span>Selected equation</span>
                <span className="font-mono font-normal">Eq. (2) · p.3</span>
              </div>
              <div
                className="overflow-x-auto text-center text-[13px]"
                dangerouslySetInnerHTML={{ __html: eq2Html }}
              />
            </div>

            {/* Interactive Selection Action Strip */}
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border-strong/80 bg-popover p-1 font-sans shadow-[var(--shadow-sm)]">
              {MODES.map((m) => {
                const Icon = m.icon;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${
                      active
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-3 w-3" aria-hidden />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Reactive Grounded Analysis Pane */}
        <div className="flex flex-col bg-surface p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between border-b border-border/50 pb-2.5 text-[11.5px]">
            <span className="font-semibold text-foreground">
              {mode === "explain"
                ? "Passage Explanation"
                : mode === "derive"
                  ? "Step-by-Step Derivation"
                  : mode === "skipped_steps"
                    ? "Skipped Algebraic Steps"
                    : mode === "assumptions"
                      ? "Assumptions Audit"
                      : "Figure 1 · Vision Analysis"}
            </span>
            <span className="font-mono text-[10.5px] text-muted-foreground">
              Click chips to verify anchor
            </span>
          </div>

          <div className="flex-1 space-y-3.5 text-[13px] leading-relaxed text-foreground/90">
            {mode === "explain" && (
              <>
                <p>
                  The reverse-time drift subtracts a score-correction term proportional to{" "}
                  <span dangerouslySetInnerHTML={{ __html: scoreInlineHtml }} /> from the forward
                  drift in{" "}
                  <button
                    type="button"
                    onClick={() => flashAnchor("eq-1")}
                    className="inline-flex rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] font-medium hover:bg-accent"
                  >
                    Eq. (1)
                  </button>
                  . Because the score points toward higher density regions, subtracting it while
                  integrating backward in time steers noisy samples back onto the data manifold.
                </p>

                {/* Epistemic Boundary Callout */}
                <div className="rounded-lg border border-background-note-border bg-background-note p-3.5 text-[12px]">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground">
                    <Compass className="h-3.5 w-3.5 shrink-0 text-background-note-accent" aria-hidden />
                    <span>Background: Anderson&apos;s Reverse-Time Theorem (1982)</span>
                    <span className="ml-auto rounded-full border border-background-note-border bg-surface/80 px-2 py-0.5 font-mono text-[10px] font-medium text-background-note-accent">
                      Background
                    </span>
                  </div>
                  <p className="text-foreground/85">
                    The paper quotes Eq. (2) directly without re-proving it. Anderson (1982) showed
                    that any forward Itô diffusion with smooth positive marginals{" "}
                    <span dangerouslySetInnerHTML={{ __html: marginalHtml }} /> admits a
                    time-reversed SDE whose extra drift equals the divergence of the diffusion
                    tensor times{" "}
                    <span dangerouslySetInnerHTML={{ __html: scoreInlineHtml }} />.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-3">
                  <span className="text-[11px] text-muted-foreground">Sources:</span>
                  {[
                    { id: "sec-3.1", label: "Sec. 3.1" },
                    { id: "eq-1", label: "Eq. (1)" },
                    { id: "eq-2", label: "Eq. (2)" },
                  ].map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => flashAnchor(c.id)}
                      className="rounded-full border border-border bg-secondary/80 px-2.5 py-0.5 font-mono text-[10.5px] font-medium transition-colors hover:bg-accent"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {mode === "derive" && (
              <>
                <p>
                  Starting from the Fokker-Planck equation governing the marginal density of{" "}
                  <button
                    type="button"
                    onClick={() => flashAnchor("eq-1")}
                    className="inline-flex rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] font-medium hover:bg-accent"
                  >
                    Eq. (1)
                  </button>
                  :
                </p>
                <div
                  className="overflow-x-auto rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-center text-[12.5px]"
                  dangerouslySetInnerHTML={{ __html: fpHtml }}
                />
                <p>
                  Rewriting the Laplacian via the log-derivative trick converts the second-order
                  diffusion term into a first-order continuity equation—yielding the deterministic
                  Probability Flow ODE with identical marginals:
                </p>
                <div
                  className="overflow-x-auto rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-center text-[12.5px]"
                  dangerouslySetInnerHTML={{ __html: odeHtml }}
                />
              </>
            )}

            {mode === "skipped_steps" && (
              <>
                <p className="font-medium text-foreground">
                  Why does the deterministic ODE carry{" "}
                  <span dangerouslySetInnerHTML={{ __html: halfFactorHtml }} /> while Eq. (2)
                  carries a full factor of 1?
                </p>
                <div className="rounded-lg border border-background-note-border bg-background-note p-3.5 text-[12px]">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                    <Compass className="h-3.5 w-3.5 text-background-note-accent" aria-hidden />
                    <span>Skipped Identity: Log-Density Divergence</span>
                    <span className="ml-auto rounded-full border border-background-note-border bg-surface/80 px-2 py-0.5 font-mono text-[10px] text-background-note-accent">
                      Background
                    </span>
                  </div>
                  <div
                    className="my-2 overflow-x-auto rounded border border-border/50 bg-surface/80 px-2 py-1.5 text-center text-[12px]"
                    dangerouslySetInnerHTML={{ __html: identityHtml }}
                  />
                  <p className="text-foreground/85">
                    The forward Fokker-Planck diffusion carries a factor of ½. In the stochastic
                    reverse SDE, Brownian noise adds another ½ of variance that must be canceled by
                    an extra ½ score pull—summing to 1. Removing the noise term leaves exactly ½.
                  </p>
                </div>
              </>
            )}

            {mode === "assumptions" && (
              <div className="space-y-2.5 text-[12px]">
                <div className="rounded-lg border border-border/70 bg-background p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-foreground">
                      Explicit: Drift f and diffusion g satisfy global Lipschitz &amp; linear growth
                      conditions.
                    </p>
                    <button
                      type="button"
                      onClick={() => flashAnchor("sec-3.1")}
                      className="shrink-0 rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10px]"
                    >
                      Sec. 3.1
                    </button>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    If violated: Strong unique solutions to the forward/reverse SDE may blow up in
                    finite time.
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-background p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-foreground">
                      Implicit: Score network approximates true score uniformly across low-density
                      regions.
                    </p>
                    <span className="shrink-0 rounded-full border border-destructive/35 bg-destructive/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-destructive">
                      HIGH
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Approximation errors near t → 0 compound during reverse-time discretization.
                  </p>
                </div>
              </div>
            )}

            {mode === "figure" && (
              <div className="space-y-3 text-[12px]">
                <div className="rounded-lg border border-border/70 bg-background p-3">
                  <svg
                    viewBox="0 0 360 118"
                    className="h-28 w-full"
                    role="img"
                    aria-label="Schematic of forward noising and reverse score-guided trajectories"
                  >
                    <line x1="24" y1="98" x2="336" y2="98" stroke="currentColor" strokeOpacity="0.25" />
                    <line x1="24" y1="16" x2="24" y2="98" stroke="currentColor" strokeOpacity="0.25" />
                    <path
                      d="M 40 76 C 110 72, 190 54, 320 28"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.45"
                      strokeWidth="1.75"
                      strokeDasharray="4 4"
                    />
                    <path
                      d="M 320 34 C 225 46, 145 78, 42 78"
                      fill="none"
                      stroke="var(--background-note-accent)"
                      strokeWidth="2.25"
                    />
                    <circle cx="42" cy="78" r="4" fill="var(--background-note-accent)" />
                    <circle cx="320" cy="31" r="4" fill="currentColor" fillOpacity="0.5" />
                    <text x="34" y="112" fontSize="9" fill="currentColor" opacity="0.65">
                      Data p₀(x)
                    </text>
                    <text x="276" y="112" fontSize="9" fill="currentColor" opacity="0.65">
                      Prior p_T(x)
                    </text>
                    <text x="155" y="34" fontSize="9" fill="currentColor" opacity="0.65">
                      Forward SDE →
                    </text>
                    <text x="148" y="84" fontSize="9" fill="var(--background-note-accent)">
                      ← Reverse score pull
                    </text>
                  </svg>
                </div>
                <div className="rounded-lg bg-secondary/70 p-2.5">
                  <strong>Takeaway:</strong> Reverse-time trajectories collapse prior Gaussian
                  samples smoothly back onto high-density data modes once the score field is
                  accurately estimated.
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {["Time t ∈ [0, T]", "Marginal p_t(x)", "Score ∇ log p_t(x)"].map((v) => (
                    <span
                      key={v}
                      className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground"
                    >
                      {v}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-border/50 pt-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-3 w-3" aria-hidden />
              Full-paper prompt cache · 100k tokens
            </span>
            <span className="inline-flex items-center gap-1">
              <AlertTriangle className="h-3 w-3 opacity-60" aria-hidden />
              Sample passage
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
