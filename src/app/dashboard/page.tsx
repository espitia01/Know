"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Folder, Library } from "lucide-react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { ref as storageRef, uploadBytes } from "firebase/storage";
import { FullscreenToggle } from "@/components/ui/FullscreenToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { FeedbackModal } from "@/components/ui/FeedbackModal";
import { PaperLoadingScreen } from "@/components/paper/PaperLoadingScreen";
import { GoogleDriveImportButton } from "@/components/upload/GoogleDriveImportButton";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import { DISCORD_URL } from "@/lib/constants";
import type { PaperDoc } from "@/lib/paper/schema";

const STUDY_HEADLINES = [
  "Turn a hard PDF into real understanding.",
  "One focused read beats a week of skimming.",
  "Stay with the argument until it clicks.",
  "Upload something difficult—that's growth.",
  "Give one paper your full attention.",
  "Depth today beats drift tomorrow.",
  "The insight you need is in a skipped section.",
  "Read slowly—that's the shortcut.",
  "Make sense of one hard passage today.",
  "Start with a question; let the paper answer.",
  "Even twenty focused minutes count.",
  "One paper, one honest pass.",
  "Trade scrolling for one close read.",
  "Hard pages are doing their job.",
  "More time on the right paper—not more papers.",
] as const;

function getStudyHeadline(firstName?: string | null): string {
  const day = Math.floor(Date.now() / 86_400_000);
  const line = STUDY_HEADLINES[day % STUDY_HEADLINES.length];
  const n = firstName?.trim();
  if (!n) return line;
  return `${n}, ${line.charAt(0).toLowerCase()}${line.slice(1)}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const { firebaseUser, me, loading: authLoading, refreshMe } = useAuth();
  const [papers, setPapers] = useState<PaperDoc[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [autoOpenWorkspace, setAutoOpenWorkspace] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("importWorkspace") === "1") {
      setAutoOpenWorkspace(true);
      params.delete("importWorkspace");
      const clean = params.toString();
      window.history.replaceState({}, "", clean ? `/dashboard?${clean}` : "/dashboard");
    }
  }, []);

  const firstName = firebaseUser?.displayName?.split(/\s+/)[0] ?? null;
  const studyHeadline = getStudyHeadline(firstName);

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
            ...(d.data() as Omit<PaperDoc, "id">),
          }))
        );
      },
      (err) => {
        console.error("Papers snapshot error:", err);
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  const ingestFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are supported.");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError("PDF is too large. Max 50 MB.");
      return;
    }
    setError("");
    setUploading(true);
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
        if (!putRes.ok) throw new Error("Could not upload PDF to storage.");
      } else {
        const { storage } = getFirebaseClient();
        await uploadBytes(storageRef(storage, init.pdfStoragePath), file, {
          contentType: "application/pdf",
        });
      }

      await apiFetch(`/api/v1/papers/${init.paperId}/ingest`, { method: "POST" });
      await refreshMe();
      router.push(`/paper/${init.paperId}`);
    } catch (e: unknown) {
      setError(
        e instanceof ClientApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : "Upload failed."
      );
      setUploading(false);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  if (uploading) {
    return (
      <PaperLoadingScreen
        title="Processing paper"
        subtitle="Extracting text, structure, and equations…"
        detail="Opening the reader when ready."
      />
    );
  }

  if (authLoading) {
    return (
      <main className="bg-mesh flex min-h-screen flex-1 items-center justify-center text-sm text-muted-foreground">
        Loading…
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <main className="bg-mesh relative flex min-h-screen flex-1 flex-col items-center justify-center px-6 text-foreground">
        <div className="absolute right-5 top-5 flex items-center gap-2">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-[400px] space-y-6 text-center">
          <div className="flex justify-center">
            <Image src="/logo.png" alt="Know" width={52} height={52} priority className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-[24px] font-bold tracking-[-0.04em] text-foreground">
              Sign in to start reading
            </h1>
            <p className="text-[14px] text-muted-foreground">
              Upload technical PDFs, interrogate equations, and keep your notes anchored.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              href="/sign-in"
              className="rounded-md bg-foreground px-5 py-2.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
            >
              Sign in
            </Link>
            <Link
              href="/try"
              className="rounded-md border border-border bg-background px-5 py-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50"
            >
              Try the demo
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const isGuest = Boolean(me?.user.isAnonymous);
  const isFree = me?.user.tier === "free" && !isGuest;

  return (
    <main className="bg-mesh relative flex min-h-screen flex-1 flex-col items-center px-6 pb-12 pt-[10vh] text-foreground">
      {/* Top-right floating v1 utility cluster (no heavy navbar!) */}
      <div className="absolute right-5 top-5 flex items-center gap-2">
        {isGuest && (
          <button
            type="button"
            onClick={() => setShowClaimModal(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-[12px] font-semibold text-background transition-opacity hover:opacity-90 ring-focus"
          >
            Save trial account
          </button>
        )}
        {isFree && (
          <Link
            href="/#pricing"
            className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/80 px-3 py-1.5 text-[12px] font-semibold text-foreground/90 transition-colors hover:text-foreground ring-focus"
          >
            <svg className="h-3 w-3 text-foreground/70" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" />
            </svg>
            Upgrade
          </Link>
        )}
        <FullscreenToggle />
        <ThemeToggle />
        <UserMenu />
      </div>

      <div className="w-full max-w-[480px] space-y-10">
        {/* Header */}
        <div className="space-y-4 text-center">
          <div className="flex justify-center">
            <Image
              src="/logo.png"
              alt="Know"
              width={56}
              height={56}
              priority
              className="rounded-xl"
            />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-balance text-[30px] font-bold tracking-[-0.04em] text-foreground">
              {studyHeadline}
            </h1>
            <p className="text-[15px] text-muted-foreground">Upload a paper to start learning</p>
          </div>
        </div>

        {/* Upload dropzone */}
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void ingestFile(f);
          }}
        />
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragActive(true);
          }}
          onDragLeave={() => setIsDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void ingestFile(f);
          }}
          className={`cursor-pointer rounded-lg border border-dashed transition-colors ring-focus ${
            isDragActive
              ? "border-foreground/40 bg-muted/40"
              : "border-input bg-muted/20 hover:border-border-strong hover:bg-muted/30"
          }`}
        >
          <div className="flex flex-col items-center justify-center px-6 py-16">
            {isDragActive ? (
              <p className="text-[15px] font-medium text-foreground">Drop here</p>
            ) : (
              <div className="space-y-3 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md border border-border/50">
                  <svg
                    className="h-5 w-5 text-muted-foreground/80"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.5}
                    aria-hidden
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-[15px] font-medium text-foreground">
                    Drop a PDF or click to browse
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    arXiv, Nature, Science, PRL...
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {error && <p className="text-center text-[13px] text-destructive">{error}</p>}

        {/* Google Drive import divider */}
        <div className="mx-auto w-full max-w-[320px] space-y-2">
          <div className="flex items-center gap-3 text-[12px] text-muted-foreground">
            <span className="h-px flex-1 bg-border/60" />
            <span>or</span>
            <span className="h-px flex-1 bg-border/60" />
          </div>
          <div className="flex justify-center">
            <GoogleDriveImportButton
              autoOpen={autoOpenWorkspace}
              onError={setError}
              onImported={(paperId) => {
                void refreshMe();
                router.push(`/paper/${paperId}`);
              }}
            />
          </div>
        </div>

        {/* Recent papers */}
        {papers.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="text-[13px] font-medium text-muted-foreground">Recent</h2>
              <Link
                href="/library"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground/90 transition-colors hover:border-border-strong hover:bg-accent"
              >
                <Library className="h-3.5 w-3.5 text-foreground/75" strokeWidth={2} aria-hidden />
                Open library
              </Link>
            </div>

            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {papers.slice(0, 3).map((p) => (
                <Link
                  key={p.id}
                  href={`/paper/${p.id}`}
                  className="group block w-full px-4 py-3.5 text-left transition-colors hover:bg-accent/50"
                >
                  <p className="truncate text-[14px] font-medium leading-snug text-foreground">
                    {p.title || `paper-${p.id}`}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    {p.folder && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-accent/60 px-2 py-0.5 text-[10px] text-muted-foreground/85">
                        <Folder className="h-2.5 w-2.5" aria-hidden />
                        {p.folder}
                      </span>
                    )}
                    {p.authors && p.authors.length > 0 && (
                      <span className="truncate text-[11px] text-muted-foreground/80">
                        {p.authors
                          .slice(0, 2)
                          .map((a) => (typeof a === "string" ? a : a.name))
                          .join(", ")}
                        {p.authors.length > 2 ? " et al." : ""}
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Quiet v1 bottom footer nav */}
        <div className="flex flex-wrap items-center justify-center gap-7 pt-4">
          <Link
            href="/workspaces"
            className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground/90"
          >
            Workspaces
          </Link>
          <Link
            href="/settings"
            className="text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground/90"
          >
            Settings
          </Link>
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
      <UpgradeAccountModal open={showClaimModal} onClose={() => setShowClaimModal(false)} />
    </main>
  );
}
