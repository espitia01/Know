"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ref as storageRef, uploadBytes } from "firebase/storage";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { PaperLoadingScreen } from "@/components/paper/PaperLoadingScreen";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, ClientApiError } from "@/lib/client/api";

export default function TrialPage() {
  const router = useRouter();
  const { firebaseUser, startGuestTrial, refreshMe } = useAuth();
  const [loading, setLoading] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are supported.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      if (!firebaseUser) {
        await startGuestTrial();
      }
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
        if (!putRes.ok) throw new Error("Could not upload PDF.");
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
      setLoading(false);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  if (loading) {
    return (
      <PaperLoadingScreen
        title="Preparing demo paper"
        subtitle="Extracting text, structure, and equations…"
        detail="Opening the reader when ready."
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Trial banner (exact v1) */}
      <div className="bg-foreground px-4 py-2.5 text-center text-background">
        <p className="text-[13px] opacity-90">
          Demo — structured summary plus grounded Explain &amp; Derive selections on your own PDF.{" "}
          <Link href="/sign-up" className="font-medium underline underline-offset-2">
            Sign up free
          </Link>{" "}
          to save your work permanently and unlock 3 papers.
        </p>
      </div>

      {/* Nav */}
      <nav className="border-b border-border bg-background">
        <div className="mx-auto flex h-[56px] max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2 rounded-md ring-focus">
            <Image src="/logo.png" alt="Know" width={24} height={24} className="rounded-md" />
            <span className="text-[15px] font-semibold tracking-[-0.03em] text-foreground">
              Know
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/#pricing"
              className="rounded-lg border border-border/70 px-2.5 py-1.5 text-[12px] font-semibold text-foreground/90 transition-colors hover:bg-accent sm:px-3 sm:text-[13px]"
            >
              Plans
            </Link>
            <ThemeToggle />
            <Link
              href="/sign-in"
              className="px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="btn-primary-glass rounded-lg px-4 py-2 text-[13px] font-medium"
            >
              Get Started
            </Link>
          </div>
        </div>
      </nav>

      <main className="bg-mesh flex flex-1 flex-col items-center p-6 pt-[10vh]">
        <div className="w-full max-w-[480px] space-y-10">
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
              <h1 className="font-display text-[30px] font-bold tracking-[-0.04em] text-foreground">
                Try Know
              </h1>
              <p className="text-pretty text-[15px] text-muted-foreground">
                Upload a paper for a detailed structured summary and grounded Explain / Derive
                selections — no account needed.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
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
              if (f) void handleFile(f);
            }}
            className={`cursor-pointer rounded-2xl border-2 border-dashed transition-colors ring-focus ${
              isDragActive
                ? "border-border-strong bg-accent"
                : "border-border hover:border-border-strong hover:bg-accent/50"
            }`}
          >
            <div className="flex flex-col items-center justify-center px-6 py-16">
              {isDragActive ? (
                <p className="text-[15px] font-medium text-foreground">Drop here</p>
              ) : (
                <div className="space-y-3 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-accent">
                    <svg
                      className="h-5 w-5 text-muted-foreground"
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
                      One paper up to 20 pages in guest trial mode
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {error && <p className="text-center text-[13px] text-destructive">{error}</p>}
        </div>
      </main>
    </div>
  );
}
