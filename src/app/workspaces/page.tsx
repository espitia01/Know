"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Layers, Lock, Plus, Search, Trash2 } from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import { hasFeature } from "@/lib/billing/tiers";

interface WorkspaceSummary {
  id: string;
  name: string;
  description?: string;
  paperIds: string[];
  updatedAt?: number;
}

interface PaperOption {
  id: string;
  title: string;
  status: string;
}

export default function WorkspacesPage() {
  const router = useRouter();
  const { firebaseUser, me, loading } = useAuth();
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [papers, setPapers] = useState<PaperOption[]>([]);
  const [fetching, setFetching] = useState(true);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const unlocked = me ? hasFeature(me.user.tier, "multi_qa") : false;

  useEffect(() => {
    if (!firebaseUser) {
      setFetching(false);
      return;
    }
    setFetching(true);
    void (async () => {
      try {
        const [wsRes, papRes] = await Promise.all([
          apiFetch<{ workspaces: WorkspaceSummary[] }>("/api/v1/workspaces"),
          apiFetch<{ papers: PaperOption[] }>("/api/v1/papers"),
        ]);
        setWorkspaces(wsRes.workspaces);
        setPapers(papRes.papers.filter((p) => p.status === "ready"));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load workspaces.");
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser]);

  const togglePaper = (id: string) => {
    setSelectedPaperIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<WorkspaceSummary>("/api/v1/workspaces", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          paperIds: selectedPaperIds,
        }),
      });
      setWorkspaces((prev) => [created, ...prev]);
      setName("");
      setDescription("");
      setSelectedPaperIds([]);
      router.push(`/workspaces/${created.id}`);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Could not create workspace.");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await apiFetch(`/api/v1/workspaces/${id}`, { method: "DELETE" });
      setWorkspaces((prev) => prev.filter((w) => w.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Could not delete workspace.");
    } finally {
      setDeletingId(null);
    }
  };

  const filteredWorkspaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return workspaces;
    return workspaces.filter(
      (ws) =>
        ws.name.toLowerCase().includes(q) || (ws.description || "").toLowerCase().includes(q)
    );
  }, [workspaces, search]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading workspaces…
        </main>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <Layers className="h-8 w-8 text-muted-foreground" />
          <h1 className="text-xl font-semibold tracking-tight">Sign in to use Workspaces</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Synthesize findings, compare assumptions, and cite across multiple research papers in
            one studio.
          </p>
          <Link
            href="/sign-in"
            className="rounded-md bg-foreground px-5 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90"
          >
            Sign in
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-5 py-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">
              <Layers className="h-5 w-5 text-foreground/80" />
              Workspaces
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Group related papers to synthesize methods, compare assumptions, and cite across your
              literature review.
            </p>
          </div>
          {!unlocked && (
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90"
            >
              <Lock className="h-3.5 w-3.5" />
              Unlock with Researcher
            </Link>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {unlocked ? (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-4 rounded-xl border border-border/70 bg-surface p-6 shadow-[var(--shadow-xs)]"
          >
            <h2 className="text-sm font-semibold tracking-tight">Create a Workspace</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workspace name (e.g., Diffusion Sampling Bounds)"
                className="rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-border-strong"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional research question or focus…"
                className="rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-border-strong"
              />
            </div>

            {papers.length > 0 ? (
              <div>
                <div className="mb-2 text-xs text-muted-foreground tabular-nums">
                  Select papers ({selectedPaperIds.length} selected — you can also add or remove
                  papers later):
                </div>
                <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
                  {papers.map((p) => {
                    const active = selectedPaperIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePaper(p.id)}
                        className={`inline-flex max-w-xs items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-background text-foreground hover:bg-accent"
                        }`}
                      >
                        <FileText className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                        <span className="truncate">{p.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              !fetching && (
                <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
                  No processed papers in your library yet.{" "}
                  <Link href="/dashboard" className="font-medium text-foreground underline">
                    Upload PDFs
                  </Link>{" "}
                  first, or create an empty workspace and add papers later.
                </div>
              )
            )}

            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? "Creating…" : "Create Workspace"}
            </button>
          </form>
        ) : (
          <div className="rounded-xl border border-border/70 bg-surface p-6 text-sm text-muted-foreground shadow-[var(--shadow-xs)]">
            <p className="font-semibold text-foreground">
              Multi-Paper Synthesis Workspaces require the Researcher plan
            </p>
            <p className="mt-1.5 text-xs leading-relaxed">
              Group up to 15 papers in a workspace, run cross-paper vector retrieval, surface
              agreements and methodological tensions, and export literature synthesis notes.
            </p>
            <Link
              href="/settings"
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90"
            >
              View Researcher plan
            </Link>
          </div>
        )}

        {workspaces.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold tracking-tight tabular-nums">
                Your Workspaces ({workspaces.length})
              </h2>
              {workspaces.length > 2 && (
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter workspaces…"
                    className="w-full rounded-md border border-input bg-background py-1.5 pl-8 pr-3 text-xs outline-none focus:border-border-strong"
                  />
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {filteredWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-surface p-5 shadow-[var(--shadow-xs)] transition-colors hover:border-border-strong"
                >
                  <Link href={`/workspaces/${ws.id}`} className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-semibold tracking-tight">{ws.name}</h3>
                    {ws.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {ws.description}
                      </p>
                    )}
                    <p className="mt-2.5 text-xs text-muted-foreground tabular-nums">
                      {ws.paperIds.length} {ws.paperIds.length === 1 ? "paper" : "papers"}
                    </p>
                  </Link>

                  {confirmDeleteId === ws.id ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === ws.id}
                        onClick={() => void handleDelete(ws.id)}
                        className="rounded-md bg-destructive px-2 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                      >
                        {deletingId === ws.id ? "…" : "Delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(ws.id)}
                      aria-label={`Delete ${ws.name}`}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          unlocked &&
          !fetching && (
            <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-10 text-center">
              <Layers className="mx-auto mb-2.5 h-6 w-6 text-muted-foreground/70" aria-hidden />
              <p className="text-sm font-medium text-foreground">No workspaces yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                Create your first workspace above to compare findings, notation, and experimental
                results across multiple papers.
              </p>
            </div>
          )
        )}
      </main>
    </div>
  );
}
