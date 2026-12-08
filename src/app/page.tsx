"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { FeedbackModal } from "@/components/ui/FeedbackModal";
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
    eyebrow: "Read-along reading",
    title: "Stay with the paper.",
    body:
      "Read the original PDF with crisp typography, smooth selection, and persistent highlights right beside your study pane. Summaries, derivations, and follow-ups stay anchored to the exact lines you're reading — so your effort compounds instead of evaporating when you close the tab.",
  },
  {
    eyebrow: "Interrogate, don't skim",
    title: "Ask precise questions of the text.",
    body:
      "Highlight any passage or equation and Know explains it, derives skipped algebraic steps, or surfaces the assumptions it depends on. Referenced equations, figures, and notation resolve automatically, while external prerequisites stay clearly separated in Background callouts.",
  },
  {
    eyebrow: "Notes that hold up",
    title: "Capture what clicked, where it clicked.",
    body:
      "Save derivations, highlights, and marginal notes tied to the passage that prompted them — then generate interactive derivation practice, synthesize across multi-paper workspaces, or export cleanly to slides, LaTeX, Markdown, and BibTeX.",
  },
] as const;

function trustPublicSrc(filename: string) {
  return `/trust/${encodeURIComponent(filename)}`;
}

function ArcadeEmbed() {
  return (
    <div
      className="w-full overflow-hidden rounded-lg border border-border/50"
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
  const { firebaseUser, me, loading } = useAuth();
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutErrorTier, setCheckoutErrorTier] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);

  const isSignedIn = Boolean(firebaseUser && !me?.user.isAnonymous);
  const currentTier = me?.user.tier ?? "free";

  const handleTierClick = async (tierKey: "free" | "scholar" | "researcher") => {
    setCheckoutError(null);
    setCheckoutErrorTier(null);

    if (tierKey === "free") {
      router.push(isSignedIn ? "/dashboard" : "/sign-up");
      return;
    }

    if (!isSignedIn) {
      router.push(`/sign-up?plan=${tierKey}&interval=${interval}`);
      return;
    }

    if (currentTier === tierKey) {
      router.push("/settings");
      return;
    }

    setCheckoutLoading(tierKey);
    try {
      const { url } = await apiFetch<{ url: string }>("/api/v1/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ tier: tierKey, interval }),
      });
      window.location.href = url;
    } catch (err) {
      if (err instanceof ClientApiError && err.code === "already_subscribed") {
        router.push("/settings");
        return;
      }
      setCheckoutError(err instanceof Error ? err.message : "Checkout failed. Try Settings.");
      setCheckoutErrorTier(tierKey);
      setCheckoutLoading(null);
    }
  };

  const pricingCards = [TIERS.free, TIERS.scholar, TIERS.researcher];

  return (
    <div className="min-h-screen bg-background text-foreground antialiased selection:bg-foreground/12">
      {/* ─── Header (exact v1 chrome) ──────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-border/40 bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <Image
              src="/logo.png"
              alt=""
              width={22}
              height={22}
              priority
              className="rounded-[var(--radius-sm)]"
            />
            <span className="text-[14px] font-semibold tracking-[-0.025em]">Know</span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-6">
            <div className="hidden items-center gap-7 text-[13px] tracking-tight text-muted-foreground sm:flex">
              <a href="#features" className="transition-colors hover:text-foreground">
                Product
              </a>
              <a href="#pricing" className="transition-colors hover:text-foreground">
                Pricing
              </a>
              <a
                href={DISCORD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-foreground"
              >
                Community
              </a>
            </div>
            <ThemeToggle />
            {!loading && !firebaseUser && (
              <>
                <Link
                  href="/sign-in"
                  className="hidden text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline"
                >
                  Sign in
                </Link>
                <Link
                  href="/sign-up"
                  className="inline-flex items-center gap-1 rounded-md bg-foreground px-4 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
                >
                  Get started
                </Link>
              </>
            )}
            {!loading && firebaseUser && (
              <>
                <Link
                  href="/dashboard"
                  className="text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Dashboard
                </Link>
                <UserMenu />
              </>
            )}
          </nav>
        </div>
      </header>

      <main>
        {/* ─── Hero ──────────────────────────────────────────────────── */}
        <section className="border-b border-border/40 px-5 pb-20 pt-20 sm:px-8 sm:pb-28 sm:pt-28">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-7 text-[13px] text-muted-foreground">
              A reading companion for technical work
            </p>
            <h1 className="text-balance text-[clamp(2.4rem,5.6vw,4rem)] font-semibold leading-[1.04] tracking-[-0.045em]">
              Stay with the paper until it actually&nbsp;makes&nbsp;sense.
            </h1>
            <p className="mx-auto mt-7 max-w-xl text-pretty text-[16px] leading-[1.65] text-muted-foreground sm:text-[17px]">
              Know keeps summaries, interrogations, and notes tied to the lines you&apos;re reading,
              so your effort compounds — instead of evaporating when you close the tab.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-up"}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-6 py-3 text-[14px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {firebaseUser ? "Open dashboard" : "Create an account"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/try"
                className="inline-flex items-center rounded-md border border-border bg-background px-6 py-3 text-[14px] font-medium text-foreground transition-colors hover:bg-muted/50"
              >
                Try the demo
              </Link>
            </div>
            <p className="mt-5 text-[13px] tracking-tight text-muted-foreground/80">
              No credit card to explore the Free plan.
            </p>
          </div>
        </section>

        {/* ─── Demo ──────────────────────────────────────────────────── */}
        <section className="px-5 py-20 sm:px-8 sm:py-24">
          <div className="mx-auto max-w-5xl">
            <ArcadeEmbed />
          </div>
        </section>

        {/* ─── Trust ─────────────────────────────────────────────────── */}
        <section className="border-y border-border/40 bg-muted/30 px-5 py-14 dark:bg-muted/[0.04] sm:px-8">
          <div className="mx-auto max-w-5xl">
            <p className="text-center text-[13px] text-muted-foreground">Used by readers at</p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-x-9 gap-y-6 sm:gap-x-12">
              {TRUST_LOGOS.map(({ name, file, className }) => (
                <Image
                  key={file}
                  src={trustPublicSrc(file)}
                  alt={name}
                  width={240}
                  height={60}
                  unoptimized
                  className={`${className} max-w-[160px] object-contain opacity-60 grayscale transition-opacity hover:opacity-90 dark:opacity-70 dark:brightness-110`}
                  loading="lazy"
                />
              ))}
            </div>
          </div>
        </section>

        {/* ─── Narrative blocks ──────────────────────────────────────── */}
        <section id="features" className="scroll-mt-16 px-5 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-3xl">
            <p className="text-[13px] text-muted-foreground">Product</p>
            <h2 className="mt-3 text-balance text-[clamp(1.85rem,3.6vw,2.5rem)] font-semibold leading-[1.15] tracking-[-0.035em]">
              Built for technical papers — not pasted chat on an upload box.
            </h2>
          </div>
          <div className="mx-auto mt-20 grid max-w-5xl gap-20 sm:gap-24">
            {NARRATIVE_BLOCKS.map((block, i) => (
              <article
                key={block.title}
                className="grid gap-8 sm:gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:items-start"
              >
                <div className="lg:max-w-[18rem]">
                  <p className="text-[13px] text-muted-foreground">{block.eyebrow}</p>
                  <p className="mt-4 font-mono text-[12px] tabular-nums text-muted-foreground/70">
                    {String(i + 1).padStart(2, "0")}
                  </p>
                </div>
                <div>
                  <h3 className="text-balance text-[clamp(1.4rem,2.4vw,1.7rem)] font-semibold leading-[1.2] tracking-[-0.03em]">
                    {block.title}
                  </h3>
                  <p className="mt-4 max-w-prose text-pretty text-[15.5px] leading-[1.7] text-muted-foreground">
                    {block.body}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ─── Pricing ───────────────────────────────────────────────── */}
        <section
          id="pricing"
          className="scroll-mt-20 border-t border-border/40 bg-muted/[0.18] px-5 py-24 dark:bg-muted/[0.04] sm:px-8 sm:py-32"
        >
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[13px] text-muted-foreground">Pricing</p>
            <h2 className="mt-3 text-balance text-[clamp(1.85rem,3.6vw,2.5rem)] font-semibold leading-[1.15] tracking-[-0.035em]">
              Simple tiers. No surprise limits on the core reader.
            </h2>
            <p className="mx-auto mt-5 max-w-lg text-pretty text-[15.5px] leading-[1.7] text-muted-foreground">
              Start free. Subscribe when you need higher caps or cross-paper workflows.
            </p>
            <div className="mt-7 inline-flex items-center rounded-lg border border-border/70 bg-background p-0.5 text-[12.5px]">
              <button
                type="button"
                onClick={() => setInterval("month")}
                className={`rounded-md px-3.5 py-1.5 font-medium transition-colors ${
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
                className={`rounded-md px-3.5 py-1.5 font-medium transition-colors ${
                  interval === "year"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Annual <span className="ml-1 opacity-75">−20%</span>
              </button>
            </div>
          </div>

          <div className="mx-auto mt-14 grid max-w-6xl gap-5 md:grid-cols-3">
            {pricingCards.map((t) => {
              const isHighlight = t.id === "scholar";
              const price =
                t.monthlyPriceUsd === 0
                  ? "$0"
                  : interval === "year"
                    ? `$${Math.round(t.annualPriceUsd / 12)}`
                    : `$${t.monthlyPriceUsd}`;
              const period =
                t.monthlyPriceUsd === 0
                  ? "forever"
                  : interval === "year"
                    ? `/mo · billed $${t.annualPriceUsd}/yr`
                    : "/month";
              const ctaLabel =
                checkoutLoading === t.id
                  ? "Redirecting…"
                  : isSignedIn && currentTier === t.id
                    ? "Current plan"
                    : t.id === "free"
                      ? "Get started"
                      : `Choose ${t.name}`;

              return (
                <div
                  key={t.id}
                  className={`relative flex flex-col rounded-lg border bg-background px-7 pb-9 pt-9 ${
                    isHighlight ? "border-foreground/25" : "border-border/50"
                  }`}
                >
                  {isHighlight && (
                    <p className="mb-1 text-[12px] text-muted-foreground">Recommended</p>
                  )}
                  <h3 className="text-[18px] font-semibold tracking-[-0.025em]">{t.name}</h3>
                  <p className="mt-2.5 text-[14px] leading-[1.6] text-muted-foreground">
                    {t.summary}
                  </p>
                  <div className="mt-7 flex items-baseline gap-1.5 tabular-nums">
                    <span className="text-[40px] font-semibold tracking-[-0.04em]">{price}</span>
                    <span className="text-[13px] text-muted-foreground">{period}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTierClick(t.id as "free" | "scholar" | "researcher")}
                    disabled={checkoutLoading !== null}
                    className={`mt-7 inline-flex h-10 items-center justify-center rounded-md px-5 text-[14px] font-medium transition-opacity disabled:opacity-50 ${
                      isHighlight
                        ? "bg-foreground text-background hover:opacity-90"
                        : "border border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    {ctaLabel}
                  </button>
                  {checkoutError && checkoutErrorTier === t.id && (
                    <p className="mt-2 text-[12px] text-destructive">{checkoutError}</p>
                  )}
                  <ul className="mt-9 space-y-3.5">
                    {t.highlights.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2.5 text-[13.5px] leading-[1.55] text-muted-foreground"
                      >
                        <Check
                          className="mt-[3px] h-3.5 w-3.5 shrink-0 text-foreground/65"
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
          <p className="mx-auto mt-12 max-w-xl text-center text-[12px] leading-[1.7] text-muted-foreground/80">
            Paid plans renew automatically until cancelled. By subscribing you accept our{" "}
            <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
              Terms of Service
            </Link>
            .
          </p>
        </section>

        {/* ─── Closing ───────────────────────────────────────────────── */}
        <section className="border-t border-border/40 px-5 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance text-[clamp(1.65rem,3.2vw,2.1rem)] font-semibold leading-[1.18] tracking-[-0.035em]">
              Make the next paper the one you finish with clarity.
            </h2>
            <p className="mx-auto mt-5 max-w-md text-pretty text-[15.5px] leading-[1.7] text-muted-foreground">
              Upload something intimidating. Know helps you interrogate it, on your terms, line by
              line.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-up"}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-6 py-3 text-[14px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {firebaseUser ? "Open dashboard" : "Create an account"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/try"
                className="inline-flex items-center rounded-md border border-border bg-background px-6 py-3 text-[14px] font-medium text-foreground transition-colors hover:bg-muted/50"
              >
                Try the demo
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/40 px-5 py-12 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-5 sm:flex-row">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Image
              src="/logo.png"
              alt=""
              width={16}
              height={16}
              className="rounded-[var(--radius-sm)]"
            />
            <span>&copy; {new Date().getFullYear()} Know</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2 text-[12.5px] text-muted-foreground">
            <a href="#pricing" className="transition-colors hover:text-foreground">
              Pricing
            </a>
            <Link href="/terms" className="transition-colors hover:text-foreground">
              Terms
            </Link>
            <button
              type="button"
              onClick={() => setShowFeedback(true)}
              className="transition-colors hover:text-foreground"
            >
              Feedback
            </button>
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

      <FeedbackModal open={showFeedback} onClose={() => setShowFeedback(false)} />
    </div>
  );
}
