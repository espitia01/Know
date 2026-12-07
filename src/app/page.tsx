"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { PaperSpecimen } from "@/components/landing/PaperSpecimen";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import { TIERS, type BillingInterval } from "@/lib/billing/tiers";

const RULER_TICKS = [250, 200, 150, 100, 50];

export default function HomePage() {
  const router = useRouter();
  const { firebaseUser, me, startGuestTrial } = useAuth();
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleTryFree = async () => {
    setBusyAction("trial");
    setError(null);
    try {
      await startGuestTrial();
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start guest trial.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubscribe = async (tier: "scholar" | "researcher") => {
    setError(null);
    if (!firebaseUser || me?.user.isAnonymous) {
      router.push(`/sign-up?plan=${tier}&interval=${interval}`);
      return;
    }
    setBusyAction(tier);
    try {
      const { url } = await apiFetch<{ url: string }>("/api/v1/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ tier, interval }),
      });
      window.location.href = url;
    } catch (err) {
      if (err instanceof ClientApiError && err.code === "already_subscribed") {
        router.push("/settings");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not start checkout.");
    } finally {
      setBusyAction(null);
    }
  };

  const pricingCards = [TIERS.free, TIERS.scholar, TIERS.researcher];

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar onTryPdf={() => void handleTryFree()} tryBusy={busyAction === "trial"} />

      <main className="flex-1">
        {/* First Viewport: Architectural Blueprint Cobalt Left + Live Drafting-Vellum Specimen Right */}
        <section className="relative overflow-hidden border-b border-border bg-blueprint text-blueprint-foreground">
          <div className="mx-auto flex max-w-[1440px]">
            {/* Optical drafting ruler margin (visible on md+) */}
            <div
              aria-hidden="true"
              className="drafting-ruler hidden w-10 shrink-0 flex-col justify-between border-r border-blueprint-rule py-10 pl-3 md:flex"
            >
              {RULER_TICKS.map((tick) => (
                <span
                  key={tick}
                  className="origin-left -rotate-90 font-mono text-[11px] tracking-widest text-blueprint-muted/70 tabular-nums"
                >
                  {tick}
                </span>
              ))}
            </div>

            {/* Asymmetric spread: 38% blueprint thesis / 62% live vellum specimen */}
            <div className="grid flex-1 lg:grid-cols-[minmax(320px,0.78fr)_minmax(0,1.22fr)]">
              <div className="flex flex-col justify-center px-6 py-12 sm:px-10 lg:py-16 lg:pr-12">
                <h1 className="text-4xl font-bold leading-[1.06] tracking-[-0.03em] text-blueprint-foreground sm:text-5xl">
                  Read dense papers like they were written to be understood.
                </h1>
                <p className="mt-5 max-w-md text-base leading-relaxed text-blueprint-muted">
                  LaTeX Markdown reading, automatic equation cross-referencing, and grounded
                  derivations—always one click from the original PDF.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 border border-amber/60 bg-blueprint-deep px-3.5 py-2.5 text-xs text-blueprint-foreground"
                  >
                    {error}
                  </div>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busyAction === "trial"}
                    onClick={() => void handleTryFree()}
                    className="inline-flex items-center gap-2 rounded-sm bg-amber px-5 py-3 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
                  >
                    {busyAction === "trial" ? "Starting guest session…" : "Try on your own PDF"}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <Link
                    href={firebaseUser ? "/library" : "/sign-up"}
                    className="inline-flex items-center gap-2 rounded-sm border border-blueprint-rule bg-blueprint-deep/60 px-4 py-3 text-sm font-medium text-blueprint-foreground transition-colors hover:bg-blueprint-deep"
                  >
                    {firebaseUser ? "Open Library" : "Create free account"}
                  </Link>
                </div>

                <p className="mt-4 font-mono text-xs text-blueprint-muted/90 tabular-nums">
                  1 PDF up to 20 pages, kept 24h · no sign-up required
                </p>
              </div>

              {/* Dominant right two-thirds: live interactive drafting-vellum sheet */}
              <div className="px-4 pb-8 pt-2 sm:px-8 lg:px-0 lg:pb-0 lg:pt-8">
                <PaperSpecimen />
              </div>
            </div>
          </div>
        </section>

        {/* Mechanism Specification Ledger — drafting-ruled structure, zero generic card grid */}
        <section id="method" className="border-b border-border bg-surface">
          <div className="mx-auto max-w-[1440px] px-6 py-16 sm:px-10 lg:px-14 lg:py-20">
            <div className="grid gap-6 border-b border-border pb-8 lg:grid-cols-[1fr_1.4fr] lg:items-end">
              <h2 className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
                Built around how mathematical papers are actually read.
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Generic PDF chat tools slice papers into disconnected chunks and guess when an
                equation refers back three pages. Know parses the manuscript into a structured AST
                of sections, equations, figures, tables, and notation—then resolves every reference
                automatically.
              </p>
            </div>

            <div className="grid divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              <div className="py-7 lg:py-8 lg:pr-8">
                <div className="font-mono text-xs font-medium text-muted-foreground">
                  OCR → PAPER AST
                </div>
                <h3 className="mt-2.5 text-lg font-semibold tracking-tight">
                  Clean LaTeX Markdown beside the original PDF
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  Datalab Marker converts multi-column layouts, display equations, tables, and
                  cropped figures into crisp STIX &amp; KaTeX typography. Switch between Markdown,
                  original PDF, or Split view in one click.
                </p>
              </div>

              <div className="py-7 lg:px-8 lg:py-8">
                <div className="font-mono text-xs font-medium text-muted-foreground">
                  CONTEXT ENGINE
                </div>
                <h3 className="mt-2.5 text-lg font-semibold tracking-tight">
                  Automatic equation, figure, and notation resolution
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  Highlight any claim or formula. Know caches the full manuscript, resolves cited
                  anchors (<span className="font-mono text-xs text-foreground">Eq.</span>,{" "}
                  <span className="font-mono text-xs text-foreground">Fig.</span>,{" "}
                  <span className="font-mono text-xs text-foreground">Sec.</span>), and injects the
                  paper&apos;s notation glossary before deriving skipped algebraic steps.
                </p>
              </div>

              <div className="py-7 lg:py-8 lg:pl-8">
                <div className="font-mono text-xs font-medium text-muted-foreground">
                  STUDY STUDIO
                </div>
                <h3 className="mt-2.5 text-lg font-semibold tracking-tight">
                  Practice derivations, multi-paper synthesis &amp; exports
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  Generate step-by-step derivation exercises with revealable hints, synthesize
                  agreements and tensions across paper workspaces, and export straight to{" "}
                  <span className="font-mono text-xs text-foreground">.pptx</span>,{" "}
                  <span className="font-mono text-xs text-foreground">.tex</span>,{" "}
                  <span className="font-mono text-xs text-foreground">.md</span>, or{" "}
                  <span className="font-mono text-xs text-foreground">.bib</span>.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Drafting-Ruled Pricing Ledger */}
        <section id="pricing" className="mx-auto max-w-[1440px] px-6 py-16 sm:px-10 lg:px-14 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-6">
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
                Simple, predictable plans
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                Upgrade, switch intervals, or download invoices anytime via Stripe Customer Portal.
              </p>
            </div>

            <div
              role="group"
              aria-label="Billing interval"
              className="inline-flex border border-border bg-surface p-0.5 text-xs font-medium"
            >
              <button
                type="button"
                onClick={() => setInterval("month")}
                className={`px-3.5 py-1.5 transition-colors ${
                  interval === "month"
                    ? "bg-blueprint text-blueprint-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval("year")}
                className={`px-3.5 py-1.5 transition-colors ${
                  interval === "year"
                    ? "bg-blueprint text-blueprint-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Annual <span className="ml-1 font-mono text-[11px] opacity-85">-20%</span>
              </button>
            </div>
          </div>

          <div className="mt-0 grid divide-y divide-border border-x border-b border-border bg-surface lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {pricingCards.map((plan) => {
              const price =
                plan.id === "free"
                  ? 0
                  : interval === "year"
                    ? Math.round(plan.annualPriceUsd / 12)
                    : plan.monthlyPriceUsd;
              const isHighlight = plan.id === "scholar";
              const isCurrent = me?.user.tier === plan.id && !me?.user.isAnonymous;

              return (
                <div
                  key={plan.id}
                  className={`flex flex-col p-6 sm:p-8 ${
                    isHighlight ? "bg-card" : "bg-surface"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-3 border-b border-border pb-5">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-xl font-bold tracking-tight">{plan.name}</h3>
                        {isHighlight && (
                          <span className="border border-amber-border bg-amber-wash px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-foreground">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                        {plan.summary}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex items-baseline gap-1.5 tabular-nums">
                    <span className="text-3xl font-bold tracking-tight">${price}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {plan.id === "free"
                        ? "forever"
                        : interval === "year"
                          ? `/ mo ($${plan.annualPriceUsd}/yr)`
                          : "/ month"}
                    </span>
                  </div>

                  <ul className="mt-6 flex-1 space-y-2.5 text-xs">
                    {plan.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blueprint dark:text-amber" />
                        <span className="text-foreground/90">{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8">
                    {plan.id === "free" ? (
                      <Link
                        href={firebaseUser ? "/library" : "/sign-up"}
                        className="block w-full rounded-sm border border-border bg-background py-2.5 text-center text-xs font-semibold text-foreground transition-colors hover:bg-accent"
                      >
                        {isCurrent ? "Current plan" : "Start free"}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction === plan.id || isCurrent}
                        onClick={() => void handleSubscribe(plan.id as "scholar" | "researcher")}
                        className={`w-full rounded-sm py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          isHighlight
                            ? "bg-amber text-amber-foreground hover:bg-amber-hover"
                            : "bg-blueprint text-blueprint-foreground hover:bg-blueprint-deep"
                        }`}
                      >
                        {isCurrent
                          ? "Current plan"
                          : busyAction === plan.id
                            ? "Redirecting to Stripe…"
                            : `Subscribe to ${plan.name}`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-blueprint-rule bg-blueprint text-blueprint-muted">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs sm:px-10 lg:px-14">
          <div className="flex items-center gap-3">
            <span className="font-bold text-blueprint-foreground">Know</span>
            <span>·</span>
            <span>Interactive Academic Paper Reader</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/library" className="transition-colors hover:text-blueprint-foreground">
              Library
            </Link>
            <Link href="/workspaces" className="transition-colors hover:text-blueprint-foreground">
              Workspaces
            </Link>
            <Link href="/settings" className="transition-colors hover:text-blueprint-foreground">
              Billing
            </Link>
            <Link href="/sign-in" className="transition-colors hover:text-blueprint-foreground">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
