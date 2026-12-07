"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, MessageSquare, X } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch } from "@/lib/client/api";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
}

export function FeedbackModal({ open, onClose }: FeedbackModalProps) {
  const { firebaseUser } = useAuth();
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setSent(false);
    setError("");
    const timer = setTimeout(() => textareaRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isAuthed = Boolean(firebaseUser);

  const handleSubmit = async () => {
    if (!message.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      await apiFetch("/api/v1/feedback", {
        method: "POST",
        body: JSON.stringify({
          message: message.trim(),
          page: typeof window !== "undefined" ? window.location.pathname : undefined,
        }),
      });
      setMessage("");
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send feedback.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send feedback"
    >
      <div className="absolute inset-0 bg-foreground/25 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border/70 bg-popover text-popover-foreground shadow-[var(--shadow-xl)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close feedback modal"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground ring-focus"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>

        {!sent ? (
          <>
            <div className="px-6 pb-4 pt-7">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-muted/40">
                <MessageSquare className="h-4 w-4 text-muted-foreground" aria-hidden />
              </div>
              <h2 className="font-display text-[17px] font-bold text-foreground">
                Send us feedback
              </h2>
              <p className="mt-1 text-pretty text-[13px] text-muted-foreground">
                {isAuthed
                  ? "We'd love to hear your thoughts, ideas, or anything you think we can improve."
                  : "Please sign in to send feedback."}
              </p>
            </div>

            {isAuthed ? (
              <>
                <div className="px-6 pb-3">
                  <textarea
                    ref={textareaRef}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="What's on your mind?"
                    className="h-32 w-full resize-none rounded-xl border border-border bg-background/60 px-4 py-3 text-[13px] text-foreground placeholder:text-muted-foreground/70 focus:border-border-strong focus:outline-none"
                  />
                </div>

                {error && <p className="px-6 pb-2 text-[12px] text-destructive">{error}</p>}

                <div className="flex gap-3 px-6 pb-6">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 rounded-xl border border-border bg-background py-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-accent"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={!message.trim() || sending}
                    className="btn-primary-glass flex-1 rounded-xl py-2.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sending ? "Sending…" : "Send Feedback"}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex gap-3 px-6 pb-6">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl border border-border bg-background py-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-accent"
                >
                  Close
                </button>
                <Link
                  href="/sign-in"
                  className="btn-primary-glass flex-1 rounded-xl py-2.5 text-center text-[13px] font-semibold"
                >
                  Sign In
                </Link>
              </div>
            )}
          </>
        ) : (
          <div className="px-6 py-12 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-success/15">
              <Check className="h-5 w-5 text-success" aria-hidden />
            </div>
            <h2 className="font-display text-[17px] font-bold text-foreground">Thank you!</h2>
            <p className="mt-1.5 text-pretty text-[13px] text-muted-foreground">
              Your feedback has been received. We read every message.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-primary-glass mt-8 rounded-xl px-6 py-2.5 text-[13px] font-semibold"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
