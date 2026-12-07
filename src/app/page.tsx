"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { PaperSpecimen } from "@/components/landing/PaperSpecimen";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import { TIERS, type BillingInterval } from "@/lib/billing/tiers";
import { DISCORD_URL } from "@/lib/constants";

const TRUST_LOGOS = [
  { name: "MIT", file: "mit.svg", className: "h-6 w-auto sm:h-7" },
  { name: "Harvard University", file: "harvard.svg", className: "h-6 w-auto sm:h-7" },
  { name: "Princeton University", file: "Princeton-University-Logo-Vector.png", className: "h-6 w-auto sm:h-7" },
  { name: "UC Berkeley", file: "University_of_California,_Berkeley_logo.svg.png", className: "h-7 w-auto sm:h-8" },
  { name: "Caltech", file: "Caltech_Logo.svg.png", className: "h-6 w-auto sm:h-7" },
  { name: "Carnegie Mellon", file: "CMU_Logo_Stack_Red.png", className: "h-9 w-auto sm:h-10" },
  { name: "UT Austin", file: "University_of_Texas_at_Austin_logo.svg.png", className: "h-6 w-auto sm:h-7" },
  { name: "Georgia Tech", file: "Georgia_Tech_Yellow_Jackets_logo.svg", className: "h-7 w-auto sm:h-8" },
  { name: "Duke University", file: "Duke_University_logo.svg.png", className: "h-6 w-auto sm:h-7" },
  { name: "Columbia University", file: "0*3qIWoFnZgVUtsXB-.png", className: "h-9 w-auto sm:h-10" },
  { name: "Indian Institute of Science", file: "IISc_Master_Seal_Black_Transparent.png", className: "h-9 w-auto sm:h-10" },
] as const;

const NARRATIVE_BLOCKS = [
  {
    label: "Read-along reading",
    title: "Stay with the paper.",
    body:
      "Know parses dense multi-column PDFs into crisp LaTeX Markdown while keeping the original PDF one click away in Split view. Selections, summaries, and follow-ups stay anchored to the lines you're reading — so the work compounds instead of evaporating when you close the tab.",
  },
  {
    label: "Interrogate, don't skim",
    title: "Ask precise questions of the text.",
    body:
      "Highlight any passage or equation and Know explains it, derives skipped algebraic steps, or surfaces the assumptions it depends on. Referenced equations, figures, and notation resolve automatically, while external prerequisites stay clearly separated in Background callouts.",
  },
  {
    label: "Notes that hold up",
    title: "Capture what clicked, where it clicked.",
    body:
      "Save derivations, highlights, and marginal notes tied to the passage that prompted them — then generate interactive derivation exercises, synthesize across multi-paper workspaces, or export cleanly to slides, LaTeX, Markdown, and BibTeX.",
  },
] as const;

function trustPublicSrc(filename: string) {
  return `/trust/${encodeURIComponent(filename)}`;
}

function ArcadeEmbed() {
  return (
    <div
      className="w-full overflow-hidden rounded-xl border border-border/60 bg-card/50 shadow-[var(--shadow-md)]"
      style={{ position: "relative", paddingBottom: "calc(55.67% + 41px)", height: 0 }}
    >
      <iframe
        src="https://demo.arcade.software/FdmtEjGlxgDKSz0UfxW6?embed&embed_mobile=tab&embed_desktop=tab&show_copy_link=true"
        title="Know product walkthrough"
        loading="lazy"
        allowFullScreen
        allow="clipboard-write"
        className="absolute left-0 top-0 h-full w-full border-0"
        style={{ colorScheme: "light" }}
      />
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const { firebaseUser, me, startGuestTrial } = useAuth();
  const [demoView, setDemoView] = useState<"walkthrough" | "specimen">("walkthrough");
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
    <div className="flex min-h-screen flex-col bg-background text-foreground antialiased">
      <Navbar />

      <main className="flex-1">
        {/* ─── Hero (v1 calm editorial rhythm, polished via Impeccable) ─── */}
        <section className="border-b border-border/50 px-5 pb-20 pt-20 sm:px-8 sm:pb-24 sm:pt-28">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-6xl">
              Stay with the paper until it actually&nbsp;makes&nbsp;sense.
            </h1>
            <p className="mx-auto mt-7 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Know keeps summaries, derivations, and notes tied to the lines you&apos;re reading, so
              your effort compounds — instead of evaporating when you close the tab.
            </p>

            {error && (
              <div
                role="alert"
                className="mx-auto mt-6 max-w-md rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive"
              >
                {error}
              </div>
            )}

            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={firebaseUser ? "/library" : "/sign-up"}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
              >
                {firebaseUser ? "Open Library" : "Create an account"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <button
                type="button"
                disabled={busyAction === "trial"}
                onClick={() => void handleTryFree()}
                className="inline-flex items-center rounded-md border border-border bg-surface px-6 py-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 disabled:opacity-50"
              >
                {busyAction === "trial" ? "Starting guest session…" : "Try on your own PDF"}
              </button>
            </div>
            <p className="mt-5 text-xs text-muted-foreground tabular-nums">
              No credit card required · Guest trial includes 1 PDF up to 20 pages.
            </p>
          </div>
        </section>

        {/* ─── Product Showcase (v1 Arcade Demo + Live Math Specimen toggle) ─── */}
        <section className="px-5 py-16 sm:px-8 sm:py-24">
          <div className="mx-auto max-w-5xl">
            <div className="mb-5 flex items-center justify-center">
              <div
                role="tablist"
                aria-label="Preview mode"
                className="inline-flex rounded-lg border border-border/80 bg-muted/50 p-0.5 text-xs font-medium"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={demoView === "walkthrough"}
                  onClick={() => setDemoView("walkthrough")}
                  className={`rounded-md px-3.5 py-1.5 transition-colors ${
                    demoView === "walkthrough"
                      ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Interactive walkthrough
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={demoView === "specimen"}
                  onClick={() => setDemoView("specimen")}
                  className={`rounded-md px-3.5 py-1.5 transition-colors ${
                    demoView === "specimen"
                      ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Live math specimen
                </button>
              </div>
            </div>

            {demoView === "walkthrough" ? <ArcadeEmbed /> : <PaperSpecimen />}
          </div>
        </section>

        {/* ─── Trust Strip (v1 University Logos) ─── */}
        <section className="border-y border-border/50 bg-muted/30 px-5 py-14 sm:px-8 dark:bg-muted/10">
          <div className="mx-auto max-w-5xl">
            <p className="text-center text-xs font-medium text-muted-foreground">
              Used by readers at
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-9 gap-y-6 sm:gap-x-12">
              {TRUST_LOGOS.map(({ name, file, className }) => (
                <Image
                  key={file}
                  src={trustPublicSrc(file)}
                  alt={name}
                  width={240}
                  height={60}
                  unoptimized
                  className={`${className} max-w-[160px] object-contain opacity-65 grayscale transition-opacity hover:opacity-95 dark:opacity-75 dark:brightness-110`}
                  loading="lazy"
                />
              ))}
            </div>
          </div>
        </section>

        {/* ─── Editorial Narrative Blocks (v1 asymmetric layout) ─── */}
        <section id="features" className="scroll-mt-16 px-5 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-3xl">
              <h2 className="text-balance text-3xl font-semibold leading-[1.15] tracking-[-0.035em] sm:text-4xl">
                Built for technical papers — not pasted chat on an upload box.
              </h2>
            </div>

            <div className="mt-16 divide-y divide-border/50 border-t border-border/50 sm:mt-20">
              {NARRATIVE_BLOCKS.map((block, i) => (
                <article
                  key={block.title}
                  className="grid gap-6 py-12 sm:gap-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)] lg:items-start"
                >
                  <div className="lg:max-w-[18rem]">
                    <p className="text-sm font-medium text-muted-foreground">{block.label}</p>
                    <p className="mt-3 font-mono text-xs tabular-nums text-muted-foreground/75">
                      {String(i + 1).padStart(2, "0")}
                    </p>
                  </div>
                  <div>
                    <h3 className="text-balance text-2xl font-semibold leading-[1.2] tracking-[-0.03em]">
                      {block.title}
                    </h3>
                    <p className="mt-4 max-w-prose text-pretty text-base leading-[1.72] text-muted-foreground">
                      {block.body}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ─── Pricing (v1 serene 3-column layout + v2 Monthly/Annual toggle & live Stripe) ─── */}
        <section
          id="pricing"
          className="scroll-mt-16 border-t border-border/50 bg-muted/25 px-5 py-24 dark:bg-muted/10 sm:px-8 sm:py-32"
        >
          <div className="mx-auto max-w-3xl text-center">
            <h2 className="text-balance text-3xl font-semibold leading-[1.15] tracking-[-0.035em] sm:text-4xl">
              Simple tiers. No surprise limits on the core reader.
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-pretty text-base leading-relaxed text-muted-foreground">
              Start free. Subscribe when you need higher caps, derivation exercises, or cross-paper
              workspaces.
            </p>

            <div
              role="group"
              aria-label="Billing interval"
              className="mt-8 inline-flex items-center rounded-lg border border-border/80 bg-surface p-1 text-xs font-medium shadow-[var(--shadow-xs)]"
            >
              <button
                type="button"
                onClick={() => setInterval("month")}
                className={`rounded-md px-3.5 py-1.5 transition-colors ${
                  interval === "month"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval("year")}
                className={`rounded-md px-3.5 py-1.5 transition-colors ${
                  interval === "year"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Annual <span className="ml-1 opacity-80">(Save 20%)</span>
              </button>
            </div>
          </div>

          <div className="mx-auto mt-14 grid max-w-6xl gap-5 md:grid-cols-3">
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
                  className={`flex flex-col rounded-xl border bg-surface px-7 pb-9 pt-8 shadow-[var(--shadow-sm)] ${
                    isHighlight ? "border-foreground/35" : "border-border/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight">{plan.name}</h3>
                    {isHighlight && (
                      <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                    {plan.summary}
                  </p>

                  <div className="mt-7 flex items-baseline gap-1.5 tabular-nums">
                    <span className="text-4xl font-semibold tracking-[-0.04em]">${price}</span>
                    <span className="text-xs text-muted-foreground">
                      {plan.id === "free"
                        ? "forever"
                        : interval === "year"
                          ? `/ month ($${plan.annualPriceUsd}/yr)`
                          : "/ month"}
                    </span>
                  </div>

                  <div className="mt-7">
                    {plan.id === "free" ? (
                      <Link
                        href={firebaseUser ? "/library" : "/sign-up"}
                        className="inline-flex h-10 w-full items-center justify-center rounded-md border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
                      >
                        {isCurrent ? "Current plan" : "Start free"}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction === plan.id || isCurrent}
                        onClick={() => void handleSubscribe(plan.id as "scholar" | "researcher")}
                        className={`inline-flex h-10 w-full items-center justify-center rounded-md px-5 text-sm font-medium transition-opacity disabled:opacity-50 ${
                          isHighlight
                            ? "bg-foreground text-background hover:opacity-90"
                            : "border border-border bg-background text-foreground hover:bg-muted/60"
                        }`}
                      >
                        {isCurrent
                          ? "Current plan"
                          : busyAction === plan.id
                            ? "Redirecting…"
                            : `Subscribe to ${plan.name}`}
                      </button>
                    )}
                  </div>

                  <ul className="mt-8 flex-1 space-y-3">
                    {plan.highlights.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2.5 text-sm leading-snug text-muted-foreground"
                      >
                        <Check
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-foreground/70"
                          aria-hidden
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          <p className="mx-auto mt-12 max-w-xl text-center text-xs leading-relaxed text-muted-foreground">
            Manage upgrades, downgrades, and invoices anytime via Stripe Customer Portal. By
            subscribing you accept our{" "}
            <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
              Terms of Service
            </Link>
            .
          </p>
        </section>

        {/* ─── Closing CTA (v1 signature close) ─── */}
        <section className="border-t border-border/50 px-5 py-24 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance text-2xl font-semibold leading-[1.2] tracking-[-0.03em] sm:text-3xl">
              Make the next paper the one you finish with clarity.
            </h2>
            <p className="mx-auto mt-4 max-w-md text-pretty text-base leading-relaxed text-muted-foreground">
              Upload something intimidating. Know helps you interrogate it, on your terms, line by
              line.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link
                href={firebaseUser ? "/library" : "/sign-up"}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
              >
                {firebaseUser ? "Open Library" : "Create an account"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <button
                type="button"
                disabled={busyAction === "trial"}
                onClick={() => void handleTryFree()}
                className="inline-flex items-center rounded-md border border-border bg-surface px-6 py-3 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 disabled:opacity-50"
              >
                {busyAction === "trial" ? "Starting guest session…" : "Try on your own PDF"}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* ─── Footer (v1 calm close) ─── */}
      <footer className="border-t border-border/50 px-5 py-10 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-5 sm:flex-row">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Image src="/logo.png" alt="" width={16} height={16} className="rounded-[4px]" />
            <span>&copy; {new Date().getFullYear()} Know</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2 text-xs text-muted-foreground">
            <Link href="/#pricing" className="transition-colors hover:text-foreground">
              Pricing
            </Link>
            <Link href="/terms" className="transition-colors hover:text-foreground">
              Terms
            </Link>
            <a
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-foreground"
            >
              Discord
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
