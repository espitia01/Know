"use client";

import Image from "next/image";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";

export default function SignUpPage() {
  const router = useRouter();
  const {
    me,
    signInWithGoogle,
    signUpWithEmail,
    upgradeGuestWithGoogle,
    upgradeGuestWithEmail,
  } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isUpgradingGuest = Boolean(me?.user.isAnonymous);

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    try {
      if (isUpgradingGuest) await upgradeGuestWithGoogle();
      else await signInWithGoogle();
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-up failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isUpgradingGuest) await upgradeGuestWithEmail(email.trim(), password);
      else await signUpWithEmail(email.trim(), password);
      router.push("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="flex flex-1 items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-sm rounded-xl border border-border/70 bg-surface p-7 shadow-[var(--shadow-sm)]">
          <div className="mb-4 flex items-center gap-2.5">
            <Image src="/logo.png" alt="Know" width={28} height={28} className="rounded-md" />
            <h1 className="text-xl font-semibold tracking-tight">
              {isUpgradingGuest ? "Keep your trial paper" : "Create your account"}
            </h1>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {isUpgradingGuest
              ? "Sign up to save your guest trial paper permanently and unlock 3 free papers."
              : "Start free with up to 3 papers, clean LaTeX Markdown, and grounded Q&A."}
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle()}
            className="mt-5 w-full rounded-md border border-border bg-background py-2.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
          >
            Continue with Google
          </button>

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            <span>or</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={(e) => void handleEmail(e)} className="space-y-3">
            <input
              type="email"
              required
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-border-strong"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min. 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-border-strong"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-foreground py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Creating account…" : "Create free account"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
