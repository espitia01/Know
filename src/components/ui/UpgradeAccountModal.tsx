"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { GoogleLogo } from "@/components/ui/GoogleLogo";

interface UpgradeAccountModalProps {
  open: boolean;
  onClose: () => void;
}

export function UpgradeAccountModal({ open, onClose }: UpgradeAccountModalProps) {
  const { upgradeGuestWithGoogle, upgradeGuestWithEmail } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    try {
      await upgradeGuestWithGoogle();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link Google account.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await upgradeGuestWithEmail(email.trim(), password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-account-title"
        className="relative w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-[var(--shadow-lg)]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 id="upgrade-account-title" className="text-lg font-semibold tracking-tight">
          Save your trial paper permanently
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          Create a free account to keep your uploaded paper, highlights, and AI threads beyond 24
          hours and unlock up to 3 papers (60 pages each).
        </p>

        {error && (
          <div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGoogle()}
          className="mt-5 inline-flex w-full items-center justify-center gap-2.5 rounded-md border border-border bg-background px-4 py-2.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
        >
          <GoogleLogo className="h-4 w-4 shrink-0" />
          <span>Continue with Google</span>
        </button>

        <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
          <div className="h-px flex-1 bg-border" />
          <span>or with email</span>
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
            className="w-full rounded-md bg-foreground px-4 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving account…" : "Create free account & keep paper"}
          </button>
        </form>
      </div>
    </div>
  );
}
