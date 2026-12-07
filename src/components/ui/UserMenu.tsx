"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Home, Layers, LogOut, Settings, Sparkles } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";

export function UserMenu() {
  const router = useRouter();
  const { firebaseUser, me, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!firebaseUser) return null;

  const isGuest = Boolean(me?.user.isAnonymous);
  const displayName = firebaseUser.displayName?.trim() || "";
  const email = me?.user.email || firebaseUser.email || (isGuest ? "Guest trial" : "");
  const initial = (displayName[0] || email[0] || "K").toUpperCase();

  return (
    <>
      <div ref={containerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="Account menu"
          className="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-border/70 bg-secondary text-[12px] font-semibold text-foreground transition-colors hover:border-border-strong hover:bg-accent ring-focus"
        >
          {firebaseUser.photoURL ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={firebaseUser.photoURL}
              alt={displayName || "Account"}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span>{initial}</span>
          )}
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-border/70 bg-popover p-1.5 text-popover-foreground shadow-[var(--shadow-lg)]"
          >
            <div className="border-b border-border/60 px-2.5 py-2">
              {displayName && (
                <p className="truncate text-[12.5px] font-semibold text-foreground">{displayName}</p>
              )}
              <p className="truncate text-[11.5px] text-muted-foreground">{email}</p>
              {me && (
                <span className="mt-1.5 inline-block rounded-full border border-border/70 bg-secondary/70 px-2 py-0.5 text-[10px] font-medium capitalize text-secondary-foreground">
                  {isGuest ? "Guest Trial" : `${me.limits.name} plan`}
                </span>
              )}
            </div>

            <div className="py-1">
              {isGuest && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    setShowClaimModal(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-foreground transition-colors hover:bg-accent"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  Save trial account
                </button>
              )}
              <Link
                href="/dashboard"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-foreground/90 transition-colors hover:bg-accent hover:text-foreground"
              >
                <Home className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                Dashboard
              </Link>
              <Link
                href="/library"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-foreground/90 transition-colors hover:bg-accent hover:text-foreground"
              >
                <BookOpen className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                Library
              </Link>
              <Link
                href="/workspaces"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-foreground/90 transition-colors hover:bg-accent hover:text-foreground"
              >
                <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                Workspaces
              </Link>
              <Link
                href="/settings"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-foreground/90 transition-colors hover:bg-accent hover:text-foreground"
              >
                <Settings className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                Settings
              </Link>
            </div>

            <div className="border-t border-border/60 pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={async () => {
                  setOpen(false);
                  await signOut();
                  router.push("/");
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden />
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>

      <UpgradeAccountModal open={showClaimModal} onClose={() => setShowClaimModal(false)} />
    </>
  );
}
