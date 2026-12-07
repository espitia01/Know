"use client";

import Link from "next/link";
import Image from "next/image";
import { useAuth } from "@/components/providers/AuthProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { DISCORD_URL } from "@/lib/constants";

export default function TermsOfServicePage() {
  const { firebaseUser } = useAuth();
  const homeHref = firebaseUser ? "/dashboard" : "/";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-border/40 bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href={homeHref} className="flex items-center gap-2.5">
            <Image src="/logo.png" alt="" width={22} height={22} className="rounded-[var(--radius-sm)]" />
            <span className="text-[14px] font-semibold tracking-[-0.025em] text-foreground">Know</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href={homeHref}
              className="text-[12.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              &larr; Back
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-6 py-16 sm:py-20">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          Terms of Service
        </h1>
        <p className="mt-2 text-xs text-muted-foreground">Last updated: December 2026</p>

        <div className="mt-10 space-y-9 text-sm leading-relaxed text-muted-foreground">
          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">1. Acceptance of Terms</h2>
            <p>
              By accessing or using Know (&ldquo;the Service&rdquo;), you agree to be bound by these
              Terms of Service. If you do not agree to these terms, do not use the Service. We
              reserve the right to update these terms at any time; continued use constitutes
              acceptance of any changes.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">2. Description of Service</h2>
            <p>
              Know is an interactive academic paper reader that transforms technical PDFs into
              clean LaTeX Markdown study workspaces with AI summaries, pre-reading preparation,
              assumption analysis, equation derivations, figure analysis, multi-paper workspaces,
              and anchored notes, subject to your subscription tier.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">3. Accounts &amp; Authentication</h2>
            <p>
              Guest trial sessions allow uploading one PDF (up to 20 pages, retained for 24 hours).
              You must create an account to keep papers permanently or access paid plans. You are
              responsible for maintaining the confidentiality of your account credentials and for
              all activity under your account.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">4. Subscriptions &amp; Billing</h2>
            <p>
              Know offers Free ($0), Scholar ($10/month or $96/year), and Researcher ($20/month or
              $192/year) subscription tiers processed through Stripe. Subscriptions renew
              automatically until cancelled. You may upgrade, downgrade, or cancel at any time via
              Stripe Customer Portal in Settings; when you cancel, you retain full access until the
              end of your current billing period.
            </p>
          </section>

          <section className="rounded-xl border border-border bg-card p-6">
            <h2 className="mb-2 text-base font-semibold text-foreground">5. No Refunds Policy</h2>
            <p className="text-foreground/90">
              <strong>All payments are final and non-refundable.</strong> This includes monthly or
              annual subscription charges and prorated upgrade charges. When you cancel a
              subscription, you retain full access to your current plan until the end of your
              billing period.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">6. Acceptable Use</h2>
            <p>You agree not to misuse the Service, including:</p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5">
              <li>Attempting to reverse-engineer, scrape, or disrupt the Service&apos;s infrastructure</li>
              <li>Sharing account credentials or bypassing tier quota limits</li>
              <li>Uploading content that infringes intellectual property rights or applicable law</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">7. Intellectual Property</h2>
            <p>
              You retain ownership of the papers and notes you upload. Know does not claim any
              rights to your uploaded content. The Know platform, branding, and software remain the
              property of Know.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">8. AI-Generated Content Disclaimer</h2>
            <p>
              AI summaries, derivations, and answers are provided for study and research assistance.
              Always verify equations, citations, and conclusions against the original source
              manuscript.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">9. Privacy &amp; Data</h2>
            <p>
              Uploaded papers and study artifacts are stored privately for your account. We do not
              sell your data to third parties. Know uses Firebase (authentication, database,
              storage), Stripe (billing), Datalab Marker (PDF OCR), and OpenRouter (AI inference)
              to operate the Service.
            </p>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold text-foreground">10. Contact</h2>
            <p>
              Questions about these terms? Reach out via our{" "}
              <a
                href={DISCORD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
              >
                Discord community
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-16 border-t border-border pt-8 text-center">
          <Link
            href={homeHref}
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            &larr; Back to Know
          </Link>
        </div>
      </main>
    </div>
  );
}
