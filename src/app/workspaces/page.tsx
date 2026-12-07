"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Layers, Lock, Plus, Trash2 } from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import { hasFeature } from "@/lib/billing/tiers";

interface WorkspaceSummary {
  id: string;
  name: string;
  description?: string;
  paperIds: string[];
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
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlocked = me ? hasFeature(me.user.tier, "multi_qa") : false;

  useEffect(() => {
    if (!firebaseUser) return;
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
    await apiFetch(`/api/v1/workspaces/${id}`, { method: "DELETE" });
    setWorkspaces((prev) => prev.filter((w) => w.id !== id));
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <Navbar />
        <main className="flex flex-1 items-center justify-center font-mono text-xs text-muted-foreground">
          Loading workspaces…
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
              <Layers className="h-5 w-5 text-blueprint dark:text-amber" />
              Multi-Paper Workspaces
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Group related manuscripts together to synthesize methods, compare assumptions, and
              cite across your literature review.
            </p>
          </div>
          {!unlocked && (
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-sm bg-amber px-4 py-2 text-xs font-semibold text-amber-foreground transition-colors hover:bg-amber-hover"
            >
              <Lock className="h-3.5 w-3.5" />
              Unlock with Researcher
            </Link>
          )}
        </div>

        {error && (
          <div className="border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {unlocked && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-4 border border-border bg-surface p-6"
          >
            <h2 className="text-sm font-bold tracking-tight">Create a Workspace</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workspace name (e.g., Diffusion Sampling Bounds)"
                className="rounded-sm border border-input bg-background px-3 py-2 text-sm outline-none focus:border-amber"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional research question or focus…"
                className="rounded-sm border border-input bg-background px-3 py-2 text-sm outline-none focus:border-amber"
              />
            </div>

            {papers.length > 0 && (
              <div>
                <div className="mb-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                  Select manuscripts ({selectedPaperIds.length} selected):
                </div>
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {papers.map((p) => {
                    const active = selectedPaperIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePaper(p.id)}
                        className={`rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-blueprint bg-blueprint text-blueprint-foreground"
                            : "border-border bg-background text-foreground hover:bg-accent"
                        }`}
                      >
                        {p.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-amber px-4 py-2 text-xs font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? "Creating…" : "Create Workspace"}
            </button>
          </form>
        )}

        {workspaces.length > 0 && (
          <div className="grid divide-y divide-border border border-border bg-surface sm:grid-cols-2 sm:divide-y-0">
            {workspaces.map((ws) => (
              <div
                key={ws.id}
                className="flex items-start justify-between gap-3 border-b border-r border-border p-5 transition-colors hover:bg-card"
              >
                <Link href={`/workspaces/${ws.id}`} className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold tracking-tight">{ws.name}</h3>
                  {ws.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {ws.description}
                    </p>
                  )}
                  <p className="mt-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {ws.paperIds.length} {ws.paperIds.length === 1 ? "manuscript" : "manuscripts"}
                  </p>
                </Link>
                <button
                  type="button"
                  onClick={() => void handleDelete(ws.id)}
                  aria-label={`Delete ${ws.name}`}
                  className="rounded-sm p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
