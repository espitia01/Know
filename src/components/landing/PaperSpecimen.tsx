"use client";

import { useMemo, useState } from "react";
import katex from "katex";
import { BookOpen, Compass, ListChecks } from "lucide-react";

type SpecimenTab = "anchors" | "steps" | "background";

function renderMath(tex: string, displayMode: boolean): string {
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

export function PaperSpecimen() {
  const [tab, setTab] = useState<SpecimenTab>("anchors");

  const mathHtml = useMemo(
    () => ({
      elbo: renderMath(
        "\\mathcal{L}(\\theta) = \\mathbb{E}_{q}[\\log p_\\theta(\\mathbf{x}\\mid\\mathbf{z})] - D_{\\mathrm{KL}}(q \\,\\|\\, p)",
        true
      ),
      step1: renderMath(
        "\\begin{aligned}\\log p_\\theta(\\mathbf{x}) &= \\mathbb{E}_{q}\\!\\left[\\log \\frac{p_\\theta(\\mathbf{x}, \\mathbf{z})}{q(\\mathbf{z}\\mid\\mathbf{x})}\\right] \\\\ &\\quad + D_{\\mathrm{KL}}(q \\,\\|\\, p_\\theta(\\mathbf{z}\\mid\\mathbf{x}))\\end{aligned}",
        true
      ),
      step2: renderMath(
        "\\begin{aligned}p_\\theta(\\mathbf{x}, \\mathbf{z}) &= p_\\theta(\\mathbf{x}\\mid\\mathbf{z})\\,p(\\mathbf{z}) \\\\ \\Longrightarrow\\; \\log p_\\theta(\\mathbf{x}) &\\ge \\mathcal{L}(\\theta)\\end{aligned}",
        true
      ),
      klInline: renderMath("D_{\\mathrm{KL}}(q \\,\\|\\, p) \\ge 0", false),
      qInline: renderMath("q_\\phi(\\mathbf{z}\\mid\\mathbf{x})", false),
      logpInline: renderMath("\\log p_\\theta(\\mathbf{x})", false),
    }),
    []
  );

  return (
    <div className="flex h-full flex-col border-t border-l border-border bg-surface text-foreground">
      {/* Specimen sheet chrome: real interactive mode switches */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-5 py-2.5">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Sample excerpt · Sec. 2.1
          </span>
          <span className="hidden text-muted-foreground/60 sm:inline">/</span>
          <span className="hidden text-xs font-medium text-foreground sm:inline">
            Variational Lower Bound
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Inspect equation analysis modes"
          className="inline-flex border border-border bg-background p-0.5 text-[11px] font-medium"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "anchors"}
            onClick={() => setTab("anchors")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 transition-colors ${
              tab === "anchors"
                ? "bg-blueprint text-blueprint-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BookOpen className="h-3 w-3" />
            Anchors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "steps"}
            onClick={() => setTab("steps")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 transition-colors ${
              tab === "steps"
                ? "bg-blueprint text-blueprint-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ListChecks className="h-3 w-3" />
            Skipped Steps
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "background"}
            onClick={() => setTab("background")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 transition-colors ${
              tab === "background"
                ? "bg-blueprint text-blueprint-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Compass className="h-3 w-3" />
            Background
          </button>
        </div>
      </div>

      {/* Two-zone drafting sheet: calm reading column + optical anchor margin */}
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1.55fr)_minmax(240px,0.9fr)]">
        {/* Left: Calm STIX Two Text reading column */}
        <div className="px-6 py-7 sm:px-8 sm:py-8">
          <p className="font-serif text-base leading-[1.78] text-foreground/95">
            Direct optimization of the marginal log-likelihood{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.logpInline }} /> is intractable when
            the true posterior has no closed form. Introducing a recognition distribution{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.qInline }} /> yields the variational
            objective maximized jointly over generative and inference parameters:
          </p>

          {/* Highlighted equation with coordinate leader line */}
          <div className="relative my-5 flex items-center gap-2.5">
            <div className="min-w-0 flex-1 overflow-x-auto border border-amber-border bg-amber-wash px-3 py-2 text-foreground">
              <div
                className="text-center text-sm [&_.katex-display]:my-0 [&_.katex-display]:border-0 [&_.katex-display]:bg-transparent [&_.katex-display]:p-0"
                dangerouslySetInnerHTML={{ __html: mathHtml.elbo }}
              />
            </div>
            <span className="shrink-0 font-mono text-xs font-medium text-muted-foreground tabular-nums">
              (3)
            </span>
            {/* Optical leader connecting equation (3) to margin on lg+ */}
            <div
              aria-hidden="true"
              className="pointer-events-none hidden items-center lg:flex"
            >
              <span className="h-px w-6 bg-amber" />
              <span className="h-2 w-2 rounded-full bg-amber" />
            </div>
          </div>

          <p className="font-serif text-base leading-[1.78] text-foreground/90">
            The first term rewards faithful reconstruction under samples from{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.qInline }} />, while the KL penalty
            regularizes the approximate posterior toward the prior. Because{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.klInline }} />, raising the objective
            tightens the variational bound on the marginal evidence.
          </p>

          {/* Subtle notation provenance bar at bottom of specimen */}
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-border pt-3.5 font-mono text-[11px] text-muted-foreground">
            <span>AUTO-RESOLVED:</span>
            <span className="text-foreground">Eq. (1) Posterior</span>
            <span className="text-foreground">Eq. (3) ELBO</span>
            <span className="text-foreground">Glossary: 4 symbols</span>
          </div>
        </div>

        {/* Right: Optical analysis margin showing paper-grounded vs. background separation */}
        <div className="flex flex-col justify-between gap-4 border-t border-border bg-card/70 p-5 lg:border-t-0 lg:border-l">
          {tab === "anchors" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center border border-amber-border bg-amber-wash px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                    [Eq. 3]
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Paper-grounded
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-foreground/90">
                  Decomposes the evidence bound into expected reconstruction log-likelihood minus
                  prior divergence, referencing{" "}
                  <span className="font-mono text-[11px] font-medium text-blueprint dark:text-amber">
                    [Sec. 2.1]
                  </span>{" "}
                  and the latent prior defined in{" "}
                  <span className="font-mono text-[11px] font-medium text-blueprint dark:text-amber">
                    [Eq. 1]
                  </span>
                  .
                </p>
              </div>

              <div className="border border-border bg-surface p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Background</span>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Outside paper
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Non-negativity of{" "}
                  <span dangerouslySetInnerHTML={{ __html: mathHtml.klInline }} /> follows from
                  Gibbs&apos; inequality (Jensen&apos;s inequality applied to the strictly concave
                  logarithm)—explicitly separated from the authors&apos; claims.
                </p>
              </div>
            </div>
          )}

          {tab === "steps" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center border border-amber-border bg-amber-wash px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                  [Eq. 3 · Steps]
                </span>
                <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Derived
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                1. Multiply and divide inside the log-marginal by{" "}
                <span dangerouslySetInnerHTML={{ __html: mathHtml.qInline }} /> and take the
                expectation:
              </p>
              <div
                className="overflow-x-auto border border-border bg-surface px-2.5 py-2 text-xs [&_.katex-display]:my-0 [&_.katex-display]:border-0 [&_.katex-display]:bg-transparent [&_.katex-display]:p-0"
                dangerouslySetInnerHTML={{ __html: mathHtml.step1 }}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                2. Factor the joint density and drop the non-negative posterior KL gap:
              </p>
              <div
                className="overflow-x-auto border border-border bg-surface px-2.5 py-2 text-xs [&_.katex-display]:my-0 [&_.katex-display]:border-0 [&_.katex-display]:bg-transparent [&_.katex-display]:p-0"
                dangerouslySetInnerHTML={{ __html: mathHtml.step2 }}
              />
            </div>
          )}

          {tab === "background" && (
            <div className="space-y-3">
              <div className="border border-border bg-surface p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Prerequisite · Info Theory
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    Outside paper
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-foreground/90">
                  Know never blends textbook proofs into paper summaries. External prerequisites
                  (like Jensen&apos;s inequality, reparameterization gradients, or measure-theoretic
                  conditions) render in dedicated Background blocks so you always know what the
                  manuscript itself proved.
                </p>
              </div>
              <div className="border-t border-border pt-3 text-[11px] text-muted-foreground">
                Clickable citations jump directly to the exact section, equation, or figure in the
                reader.
              </div>
            </div>
          )}

          <div className="space-y-1 border-t border-border pt-3 font-mono text-[11px] text-muted-foreground">
            <div className="flex items-center justify-between gap-2">
              <span>VIEW</span>
              <span className="text-foreground">MARKDOWN · SPLIT · PDF</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>REASONING</span>
              <span className="text-foreground">FAST · BALANCED · DEEP</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
