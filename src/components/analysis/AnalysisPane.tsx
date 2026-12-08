"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Compass,
  Copy,
  ExternalLink,
  History,
  Image as ImageIcon,
  Library,
  Lock,
  MessageSquare,
  MoreHorizontal,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import { hasFeature, type Capability, type EffectiveTier } from "@/lib/billing/tiers";
import type { PaperAST } from "@/lib/paper/schema";
import type {
  AssumptionsAnalysis,
  CitationRef,
  DerivationExercise,
  FigureAnalysis,
  PreReadingAnalysis,
  StudyAnswer,
  SummaryAnalysis,
} from "@/lib/server/ai/schemas";
import { CapabilitySelector } from "@/components/analysis/CapabilitySelector";
import { PracticePanel } from "@/components/analysis/PracticePanel";
import { FormattedText, RichContent, renderKatexSafe } from "@/components/analysis/RichContent";
import { Tooltip } from "@/components/ui/Tooltip";
import { FEATURE_TOOLTIPS } from "@/lib/tooltips";
import { extractPaperReferences } from "@/lib/latex";

export type AnalysisTab =
  | "selection"
  | "summary"
  | "pre_reading"
  | "assumptions"
  | "practice"
  | "qa"
  | "figures"
  | "references"
  | "notes";

export type PanelPosition = "right" | "bottom" | "left";

export interface QaTurn {
  q: string;
  answer: Partial<StudyAnswer>;
  streaming?: boolean;
}

export interface SelectionState {
  threadId?: string;
  selectedText: string;
  action: "explain" | "derive" | "skipped_steps" | "follow_up";
  page?: number;
  streaming: boolean;
  partial?: Partial<StudyAnswer>;
  final?: StudyAnswer;
  followUps?: QaTurn[];
  error?: string;
}

export interface SelectionHistoryItem {
  threadId: string;
  selectedText: string;
  action: "explain" | "derive" | "skipped_steps" | "follow_up";
  page?: number;
  final?: StudyAnswer;
  followUps?: QaTurn[];
  updatedAt?: number;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  anchor?: { quote?: string; sectionId?: string; page?: number } | null;
  updatedAt?: number;
}

interface AnalysisPaneProps {
  paperId: string;
  ast: PaperAST;
  figureUrls: Record<string, string>;
  tier: EffectiveTier;
  activeTab: AnalysisTab;
  onTabChange: (tab: AnalysisTab) => void;
  capability: Capability;
  onCapabilityChange: (next: Capability) => void;
  selectionState: SelectionState | null;
  selectionHistory?: SelectionHistoryItem[];
  onSelectHistoryItem?: (item: SelectionHistoryItem) => void;
  hasHighlights?: boolean;
  onFollowUpSelection: (question: string) => Promise<void>;
  initialAnalyses: Record<string, { structured?: unknown }>;
  initialNotes: NoteItem[];
  initialQaTurns?: QaTurn[];
  initialQaThreadId?: string;
  initialFigureAnalyses?: Record<string, Partial<FigureAnalysis>>;
  selectedFigureId: string | null;
  onSelectFigureId: (id: string | null) => void;
  onNavigateCitation: (citation: CitationRef) => void;
  onRefreshUsage: () => Promise<void>;
  panelPosition?: PanelPosition;
  onCyclePosition?: () => void;
  onOpenCitations?: () => void;
}

const TABS: Array<{
  id: AnalysisTab;
  label: string;
  feature?: "pre_reading" | "assumptions" | "derivation" | "figures" | "notes";
}> = [
  { id: "selection", label: "Selection" },
  { id: "summary", label: "Summary" },
  { id: "pre_reading", label: "Prepare", feature: "pre_reading" },
  { id: "assumptions", label: "Assumptions", feature: "assumptions" },
  { id: "qa", label: "Q&A" },
  { id: "figures", label: "Figures", feature: "figures" },
  { id: "references", label: "References" },
  { id: "practice", label: "Practice", feature: "derivation" },
  { id: "notes", label: "Notes", feature: "notes" },
];

const ANALYSIS_SCALES = [0.88, 0.94, 1, 1.08, 1.16];
const ANALYSIS_FONT_VARS = {
  sans: "var(--font-sans)",
  serif: "var(--font-serif)",
  mono: "var(--font-mono)",
} as const;

function extractDoiFromReference(ref: string): string | null {
  const match = ref.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/i);
  if (!match) return null;
  return match[1].replace(/[.,;)\]]+$/, "");
}

export function AnalysisPane({
  paperId,
  ast,
  figureUrls,
  tier,
  activeTab,
  onTabChange,
  capability,
  onCapabilityChange,
  selectionState,
  selectionHistory = [],
  onSelectHistoryItem,
  hasHighlights = false,
  onFollowUpSelection,
  initialAnalyses,
  initialNotes,
  initialQaTurns = [],
  initialQaThreadId,
  initialFigureAnalyses = {},
  selectedFigureId,
  onSelectFigureId,
  onNavigateCitation,
  onRefreshUsage,
  panelPosition = "right",
  onCyclePosition,
  onOpenCitations,
}: AnalysisPaneProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [fontScale, setFontScale] = useState(1);
  const [fontFamily, setFontFamily] = useState<"sans" | "serif" | "mono">("sans");
  const menuRef = useRef<HTMLDivElement>(null);

  const references = useMemo(() => extractPaperReferences(ast), [ast]);
  const [refQuery, setRefQuery] = useState("");
  const [copiedRefIdx, setCopiedRefIdx] = useState<number | null>(null);

  const filteredReferences = useMemo(() => {
    const q = refQuery.trim().toLowerCase();
    const indexed = references.map((text, index) => ({ index: index + 1, text }));
    if (!q) return indexed;
    return indexed.filter((r) => r.text.toLowerCase().includes(q) || String(r.index) === q);
  }, [references, refQuery]);

  const showSelectionTab = Boolean(selectionState || selectionHistory.length > 0 || hasHighlights);
  const visibleTabs = TABS.filter((t) => (t.id === "selection" ? showSelectionTab : true));
  const effectiveTab: AnalysisTab =
    activeTab === "selection" && !showSelectionTab ? "summary" : activeTab;

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const bumpFontScale = (delta: -1 | 1) => {
    const idx = ANALYSIS_SCALES.findIndex((s) => Math.abs(s - fontScale) < 0.03);
    const base = idx >= 0 ? idx : 2;
    const next = Math.max(0, Math.min(ANALYSIS_SCALES.length - 1, base + delta));
    setFontScale(ANALYSIS_SCALES[next]);
  };

  const [followUpInput, setFollowUpInput] = useState("");
  const [qaInput, setQaInput] = useState("");
  const [qaThreadId, setQaThreadId] = useState<string | undefined>(initialQaThreadId);
  const [qaStreaming, setQaStreaming] = useState(false);
  const [qaTurns, setQaTurns] = useState<QaTurn[]>(initialQaTurns);
  const [qaError, setQaError] = useState<string | null>(null);

  // Hydrate Q&A thread when loaded from backend
  useEffect(() => {
    if (initialQaThreadId && !qaThreadId) {
      setQaThreadId(initialQaThreadId);
    }
  }, [initialQaThreadId, qaThreadId]);

  useEffect(() => {
    if (initialQaTurns.length > 0 && qaTurns.length === 0) {
      setQaTurns(initialQaTurns);
    }
  }, [initialQaTurns, qaTurns.length]);

  // Paper-level analyses state (hydrated from Firestore analyses subcollection)
  const [summary, setSummary] = useState<Partial<SummaryAnalysis> | null>(
    (initialAnalyses.summary?.structured as SummaryAnalysis | undefined) ?? null
  );
  const [preReading, setPreReading] = useState<Partial<PreReadingAnalysis> | null>(
    (initialAnalyses.pre_reading?.structured as PreReadingAnalysis | undefined) ?? null
  );
  const [assumptions, setAssumptions] = useState<Partial<AssumptionsAnalysis> | null>(
    (initialAnalyses.assumptions?.structured as AssumptionsAnalysis | undefined) ?? null
  );
  const [analyzingType, setAnalyzingType] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  useEffect(() => {
    const s = initialAnalyses.summary?.structured as SummaryAnalysis | undefined;
    if (s && !summary) setSummary(s);
    const p = initialAnalyses.pre_reading?.structured as PreReadingAnalysis | undefined;
    if (p && !preReading) setPreReading(p);
    const a = initialAnalyses.assumptions?.structured as AssumptionsAnalysis | undefined;
    if (a && !assumptions) setAssumptions(a);
  }, [initialAnalyses, summary, preReading, assumptions]);

  // Figure Q&A state keyed by figureId so cached analyses persist across figure switches & reloads
  const [figQuestion, setFigQuestion] = useState("");
  const [figStreaming, setFigStreaming] = useState(false);
  const [figAnswersById, setFigAnswersById] =
    useState<Record<string, Partial<FigureAnalysis>>>(initialFigureAnalyses);
  const [figError, setFigError] = useState<string | null>(null);

  useEffect(() => {
    if (Object.keys(initialFigureAnalyses).length > 0) {
      setFigAnswersById((prev) => ({ ...initialFigureAnalyses, ...prev }));
    }
  }, [initialFigureAnalyses]);

  // Notes state
  const [notes, setNotes] = useState<NoteItem[]>(initialNotes);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    setNotes(initialNotes);
  }, [initialNotes]);

  // When switching to Selection tab without an active selection, show most recent saved selection
  useEffect(() => {
    if (effectiveTab === "selection" && !selectionState && selectionHistory.length > 0) {
      onSelectHistoryItem?.(selectionHistory[0]);
    }
  }, [effectiveTab, selectionState, selectionHistory, onSelectHistoryItem]);

  const runAnalysis = async (type: "summary" | "pre_reading" | "assumptions") => {
    setAnalyzingType(type);
    setAnalyzeError(null);
    try {
      await apiStream<Record<string, unknown>, Record<string, unknown>>(
        `/api/v1/papers/${paperId}/stream/analyze`,
        { type, capability },
        {
          onPartial: (p) => {
            if (type === "summary") setSummary(p as Partial<SummaryAnalysis>);
            else if (type === "pre_reading") setPreReading(p as Partial<PreReadingAnalysis>);
            else setAssumptions(p as Partial<AssumptionsAnalysis>);
          },
          onFinal: (f) => {
            if (type === "summary") setSummary(f.output as SummaryAnalysis);
            else if (type === "pre_reading") setPreReading(f.output as PreReadingAnalysis);
            else setAssumptions(f.output as AssumptionsAnalysis);
          },
          onError: (err) => setAnalyzeError(err.message),
        }
      );
      await onRefreshUsage();
    } catch (err) {
      setAnalyzeError(err instanceof ClientApiError ? err.message : "Analysis failed.");
    } finally {
      setAnalyzingType(null);
    }
  };

  const askQa = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = qaInput.trim();
    if (!q || qaStreaming) return;
    setQaInput("");
    setQaError(null);
    setQaStreaming(true);

    const turnIdx = qaTurns.length;
    setQaTurns((prev) => [...prev, { q, answer: {}, streaming: true }]);

    try {
      await apiStream<Partial<StudyAnswer>, StudyAnswer>(
        `/api/v1/papers/${paperId}/stream/qa`,
        { question: q, threadId: qaThreadId, capability },
        {
          onMeta: (m) => {
            if (typeof m.threadId === "string") setQaThreadId(m.threadId);
          },
          onPartial: (p) => {
            setQaTurns((prev) =>
              prev.map((t, i) => (i === turnIdx ? { ...t, answer: p, streaming: true } : t))
            );
          },
          onFinal: (f) => {
            setQaTurns((prev) =>
              prev.map((t, i) => (i === turnIdx ? { ...t, answer: f.output, streaming: false } : t))
            );
          },
          onError: (err) => setQaError(err.message),
        }
      );
      await onRefreshUsage();
    } catch (err) {
      setQaError(err instanceof ClientApiError ? err.message : "Question failed.");
      setQaTurns((prev) =>
        prev.map((t, i) => (i === turnIdx ? { ...t, streaming: false } : t))
      );
    } finally {
      setQaStreaming(false);
    }
  };

  const askFigure = async (figureId: string, question?: string) => {
    setFigStreaming(true);
    setFigError(null);
    setFigAnswersById((prev) => ({ ...prev, [figureId]: {} }));
    try {
      await apiStream<Partial<FigureAnalysis>, FigureAnalysis>(
        `/api/v1/papers/${paperId}/stream/figure`,
        {
          figureId,
          question: question?.trim() || undefined,
          capability: capability === "fast" ? "balanced" : capability,
        },
        {
          onPartial: (p) => setFigAnswersById((prev) => ({ ...prev, [figureId]: p })),
          onFinal: (f) => setFigAnswersById((prev) => ({ ...prev, [figureId]: f.output })),
          onError: (err) => setFigError(err.message),
        }
      );
      setFigQuestion("");
      await onRefreshUsage();
    } catch (err) {
      setFigError(err instanceof ClientApiError ? err.message : "Figure analysis failed.");
    } finally {
      setFigStreaming(false);
    }
  };

  const createNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteBody.trim()) return;
    setSavingNote(true);
    try {
      const created = await apiFetch<NoteItem>(`/api/v1/papers/${paperId}/notes`, {
        method: "POST",
        body: JSON.stringify({ title: noteTitle.trim(), content: noteBody.trim() }),
      });
      setNotes((prev) => [created, ...prev]);
      setNoteTitle("");
      setNoteBody("");
    } finally {
      setSavingNote(false);
    }
  };

  const deleteNote = async (noteId: string) => {
    await apiFetch(`/api/v1/papers/${paperId}/notes/${noteId}`, { method: "DELETE" });
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const copyReference = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRefIdx(idx);
      setTimeout(() => setCopiedRefIdx((cur) => (cur === idx ? null : cur)), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const activeFigure =
    ast.figures.find((f) => f.id === selectedFigureId) ?? ast.figures[0] ?? null;
  const activeFigAnswer = activeFigure ? figAnswersById[activeFigure.id] ?? null : null;

  const PositionIcon =
    panelPosition === "bottom"
      ? PanelBottom
      : panelPosition === "left"
        ? PanelLeft
        : PanelRight;

  const positionLabel =
    panelPosition === "right" ? "Right" : panelPosition === "bottom" ? "Bottom" : "Left";

  return (
    <aside className="flex h-full flex-col bg-background">
      {/* v1 sleek h-10 underline tab strip with dynamic Selection tab + tooltips */}
      <div className="flex h-10 min-w-0 shrink-0 items-center gap-1 border-b border-border/50 bg-muted/[0.06] px-3 dark:bg-muted/[0.08]">
        <div className="scrollbar-hide min-h-0 min-w-0 flex-1 touch-pan-x overflow-x-auto overflow-y-hidden overscroll-x-contain">
          <div
            role="tablist"
            aria-label="Analysis tabs"
            className="inline-flex h-10 w-max flex-nowrap items-stretch gap-0.5"
          >
            {visibleTabs.map((tab) => {
              const locked = tab.feature ? !hasFeature(tier, tab.feature) : false;
              const active = effectiveTab === tab.id;
              return (
                <Tooltip key={tab.id} content={FEATURE_TOOLTIPS[tab.label]} side="bottom">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onTabChange(tab.id)}
                    className={`relative inline-flex h-10 shrink-0 items-center gap-1 px-2.5 text-[12px] font-medium transition-colors ${
                      active
                        ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    } ${locked ? "opacity-60" : ""}`}
                  >
                    <span>{tab.label}</span>
                    {tab.id === "references" && references.length > 0 && (
                      <span className="rounded-full bg-muted px-1.5 py-0.25 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {references.length}
                      </span>
                    )}
                    {tab.id === "selection" && selectionState?.streaming && (
                      <span className="ml-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-foreground" />
                    )}
                    {locked && <Lock className="h-2.5 w-2.5 opacity-60" aria-hidden />}
                  </button>
                </Tooltip>
              );
            })}
          </div>
        </div>

        {/* v1 AnalysisPanelMenu overflow button */}
        <div ref={menuRef} className="relative shrink-0">
          <Tooltip content={FEATURE_TOOLTIPS["Panel options"]} side="bottom">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Analysis panel options"
              aria-expanded={menuOpen}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground ring-focus"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </button>
          </Tooltip>

          {menuOpen && (
            <div className="absolute right-0 top-full z-50 mt-1.5 w-60 space-y-3 rounded-xl border border-border/70 bg-popover p-3 text-popover-foreground shadow-[var(--shadow-lg)]">
              <div>
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                  Reasoning depth
                </p>
                <div className="px-0.5">
                  <CapabilitySelector
                    tier={tier}
                    value={capability}
                    onChange={onCapabilityChange}
                  />
                </div>
              </div>

              <div className="h-px bg-border/50" />

              <div>
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                  Text size
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => bumpFontScale(-1)}
                    className="flex-1 rounded-md border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/40"
                  >
                    A−
                  </button>
                  <span className="min-w-[2.5rem] text-center text-[10.5px] tabular-nums text-muted-foreground">
                    {Math.round(fontScale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => bumpFontScale(1)}
                    className="flex-1 rounded-md border border-border/50 px-2 py-1 text-[11px] hover:bg-accent/40"
                  >
                    A+
                  </button>
                </div>
              </div>

              <div>
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                  Font family
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {(["sans", "serif", "mono"] as const).map((fam) => (
                    <button
                      key={fam}
                      type="button"
                      onClick={() => setFontFamily(fam)}
                      className={`h-7 rounded-md border text-[11px] font-medium capitalize transition-colors ${
                        fontFamily === fam
                          ? "border-foreground/35 bg-accent/50 text-foreground"
                          : "border-border/50 text-muted-foreground hover:bg-accent/40"
                      }`}
                      style={{ fontFamily: ANALYSIS_FONT_VARS[fam] }}
                    >
                      {fam}
                    </button>
                  ))}
                </div>
              </div>

              {onCyclePosition && (
                <>
                  <div className="h-px bg-border/50" />
                  <div>
                    <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                      Pane position
                    </p>
                    <button
                      type="button"
                      onClick={onCyclePosition}
                      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent/50"
                    >
                      <span className="inline-flex items-center gap-2">
                        <PositionIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                        {positionLabel}
                      </span>
                      <span className="text-[10.5px] text-muted-foreground">Cycle →</span>
                    </button>
                  </div>
                </>
              )}

              {onOpenCitations && (
                <>
                  <div className="h-px bg-border/50" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenCitations();
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent/50"
                  >
                    <span>Export BibTeX citation</span>
                    <span className="font-mono text-[10px] text-muted-foreground">.bib</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <div
          className="analysis-pane-v2 mx-auto w-full max-w-3xl px-4 py-5 md:px-6 md:py-6"
          style={{
            ["--analysis-font-scale" as string]: fontScale,
            ["--analysis-font-family" as string]: ANALYSIS_FONT_VARS[fontFamily],
          }}
        >
          {analyzeError && (
            <div className="mb-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {analyzeError}
            </div>
          )}

          {/* SELECTION TAB */}
          {effectiveTab === "selection" && (
            <div className="space-y-4">
              {selectionHistory.length > 1 && (
                <div className="rounded-xl border border-border/60 bg-muted/25 p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    <History className="h-3 w-3" aria-hidden />
                    Saved selections ({selectionHistory.length})
                  </div>
                  <div className="flex max-h-28 flex-col gap-1 overflow-y-auto">
                    {selectionHistory.map((item) => {
                      const isCurrent = selectionState?.threadId === item.threadId;
                      return (
                        <button
                          key={item.threadId}
                          type="button"
                          onClick={() => onSelectHistoryItem?.(item)}
                          className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                            isCurrent
                              ? "bg-surface font-medium text-foreground shadow-[var(--shadow-xs)] ring-1 ring-border/70"
                              : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                          }`}
                        >
                          <span className="min-w-0 flex-1 truncate">
                            {item.final?.title || item.selectedText}
                          </span>
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] capitalize text-muted-foreground">
                            {item.action.replace("_", " ")}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!selectionState ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center">
                  <Sparkles className="mx-auto h-6 w-6 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">Highlight any passage or equation</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Select text in the PDF to explain intuition. Selecting equations or formulas
                    also unlocks step-by-step derivations and algebraic steps.
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-border/70 bg-muted/35 p-3">
                    <div className="mb-1 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                      <span>Selected ({selectionState.action.replace("_", " ")})</span>
                      {selectionState.page && (
                        <span className="font-mono tabular-nums">p.{selectionState.page}</span>
                      )}
                    </div>
                    <p className="line-clamp-4 font-serif text-xs italic text-foreground/85">
                      &ldquo;{selectionState.selectedText}&rdquo;
                    </p>
                  </div>

                  {selectionState.error && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                      {selectionState.error}
                    </div>
                  )}

                  <div className="rounded-xl border border-border/70 bg-surface p-4">
                    {(selectionState.final?.title || selectionState.partial?.title) && (
                      <h3 className="mb-2.5 text-sm font-semibold">
                        <FormattedText
                          text={selectionState.final?.title || selectionState.partial?.title || ""}
                          inline
                        />
                      </h3>
                    )}
                    <RichContent
                      blocks={selectionState.final?.blocks ?? selectionState.partial?.blocks}
                      citations={
                        selectionState.final?.citations ?? selectionState.partial?.citations
                      }
                      streaming={
                        selectionState.streaming &&
                        (!selectionState.followUps || selectionState.followUps.length === 0)
                      }
                      onNavigateCitation={onNavigateCitation}
                    />
                  </div>

                  {/* Follow-up turns on this selection */}
                  {selectionState.followUps && selectionState.followUps.length > 0 && (
                    <div className="space-y-3">
                      {selectionState.followUps.map((turn, idx) => (
                        <div key={idx} className="space-y-2">
                          <div className="ml-6 rounded-xl bg-foreground px-3.5 py-2 text-xs font-medium text-background">
                            {turn.q}
                          </div>
                          <div className="rounded-xl border border-border/70 bg-surface p-3.5">
                            <RichContent
                              blocks={turn.answer.blocks}
                              citations={turn.answer.citations}
                              streaming={turn.streaming}
                              onNavigateCitation={onNavigateCitation}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = followUpInput.trim();
                      if (!q || selectionState.streaming) return;
                      setFollowUpInput("");
                      void onFollowUpSelection(q);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={followUpInput}
                      onChange={(e) => setFollowUpInput(e.target.value)}
                      placeholder="Ask a follow-up on this passage…"
                      className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs outline-none focus:border-border-strong"
                    />
                    <button
                      type="submit"
                      disabled={selectionState.streaming || !followUpInput.trim()}
                      className="inline-flex items-center justify-center rounded-md bg-foreground px-3 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </>
              )}
            </div>
          )}

          {/* SUMMARY TAB */}
          {effectiveTab === "summary" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <BookOpen className="h-4 w-4" /> Structured Summary
                </h3>
                <button
                  type="button"
                  disabled={analyzingType === "summary"}
                  onClick={() => void runAnalysis("summary")}
                  className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {analyzingType === "summary"
                    ? "Generating…"
                    : summary
                      ? "Regenerate"
                      : "Generate Summary"}
                </button>
              </div>

              {summary ? (
                <div className="space-y-4">
                  {summary.oneLiner && (
                    <div className="rounded-xl border border-border/70 bg-surface p-3.5 text-sm font-medium">
                      <FormattedText text={summary.oneLiner} />
                    </div>
                  )}
                  {summary.problemStatement && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Problem
                      </h4>
                      <RichContent
                        blocks={summary.problemStatement}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}
                  {summary.coreMethod && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Core Method
                      </h4>
                      <RichContent
                        blocks={summary.coreMethod}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}
                  {summary.keyResults && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Key Results
                      </h4>
                      <RichContent
                        blocks={summary.keyResults}
                        citations={summary.citations}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}
                  {summary.keyTakeaways && summary.keyTakeaways.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Takeaways
                      </h4>
                      <ul className="list-disc space-y-1.5 pl-4 text-xs">
                        {summary.keyTakeaways.map((t, i) => (
                          <li key={i}>
                            <FormattedText text={t} inline />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-5 py-8 text-center">
                  <BookOpen className="mx-auto mb-2.5 h-5 w-5 text-muted-foreground/75" aria-hidden />
                  <p className="text-[13px] font-medium text-foreground">No summary generated yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
                    Generate a structured overview covering motivation, methodology, key results,
                    and takeaways grounded directly in the paper.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* PRE-READING TAB */}
          {effectiveTab === "pre_reading" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Compass className="h-4 w-4" /> Pre-Reading Prep
                </h3>
                <button
                  type="button"
                  disabled={analyzingType === "pre_reading" || !hasFeature(tier, "pre_reading")}
                  onClick={() => void runAnalysis("pre_reading")}
                  className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {analyzingType === "pre_reading"
                    ? "Building…"
                    : preReading
                      ? "Regenerate"
                      : "Generate Prep"}
                </button>
              </div>
              {!hasFeature(tier, "pre_reading") ? (
                <div className="rounded-xl border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
                  Pre-Reading Prep is available on Scholar and Researcher plans.
                </div>
              ) : preReading ? (
                <div className="space-y-4 text-xs">
                  <div className="flex gap-2">
                    {preReading.difficulty && (
                      <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 font-medium capitalize">
                        {preReading.difficulty}
                      </span>
                    )}
                    {preReading.estimatedMinutes && (
                      <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5">
                        ~{preReading.estimatedMinutes} min read
                      </span>
                    )}
                  </div>
                  {preReading.prerequisites && preReading.prerequisites.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-semibold uppercase tracking-wider text-muted-foreground">
                        Prerequisites
                      </h4>
                      {preReading.prerequisites.map((p, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-surface p-3.5">
                          <div className="font-semibold">
                            <FormattedText text={p.topic || ""} inline />
                          </div>
                          <div className="mt-1 text-muted-foreground">
                            <FormattedText text={p.whyItMatters || ""} />
                          </div>
                          <div className="mt-1.5">
                            <FormattedText text={p.quickPrimer || ""} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {preReading.keyNotation && preReading.keyNotation.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-semibold uppercase tracking-wider text-muted-foreground">
                        Key Notation
                      </h4>
                      <div className="divide-y divide-border rounded-xl border border-border/70 bg-surface">
                        {preReading.keyNotation.map((n, i) => (
                          <div key={i} className="flex items-center gap-3 p-2.5">
                            <span
                              className="min-w-12 text-center"
                              dangerouslySetInnerHTML={{
                                __html: renderKatexSafe(n.symbolTex || "", false),
                              }}
                            />
                            <FormattedText text={n.meaning || ""} inline />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Get prerequisite primers, a notation glossary, and a section-by-section reading
                  roadmap.
                </p>
              )}
            </div>
          )}

          {/* ASSUMPTIONS TAB */}
          {effectiveTab === "assumptions" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <ShieldAlert className="h-4 w-4" /> Assumptions Audit
                </h3>
                <button
                  type="button"
                  disabled={analyzingType === "assumptions" || !hasFeature(tier, "assumptions")}
                  onClick={() => void runAnalysis("assumptions")}
                  className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {analyzingType === "assumptions"
                    ? "Auditing…"
                    : assumptions
                      ? "Re-audit"
                      : "Audit Assumptions"}
                </button>
              </div>
              {!hasFeature(tier, "assumptions") ? (
                <div className="rounded-xl border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
                  Assumptions Audit is available on Scholar and Researcher plans.
                </div>
              ) : assumptions ? (
                <div className="space-y-4 text-xs">
                  {assumptions.explicitAssumptions && assumptions.explicitAssumptions.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-semibold uppercase tracking-wider text-muted-foreground">
                        Explicit Assumptions
                      </h4>
                      {assumptions.explicitAssumptions.map((a, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-surface p-3.5">
                          <div className="font-medium">
                            <FormattedText text={a.statement || ""} />
                          </div>
                          <div className="mt-1 text-muted-foreground">
                            <span className="font-medium">If violated:</span>{" "}
                            <FormattedText text={a.impactIfViolated || ""} inline />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {assumptions.implicitAssumptions && assumptions.implicitAssumptions.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-semibold uppercase tracking-wider text-muted-foreground">
                        Implicit / Hidden Assumptions
                      </h4>
                      {assumptions.implicitAssumptions.map((a, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-surface p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-medium">
                              <FormattedText text={a.statement || ""} inline />
                            </div>
                            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10.5px] uppercase">
                              {a.severity}
                            </span>
                          </div>
                          <div className="mt-1 text-muted-foreground">
                            <FormattedText text={a.reasoning || ""} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Surface explicit and hidden mathematical or experimental assumptions in this
                  paper.
                </p>
              )}
            </div>
          )}

          {/* PRACTICE (DERIVATION EXERCISES) TAB */}
          {effectiveTab === "practice" && (
            <PracticePanel
              paperId={paperId}
              ast={ast}
              tier={tier}
              capability={capability}
              initialExercise={
                (initialAnalyses.derivation_exercise?.structured as
                  | DerivationExercise
                  | undefined) ?? null
              }
              onNavigateCitation={onNavigateCitation}
              onRefreshUsage={onRefreshUsage}
            />
          )}

          {/* Q&A TAB */}
          {effectiveTab === "qa" && (
            <div className="flex h-full flex-col gap-3">
              {qaError && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {qaError}
                </div>
              )}
              <div className="flex-1 space-y-3">
                {qaTurns.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center">
                    <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">Ask anything about this paper</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Answers use full-paper prompt caching with clickable citations and clearly
                      separated prerequisite background callouts.
                    </p>
                  </div>
                ) : (
                  qaTurns.map((turn, idx) => (
                    <div key={idx} className="space-y-2">
                      <div className="ml-6 rounded-xl bg-foreground px-3.5 py-2.5 text-xs font-medium text-background">
                        {turn.q}
                      </div>
                      <div className="rounded-xl border border-border/70 bg-surface p-3.5">
                        <RichContent
                          blocks={turn.answer.blocks}
                          citations={turn.answer.citations}
                          streaming={turn.streaming}
                          onNavigateCitation={onNavigateCitation}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => void askQa(e)}
                className="sticky bottom-0 flex gap-2 bg-background pt-2"
              >
                <input
                  type="text"
                  value={qaInput}
                  onChange={(e) => setQaInput(e.target.value)}
                  placeholder="Ask about an equation, proof, or table…"
                  className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-xs outline-none focus:border-border-strong"
                />
                <button
                  type="submit"
                  disabled={qaStreaming || !qaInput.trim()}
                  className="inline-flex items-center justify-center rounded-md bg-foreground px-3 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* FIGURES TAB */}
          {effectiveTab === "figures" && (
            <div className="space-y-4">
              {!hasFeature(tier, "figures") ? (
                <div className="rounded-xl border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
                  Multimodal Figure Q&A is available on Scholar and Researcher plans.
                </div>
              ) : ast.figures.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  <ImageIcon className="mx-auto mb-2 h-6 w-6" />
                  No extracted figures found in this paper.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {ast.figures.map((fig) => (
                      <button
                        key={fig.id}
                        type="button"
                        onClick={() => onSelectFigureId(fig.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          activeFigure?.id === fig.id
                            ? "border-primary bg-foreground text-background transition-opacity hover:opacity-90"
                            : "border-border bg-surface text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {fig.label}
                      </button>
                    ))}
                  </div>

                  {activeFigure && (
                    <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-3.5">
                      {figureUrls[activeFigure.id] && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={figureUrls[activeFigure.id]}
                          alt={activeFigure.label}
                          className="mx-auto max-h-60 rounded-md object-contain"
                        />
                      )}
                      <div className="text-xs text-muted-foreground">
                        <FormattedText text={activeFigure.caption} />
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={figQuestion}
                          onChange={(e) => setFigQuestion(e.target.value)}
                          placeholder={`Ask about ${activeFigure.label}…`}
                          className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-border-strong"
                        />
                        <button
                          type="button"
                          disabled={figStreaming}
                          onClick={() => void askFigure(activeFigure.id, figQuestion)}
                          className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {figStreaming ? "Analyzing…" : "Analyze"}
                        </button>
                      </div>
                    </div>
                  )}

                  {figError && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                      {figError}
                    </div>
                  )}

                  {activeFigAnswer && (
                    <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-4">
                      {activeFigAnswer.takeaway && (
                        <div className="rounded-md bg-secondary/60 p-2.5 text-xs font-medium">
                          <strong>Takeaway:</strong>{" "}
                          <FormattedText text={activeFigAnswer.takeaway} inline />
                        </div>
                      )}
                      {activeFigAnswer.visionSummary &&
                        (!activeFigAnswer.blocks || activeFigAnswer.blocks.length === 0) && (
                          <div className="text-xs leading-relaxed text-foreground/90">
                            <FormattedText text={activeFigAnswer.visionSummary} />
                          </div>
                        )}
                      {activeFigAnswer.variables && activeFigAnswer.variables.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activeFigAnswer.variables.map((v, i) => (
                            <span
                              key={i}
                              className="rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[11px] text-foreground/85"
                            >
                              <FormattedText text={v} inline />
                            </span>
                          ))}
                        </div>
                      )}
                      <RichContent
                        blocks={activeFigAnswer.blocks}
                        citations={activeFigAnswer.citations}
                        streaming={figStreaming}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* REFERENCES TAB */}
          {effectiveTab === "references" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Library className="h-4 w-4" /> References Cited
                  {references.length > 0 && (
                    <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] font-normal tabular-nums text-muted-foreground">
                      {references.length}
                    </span>
                  )}
                </h3>
                {onOpenCitations && (
                  <button
                    type="button"
                    onClick={onOpenCitations}
                    className="rounded-md border border-border/70 bg-surface px-2.5 py-1 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
                  >
                    Cite this paper (.bib)
                  </button>
                )}
              </div>

              {references.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-5 py-8 text-center">
                  <Library className="mx-auto mb-2.5 h-5 w-5 text-muted-foreground/75" aria-hidden />
                  <p className="text-[13px] font-medium text-foreground">
                    No bibliography section detected
                  </p>
                  <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
                    We couldn&apos;t find a numbered References or Bibliography section in this
                    PDF&apos;s extracted text.
                  </p>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={refQuery}
                      onChange={(e) => setRefQuery(e.target.value)}
                      placeholder="Filter references by author, title, year, or number…"
                      className="w-full rounded-lg border border-input bg-background py-1.5 pl-8 pr-3 text-xs outline-none focus:border-border-strong"
                    />
                  </div>

                  {filteredReferences.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">
                      No references match &ldquo;{refQuery}&rdquo;.
                    </p>
                  ) : (
                    <ol className="space-y-2.5">
                      {filteredReferences.map(({ index, text }) => {
                        const doi = extractDoiFromReference(text);
                        const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
                          text.slice(0, 180)
                        )}`;
                        const isCopied = copiedRefIdx === index;
                        return (
                          <li
                            key={index}
                            className="rounded-xl border border-border/70 bg-surface p-3.5 text-xs transition-colors hover:border-border-strong/70"
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="mt-0.5 shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-muted-foreground">
                                [{index}]
                              </span>
                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="leading-relaxed text-foreground/90">
                                  <FormattedText text={text} inline />
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  {doi && (
                                    <a
                                      href={`https://doi.org/${encodeURIComponent(doi)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 font-mono text-[10.5px] text-foreground/85 transition-colors hover:bg-accent"
                                    >
                                      DOI
                                      <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                                    </a>
                                  )}
                                  <a
                                    href={scholarUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                  >
                                    Google Scholar
                                    <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => void copyReference(text, index)}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                  >
                                    {isCopied ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-600" aria-hidden />
                                        Copied
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" aria-hidden />
                                        Copy
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </>
              )}
            </div>
          )}

          {/* NOTES TAB */}
          {effectiveTab === "notes" && (
            <div className="space-y-4">
              {!hasFeature(tier, "notes") ? (
                <div className="rounded-xl border border-border/70 bg-muted/40 p-4 text-xs text-muted-foreground">
                  Sign up free to save permanent notes on this paper.
                </div>
              ) : (
                <>
                  <form
                    onSubmit={(e) => void createNote(e)}
                    className="space-y-2 rounded-xl border border-border/70 bg-surface p-3"
                  >
                    <input
                      type="text"
                      required
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Note title…"
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium outline-none focus:border-border-strong"
                    />
                    <textarea
                      required
                      rows={3}
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="Write your note… (supports Markdown and $LaTeX$)"
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:border-border-strong"
                    />
                    <button
                      type="submit"
                      disabled={savingNote}
                      className="inline-flex items-center gap-1 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {savingNote ? "Saving…" : "Add Note"}
                    </button>
                  </form>

                  {notes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                      <StickyNote className="mx-auto mb-2 h-5 w-5" />
                      No notes yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {notes.map((n) => (
                        <div key={n.id} className="rounded-xl border border-border/70 bg-surface p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-xs font-semibold">{n.title}</h4>
                            <button
                              type="button"
                              onClick={() => void deleteNote(n.id)}
                              className="text-muted-foreground hover:text-destructive"
                              aria-label="Delete note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="mt-1.5 text-xs text-muted-foreground">
                            <FormattedText text={n.content} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
