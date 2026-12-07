import Link from "next/link";
import { ArrowLeft, BookOpen } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="h-14 border-b border-blueprint-rule bg-blueprint text-blueprint-foreground">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="text-lg font-bold tracking-tight text-blueprint-foreground">
            Know
          </Link>
          <Link
            href="/library"
            className="text-sm font-medium text-blueprint-muted transition-colors hover:text-blueprint-foreground"
          >
            Open Library
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-lg border border-border bg-surface p-8 sm:p-10">
          <div className="font-mono text-xs font-medium tracking-wider text-muted-foreground tabular-nums">
            REF 404 · UNRESOLVED ANCHOR
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            This citation does not resolve to a page.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            The paper, workspace, or route you requested either moved, expired after a 24-hour
            guest trial, or never existed in this archive.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-sm bg-blueprint px-4 py-2.5 text-sm font-medium text-blueprint-foreground transition-colors hover:bg-blueprint-deep"
            >
              <ArrowLeft className="h-4 w-4" />
              Return to Know
            </Link>
            <Link
              href="/library"
              className="inline-flex items-center gap-2 rounded-sm border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              <BookOpen className="h-4 w-4" />
              Go to Paper Library
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
