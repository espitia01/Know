"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { GoogleLogo, GoogleWorkspaceIcon } from "@/components/ui/GoogleLogo";
import { useAuth } from "@/components/providers/AuthProvider";

export default function SignInPage() {
  const router = useRouter();
  const { signInWithGoogle, signInWithEmail } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGoogle = async (includeWorkspaceDrive = false) => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle({ includeWorkspaceDrive });
      router.push(includeWorkspaceDrive ? "/dashboard?importWorkspace=1" : "/dashboard");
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
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-mesh relative flex min-h-screen flex-col items-center justify-center bg-background px-4 py-16 text-foreground">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="mb-8 flex flex-col items-center gap-4">
        <Link href="/" className="flex flex-col items-center gap-3 rounded-xl ring-focus">
          <Image src="/logo.png" alt="Know" width={48} height={48} priority className="rounded-xl" />
          <span className="text-[15px] font-semibold tracking-[-0.03em] text-foreground">Know</span>
        </Link>
        <div className="text-center">
          <h1 className="font-display text-[24px] font-bold tracking-[-0.03em] text-foreground">
            Welcome back
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">Sign in to continue learning</p>
        </div>
      </div>

      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-md)]">
        {error && (
          <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle(false)}
            className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-background px-4 py-2.5 text-[13.5px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
          >
            <GoogleLogo className="h-4 w-4 shrink-0" />
            <span>Continue with Google</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle(true)}
            className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl border border-border/80 bg-muted/35 px-4 py-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
          >
            <GoogleWorkspaceIcon className="h-4 w-4 shrink-0" />
            <span>Sign in &amp; Import from Google Workspace</span>
          </button>
        </div>

        <div className="my-4 flex items-center gap-3 text-[12px] text-muted-foreground">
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
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13.5px] text-foreground outline-none focus:border-border-strong"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-[13.5px] text-foreground outline-none focus:border-border-strong"
          />
          <button
            type="submit"
            disabled={busy}
            className="btn-primary-glass w-full rounded-xl py-2.5 text-[13.5px] font-medium disabled:opacity-50"
          >
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-[12.5px] text-muted-foreground">
          New to Know?{" "}
          <Link href="/sign-up" className="font-medium text-foreground hover:opacity-80">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
