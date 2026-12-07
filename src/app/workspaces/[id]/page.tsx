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
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-8 lg:grid-cols-[280px_1fr] sm:px-6">
        {/* Left: Workspace Papers */}
        <aside className="space-y-4">
          <Link
            href="/workspaces"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Workspaces
          </Link>

          <div className="border border-border bg-surface p-4">
            <h1 className="text-base font-bold tracking-tight">{data?.workspace.name || "Workspace"}</h1>
            {data?.workspace.description && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {data.workspace.description}
              </p>
            )}

            <div className="mt-4 space-y-2 border-t border-border pt-4">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted-foreground tabular-nums">
                Manuscripts ({data?.papers.length ?? 0})
              </div>
              {data?.papers.map((p) => (
                <Link
                  key={p.id}
                  href={`/paper/${p.id}`}
                  className="flex items-start gap-2 border border-border bg-background p-2.5 text-xs transition-colors hover:bg-accent"
                >
                  <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="line-clamp-2 font-medium">{p.title}</span>
                </Link>
              ))}
            </div>
          </div>
        </aside>

        {/* Right: Cross-Paper Synthesis Q&A */}
        <section className="flex flex-col border border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-bold tracking-tight">
              <GitCompareArrows className="h-4 w-4 text-blueprint dark:text-amber" />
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
              <div className="border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </div>
            )}

            {turns.length === 0 ? (
              <div className="border border-dashed border-border bg-card/60 p-8 text-center text-xs leading-relaxed text-muted-foreground">
                Ask a cross-paper question—for example, &ldquo;Compare the main theoretical
                assumptions and convergence rates across these papers.&rdquo;
              </div>
            ) : (
              turns.map((turn, idx) => (
                <div key={idx} className="space-y-3">
                  <div className="ml-12 border border-blueprint-rule bg-blueprint px-4 py-2.5 text-xs font-medium text-blueprint-foreground">
                    {turn.q}
                  </div>
                  <div className="space-y-4 border border-border bg-card p-5">
                    {turn.answer.title && (
                      <h3 className="text-sm font-bold tracking-tight">{turn.answer.title}</h3>
                    )}
                    <RichContent blocks={turn.answer.blocks} streaming={turn.streaming} />

                    {turn.answer.agreements && turn.answer.agreements.length > 0 && (
                      <div className="border border-success/40 bg-success/10 p-3.5 text-xs">
                        <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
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
                        <div className="border border-amber-border bg-amber-wash/70 p-3.5 text-xs">
                          <div className="mb-1.5 font-semibold">Tensions &amp; Differences</div>
                          <ul className="list-disc space-y-1 pl-4">
                            {turn.answer.tensionsOrDifferences.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {turn.answer.citations && turn.answer.citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          Cited Papers:
                        </span>
                        {turn.answer.citations.map((c, i) => (
                          <Link
                            key={i}
                            href={`/paper/${c.paperId}`}
                            className="border border-amber-border bg-amber-wash px-2 py-0.5 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-amber hover:text-amber-foreground"
                          >
                            {c.paperTitle.slice(0, 28)} · {c.label}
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
            className="flex gap-2 border-t border-border bg-card p-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Synthesize or compare across all manuscripts in this workspace…"
              className="flex-1 rounded-sm border border-input bg-background px-3 py-2 text-xs outline-none focus:border-amber"
            />
            <button
              type="submit"
              disabled={streaming || !question.trim()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-amber px-4 py-2 text-xs font-semibold text-amber-foreground transition-colors hover:bg-amber-hover disabled:opacity-50"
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
