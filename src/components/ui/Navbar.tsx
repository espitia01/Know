"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, Layers, LogOut, Moon, Settings, Sun } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";

interface NavbarProps {
  onTryPdf?: () => void;
  tryBusy?: boolean;
}

export function Navbar({ onTryPdf, tryBusy }: NavbarProps = {}) {
  const pathname = usePathname();
  const { firebaseUser, me, signOut } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [showClaimModal, setShowClaimModal] = useState(false);

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const navLinkClass = (href: string) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return `inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-blueprint-deep text-blueprint-foreground"
        : "text-blueprint-muted hover:bg-blueprint-deep/60 hover:text-blueprint-foreground"
    }`;
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 border-b border-blueprint-rule bg-blueprint text-blueprint-foreground">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-7">
            <Link
              href={firebaseUser ? "/library" : "/"}
              className="flex items-center gap-2.5 text-blueprint-foreground"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-blueprint-rule bg-blueprint-deep font-serif text-base font-bold leading-none text-amber">
                K
              </span>
              <span className="text-lg font-bold tracking-tight">Know</span>
            </Link>

            {firebaseUser ? (
              <nav aria-label="Workspace" className="hidden items-center gap-1 sm:flex">
                <Link href="/library" className={navLinkClass("/library")}>
                  <BookOpen className="h-3.5 w-3.5" />
                  Library
                </Link>
                <Link href="/workspaces" className={navLinkClass("/workspaces")}>
                  <Layers className="h-3.5 w-3.5" />
                  Workspaces
                </Link>
                <Link href="/settings" className={navLinkClass("/settings")}>
                  <Settings className="h-3.5 w-3.5" />
                  Settings &amp; Billing
                </Link>
              </nav>
            ) : (
              <nav aria-label="Primary" className="hidden items-center gap-5 sm:flex">
                <Link
                  href="/#method"
                  className="text-sm font-medium text-blueprint-muted transition-colors hover:text-blueprint-foreground"
                >
                  How it works
                </Link>
                <Link
                  href="/#pricing"
                  className="text-sm font-medium text-blueprint-muted transition-colors hover:text-blueprint-foreground"
                >
                  Pricing
                </Link>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {me?.user.isAnonymous && (
              <button
                type="button"
                onClick={() => setShowClaimModal(true)}
                className="inline-flex items-center gap-1.5 rounded-sm bg-amber px-3 py-1.5 text-xs font-semibold text-amber-foreground transition-colors hover:bg-amber-hover"
              >
                Save Trial Paper
              </button>
            )}

            {me && !me.user.isAnonymous && (
              <Link
                href="/settings"
                className="hidden rounded-sm border border-blueprint-rule bg-blueprint-deep px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-blueprint-muted transition-colors hover:text-blueprint-foreground sm:inline-block"
              >
                {me.user.tier}
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === "dark" ? "Switch to light drafting mode" : "Switch to night lab dark mode"}
              title={resolvedTheme === "dark" ? "Light drafting mode" : "Night lab dark mode"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-blueprint-rule bg-blueprint-deep/50 text-blueprint-muted transition-colors hover:bg-blueprint-deep hover:text-blueprint-foreground"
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
                className="inline-flex items-center gap-1.5 rounded-sm border border-blueprint-rule px-2.5 py-1.5 text-xs font-medium text-blueprint-muted transition-colors hover:bg-blueprint-deep hover:text-blueprint-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5">
                <Link
                  href="/sign-in"
                  className="rounded-sm px-3 py-1.5 text-sm font-medium text-blueprint-muted transition-colors hover:text-blueprint-foreground"
                >
                  Sign in
                </Link>
                {onTryPdf ? (
                  <button
                    type="button"
                    disabled={tryBusy}
                    onClick={onTryPdf}
                    className="rounded-sm bg-amber px-3.5 py-1.5 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
                  >
                    {tryBusy ? "Starting…" : "Try on your own PDF"}
                  </button>
                ) : (
                  <Link
                    href="/sign-up"
                    className="rounded-sm bg-amber px-3.5 py-1.5 text-sm font-semibold text-amber-foreground transition-colors hover:bg-amber-hover"
                  >
                    Start free
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <UpgradeAccountModal open={showClaimModal} onClose={() => setShowClaimModal(false)} />
    </>
  );
}
