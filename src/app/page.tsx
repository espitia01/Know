"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  Layers,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import { TIERS, type BillingInterval } from "@/lib/billing/tiers";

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
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-5xl px-4 pb-20 pt-20 text-center sm:px-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/70 px-3.5 py-1 text-xs font-medium text-secondary-foreground">
            <Sparkles className="h-3.5 w-3.5" />
            Academic OCR • Full-Paper Context Caching • Grounded Math
          </div>

          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Read dense papers like they were written for you to understand.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Upload any STEM PDF and read clean, LaTeX-rich Markdown side-by-side with the original
            paper. Highlight an equation to derive skipped steps, inspect figures, and ask grounded
            questions with clickable section citations.
          </p>

          {error && (
            <div className="mx-auto mt-5 max-w-md rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={busyAction === "trial"}
              onClick={() => void handleTryFree()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busyAction === "trial" ? "Starting guest session…" : "Try on your own PDF"}
              <ArrowRight className="h-4 w-4" />
            </button>

            <Link
              href={firebaseUser ? "/library" : "/sign-up"}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {firebaseUser ? "Open Library" : "Create free account"}
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Guest trial includes 1 PDF upload (up to 20 pages, kept 24h) — no sign-up required.
          </p>
        </section>

        {/* Value Props */}
        <section className="border-y border-border bg-muted/25 py-16">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:grid-cols-3 sm:px-6">
            <div className="rounded-xl border border-border bg-surface p-6">
              <FileText className="h-5 w-5 text-foreground" />
              <h3 className="mt-3 text-base font-semibold">Clean Academic OCR</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Powered by Datalab Marker to turn multi-column PDFs, display equations, tables, and
                figures into crisp LaTeX Markdown—always one click from the original PDF.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-6">
              <Layers className="h-5 w-5 text-foreground" />
              <h3 className="mt-3 text-base font-semibold">Full-Paper Context Engine</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Automatically resolves referenced equations, figures, tables, and notation symbols
                so every explanation stays anchored to the entire manuscript.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-6">
              <BookOpen className="h-5 w-5 text-foreground" />
              <h3 className="mt-3 text-base font-semibold">Grounded, Never Hand-Wavy</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Every claim links back to its exact section or equation, while outside prerequisite
                proofs are clearly separated into dedicated background callouts.
              </p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="text-center">
            <h2 className="text-3xl font-semibold tracking-tight">Simple, predictable plans</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Manage upgrades, downgrades, and invoices anytime via Stripe Customer Portal.
            </p>

            <div className="mt-6 inline-flex items-center rounded-lg border border-border bg-surface p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setInterval("month")}
                className={`rounded-md px-3.5 py-1.5 transition-colors ${
                  interval === "month"
                    ? "bg-primary text-primary-foreground"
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
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Annual <span className="ml-1 opacity-80">(Save 20%)</span>
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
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
                  className={`flex flex-col rounded-2xl border p-6 ${
                    isHighlight
                      ? "border-primary bg-surface shadow-md"
                      : "border-border bg-card"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">{plan.name}</h3>
                    {isHighlight && (
                      <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-medium text-primary-foreground">
                        Most popular
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold">${price}</span>
                    <span className="text-xs text-muted-foreground">
                      {plan.id === "free"
                        ? "forever"
                        : interval === "year"
                          ? `/ month ($${plan.annualPriceUsd}/yr)`
                          : "/ month"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {plan.summary}
                  </p>

                  <ul className="mt-6 flex-1 space-y-2.5 text-xs">
                    {plan.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6">
                    {plan.id === "free" ? (
                      <Link
                        href={firebaseUser ? "/library" : "/sign-up"}
                        className="block w-full rounded-lg border border-border bg-background py-2.5 text-center text-xs font-medium transition-colors hover:bg-accent"
                      >
                        {isCurrent ? "Current plan" : "Start free"}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction === plan.id || isCurrent}
                        onClick={() => void handleSubscribe(plan.id as "scholar" | "researcher")}
                        className={`w-full rounded-lg py-2.5 text-xs font-medium transition-opacity disabled:opacity-50 ${
                          isHighlight
                            ? "bg-primary text-primary-foreground hover:opacity-90"
                            : "border border-border bg-background text-foreground hover:bg-accent"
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

      <footer className="border-t border-border py-8 text-center text-xs text-muted-foreground">
        Know — Interactive Academic Paper Reader
      </footer>
    </div>
  );
}
