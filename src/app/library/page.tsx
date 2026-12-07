"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { ref as storageRef, uploadBytes } from "firebase/storage";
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
import { Navbar } from "@/components/ui/Navbar";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";
import { GoogleDriveImportButton } from "@/components/upload/GoogleDriveImportButton";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import type { PaperStatus } from "@/lib/paper/schema";

interface LibraryPaper {
  id: string;
  title: string;
  authors?: Array<{ name: string }>;
  pageCount: number;
  status: PaperStatus;
  statusMessage?: string;
  error?: string | null;
  isTrial?: boolean;
  stats?: {
    sectionCount: number;
    figureCount: number;
    equationCount: number;
    tableCount: number;
  };
}

export default function LibraryPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { firebaseUser, me, loading, refreshMe } = useAuth();
  const [papers, setPapers] = useState<LibraryPaper[]>([]);
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);

  // Real-time Firestore listener for the user's papers (instant OCR progress updates!)
  useEffect(() => {
    if (!firebaseUser) return;
    const { db } = getFirebaseClient();
    const q = query(
      collection(db, "papers"),
      where("uid", "==", firebaseUser.uid),
      orderBy("updatedAt", "desc")
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPapers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LibraryPaper, "id">),
          }))
        );
      },
      async () => {
        // Fallback to REST API if Firestore index/rules are initializing
        try {
          const res = await apiFetch<{ papers: LibraryPaper[] }>("/api/v1/papers");
          setPapers(res.papers);
        } catch {
          // ignore
        }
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
        // Local Firebase Storage Emulator path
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
        <main className="flex flex-1 items-center justify-center font-mono text-xs text-muted-foreground">
          Loading library…
        </main>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md border border-border bg-surface p-8 text-center">
            <h1 className="text-2xl font-bold tracking-tight">Sign in to access your library</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Upload academic PDFs, read clean LaTeX Markdown, and keep your notes and study
              threads in sync.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/sign-in"
                className="rounded-sm bg-amber px-4 py-2 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover"
              >
                Sign in
              </Link>
              <Link
                href="/"
                className="rounded-sm border border-border bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent"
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
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        {me?.user.isAnonymous && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-amber-border bg-amber-wash/70 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-foreground">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-foreground dark:text-amber" />
              <span>
                <strong>Guest Trial</strong>: 1 paper up to 20 pages (kept 24h). Create a free
                account anytime to keep your work permanently.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="rounded-sm bg-blueprint px-3 py-1.5 font-semibold text-blueprint-foreground transition-colors hover:bg-blueprint-deep"
            >
              Save account
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.025em] sm:text-3xl">Paper Library</h1>
            {me && (
              <p className="mt-1.5 font-mono text-xs text-muted-foreground tabular-nums">
                {me.usage.paperCount}
                {me.limits.maxPapers === -1 ? " papers" : ` / ${me.limits.maxPapers} papers`} ·{" "}
                {me.usage.totalCalls} / {me.limits.dailyTotalCalls} AI calls today ({me.limits.name})
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <GoogleDriveImportButton
              onImported={(paperId) => {
                void refreshMe();
                router.push(`/paper/${paperId}`);
              }}
              onError={(msg) => setError(msg)}
            />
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
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-sm bg-amber px-4 py-2 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {uploading ? "Uploading PDF…" : "Upload PDF"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter manuscripts by title…"
            className="w-full rounded-sm border border-input bg-surface py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber"
          />
        </div>

        {filtered.length === 0 ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleUploadFile(f);
            }}
            className="mt-8 border border-dashed border-border bg-surface p-12 text-center"
          >
            <FileText className="mx-auto h-8 w-8 text-muted-foreground" />
            <h2 className="mt-3 text-base font-bold tracking-tight">Drop a PDF here to get started</h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Know runs academic OCR via Datalab Marker, extracts figures &amp; equations into a
              structured AST, and builds a full-paper cached study workspace.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 rounded-sm bg-amber px-4 py-2 text-xs font-semibold text-amber-foreground transition-colors hover:bg-amber-hover"
            >
              Choose PDF file
            </button>
          </div>
        ) : (
          <div className="mt-6 divide-y divide-border border border-border bg-surface">
            {filtered.map((paper, idx) => (
              <div
                key={paper.id}
                className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-card"
              >
                <Link href={`/paper/${paper.id}`} className="flex min-w-0 flex-1 items-start gap-4">
                  <span className="mt-0.5 hidden w-7 shrink-0 font-mono text-xs text-muted-foreground tabular-nums sm:inline-block">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-semibold text-foreground">{paper.title}</h3>
                      {paper.isTrial && (
                        <span className="border border-amber-border bg-amber-wash px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase text-foreground">
                          24h Trial
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                      <span>{paper.pageCount} pp.</span>
                      {paper.status === "ready" ? (
                        <span className="inline-flex items-center gap-1 text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Ready
                          {paper.stats
                            ? ` · ${paper.stats.sectionCount} sec · ${paper.stats.equationCount} eq · ${paper.stats.figureCount} fig`
                            : ""}
                        </span>
                      ) : paper.status === "failed" ? (
                        <span className="inline-flex items-center gap-1 text-destructive">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {paper.error || "Processing failed"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-blueprint dark:text-amber">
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
                  className="rounded-sm p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      <UpgradeAccountModal open={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </div>
  );
}
