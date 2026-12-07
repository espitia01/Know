"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileText, GitCompareArrows, Send } from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import type { Capability } from "@/lib/billing/tiers";
import type { MultiPaperAnswer } from "@/lib/server/ai/schemas";
import { CapabilitySelector } from "@/components/analysis/CapabilitySelector";
import { RichContent } from "@/components/analysis/RichContent";

interface WorkspaceDetail {
  workspace: {
    id: string;
    name: string;
    description?: string;
    paperIds: string[];
  };
  papers: Array<{ id: string; title: string; pageCount: number; status: string }>;
}

export default function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: workspaceId } = use(params);
  const { firebaseUser, me, refreshMe } = useAuth();
  const [data, setData] = useState<WorkspaceDetail | null>(null);
  const [capability, setCapability] = useState<Capability>("balanced");
  const [question, setQuestion] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [turns, setTurns] = useState<
    Array<{ q: string; answer: Partial<MultiPaperAnswer>; streaming?: boolean }>
  >([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    void apiFetch<WorkspaceDetail>(`/api/v1/workspaces/${workspaceId}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load workspace."));
  }, [firebaseUser, workspaceId]);

  const askWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || streaming) return;
    setQuestion("");
    setError(null);
    setStreaming(true);
    const idx = turns.length;
    setTurns((prev) => [...prev, { q, answer: {}, streaming: true }]);

    try {
      await apiStream<Partial<MultiPaperAnswer>, MultiPaperAnswer>(
        `/api/v1/workspaces/${workspaceId}/stream/qa`,
        { question: q, capability },
        {
          onPartial: (p) =>
            setTurns((prev) =>
              prev.map((t, i) => (i === idx ? { ...t, answer: p, streaming: true } : t))
            ),
          onFinal: (f) =>
            setTurns((prev) =>
              prev.map((t, i) => (i === idx ? { ...t, answer: f.output, streaming: false } : t))
            ),
          onError: (err) => setError(err.message),
        }
      );
      await refreshMe();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Cross-paper synthesis failed.");
      setTurns((prev) =>
        prev.map((t, i) => (i === idx ? { ...t, streaming: false } : t))
      );
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[280px_1fr] sm:px-6">
        {/* Left: Workspace Papers */}
        <aside className="space-y-4">
          <Link
            href="/workspaces"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Workspaces
          </Link>

          <div className="rounded-xl border border-border bg-surface p-4">
            <h1 className="text-base font-semibold">{data?.workspace.name || "Workspace"}</h1>
            {data?.workspace.description && (
              <p className="mt-1 text-xs text-muted-foreground">{data.workspace.description}</p>
            )}

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Included Papers ({data?.papers.length ?? 0})
              </div>
              {data?.papers.map((p) => (
                <Link
                  key={p.id}
                  href={`/paper/${p.id}`}
                  className="flex items-start gap-2 rounded-lg border border-border/70 bg-background p-2.5 text-xs transition-colors hover:bg-accent"
                >
                  <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="line-clamp-2 font-medium">{p.title}</span>
                </Link>
              ))}
            </div>
          </div>
        </aside>

        {/* Right: Cross-Paper Synthesis Q&A */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <GitCompareArrows className="h-4 w-4" />
              Cross-Paper Synthesis
            </div>
            <CapabilitySelector
              tier={me?.user.tier ?? "researcher"}
              value={capability}
              onChange={setCapability}
            />
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {error && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </div>
            )}

            {turns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Ask a cross-paper question—for example, &ldquo;Compare the main theoretical
                assumptions and convergence rates across these papers.&rdquo;
              </div>
            ) : (
              turns.map((turn, idx) => (
                <div key={idx} className="space-y-3">
                  <div className="ml-12 rounded-xl bg-primary px-4 py-2.5 text-xs text-primary-foreground">
                    {turn.q}
                  </div>
                  <div className="space-y-4 rounded-xl border border-border bg-card p-4">
                    {turn.answer.title && (
                      <h3 className="text-sm font-semibold">{turn.answer.title}</h3>
                    )}
                    <RichContent blocks={turn.answer.blocks} streaming={turn.streaming} />

                    {turn.answer.agreements && turn.answer.agreements.length > 0 && (
                      <div className="rounded-lg border border-success/30 bg-success/5 p-3 text-xs">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                          Where Papers Agree
                        </div>
                        <ul className="list-disc space-y-1 pl-4">
                          {turn.answer.agreements.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {turn.answer.tensionsOrDifferences &&
                      turn.answer.tensionsOrDifferences.length > 0 && (
                        <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
                          <div className="mb-1 font-semibold">Tensions & Differences</div>
                          <ul className="list-disc space-y-1 pl-4">
                            {turn.answer.tensionsOrDifferences.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {turn.answer.citations && turn.answer.citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Cited Papers:
                        </span>
                        {turn.answer.citations.map((c, i) => (
                          <Link
                            key={i}
                            href={`/paper/${c.paperId}`}
                            className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-[11px] font-medium hover:bg-accent"
                          >
                            {c.paperTitle.slice(0, 28)} • {c.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => void askWorkspace(e)}
            className="flex gap-2 border-t border-border p-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Synthesize or compare across all papers in this workspace…"
              className="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              type="submit"
              disabled={streaming || !question.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
