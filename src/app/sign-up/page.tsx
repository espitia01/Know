"use client";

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
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="grid w-full max-w-3xl overflow-hidden border border-border bg-surface md:grid-cols-[0.9fr_1.1fr]">
          <div className="drafting-ruler hidden flex-col justify-between bg-blueprint p-8 pl-10 text-blueprint-foreground md:flex">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-widest text-blueprint-muted">
                FREE TIER
              </div>
              <h2 className="mt-3 text-2xl font-bold leading-tight tracking-tight">
                {isUpgradingGuest
                  ? "Preserve your trial paper permanently."
                  : "Start reading dense papers with full context."}
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-blueprint-muted">
                Free accounts include up to 3 manuscripts (60 pages each), clean LaTeX Markdown
                reading, and automatic equation cross-referencing.
              </p>
            </div>
            <div className="border-t border-blueprint-rule pt-4 font-mono text-[11px] text-blueprint-muted tabular-nums">
              3 PAPERS · 60 PP / PAPER · $0 FOREVER
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <h1 className="text-xl font-bold tracking-tight">
              {isUpgradingGuest ? "Keep your trial paper" : "Create your Know account"}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {isUpgradingGuest
                ? "Sign up to save your guest trial paper permanently and unlock 3 free papers."
                : "Start free with clean LaTeX Markdown and grounded Q&A."}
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
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-sm border border-input bg-background px-3 py-2 text-sm outline-none focus:border-amber"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min. 6 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-sm border border-input bg-background px-3 py-2 text-sm outline-none focus:border-amber"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-sm bg-amber py-2.5 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
              >
                {busy ? "Creating account…" : "Create free account"}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link href="/sign-in" className="font-semibold text-foreground underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
