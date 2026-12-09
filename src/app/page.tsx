"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Compass,
  Eye,
  FileCode2,
  FileText,
  GitCompareArrows,
  HelpCircle,
  Layers,
  Minus,
  Presentation,
  Printer,
  Quote,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { FeedbackModal } from "@/components/ui/FeedbackModal";
import { LivePaperSpecimen } from "@/components/landing/LivePaperSpecimen";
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

const COMPARISON_ROWS: Array<{
  dimension: string;
  generic: string;
  know: string;
}> = [
  {
    dimension: "Manuscript context",
    generic: "Blind top-k text chunks that drop definitions and earlier equations",
    know: "Full-paper prompt caching (≤100k tokens) + automatic Eq./Fig./Table/Notation resolution",
  },
  {
    dimension: "Epistemic clarity",
    generic: "Blends manuscript claims with unflagged outside speculation",
    know: "Clickable paper citations strictly separated from mineral-tinted Background callouts",
  },
  {
    dimension: "Equations & skipped steps",
    generic: "Garbled PDF copy-paste and hand-waved summaries",
    know: "Academic LaTeX OCR, live KaTeX derivations, skipped-step audits, and interactive practice",
  },
  {
    dimension: "Figures & bibliography",
    generic: "Ignores plots and collapses reference lists into noise",
    know: "Cropped figure vision Q&A + parsed arXiv / DOI / Scholar bibliography explorer",
  },
  {
    dimension: "Literature synthesis & exports",
    generic: "Single-chat dead end with manual copy-paste",
    know: "Multi-paper Workspaces (Agreements & Tensions) + .pptx, .tex, .md, .html, and .bib exports",
  },
];

const PLAN_MATRIX: Array<{
  label: string;
  free: string | boolean;
  scholar: string | boolean;
  researcher: string | boolean;
}> = [
  { label: "Papers in library", free: "3 papers", scholar: "25 papers", researcher: "Unlimited" },
  { label: "Max pages per paper", free: "60 pages", scholar: "200 pages", researcher: "400 pages" },
  { label: "Daily AI study calls", free: "15 / day", scholar: "100 / day", researcher: "300 / day" },
  { label: "Reasoning modes", free: "Fast", scholar: "Fast + Balanced", researcher: "Fast + Balanced + Deep" },
  { label: "Structured Summary, Q&A, Notes & Highlights", free: true, scholar: true, researcher: true },
  { label: "Bibliography Explorer & BibTeX export", free: true, scholar: true, researcher: true },
  { label: "Pre-Reading Prep & Assumptions Audit", free: false, scholar: true, researcher: true },
  { label: "Multimodal Figure Vision Q&A", free: false, scholar: true, researcher: true },
  { label: "Interactive Derivation Practice", free: false, scholar: true, researcher: true },
  { label: "PowerPoint (.pptx) & LaTeX (.tex) exports", free: false, scholar: true, researcher: true },
  { label: "Multi-Paper Synthesis Workspaces", free: false, scholar: false, researcher: true },
];

const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: "How does Know avoid mixing paper claims with outside AI assumptions?",
    a: "Every study response follows Know's Epistemic Boundary Rule: claims grounded in your PDF carry clickable section, equation, or figure chips (e.g., Eq. (4), Sec. 3.2), while any external theorem, prerequisite proof, or skipped algebraic identity is isolated inside an explicitly labeled Background callout.",
  },
  {
    q: "How are equations, figures, and references extracted from complex two-column PDFs?",
    a: "Know parses each uploaded PDF through academic layout OCR into a canonical PaperAST—preserving LaTeX equations, cropped figure images with bounding boxes and captions, Markdown tables, notation glossaries, and structured bibliography entries with arXiv and DOI links.",
  },
  {
    q: "What is the difference between Fast, Balanced, and Deep reasoning?",
    a: "Fast responds in seconds for skimming, passage explanations, and quick Q&A. Balanced adds deeper reasoning for multi-step derivations, figure vision analysis, and cross-paper comparisons. Deep allocates extended reasoning budgets for rigorous proof audits, subtle implicit assumptions, and complex multi-paper synthesis.",
  },
  {
    q: "Can I try Know without creating an account?",
    a: "Yes. Click 'Try on your own PDF' to upload one PDF up to 20 pages in Guest Trial mode with zero sign-up. If you decide to keep your highlights, notes, and explanations permanently, you can claim the paper into a free account in one click.",
  },
  {
    q: "How is my research data stored and protected?",
    a: "Every paper, highlight, note, and workspace is strictly tenant-isolated per account via Firebase Authentication and Firestore/Storage security rules. Server-only API routes validate ownership on every request, and you can permanently delete any paper and all of its stored files at any time.",
  },
  {
    q: "Can I switch billing intervals or cancel anytime?",
    a: "Yes. Paid Scholar and Researcher subscriptions are managed directly through the Stripe Customer Portal inside Settings—you can upgrade, downgrade, switch between monthly and annual billing (−20%), download invoices, or cancel with one click.",
  },
];

function trustPublicSrc(filename: string) {
  return `/trust/${encodeURIComponent(filename)}`;
}

function ArcadeEmbed() {
  return (
    <div
      className="w-full overflow-hidden rounded-xl border border-border/70 bg-surface shadow-[var(--shadow-md)]"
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

function MatrixCell({ value }: { value: string | boolean }) {
  if (typeof value === "boolean") {
    return value ? (
      <Check className="mx-auto h-4 w-4 text-foreground" aria-label="Included" />
    ) : (
      <Minus className="mx-auto h-4 w-4 text-muted-foreground/40" aria-label="Not included" />
    );
  }
  return <span className="font-mono text-[12px] tabular-nums text-foreground/90">{value}</span>;
}

export default function HomePage() {
  const router = useRouter();
  const { firebaseUser, me, loading } = useAuth();
  const [showcaseTab, setShowcaseTab] = useState<"specimen" | "walkthrough">("specimen");
  const [practiceHintOpen, setPracticeHintOpen] = useState(false);
  const [practiceSolOpen, setPracticeSolOpen] = useState(false);
  const [interval, setInterval] = useState<BillingInterval>("month");
  const [showMatrix, setShowMatrix] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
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
      {/* ─── Header ────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-background/95 backdrop-blur-sm">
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
              <a href="#compare" className="transition-colors hover:text-foreground">
                Why Know
              </a>
              <a href="#pricing" className="transition-colors hover:text-foreground">
                Pricing
              </a>
              <a href="#faq" className="transition-colors hover:text-foreground">
                FAQ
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
        <section className="px-5 pb-14 pt-16 sm:px-8 sm:pb-20 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mb-6 text-[13px] tracking-tight text-muted-foreground">
              The academic reading &amp; derivation studio for STEM papers
            </p>
            <h1 className="text-balance text-[clamp(2.15rem,5.4vw,4rem)] font-semibold leading-[1.04] tracking-[-0.045em]">
              Stay with the paper until it actually makes sense.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-pretty text-[16px] leading-[1.68] text-muted-foreground sm:text-[17px]">
              Upload a dense PDF. Unpack skipped derivations, inspect cropped figures, audit hidden
              assumptions, synthesize across multi-paper workspaces, and export clean LaTeX or
              seminar slides—with every claim anchored to the manuscript.
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-up"}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-6 py-3 text-[14px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {firebaseUser ? "Open dashboard" : "Start reading free"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/try"
                className="inline-flex items-center rounded-md border border-border bg-surface px-6 py-3 text-[14px] font-medium text-foreground transition-colors hover:bg-muted/50"
              >
                Try on your own PDF
              </Link>
            </div>
            <p className="mt-4 text-[12.5px] tracking-tight text-muted-foreground/85">
              Free forever on up to 3 papers · Or test 1 PDF (≤20 pages) immediately with no account
            </p>
          </div>
        </section>

        {/* ─── Interactive Studio Showcase + Arcade Walkthrough ──────── */}
        <section className="px-5 pb-20 sm:px-8 sm:pb-24">
          <div className="mx-auto max-w-5xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5 text-[12px]">
                <button
                  type="button"
                  onClick={() => setShowcaseTab("specimen")}
                  className={`rounded-md px-3.5 py-1.5 font-medium transition-colors ${
                    showcaseTab === "specimen"
                      ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Interactive studio
                </button>
                <button
                  type="button"
                  onClick={() => setShowcaseTab("walkthrough")}
                  className={`rounded-md px-3.5 py-1.5 font-medium transition-colors ${
                    showcaseTab === "walkthrough"
                      ? "bg-surface text-foreground shadow-[var(--shadow-xs)]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Product walkthrough
                </button>
              </div>
              <p className="text-[12px] text-muted-foreground">
                {showcaseTab === "specimen"
                  ? "Click Explain, Derive, Skipped steps, Assumptions, or Figure below"
                  : "Guided walkthrough of uploading and studying a paper in Know"}
              </p>
            </div>

            {showcaseTab === "specimen" ? <LivePaperSpecimen /> : <ArcadeEmbed />}
          </div>
        </section>

        {/* ─── University Trust Strip ────────────────────────────────── */}
        <section className="border-y border-border/50 bg-muted/25 px-5 py-14 dark:bg-muted/[0.04] sm:px-8">
          <div className="mx-auto max-w-5xl">
            <p className="text-center text-[12.5px] text-muted-foreground">Used by readers at</p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-9 gap-y-6 sm:gap-x-12">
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

        {/* ─── Editorial Product Architecture (01–04) ────────────────── */}
        <section id="features" className="scroll-mt-16 px-5 py-24 sm:px-8 sm:py-32">
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <p className="text-[12.5px] text-muted-foreground">How Know works</p>
              <h2 className="mt-3 text-balance text-[clamp(1.85rem,3.6vw,2.55rem)] font-semibold leading-[1.14] tracking-[-0.035em]">
                Built for deep technical reading — not pasted chat on an upload box.
              </h2>
            </div>

            <div className="mt-20 space-y-24">
              {/* 01: Full-Paper Context Engine */}
              <article className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-center">
                <div>
                  <p className="font-mono text-[12px] tabular-nums text-muted-foreground">01 · Context Engine</p>
                  <h3 className="mt-3 text-balance text-[clamp(1.4rem,2.4vw,1.75rem)] font-semibold leading-[1.2] tracking-[-0.03em]">
                    Full-paper recall with automatic cross-reference resolution.
                  </h3>
                  <p className="mt-4 text-pretty text-[15px] leading-[1.72] text-muted-foreground">
                    Generic PDF wrappers shred papers into blind snippets and lose earlier
                    definitions. Know parses your PDF into a canonical PaperAST—sections, numbered
                    equations, cropped figures, tables, and a notation glossary—and caches up to
                    100k tokens so every highlight resolves referenced equations and symbols
                    automatically.
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-surface p-5 shadow-[var(--shadow-xs)]">
                  <div className="space-y-2.5 text-[12.5px]">
                    {[
                      {
                        step: "Tier 1",
                        title: "Full-Paper Prompt Cache (≤100k tokens)",
                        desc: "Holistic recall across abstract, proofs, tables, and appendices on every turn.",
                      },
                      {
                        step: "Tier 2",
                        title: "Automatic Anchor & Notation Resolver",
                        desc: "Highlights citing Eq. (4), Fig. 2, Table 1, or symbols auto-inject exact targets.",
                      },
                      {
                        step: "Tier 3",
                        title: "Section-Aware Vector Retrieval (>100k tokens)",
                        desc: "400-page theses and books retrieve section-bounded chunks without losing structure.",
                      },
                    ].map((tier) => (
                      <div
                        key={tier.step}
                        className="flex items-start gap-3 rounded-lg border border-border/60 bg-background p-3.5"
                      >
                        <span className="mt-0.5 shrink-0 rounded bg-secondary px-2 py-0.5 font-mono text-[10.5px] font-medium text-foreground">
                          {tier.step}
                        </span>
                        <div>
                          <p className="font-medium text-foreground">{tier.title}</p>
                          <p className="mt-0.5 text-[12px] text-muted-foreground">{tier.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </article>

              {/* 02: Epistemic Transparency */}
              <article className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-center">
                <div className="lg:order-2">
                  <p className="font-mono text-[12px] tabular-nums text-muted-foreground">02 · Epistemic Boundary</p>
                  <h3 className="mt-3 text-balance text-[clamp(1.4rem,2.4vw,1.75rem)] font-semibold leading-[1.2] tracking-[-0.03em]">
                    Never wonder what came from the paper vs. outside math.
                  </h3>
                  <p className="mt-4 text-pretty text-[15px] leading-[1.72] text-muted-foreground">
                    Paper-grounded explanations stay neutral and link straight back to the page and
                    equation that support them. Whenever Know fills in an external lemma, prerequisite
                    identity, or skipped algebraic step, it isolates it inside a distinct mineral
                    Background callout.
                  </p>
                </div>
                <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-5 shadow-[var(--shadow-xs)] lg:order-1">
                  <div className="rounded-lg border border-border/70 bg-background p-4 text-[12.5px]">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-foreground">Grounded in manuscript</span>
                      <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10.5px]">
                        Sec. 4.2 · Eq. (11)
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      The authors bound the discretization error under Lipschitz score regularity
                      and verify scaling across CIFAR-10 and CelebA-HQ in Table 2.
                    </p>
                  </div>
                  <div className="rounded-lg border border-background-note-border bg-background-note p-4 text-[12.5px]">
                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground">
                      <Compass className="h-3.5 w-3.5 text-background-note-accent" aria-hidden />
                      <span>External Prerequisite: Grönwall&apos;s Inequality</span>
                      <span className="ml-auto rounded-full border border-background-note-border bg-surface/80 px-2 py-0.5 font-mono text-[10px] text-background-note-accent">
                        Background
                      </span>
                    </div>
                    <p className="text-foreground/85">
                      Not proved in the paper: used between steps 2 and 3 to turn the differential
                      bound into an exponential error envelope over horizon T.
                    </p>
                  </div>
                </div>
              </article>

              {/* 03: Figures, Bibliography & Active Practice */}
              <article className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-center">
                <div>
                  <p className="font-mono text-[12px] tabular-nums text-muted-foreground">03 · Active Mastery</p>
                  <h3 className="mt-3 text-balance text-[clamp(1.4rem,2.4vw,1.75rem)] font-semibold leading-[1.2] tracking-[-0.03em]">
                    Figures, citations, and interactive derivation practice in one pane.
                  </h3>
                  <p className="mt-4 text-pretty text-[15px] leading-[1.72] text-muted-foreground">
                    Inspect cropped figures with multimodal vision, search every cited paper with
                    direct arXiv and DOI links, and test your understanding with interactive
                    step-by-step derivation exercises built directly from the paper&apos;s equations.
                  </p>
                </div>
                <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-5 shadow-[var(--shadow-xs)]">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-foreground">
                      Step 2 · Derive the continuity equation
                    </span>
                    <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                      Practice
                    </span>
                  </div>
                  <p className="text-[12.5px] text-muted-foreground">
                    Rewrite the second-order diffusion term in the Fokker-Planck equation as a
                    divergence of probability flux using the score function.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPracticeHintOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:bg-accent"
                    >
                      <HelpCircle className="h-3 w-3" aria-hidden />
                      {practiceHintOpen ? "Hide hint" : "Show hint"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPracticeSolOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:bg-accent"
                    >
                      <Eye className="h-3 w-3" aria-hidden />
                      {practiceSolOpen ? "Hide solution" : "Reveal step"}
                    </button>
                  </div>
                  {practiceHintOpen && (
                    <div className="rounded-lg border border-highlight-border bg-highlight-wash p-2.5 text-[12px] text-foreground">
                      <strong>Hint:</strong> Substitute ∇p = p · ∇log p inside the Laplacian Δp =
                      ∇·(∇p).
                    </div>
                  )}
                  {practiceSolOpen && (
                    <div className="rounded-lg border border-border/60 bg-background p-3 font-mono text-[11.5px] text-foreground">
                      ∂p_t/∂t = −∇·([f(x,t) − ½ g(t)² ∇log p_t(x)] · p_t(x))
                    </div>
                  )}
                </div>
              </article>

              {/* 04: Multi-Paper Workspaces & Exports */}
              <article className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-center">
                <div className="lg:order-2">
                  <p className="font-mono text-[12px] tabular-nums text-muted-foreground">
                    04 · Synthesis &amp; Exports
                  </p>
                  <h3 className="mt-3 text-balance text-[clamp(1.4rem,2.4vw,1.75rem)] font-semibold leading-[1.2] tracking-[-0.03em]">
                    Synthesize across your literature review, then export anywhere.
                  </h3>
                  <p className="mt-4 text-pretty text-[15px] leading-[1.72] text-muted-foreground">
                    Group related papers into a Workspace to compare methodologies, surface
                    agreements and tensions across manuscripts, and export your entire reading
                    session—including figures, equations, notes, and references—to PowerPoint,
                    compilable LaTeX, Markdown, printable HTML, or BibTeX.
                  </p>
                </div>
                <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-5 shadow-[var(--shadow-xs)] lg:order-1">
                  <div className="rounded-lg border border-border/70 bg-background p-3.5 text-[12px]">
                    <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                      <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
                      <span>Workspace · Diffusion Sampling Bounds (4 papers)</span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-md border border-success/35 bg-success/10 p-2.5">
                        <p className="font-semibold text-foreground">Agreements</p>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                          All 4 papers reduce sampling steps 10× via ODE/predictor-corrector
                          solvers.
                        </p>
                      </div>
                      <div className="rounded-md border border-highlight-border bg-highlight-wash p-2.5">
                        <p className="font-semibold text-foreground">Tensions</p>
                        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                          Divergent bounds under non-smooth data manifolds near t → 0.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { icon: Presentation, label: "Slide Deck", ext: ".pptx" },
                      { icon: FileCode2, label: "LaTeX Guide", ext: ".tex" },
                      { icon: FileText, label: "Markdown", ext: ".md" },
                      { icon: Printer, label: "Monograph", ext: ".html" },
                      { icon: Quote, label: "BibTeX", ext: ".bib" },
                    ].map((exp) => {
                      const Icon = exp.icon;
                      return (
                        <span
                          key={exp.ext}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background px-2.5 py-1 text-[11.5px] text-foreground/90"
                        >
                          <Icon className="h-3 w-3 text-muted-foreground" aria-hidden />
                          <span>{exp.label}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {exp.ext}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ─── Why Know Comparison Table ─────────────────────────────── */}
        <section
          id="compare"
          className="scroll-mt-16 border-t border-border/50 bg-muted/20 px-5 py-20 dark:bg-muted/[0.04] sm:px-8 sm:py-24"
        >
          <div className="mx-auto max-w-5xl">
            <div className="max-w-2xl">
              <p className="text-[12.5px] text-muted-foreground">Why Know</p>
              <h2 className="mt-3 text-balance text-[clamp(1.7rem,3.2vw,2.25rem)] font-semibold leading-[1.15] tracking-[-0.035em]">
                Designed for scholarly rigor, not superficial PDF chat.
              </h2>
            </div>

            <div className="mt-10 overflow-x-auto rounded-xl border border-border/70 bg-surface shadow-[var(--shadow-xs)]">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/35 text-[11.5px] uppercase tracking-[0.08em] text-muted-foreground">
                    <th className="px-5 py-3.5 font-semibold">Capability</th>
                    <th className="px-5 py-3.5 font-semibold">Generic PDF Chat</th>
                    <th className="px-5 py-3.5 font-semibold text-foreground">
                      Know Reading Studio
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.dimension}>
                      <td className="px-5 py-4 font-medium text-foreground">{row.dimension}</td>
                      <td className="px-5 py-4 text-muted-foreground">{row.generic}</td>
                      <td className="px-5 py-4 font-medium text-foreground">{row.know}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ─── Pricing ───────────────────────────────────────────────── */}
        <section
          id="pricing"
          className="scroll-mt-20 border-t border-border/50 px-5 py-24 sm:px-8 sm:py-32"
        >
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[13px] text-muted-foreground">Pricing</p>
            <h2 className="mt-3 text-balance text-[clamp(1.85rem,3.6vw,2.5rem)] font-semibold leading-[1.15] tracking-[-0.035em]">
              Simple tiers. Start free, scale as your reading grows.
            </h2>
            <p className="mx-auto mt-5 max-w-lg text-pretty text-[15.5px] leading-[1.7] text-muted-foreground">
              Every account includes the full PDF reader, persistent highlights, grounded Q&amp;A,
              and BibTeX citations. Upgrade when you want deeper reasoning, exports, or workspaces.
            </p>
            <div className="mt-7 inline-flex items-center rounded-lg border border-border/70 bg-surface p-0.5 text-[12.5px]">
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
                  className={`relative flex flex-col rounded-xl border bg-surface px-7 pb-9 pt-8 shadow-[var(--shadow-xs)] ${
                    isHighlight ? "border-foreground/35 ring-1 ring-foreground/10" : "border-border/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[18px] font-semibold tracking-[-0.025em]">{t.name}</h3>
                    {isHighlight && (
                      <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                        Recommended
                      </span>
                    )}
                  </div>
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
                  <ul className="mt-8 space-y-3 border-t border-border/50 pt-7">
                    {t.highlights.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2.5 text-[13.5px] leading-[1.55] text-muted-foreground"
                      >
                        <Check
                          className="mt-[3px] h-3.5 w-3.5 shrink-0 text-foreground/75"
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

          {/* Collapsible Full Feature Comparison Matrix */}
          <div className="mx-auto mt-10 max-w-6xl">
            <div className="text-center">
              <button
                type="button"
                onClick={() => setShowMatrix((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-surface px-4 py-2 text-[12.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
              >
                <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                {showMatrix ? "Hide full plan comparison" : "Compare all plan limits & tools"}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showMatrix ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </button>
            </div>

            {showMatrix && (
              <div className="mt-6 overflow-x-auto rounded-xl border border-border/70 bg-surface shadow-[var(--shadow-xs)]">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-border/70 bg-muted/35 text-[11.5px] uppercase tracking-[0.08em] text-muted-foreground">
                      <th className="px-5 py-3 text-left font-semibold">Feature</th>
                      <th className="px-4 py-3 text-center font-semibold">Free</th>
                      <th className="px-4 py-3 text-center font-semibold text-foreground">Scholar</th>
                      <th className="px-4 py-3 text-center font-semibold text-foreground">
                        Researcher
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {PLAN_MATRIX.map((row) => (
                      <tr key={row.label}>
                        <td className="px-5 py-3 font-medium text-foreground/90">{row.label}</td>
                        <td className="px-4 py-3 text-center">
                          <MatrixCell value={row.free} />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <MatrixCell value={row.scholar} />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <MatrixCell value={row.researcher} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="mx-auto mt-10 max-w-xl text-center text-[12px] leading-[1.7] text-muted-foreground/80">
            Paid plans renew automatically via Stripe until cancelled. By subscribing you accept our{" "}
            <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
              Terms of Service
            </Link>
            .
          </p>
        </section>

        {/* ─── Academic FAQ ──────────────────────────────────────────── */}
        <section
          id="faq"
          className="scroll-mt-20 border-t border-border/50 bg-muted/20 px-5 py-20 dark:bg-muted/[0.04] sm:px-8 sm:py-24"
        >
          <div className="mx-auto max-w-3xl">
            <p className="text-[12.5px] text-muted-foreground">Questions</p>
            <h2 className="mt-2.5 text-balance text-[clamp(1.65rem,3vw,2.1rem)] font-semibold leading-[1.18] tracking-[-0.035em]">
              Frequently asked questions
            </h2>
            <div className="mt-8 divide-y divide-border/60 rounded-xl border border-border/70 bg-surface">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[14px] font-medium text-foreground transition-colors hover:bg-accent/40"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                        aria-hidden
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 text-[13.5px] leading-[1.7] text-muted-foreground">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ─── Closing CTA ───────────────────────────────────────────── */}
        <section className="border-t border-border/50 px-5 py-24 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance text-[clamp(1.7rem,3.4vw,2.25rem)] font-semibold leading-[1.16] tracking-[-0.035em]">
              Make the next paper the one you finish with clarity.
            </h2>
            <p className="mx-auto mt-5 max-w-md text-pretty text-[15.5px] leading-[1.7] text-muted-foreground">
              Upload something intimidating. Know helps you interrogate every equation, figure, and
              assumption—on your terms.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <Link
                href={firebaseUser ? "/dashboard" : "/sign-up"}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-6 py-3 text-[14px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {firebaseUser ? "Open dashboard" : "Create an account"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/try"
                className="inline-flex items-center rounded-md border border-border bg-surface px-6 py-3 text-[14px] font-medium text-foreground transition-colors hover:bg-muted/50"
              >
                Try on your own PDF
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/50 px-5 py-12 sm:px-8">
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
            <a href="#features" className="transition-colors hover:text-foreground">
              Product
            </a>
            <a href="#pricing" className="transition-colors hover:text-foreground">
              Pricing
            </a>
            <a href="#faq" className="transition-colors hover:text-foreground">
              FAQ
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
