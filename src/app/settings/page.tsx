"use client";

import { useState } from "react";
import Link from "next/link";
import { CreditCard, ExternalLink, Sparkles } from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch } from "@/lib/client/api";
import { TIERS, type BillingInterval, type Capability } from "@/lib/billing/tiers";
import { CapabilitySelector } from "@/components/analysis/CapabilitySelector";

function UsageMeter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const isUnlimited = limit === -1;
  const pct = isUnlimited || limit === 0 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-xs tabular-nums">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-medium text-foreground">
          {used} / {isUnlimited ? "∞" : limit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-foreground transition-all"
          style={{ width: `${isUnlimited ? 10 : pct}%` }}
        />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { firebaseUser, me, loading, refreshMe } = useAuth();
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openCheckout = async (tier: "scholar" | "researcher") => {
    setBusy(tier);
    setError(null);
    try {
      const { url } = await apiFetch<{ url: string }>("/api/v1/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ tier, interval }),
      });
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Stripe Checkout.");
    } finally {
      setBusy(null);
    }
  };

  const openPortal = async () => {
    setBusy("portal");
    setError(null);
    try {
      const { url } = await apiFetch<{ url: string }>("/api/v1/billing/portal", {
        method: "POST",
        body: JSON.stringify({}),
      });
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open Stripe Customer Portal.");
    } finally {
      setBusy(null);
    }
  };

  const updateCapabilityPref = async (defaultCapability: Capability) => {
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/api/v1/me/preferences", {
        method: "PATCH",
        body: JSON.stringify({ defaultCapability }),
      });
      await refreshMe();
      setMessage("Default reasoning level saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update preferences.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading settings…
        </main>
      </div>
    );
  }

  if (!firebaseUser || !me) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
          <p className="text-sm text-muted-foreground">Sign in to manage settings and billing.</p>
          <Link
            href="/sign-in"
            className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Sign in
          </Link>
        </main>
      </div>
    );
  }

  const isPaid = me.user.planTier !== "free" && !me.user.isAnonymous;

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-5 py-10 sm:px-8">
        <div className="border-b border-border/60 pb-5">
          <h1 className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
            Settings &amp; Billing
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {me.user.email || "Guest Trial Account"}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-lg border border-success/40 bg-success/10 px-4 py-2.5 text-xs text-success">
            {message}
          </div>
        )}

        {/* Plan & Stripe Billing */}
        <section className="rounded-xl border border-border/70 bg-surface p-6 shadow-[var(--shadow-xs)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <CreditCard className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-base font-semibold tracking-tight">Subscription</h2>
                <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium capitalize text-secondary-foreground">
                  {me.limits.name}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {isPaid
                  ? `Status: ${me.user.subscriptionStatus || "active"}${
                      me.user.cancelAtPeriodEnd ? " (cancels at period end)" : ""
                    }`
                  : "Upgrade via Stripe Checkout or manage invoices in Stripe Customer Portal."}
              </p>
            </div>

            {me.user.hasBillingAccount && (
              <button
                type="button"
                disabled={busy === "portal"}
                onClick={() => void openPortal()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium transition-colors hover:bg-accent disabled:opacity-50"
              >
                Manage Billing
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {!isPaid && !me.user.isAnonymous && (
            <div className="mt-6 border-t border-border/60 pt-6">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Billing interval</span>
                <div className="inline-flex rounded-lg border border-border/80 bg-muted/60 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setInterval("month")}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      interval === "month"
                        ? "bg-surface font-medium text-foreground shadow-[var(--shadow-xs)]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setInterval("year")}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      interval === "year"
                        ? "bg-surface font-medium text-foreground shadow-[var(--shadow-xs)]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Annual (-20%)
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {(["scholar", "researcher"] as const).map((tierKey) => {
                  const t = TIERS[tierKey];
                  const price =
                    interval === "year"
                      ? `$${Math.round(t.annualPriceUsd / 12)}/mo ($${t.annualPriceUsd}/yr)`
                      : `$${t.monthlyPriceUsd}/mo`;
                  return (
                    <div
                      key={tierKey}
                      className="flex flex-col justify-between rounded-xl border border-border/70 bg-card p-4"
                    >
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold">{t.name}</span>
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {price}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                          {t.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy === tierKey}
                        onClick={() => void openCheckout(tierKey)}
                        className={`mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-opacity disabled:opacity-50 ${
                          tierKey === "scholar"
                            ? "bg-foreground text-background hover:opacity-90"
                            : "border border-border bg-surface text-foreground hover:bg-accent"
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {busy === tierKey ? "Opening Stripe…" : `Upgrade to ${t.name}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Daily Quotas */}
        <section className="rounded-xl border border-border/70 bg-surface p-6 shadow-[var(--shadow-xs)]">
          <div className="flex items-baseline justify-between">
            <h2 className="text-base font-semibold tracking-tight">Usage Today</h2>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {me.usage.date} UTC
            </span>
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <UsageMeter label="Library Papers" used={me.usage.paperCount} limit={me.limits.maxPapers} />
            <UsageMeter label="Total Daily AI Calls" used={me.usage.totalCalls} limit={me.limits.dailyTotalCalls} />
            <UsageMeter label="Fast Calls" used={me.usage.fastCalls} limit={me.limits.capabilityDaily.fast} />
            <UsageMeter label="Balanced Calls" used={me.usage.balancedCalls} limit={me.limits.capabilityDaily.balanced} />
            <UsageMeter label="Deep Calls" used={me.usage.deepCalls} limit={me.limits.capabilityDaily.deep} />
          </div>
        </section>

        {/* Study Preferences */}
        <section className="rounded-xl border border-border/70 bg-surface p-6 shadow-[var(--shadow-xs)]">
          <h2 className="text-base font-semibold tracking-tight">Study Preferences</h2>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium">Default Reasoning Level</div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Applied automatically to selection explanations, summaries, and Q&amp;A.
              </p>
            </div>
            <CapabilitySelector
              tier={me.user.tier}
              value={me.user.preferences.defaultCapability}
              onChange={(next) => void updateCapabilityPref(next)}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
