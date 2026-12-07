"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { useAuth } from "@/components/providers/AuthProvider";
import { DISCORD_URL } from "@/lib/constants";

export function Navbar() {
  const pathname = usePathname();
  const { firebaseUser } = useAuth();

  const navLinkClass = (href: string) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return `rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
      active
        ? "bg-accent text-foreground"
        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
    }`;
  };

  return (
    <header className="sticky top-0 z-40 h-[52px] border-b border-border/50 bg-background">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <div className="flex items-center gap-6">
          <Link
            href={firebaseUser ? "/dashboard" : "/"}
            className="flex items-center gap-2.5 rounded-md ring-focus"
          >
            <Image
              src="/logo.png"
              alt=""
              width={20}
              height={20}
              priority
              className="rounded-[var(--radius-sm)]"
            />
            <span className="text-[14px] font-semibold tracking-[-0.025em] text-foreground">
              Know
            </span>
          </Link>

          {firebaseUser ? (
            <nav aria-label="Workspace" className="hidden items-center gap-1 sm:flex">
              <Link href="/dashboard" className={navLinkClass("/dashboard")}>
                Dashboard
              </Link>
              <Link href="/library" className={navLinkClass("/library")}>
                Library
              </Link>
              <Link href="/workspaces" className={navLinkClass("/workspaces")}>
                Workspaces
              </Link>
              <Link href="/settings" className={navLinkClass("/settings")}>
                Settings
              </Link>
            </nav>
          ) : (
            <nav
              aria-label="Primary"
              className="hidden items-center gap-7 text-[13px] text-muted-foreground sm:flex"
            >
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

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {firebaseUser ? (
            <UserMenu />
          ) : (
            <>
              <Link
                href="/sign-in"
                className="hidden text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                className="inline-flex items-center rounded-md bg-foreground px-4 py-1.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
