"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";

export default function SignInPage() {
  const router = useRouter();
  const { signInWithGoogle, signInWithEmail, startGuestTrial } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInWithEmail(email.trim(), password);
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setBusy(true);
    setError(null);
    try {
      await startGuestTrial();
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start guest trial.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="grid w-full max-w-3xl overflow-hidden border border-border bg-surface md:grid-cols-[0.9fr_1.1fr]">
          <div className="drafting-ruler hidden flex-col justify-between bg-blueprint p-8 pl-10 text-blueprint-foreground md:flex">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-widest text-blueprint-muted">
                STUDY ARCHIVE
              </div>
              <h2 className="mt-3 text-2xl font-bold leading-tight tracking-tight">
                Pick up every proof where you left off.
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-blueprint-muted">
                Your parsed LaTeX papers, highlights, equation derivations, and multi-paper
                workspaces stay synced across desktop sessions.
              </p>
            </div>
            <div className="border-t border-blueprint-rule pt-4 font-mono text-[11px] text-blueprint-muted">
              MARKDOWN · SPLIT · PDF · BIBTEX
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <h1 className="text-xl font-bold tracking-tight">Sign in to Know</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Access your papers, notes, and grounded AI threads.
            </p>

            {error && (
              <div className="mt-4 border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogle()}
              className="mt-5 w-full rounded-sm border border-border bg-background py-2.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
            >
              Continue with Google
            </button>

            <div className="my-4 flex items-center gap-3 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              <div className="h-px flex-1 bg-border" />
              <span>or</span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={(e) => void handleEmail(e)} className="space-y-3">
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-sm border border-input bg-background px-3 py-2 text-sm outline-none focus:border-amber"
              />
              <input
                type="password"
                required
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-sm border border-input bg-background px-3 py-2 text-sm outline-none focus:border-amber"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-sm bg-amber py-2.5 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
              >
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </form>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGuest()}
              className="mt-3 w-full rounded-sm border border-dashed border-border py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              Try 1 PDF without an account
            </button>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              New to Know?{" "}
              <Link href="/sign-up" className="font-semibold text-foreground underline">
                Create an account
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
