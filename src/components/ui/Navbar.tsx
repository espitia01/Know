"use client";

import Link from "next/link";
import { useState } from "react";
import { BookOpen, Layers, LogOut, Moon, Settings, Sparkles, Sun } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";

export function Navbar() {
  const { firebaseUser, me, signOut } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [showClaimModal, setShowClaimModal] = useState(false);

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href={firebaseUser ? "/library" : "/"} className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-rounded.png"
                alt="Know"
                className="h-7 w-7 rounded-md border border-border/60"
              />
              <span className="text-base font-semibold tracking-tight">Know</span>
            </Link>

            {firebaseUser && (
              <nav className="hidden items-center gap-1 sm:flex">
                <Link
                  href="/library"
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <BookOpen className="h-4 w-4" />
                  Library
                </Link>
                <Link
                  href="/workspaces"
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <Layers className="h-4 w-4" />
                  Workspaces
                </Link>
                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <Settings className="h-4 w-4" />
                  Settings & Billing
                </Link>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2">
            {me?.user.isAnonymous && (
              <button
                type="button"
                onClick={() => setShowClaimModal(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Save Trial Paper
              </button>
            )}

            {me && !me.user.isAnonymous && (
              <Link
                href="/settings"
                className="hidden rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium capitalize text-secondary-foreground sm:inline-block"
              >
                {me.user.tier}
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {firebaseUser ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/sign-in"
                  className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Sign in
                </Link>
                <Link
                  href="/sign-up"
                  className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Start free
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <UpgradeAccountModal open={showClaimModal} onClose={() => setShowClaimModal(false)} />
    </>
  );
}
