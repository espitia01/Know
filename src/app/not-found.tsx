import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, BookOpen } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 h-14 border-b border-border/50 bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <Image src="/logo.png" alt="" width={22} height={22} className="rounded-[5px]" />
            <span className="text-sm font-semibold tracking-tight text-foreground">Know</span>
          </Link>
          <Link
            href="/library"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Open Library
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-md rounded-xl border border-border/70 bg-surface p-8 text-center shadow-[var(--shadow-sm)]">
          <p className="font-mono text-xs text-muted-foreground tabular-nums">404</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            This page couldn&apos;t be found.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            The paper, workspace, or link you followed may have moved or expired after a 24-hour
            guest trial.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Know
            </Link>
            <Link
              href="/library"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/60"
            >
              <BookOpen className="h-4 w-4" />
              Open Library
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
