"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  GitCompareArrows,
  History,
  Plus,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import type { Capability } from "@/lib/billing/tiers";
import type { MultiPaperAnswer } from "@/lib/server/ai/schemas";
import { CapabilitySelector } from "@/components/analysis/CapabilitySelector";
import { FormattedText, RichContent } from "@/components/analysis/RichContent";

interface WorkspacePaperItem {
  id: string;
  title: string;
  pageCount: number;
  status: string;
}

interface PersistedWorkspaceMessage {
  id: string;
  role: "user" | "assistant";
  text?: string;
  output?: MultiPaperAnswer;
  createdAt?: number;
}

interface PersistedWorkspaceThread {
  id: string;
  title?: string;
  updatedAt?: number;
  messages?: PersistedWorkspaceMessage[];
}

interface WorkspaceDetail {
  workspace: {
    id: string;
    name: string;
    description?: string;
    paperIds: string[];
  };
  papers: WorkspacePaperItem[];
  threads?: PersistedWorkspaceThread[];
}

interface SynthesisTurn {
  q: string;
  answer: Partial<MultiPaperAnswer>;
  streaming?: boolean;
}

const STARTER_QUESTIONS = [
  "Compare the core methodologies and mathematical formulations across these papers.",
  "Where do these papers agree, and where do their assumptions or empirical findings conflict?",
  "Build a comparative synthesis of datasets, baselines, and key quantitative metrics.",
];

function pairWorkspaceMessages(messages: PersistedWorkspaceMessage[]): SynthesisTurn[] {
  const turns: SynthesisTurn[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === "user") {
      const next = messages[i + 1];
      if (next && next.role === "assistant" && next.output) {
        turns.push({
          q: m.text || "",
          answer: next.output,
          streaming: false,
        });
        i += 1;
      }
    }
  }
  return turns;
}

export default function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: workspaceId } = use(params);
  const { firebaseUser, me, refreshMe } = useAuth();
  const [data, setData] = useState<WorkspaceDetail | null>(null);
  const [allLibraryPapers, setAllLibraryPapers] = useState<WorkspacePaperItem[]>([]);
  const [capability, setCapability] = useState<Capability>("balanced");
  const [question, setQuestion] = useState("");
  const [activeThreadId, setActiveThreadId] = useState<string | undefined>();
  const [streaming, setStreaming] = useState(false);
  const [turns, setTurns] = useState<SynthesisTurn[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Edit workspace metadata & manage papers
  const [editingMeta, setEditingMeta] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);
  const [managingPapers, setManagingPapers] = useState(false);
  const [savingPapers, setSavingPapers] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await apiFetch<WorkspaceDetail>(`/api/v1/workspaces/${workspaceId}`);
      setData(res);
      setError(null);
      if (res.threads && res.threads.length > 0 && !activeThreadId && turns.length === 0) {
        const latest = res.threads[0];
        setActiveThreadId(latest.id);
        setTurns(pairWorkspaceMessages(latest.messages ?? []));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workspace.");
    }
  }, [workspaceId, activeThreadId, turns.length]);

  useEffect(() => {
    if (!firebaseUser) return;
    void loadWorkspace();
  }, [firebaseUser, loadWorkspace]);

  const openPaperManager = async () => {
    setManagingPapers((v) => !v);
    if (allLibraryPapers.length === 0) {
      try {
        const res = await apiFetch<{ papers: WorkspacePaperItem[] }>("/api/v1/papers");
        setAllLibraryPapers(res.papers.filter((p) => p.status === "ready"));
      } catch {
        // ignore
      }
    }
  };

  const updateWorkspacePapers = async (nextPaperIds: string[]) => {
    setSavingPapers(true);
    setError(null);
    try {
      const updated = await apiFetch<{
        workspace: WorkspaceDetail["workspace"];
        papers: WorkspacePaperItem[];
      }>(`/api/v1/workspaces/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify({ paperIds: nextPaperIds }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              workspace: updated.workspace ?? { ...prev.workspace, paperIds: nextPaperIds },
              papers: updated.papers ?? prev.papers,
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Could not update papers.");
    } finally {
      setSavingPapers(false);
    }
  };

  const saveWorkspaceMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSavingMeta(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/workspaces/${workspaceId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: nameDraft.trim(),
          description: descDraft.trim(),
        }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              workspace: {
                ...prev.workspace,
                name: nameDraft.trim(),
                description: descDraft.trim(),
              },
            }
          : prev
      );
      setEditingMeta(false);
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Could not update workspace.");
    } finally {
      setSavingMeta(false);
    }
  };

  const submitQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || streaming) return;
    setQuestion("");
    setError(null);
    setStreaming(true);
    const idx = turns.length;
    setTurns((prev) => [...prev, { q, answer: {}, streaming: true }]);

    try {
      await apiStream<Partial<MultiPaperAnswer>, MultiPaperAnswer>(
        `/api/v1/workspaces/${workspaceId}/stream/qa`,
        { question: q, threadId: activeThreadId, capability },
        {
          onMeta: (m) => {
            if (typeof m.threadId === "string") setActiveThreadId(m.threadId);
          },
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
      // Refresh thread list quietly in background
      const refreshed = await apiFetch<WorkspaceDetail>(`/api/v1/workspaces/${workspaceId}`).catch(
        () => null
      );
      if (refreshed) {
        setData((prev) => (prev ? { ...prev, threads: refreshed.threads } : refreshed));
      }
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Cross-paper synthesis failed.");
      setTurns((prev) =>
        prev.map((t, i) => (i === idx ? { ...t, streaming: false } : t))
      );
    } finally {
      setStreaming(false);
    }
  };

  const askWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuestion(question);
  };

  const exportSynthesisMarkdown = () => {
    if (!data || turns.length === 0) return;
    const lines: string[] = [
      `# ${data.workspace.name} — Cross-Paper Synthesis`,
      data.workspace.description ? `> ${data.workspace.description}` : "",
      `## Included Papers\n${data.papers.map((p) => `- ${p.title} (${p.pageCount} pp)`).join("\n")}`,
    ].filter(Boolean);

    for (let i = 0; i < turns.length; i++) {
      const t = turns[i];
      lines.push(`## Q${i + 1}: ${t.q}`);
      if (t.answer.title) lines.push(`### ${t.answer.title}`);
      if (t.answer.blocks?.length) {
        lines.push(
          t.answer.blocks
            .map((b) => {
              if (b.type === "prose" || b.type === "heading" || b.type === "quote") return b.text;
              if (b.type === "math") return b.display ? `$$\n${b.tex}\n$$` : `$${b.tex}$`;
              if (b.type === "list") return b.items.map((x) => `- ${x}`).join("\n");
              if (b.type === "callout") return `> **${b.title}:** ${b.text}`;
              return "";
            })
            .filter(Boolean)
            .join("\n\n")
        );
      }
      if (t.answer.agreements?.length) {
        lines.push(`### Where Papers Agree\n${t.answer.agreements.map((a) => `- ${a}`).join("\n")}`);
      }
      if (t.answer.tensionsOrDifferences?.length) {
        lines.push(
          `### Tensions & Differences\n${t.answer.tensionsOrDifferences
            .map((d) => `- ${d}`)
            .join("\n")}`
        );
      }
    }

    const blob = new Blob([lines.join("\n\n") + "\n"], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = data.workspace.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50);
    a.href = url;
    a.download = `${slug || "workspace"}-synthesis.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const includedIds = new Set(data?.workspace.paperIds ?? []);
  const availableToAdd = allLibraryPapers.filter((p) => !includedIds.has(p.id));

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-5 py-8 lg:grid-cols-[300px_1fr] sm:px-8">
        {/* Left: Workspace Metadata, Papers & Thread History */}
        <aside className="space-y-4">
          <Link
            href="/workspaces"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Workspaces
          </Link>

          <div className="rounded-xl border border-border/70 bg-surface p-4 shadow-[var(--shadow-xs)]">
            {editingMeta ? (
              <form onSubmit={(e) => void saveWorkspaceMeta(e)} className="space-y-2">
                <input
                  type="text"
                  required
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-border-strong"
                />
                <textarea
                  rows={2}
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  placeholder="Optional focus or research question…"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:border-border-strong"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="inline-flex items-center gap-1 rounded-md bg-foreground px-2.5 py-1 text-[11px] font-medium text-background disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingMeta(false)}
                    className="rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-accent"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-base font-semibold tracking-tight">
                    {data?.workspace.name || "Workspace"}
                  </h1>
                  {data?.workspace.description && (
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {data.workspace.description}
                    </p>
                  )}
                </div>
                {data && (
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(data.workspace.name);
                      setDescDraft(data.workspace.description || "");
                      setEditingMeta(true);
                    }}
                    aria-label="Edit workspace details"
                    className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className="mt-4 space-y-2 border-t border-border/60 pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground tabular-nums">
                  Included Papers ({data?.papers.length ?? 0})
                </span>
                <button
                  type="button"
                  onClick={() => void openPaperManager()}
                  className="inline-flex items-center gap-1 rounded-md border border-border/70 px-2 py-0.5 text-[11px] font-medium text-foreground/85 transition-colors hover:bg-accent"
                >
                  <Plus className="h-3 w-3" />
                  {managingPapers ? "Done" : "Add"}
                </button>
              </div>

              {data?.papers.length === 0 && (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-[11.5px] text-muted-foreground">
                  Add at least one ready paper to synthesize across it.
                </p>
              )}

              {data?.papers.map((p) => (
                <div
                  key={p.id}
                  className="group flex items-start gap-2 rounded-lg border border-border/70 bg-background p-2.5 text-xs transition-colors hover:bg-accent/50"
                >
                  <Link href={`/paper/${p.id}`} className="flex min-w-0 flex-1 items-start gap-2">
                    <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="line-clamp-2 font-medium">{p.title}</span>
                  </Link>
                  <button
                    type="button"
                    disabled={savingPapers}
                    onClick={() =>
                      void updateWorkspacePapers(
                        (data.workspace.paperIds ?? []).filter((id) => id !== p.id)
                      )
                    }
                    aria-label={`Remove ${p.title} from workspace`}
                    className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

              {managingPapers && (
                <div className="mt-2 space-y-1.5 rounded-lg border border-border/70 bg-muted/25 p-2.5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Add from Library
                  </p>
                  {availableToAdd.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      All ready papers are already in this workspace.
                    </p>
                  ) : (
                    <div className="max-h-44 space-y-1 overflow-y-auto">
                      {availableToAdd.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={savingPapers}
                          onClick={() =>
                            void updateWorkspacePapers([
                              ...(data?.workspace.paperIds ?? []),
                              p.id,
                            ])
                          }
                          className="flex w-full items-center justify-between gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1.5 text-left text-[11.5px] transition-colors hover:bg-accent disabled:opacity-50"
                        >
                          <span className="truncate">{p.title}</span>
                          <Plus className="h-3 w-3 shrink-0 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Saved Synthesis Threads */}
          {data?.threads && data.threads.length > 0 && (
            <div className="rounded-xl border border-border/70 bg-surface p-4 shadow-[var(--shadow-xs)]">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <History className="h-3 w-3" />
                  Saved Threads ({data.threads.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveThreadId(undefined);
                    setTurns([]);
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  New
                </button>
              </div>
              <div className="max-h-44 space-y-1 overflow-y-auto">
                {data.threads.map((thr) => (
                  <button
                    key={thr.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(thr.id);
                      setTurns(pairWorkspaceMessages(thr.messages ?? []));
                    }}
                    className={`w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition-colors ${
                      activeThreadId === thr.id
                        ? "bg-accent font-medium text-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    }`}
                  >
                    {thr.title || "Synthesis thread"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Right: Cross-Paper Synthesis Q&A */}
        <section className="flex min-h-[560px] flex-col overflow-hidden rounded-xl border border-border/70 bg-surface shadow-[var(--shadow-xs)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-card/70 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <GitCompareArrows className="h-4 w-4 text-foreground/80" />
              Cross-Paper Synthesis
            </div>
            <div className="flex items-center gap-2">
              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={exportSynthesisMarkdown}
                  className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground/85 transition-colors hover:bg-accent"
                  title="Export this synthesis thread as Markdown"
                >
                  <Download className="h-3 w-3" />
                  Export .md
                </button>
              )}
              <CapabilitySelector
                tier={me?.user.tier ?? "researcher"}
                value={capability}
                onChange={setCapability}
              />
            </div>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {error && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </div>
            )}

            {turns.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-dashed border-border bg-card/50 p-8 text-center text-xs leading-relaxed text-muted-foreground">
                  Ask a cross-paper question — Know retrieves grounded passages across every paper
                  in this workspace, surfaces agreements &amp; tensions, and links citations back to
                  each manuscript.
                </div>
                {(data?.papers.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <p className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      Starter synthesis prompts
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {STARTER_QUESTIONS.map((sq) => (
                        <button
                          key={sq}
                          type="button"
                          disabled={streaming}
                          onClick={() => void submitQuestion(sq)}
                          className="rounded-xl border border-border/70 bg-background px-3.5 py-2.5 text-left text-xs text-foreground/90 transition-colors hover:border-border-strong hover:bg-accent"
                        >
                          {sq}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              turns.map((turn, idx) => (
                <div key={idx} className="space-y-3">
                  <div className="ml-12 rounded-xl bg-foreground px-4 py-2.5 text-xs font-medium text-background">
                    {turn.q}
                  </div>
                  <div className="space-y-4 rounded-xl border border-border/70 bg-card p-5">
                    {turn.answer.title && (
                      <h3 className="text-sm font-semibold tracking-tight">
                        <FormattedText text={turn.answer.title} inline />
                      </h3>
                    )}
                    <RichContent blocks={turn.answer.blocks} streaming={turn.streaming} />

                    {turn.answer.agreements && turn.answer.agreements.length > 0 && (
                      <div className="rounded-lg border border-success/40 bg-success/10 p-3.5 text-xs">
                        <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                          Where Papers Agree
                        </div>
                        <ul className="list-disc space-y-1.5 pl-4 leading-relaxed">
                          {turn.answer.agreements.map((a, i) => (
                            <li key={i}>
                              <FormattedText text={a} inline />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {turn.answer.tensionsOrDifferences &&
                      turn.answer.tensionsOrDifferences.length > 0 && (
                        <div className="rounded-lg border border-highlight-border bg-highlight-wash p-3.5 text-xs">
                          <div className="mb-1.5 font-semibold">Tensions &amp; Differences</div>
                          <ul className="list-disc space-y-1.5 pl-4 leading-relaxed">
                            {turn.answer.tensionsOrDifferences.map((d, i) => (
                              <li key={i}>
                                <FormattedText text={d} inline />
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {turn.answer.citations && turn.answer.citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Cited Papers:
                        </span>
                        {turn.answer.citations.map((c, i) => (
                          <Link
                            key={i}
                            href={`/paper/${c.paperId}`}
                            className="rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-medium text-secondary-foreground transition-colors hover:bg-accent"
                          >
                            {c.paperTitle.slice(0, 28)} · {c.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Clickable follow-up synthesis chips */}
                  {idx === turns.length - 1 &&
                    !turn.streaming &&
                    turn.answer.followUpSuggestions &&
                    turn.answer.followUpSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {turn.answer.followUpSuggestions.map((sug, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            disabled={streaming}
                            onClick={() => void submitQuestion(sug)}
                            className="rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-left text-[11.5px] text-muted-foreground transition-colors hover:border-border-strong hover:bg-accent hover:text-foreground"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => void askWorkspace(e)}
            className="flex gap-2 border-t border-border/60 bg-card/70 p-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Synthesize or compare across all papers in this workspace…"
              className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs outline-none focus:border-border-strong"
            />
            <button
              type="submit"
              disabled={streaming || !question.trim() || (data?.papers.length ?? 0) === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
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
