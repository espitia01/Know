"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, Layers, LogOut, Moon, Settings, Sparkles, Sun } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import { UpgradeAccountModal } from "@/components/ui/UpgradeAccountModal";
import { DISCORD_URL } from "@/lib/constants";

export function Navbar() {
  const pathname = usePathname();
  const { firebaseUser, me, signOut } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [showClaimModal, setShowClaimModal] = useState(false);

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  const navLinkClass = (href: string) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-secondary text-foreground"
        : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"
    }`;
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-14 border-b border-border/50 bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-7">
            <Link
              href={firebaseUser ? "/library" : "/"}
              className="flex items-center gap-2.5 rounded-md"
            >
              <Image
                src="/logo.png"
                alt=""
                width={22}
                height={22}
                priority
                className="rounded-[5px]"
              />
              <span className="text-sm font-semibold tracking-tight text-foreground">Know</span>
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
                  Settings
                </Link>
              </nav>
            ) : (
              <nav aria-label="Primary" className="hidden items-center gap-7 text-sm text-muted-foreground sm:flex">
                <Link href="/#features" className="transition-colors hover:text-foreground">
                  Product
                </Link>
                <Link href="/#pricing" className="transition-colors hover:text-foreground">
                  Pricing
                </Link>
                <a
                  href={DISCORD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-foreground"
                >
                  Community
                </a>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {me?.user.isAnonymous && (
              <button
                type="button"
                onClick={() => setShowClaimModal(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Save Trial Paper
              </button>
            )}

            {me && !me.user.isAnonymous && (
              <Link
                href="/settings"
                className="hidden rounded-full border border-border/80 bg-secondary/70 px-2.5 py-0.5 text-xs font-medium capitalize text-secondary-foreground transition-colors hover:bg-accent sm:inline-block"
              >
                {me.user.tier}
              </Link>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground"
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
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-surface px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 sm:gap-3">
                <Link
                  href="/sign-in"
                  className="hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline"
                >
                  Sign in
                </Link>
                <Link
                  href="/sign-up"
                  className="inline-flex items-center rounded-md bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 sm:text-sm"
                >
                  Get started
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
