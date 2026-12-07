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
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <main className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading workspaces…
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Layers className="h-5 w-5" /> Multi-Paper Workspaces
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Group related papers together to synthesize methods, compare assumptions, and cite
              across your entire literature review.
            </p>
          </div>
          {!unlocked && (
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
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

        {unlocked && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-4 rounded-2xl border border-border bg-surface p-5"
          >
            <h2 className="text-sm font-semibold">Create a Workspace</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workspace name (e.g., Diffusion Sampling Bounds)"
                className="rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional research question or focus…"
                className="rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            {papers.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-medium text-muted-foreground">
                  Select papers to include ({selectedPaperIds.length} selected):
                </div>
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {papers.map((p) => {
                    const active = selectedPaperIds.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePaper(p.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {creating ? "Creating…" : "Create Workspace"}
            </button>
          </form>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {workspaces.map((ws) => (
            <div
              key={ws.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <Link href={`/workspaces/${ws.id}`} className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-semibold">{ws.name}</h3>
                {ws.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {ws.description}
                  </p>
                )}
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {ws.paperIds.length} {ws.paperIds.length === 1 ? "paper" : "papers"}
                </p>
              </Link>
              <button
                type="button"
                onClick={() => void handleDelete(ws.id)}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
