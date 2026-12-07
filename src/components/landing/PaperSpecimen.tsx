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
    <div className="overflow-hidden rounded-xl border border-border/70 bg-surface text-foreground shadow-[var(--shadow-md)]">
      {/* Calm editorial chrome bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-card px-5 py-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono text-[11px] text-muted-foreground">Sec. 2.1</span>
          <span aria-hidden>·</span>
          <span className="font-medium text-foreground">Sample excerpt: Variational Lower Bound</span>
        </div>

        <div
          role="tablist"
          aria-label="Inspect equation analysis modes"
          className="inline-flex rounded-lg border border-border/80 bg-muted/60 p-0.5 text-xs font-medium"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "anchors"}
            onClick={() => setTab("anchors")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors ${
              tab === "anchors"
                ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Anchors
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "steps"}
            onClick={() => setTab("steps")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors ${
              tab === "steps"
                ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            Skipped Steps
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "background"}
            onClick={() => setTab("background")}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors ${
              tab === "background"
                ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Background
          </button>
        </div>
      </div>

      {/* Two-column warm paper reading sheet + quiet analysis pane */}
      <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.95fr)]">
        <div className="px-6 py-7 sm:px-9 sm:py-8">
          <p className="font-serif text-base leading-[1.78] text-foreground/95">
            Direct optimization of the marginal log-likelihood{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.logpInline }} /> is intractable when
            the true posterior has no closed form. Introducing a recognition distribution{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.qInline }} /> yields the variational
            objective maximized jointly over generative and inference parameters:
          </p>

          <div className="my-5 flex items-center gap-3">
            <div className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-highlight-border bg-highlight-wash px-4 py-3 text-foreground">
              <div
                className="text-center text-sm [&_.katex-display]:my-0 [&_.katex-display]:p-0"
                dangerouslySetInnerHTML={{ __html: mathHtml.elbo }}
              />
            </div>
            <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
              (3)
            </span>
          </div>

          <p className="font-serif text-base leading-[1.78] text-foreground/90">
            The first term rewards faithful reconstruction under samples from{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.qInline }} />, while the KL penalty
            regularizes the approximate posterior toward the prior. Because{" "}
            <span dangerouslySetInnerHTML={{ __html: mathHtml.klInline }} />, raising the objective
            tightens the variational bound on the marginal evidence.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/60 pt-4 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Auto-resolved anchors:</span>
            <span className="font-mono text-[11px]">Eq. (1) Posterior</span>
            <span className="font-mono text-[11px]">Eq. (3) ELBO</span>
            <span className="font-mono text-[11px]">Notation: 4 symbols</span>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 border-t border-border/60 bg-card/70 p-6 lg:border-t-0 lg:border-l">
          {tab === "anchors" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md border border-highlight-border bg-highlight-wash px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                    [Eq. 3]
                  </span>
                  <span className="text-[11px] text-muted-foreground">From the paper</span>
                </div>
                <p className="text-xs leading-relaxed text-foreground/90">
                  Decomposes the evidence bound into expected reconstruction log-likelihood minus
                  prior divergence, anchored to{" "}
                  <span className="font-mono text-[11px] font-medium text-foreground">[Sec. 2.1]</span>{" "}
                  and the latent prior in{" "}
                  <span className="font-mono text-[11px] font-medium text-foreground">[Eq. 1]</span>.
                </p>
              </div>

              <div className="rounded-lg border border-background-note-border bg-background-note p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Background</span>
                  <span className="font-mono text-[11px] text-background-note-accent">
                    Outside paper
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-foreground/85">
                  Non-negativity of{" "}
                  <span dangerouslySetInnerHTML={{ __html: mathHtml.klInline }} /> follows from
                  Gibbs&apos; inequality (Jensen&apos;s inequality on the concave logarithm) —
                  explicitly separated from the authors&apos; claims.
                </p>
              </div>
            </div>
          )}

          {tab === "steps" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md border border-highlight-border bg-highlight-wash px-2 py-0.5 font-mono text-[11px] font-medium text-foreground">
                  [Eq. 3 · Steps]
                </span>
                <span className="text-[11px] text-muted-foreground">Derivation</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                1. Multiply and divide inside the log-marginal by{" "}
                <span dangerouslySetInnerHTML={{ __html: mathHtml.qInline }} /> and take the
                expectation:
              </p>
              <div
                className="overflow-x-auto rounded-lg border border-border/70 bg-surface px-3 py-2 text-xs [&_.katex-display]:my-0 [&_.katex-display]:p-0"
                dangerouslySetInnerHTML={{ __html: mathHtml.step1 }}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                2. Factor the joint density and drop the non-negative posterior KL gap:
              </p>
              <div
                className="overflow-x-auto rounded-lg border border-border/70 bg-surface px-3 py-2 text-xs [&_.katex-display]:my-0 [&_.katex-display]:p-0"
                dangerouslySetInnerHTML={{ __html: mathHtml.step2 }}
              />
            </div>
          )}

          {tab === "background" && (
            <div className="space-y-3">
              <div className="rounded-lg border border-background-note-border bg-background-note p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Prerequisite · Information Theory
                  </span>
                  <span className="font-mono text-[11px] text-background-note-accent">
                    Outside paper
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-foreground/85">
                  Know never blends textbook proofs into manuscript claims. External prerequisites
                  render in dedicated Background callouts so you always know what the paper itself
                  proved versus what comes from prior theory.
                </p>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Clickable citations jump directly to the exact section, equation, or figure inside
                the reader.
              </p>
            </div>
          )}

          <div className="space-y-1 border-t border-border/60 pt-3 text-xs text-muted-foreground">
            <div className="flex items-center justify-between gap-2">
              <span>Views</span>
              <span className="font-medium text-foreground">Markdown · Split · PDF</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Reasoning</span>
              <span className="font-medium text-foreground">Fast · Balanced · Deep</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
