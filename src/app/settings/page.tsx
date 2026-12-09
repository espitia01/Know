"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Sparkles } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { FeedbackModal } from "@/components/ui/FeedbackModal";
import { AppearanceSection } from "@/components/settings/AppearanceSection";
import { CapabilitySelector } from "@/components/analysis/CapabilitySelector";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch } from "@/lib/client/api";
import { TIERS, type BillingInterval, type Capability } from "@/lib/billing/tiers";
import { DISCORD_URL } from "@/lib/constants";

function UsageMeter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const isUnlimited = limit === -1;
  const pct = isUnlimited || limit === 0 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-[12px] tabular-nums">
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
  const router = useRouter();
  const { firebaseUser, me, loading, refreshMe, signOut } = useAuth();
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [billingBanner, setBillingBanner] = useState<"success" | "canceled" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get("billing");
    if (status === "success" || status === "canceled") {
      setBillingBanner(status);
      params.delete("billing");
      const clean = params.toString();
      window.history.replaceState({}, "", clean ? `/settings?${clean}` : "/settings");
      if (status === "success") {
        void refreshMe();
        const timer = window.setTimeout(() => void refreshMe(), 2200);
        return () => window.clearTimeout(timer);
      }
    }
  }, [refreshMe]);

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
      setMessage("Saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update preferences.");
    }
  };

  if (loading) {
    return (
      <main className="bg-mesh flex min-h-screen flex-1 items-center justify-center text-sm text-muted-foreground">
        Loading settings…
      </main>
    );
  }

  if (!firebaseUser || !me) {
    return (
      <main className="bg-mesh relative flex min-h-screen flex-1 flex-col items-center justify-center gap-4 px-6 text-foreground">
        <div className="absolute right-5 top-5">
          <ThemeToggle />
        </div>
        <Image src="/logo.png" alt="Know" width={44} height={44} className="rounded-xl" />
        <p className="text-[14px] text-muted-foreground">Sign in to manage settings and billing.</p>
        <Link
          href="/sign-in"
          className="rounded-md bg-foreground px-5 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
        >
          Sign in
        </Link>
      </main>
    );
  }

  const isPaid = me.user.planTier !== "free" && !me.user.isAnonymous;

  return (
    <main className="bg-mesh flex min-h-screen flex-1 flex-col items-center px-6 pb-16 pt-[6vh] text-foreground">
      <div className="w-full max-w-xl space-y-10">
        {/* Inline v1 Settings header */}
        <header className="flex items-center gap-3 border-b border-border/50 pb-4">
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="rounded-md px-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground ring-focus"
            aria-label="Back to dashboard"
          >
            &larr;
          </button>
          <div className="h-4 w-px bg-border" />
          <Image src="/logo.png" alt="Know" width={20} height={20} className="rounded-md" />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[15px] font-semibold tracking-tight text-foreground">
              Settings
            </h1>
            <p className="truncate text-[11px] text-muted-foreground">
              {me.user.email || "Guest Trial Account"}
            </p>
          </div>
          <ThemeToggle />
        </header>

        {billingBanner === "success" && (
          <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-4 py-2.5 text-[12px] text-foreground">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden />
            <span>
              Subscription confirmed. Your upgraded plan limits and tools are now active.
            </span>
          </div>
        )}
        {billingBanner === "canceled" && (
          <div className="rounded-lg border border-border/70 bg-muted/40 px-4 py-2.5 text-[12px] text-muted-foreground">
            Checkout was canceled. You can upgrade anytime below.
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-[12px] text-destructive">
            {error}
          </div>
        )}

        {/* Plan & Usage */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.02em] text-foreground">
              Plan
            </h2>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Current tier, daily usage, and subscription billing.
            </p>
          </div>

          <div className="space-y-5 rounded-xl border border-border/50 bg-card/30 p-5 dark:bg-card/25">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-semibold text-foreground">
                    {me.limits.name}
                  </span>
                  <span className="rounded-md border border-border/60 bg-background/80 px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">
                    {isPaid ? me.user.subscriptionStatus || "active" : me.user.isAnonymous ? "trial" : "free"}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  {isPaid && me.user.cancelAtPeriodEnd
                    ? "Cancels at the end of the current billing period."
                    : me.limits.summary}
                </p>
              </div>

              {me.user.hasBillingAccount && (
                <button
                  type="button"
                  disabled={busy === "portal"}
                  onClick={() => void openPortal()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                >
                  Manage billing
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>

            <div className="space-y-3 border-t border-border/40 pt-4">
              <UsageMeter
                label="Papers stored"
                used={me.usage.paperCount}
                limit={me.limits.maxPapers}
              />
              <UsageMeter
                label="Daily AI study calls"
                used={me.usage.totalCalls}
                limit={me.limits.dailyTotalCalls}
              />
              {me.limits.capabilityDaily.deep > 0 && (
                <UsageMeter
                  label="Daily Deep reasoning calls"
                  used={me.usage.deepCalls}
                  limit={me.limits.capabilityDaily.deep}
                />
              )}
            </div>

            {!isPaid && !me.user.isAnonymous && (
              <div className="space-y-4 border-t border-border/40 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-muted-foreground">Upgrade plan</span>
                  <div className="inline-flex rounded-lg border border-border/70 bg-background p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setInterval("month")}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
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
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        interval === "year"
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Annual −20%
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {(["scholar", "researcher"] as const).map((tierKey) => {
                    const t = TIERS[tierKey];
                    const price =
                      interval === "year"
                        ? `$${Math.round(t.annualPriceUsd / 12)}/mo ($${t.annualPriceUsd}/yr)`
                        : `$${t.monthlyPriceUsd}/mo`;
                    return (
                      <div
                        key={tierKey}
                        className="flex flex-col justify-between rounded-xl border border-border/60 bg-background/80 p-4"
                      >
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[13.5px] font-semibold text-foreground">
                              {t.name}
                            </span>
                            <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
                              {price}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
                            {t.summary}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy === tierKey}
                          onClick={() => void openCheckout(tierKey)}
                          className={`mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition-opacity disabled:opacity-50 ${
                            tierKey === "scholar"
                              ? "bg-foreground text-background hover:opacity-90"
                              : "border border-border bg-background text-foreground hover:bg-accent"
                          }`}
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden />
                          {busy === tierKey ? "Opening Stripe…" : `Upgrade to ${t.name}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {me.user.tier !== "researcher" && (
              <Link
                href="/#pricing"
                className="inline-block text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Compare plans →
              </Link>
            )}
          </div>
        </section>

        {/* Models / Reasoning Preferences */}
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.02em] text-foreground">
              Reasoning
            </h2>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Choose your default reasoning level for analysis and derivations.
            </p>
          </div>
          <div className="space-y-4 rounded-xl border border-border/50 bg-card/30 p-5 dark:bg-card/25">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-foreground">Default study depth</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Applies to summaries, Q&amp;A, and selection derivations.
                </p>
              </div>
              <CapabilitySelector
                tier={me.user.tier}
                value={me.user.preferences?.defaultCapability ?? "fast"}
                onChange={(cap) => void updateCapabilityPref(cap)}
              />
            </div>
            {message && <p className="text-[12px] text-muted-foreground">{message}</p>}
          </div>
        </section>

        {/* Appearance (v1 curated backgrounds) */}
        <AppearanceSection tier={me.user.tier} />

        {/* Account */}
        <section className="space-y-3">
          <h2 className="font-display text-[15px] font-semibold tracking-[-0.02em] text-foreground">
            Account
          </h2>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              router.push("/");
            }}
            className="w-full rounded-xl border border-border/50 bg-card/30 px-4 py-3 text-[13px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive dark:bg-card/25"
          >
            Sign out
          </button>
        </section>

        {/* Quiet v1 bottom links */}
        <div className="flex items-center justify-center gap-8 pb-4 pt-2">
          <button
            type="button"
            onClick={() => setShowFeedback(true)}
            className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground/90"
          >
            Feedback
          </button>
          <Link
            href="/terms"
            className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground/90"
          >
            Terms
          </Link>
          <a
            href={DISCORD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground/90"
          >
            Discord
          </a>
        </div>
      </div>

      <FeedbackModal open={showFeedback} onClose={() => setShowFeedback(false)} />
    </main>
  );
}
