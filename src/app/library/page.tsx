"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { ref as storageRef, uploadBytes } from "firebase/storage";
import { Navbar } from "@/components/ui/Navbar";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";
import { GoogleDriveImportButton } from "@/components/upload/GoogleDriveImportButton";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import type { PaperDoc } from "@/lib/paper/schema";

const STUDY_HEADLINES = [
  "Turn a hard PDF into real understanding.",
  "One focused read beats a week of skimming.",
  "Stay with the argument until it clicks.",
  "Upload something difficult — that’s growth.",
  "Give one paper your full attention.",
  "Depth today beats drift tomorrow.",
  "The insight you need is in a skipped section.",
  "Read slowly — that’s the shortcut.",
  "Make sense of one hard passage today.",
  "Start with a question; let the paper answer.",
  "Even twenty focused minutes count.",
  "One paper, one honest pass.",
] as const;

function getStudyHeadline(): string {
  const day = Math.floor(Date.now() / 86_400_000);
  return STUDY_HEADLINES[day % STUDY_HEADLINES.length];
}

export default function LibraryPage() {
  const router = useRouter();
  const { firebaseUser, me, loading, refreshMe } = useAuth();
  const [papers, setPapers] = useState<PaperDoc[]>([]);
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const studyHeadline = getStudyHeadline();

  useEffect(() => {
    if (!firebaseUser) return;
    const { db } = getFirebaseClient();
    const q = query(
      collection(db, "papers"),
      where("uid", "==", firebaseUser.uid),
      orderBy("createdAt", "desc")
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaperDoc, "id">),
        }));
        setPapers(list);
      },
      (err) => {
        console.error("Papers snapshot error:", err);
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  const handleUploadFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a PDF file.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const init = await apiFetch<{
        paperId: string;
        pdfStoragePath: string;
        signedUploadUrl: string | null;
      }>("/api/v1/papers/upload-url", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          sizeBytes: file.size,
        }),
      });

      if (init.signedUploadUrl) {
        const putRes = await fetch(init.signedUploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "application/pdf" },
          body: file,
        });
        if (!putRes.ok) {
          throw new Error("Could not upload PDF to storage.");
        }
      } else {
        const { storage } = getFirebaseClient();
        await uploadBytes(storageRef(storage, init.pdfStoragePath), file, {
          contentType: "application/pdf",
        });
      }

      await apiFetch(`/api/v1/papers/${init.paperId}/ingest`, { method: "POST" });
      await refreshMe();
      router.push(`/paper/${init.paperId}`);
    } catch (err) {
      setError(
        err instanceof ClientApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Upload failed."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (paperId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/papers/${paperId}`, { method: "DELETE" });
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete paper.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading workspace…
        </main>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-border/70 bg-surface p-8 text-center shadow-[var(--shadow-sm)]">
            <div className="mb-4 flex justify-center">
              <Image src="/logo.png" alt="Know" width={44} height={44} className="rounded-lg" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">Sign in to access your library</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Upload academic PDFs, read clean LaTeX Markdown, and keep your notes and study
              threads in sync.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/sign-in"
                className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
              >
                Sign in
              </Link>
              <Link
                href="/"
                className="rounded-md border border-border bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-muted/60"
              >
                Back home
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const filtered = papers.filter((p) =>
    p.title.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
        {me?.user.isAnonymous && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-highlight-border bg-highlight-wash px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-foreground">
              <Sparkles className="h-4 w-4 shrink-0 text-foreground/80" />
              <span>
                <strong>Guest Trial</strong>: 1 paper up to 20 pages (kept 24h). Create a free
                account anytime to keep your work permanently.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="rounded-md bg-foreground px-3 py-1.5 font-medium text-background transition-opacity hover:opacity-90"
            >
              Save account
            </button>
          </div>
        )}

        {/* v1 Signature Centered Study Header & Dropzone */}
        <section className="mx-auto max-w-xl text-center">
          <div className="flex justify-center">
            <Image
              src="/logo.png"
              alt="Know"
              width={48}
              height={48}
              priority
              className="rounded-xl shadow-[var(--shadow-sm)]"
            />
          </div>
          <h1 className="mt-4 text-balance text-2xl font-semibold tracking-[-0.03em] text-foreground sm:text-3xl">
            {studyHeadline}
          </h1>
          {me && (
            <p className="mt-2 text-xs text-muted-foreground tabular-nums">
              {me.usage.paperCount}
              {me.limits.maxPapers === -1 ? " papers" : ` / ${me.limits.maxPapers} papers`} ·{" "}
              {me.usage.totalCalls} / {me.limits.dailyTotalCalls} AI calls today ({me.limits.name})
            </p>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadFile(f);
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleUploadFile(f);
            }}
            className={`mt-7 rounded-xl border border-dashed px-6 py-10 transition-colors ${
              dragActive
                ? "border-foreground/45 bg-muted/50"
                : "border-border-strong/70 bg-surface hover:border-foreground/30 hover:bg-card"
            }`}
          >
            {uploading ? (
              <div className="space-y-2">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-foreground/75" />
                <p className="text-sm font-medium text-foreground">Uploading PDF…</p>
                <p className="text-xs text-muted-foreground">
                  Preparing Datalab Marker OCR &amp; LaTeX Markdown workspace
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-background">
                  <Upload className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Drop a PDF here, or choose a file to start reading
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Academic OCR extracts equations, figures, and tables into clean Markdown.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" />
                    Upload PDF
                  </button>
                  <GoogleDriveImportButton
                    onImported={(paperId) => {
                      void refreshMe();
                      router.push(`/paper/${paperId}`);
                    }}
                    onError={(msg) => setError(msg)}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {error && (
          <div className="mx-auto mt-5 flex max-w-xl items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Recent / Library Papers */}
        {papers.length > 0 && (
          <section className="mt-12">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Your Library ({papers.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter papers…"
                  className="w-full rounded-md border border-input bg-surface py-1.5 pl-8 pr-3 text-xs outline-none focus:border-border-strong"
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-xl border border-border/60 bg-surface p-8 text-center text-xs text-muted-foreground">
                No papers match &ldquo;{search}&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-surface shadow-[var(--shadow-xs)]">
                {filtered.map((paper) => (
                  <div
                    key={paper.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-accent/45"
                  >
                    <Link href={`/paper/${paper.id}`} className="flex min-w-0 flex-1 items-start gap-3">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-sm font-medium text-foreground">
                            {paper.title}
                          </h3>
                          {paper.isTrial && (
                            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                              24h Trial
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                          <span>{paper.pageCount} pages</span>
                          {paper.status === "ready" ? (
                            <span className="inline-flex items-center gap-1 text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Ready
                              {paper.stats
                                ? ` · ${paper.stats.sectionCount} sections, ${paper.stats.equationCount} eqs, ${paper.stats.figureCount} figs`
                                : ""}
                            </span>
                          ) : paper.status === "failed" ? (
                            <span className="inline-flex items-center gap-1 text-destructive">
                              <AlertCircle className="h-3.5 w-3.5" />
                              {paper.error || "Processing failed"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-foreground/80">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              {paper.statusMessage || paper.status}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => void handleDelete(paper.id)}
                      title="Delete paper"
                      aria-label={`Delete ${paper.title}`}
                      className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <UpgradeAccountModal open={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </div>
  );
}
