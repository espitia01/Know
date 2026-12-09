"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  Compass,
  Copy,
  Edit3,
  ExternalLink,
  History,
  Image as ImageIcon,
  Library,
  Lock,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import { hasFeature, type Capability, type EffectiveTier } from "@/lib/billing/tiers";
import type { PaperAST } from "@/lib/paper/schema";
import type {
  AssumptionsAnalysis,
  CitationRef,
  ContentBlock,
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
import { extractPaperReferences, parseReferenceMetadata } from "@/lib/latex";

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

const QA_STARTER_PROMPTS = [
  "What is the core mathematical contribution and how does it improve over prior baselines?",
  "Walk me through the main equations and what each term means physically or algorithmically.",
  "What are the most important quantitative results and ablation findings?",
  "Where could this approach fail or break down in practice?",
];

const FIGURE_QUICK_PROMPTS = [
  "Explain axes, curves & key trends",
  "How does this support the main claim?",
  "Any caveats or error bars to watch?",
];

function blocksToClipboardMarkdown(blocks?: Array<Partial<ContentBlock>>): string {
  if (!blocks || blocks.length === 0) return "";
  return blocks
    .map((b) => {
      if (!b || !b.type) return "";
      switch (b.type) {
        case "heading":
          return b.text ? `### ${b.text}` : "";
        case "prose":
          return b.text || "";
        case "math":
          return b.tex ? (b.display ? `$$\n${b.tex}\n$$` : `$${b.tex}$`) : "";
        case "list":
          return Array.isArray(b.items)
            ? b.items.map((item, i) => (b.ordered ? `${i + 1}. ${item}` : `- ${item}`)).join("\n")
            : "";
        case "quote":
          return b.text ? `> ${b.text}` : "";
        case "code":
          return b.code ? `\`\`\`${b.language || ""}\n${b.code}\n\`\`\`` : "";
        case "callout":
          return b.text ? `> **${b.title || "Note"}:** ${b.text}` : "";
        case "citation":
          return b.label ? `[${b.label}]` : "";
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n\n");
}

function severityPillClass(severity?: string): string {
  if (severity === "high") {
    return "border border-destructive/35 bg-destructive/12 text-destructive";
  }
  if (severity === "medium") {
    return "border border-highlight-border bg-highlight-wash text-foreground";
  }
  return "border border-border bg-secondary text-muted-foreground";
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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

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

  // Figure Q&A state keyed by figureId + lightbox modal
  const [figQuestion, setFigQuestion] = useState("");
  const [figStreaming, setFigStreaming] = useState(false);
  const [figAnswersById, setFigAnswersById] =
    useState<Record<string, Partial<FigureAnalysis>>>(initialFigureAnalyses);
  const [figError, setFigError] = useState<string | null>(null);
  const [zoomedFigure, setZoomedFigure] = useState<{ url: string; label: string; caption: string } | null>(null);

  useEffect(() => {
    if (Object.keys(initialFigureAnalyses).length > 0) {
      setFigAnswersById((prev) => ({ ...initialFigureAnalyses, ...prev }));
    }
  }, [initialFigureAnalyses]);

  // Notes state (with inline editing!)
  const [notes, setNotes] = useState<NoteItem[]>(initialNotes);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState("");
  const [editNoteBody, setEditNoteBody] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  useEffect(() => {
    setNotes(initialNotes);
  }, [initialNotes]);

  useEffect(() => {
    if (effectiveTab === "selection" && !selectionState && selectionHistory.length > 0) {
      onSelectHistoryItem?.(selectionHistory[0]);
    }
  }, [effectiveTab, selectionState, selectionHistory, onSelectHistoryItem]);

  useEffect(() => {
    if (!zoomedFigure) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoomedFigure(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomedFigure]);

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

  const submitQaQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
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

  const askQa = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQaQuestion(qaInput);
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
    setNoteError(null);
    try {
      const created = await apiFetch<NoteItem>(`/api/v1/papers/${paperId}/notes`, {
        method: "POST",
        body: JSON.stringify({ title: noteTitle.trim(), content: noteBody.trim() }),
      });
      setNotes((prev) => [created, ...prev]);
      setNoteTitle("");
      setNoteBody("");
    } catch (err) {
      setNoteError(err instanceof ClientApiError ? err.message : "Could not save note.");
    } finally {
      setSavingNote(false);
    }
  };

  const saveEditedNote = async (noteId: string) => {
    if (!editNoteTitle.trim() || !editNoteBody.trim()) return;
    setSavingNote(true);
    setNoteError(null);
    try {
      await apiFetch(`/api/v1/papers/${paperId}/notes/${noteId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: editNoteTitle.trim(), content: editNoteBody.trim() }),
      });
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? { ...n, title: editNoteTitle.trim(), content: editNoteBody.trim(), updatedAt: Date.now() }
            : n
        )
      );
      setEditingNoteId(null);
    } catch (err) {
      setNoteError(err instanceof ClientApiError ? err.message : "Could not update note.");
    } finally {
      setSavingNote(false);
    }
  };

  const deleteNote = async (noteId: string) => {
    setNoteError(null);
    try {
      await apiFetch(`/api/v1/papers/${paperId}/notes/${noteId}`, { method: "DELETE" });
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch (err) {
      setNoteError(err instanceof ClientApiError ? err.message : "Could not delete note.");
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

  const copySummaryMarkdown = () => {
    if (!summary) return;
    const chunks: string[] = [`# ${ast.frontMatter.title} — Summary`];
    if (summary.oneLiner) chunks.push(`> ${summary.oneLiner}`);
    if (summary.contributions?.length) {
      chunks.push(`## Core Contributions\n${summary.contributions.map((c) => `- ${c}`).join("\n")}`);
    }
    if (summary.problemStatement?.length) {
      chunks.push(`## Problem\n\n${blocksToClipboardMarkdown(summary.problemStatement)}`);
    }
    if (summary.coreMethod?.length) {
      chunks.push(`## Core Method\n\n${blocksToClipboardMarkdown(summary.coreMethod)}`);
    }
    if (summary.experimentalSetup?.length) {
      chunks.push(`## Experimental Setup\n\n${blocksToClipboardMarkdown(summary.experimentalSetup)}`);
    }
    if (summary.keyResults?.length) {
      chunks.push(`## Key Results\n\n${blocksToClipboardMarkdown(summary.keyResults)}`);
    }
    if (summary.limitations?.length) {
      chunks.push(`## Limitations\n${summary.limitations.map((l) => `- ${l}`).join("\n")}`);
    }
    if (summary.keyTakeaways?.length) {
      chunks.push(`## Key Takeaways\n${summary.keyTakeaways.map((t) => `- ${t}`).join("\n")}`);
    }
    void copyText("summary", chunks.join("\n\n"));
  };

  return (
    <aside className="flex h-full flex-col bg-background">
      {/* Sleek h-10 underline tab strip with dynamic Selection tab, counts & tooltips */}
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
                    {tab.id === "figures" && ast.figures.length > 0 && (
                      <span className="rounded-full bg-muted px-1.5 py-0.25 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {ast.figures.length}
                      </span>
                    )}
                    {tab.id === "references" && references.length > 0 && (
                      <span className="rounded-full bg-muted px-1.5 py-0.25 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {references.length}
                      </span>
                    )}
                    {tab.id === "notes" && notes.length > 0 && (
                      <span className="rounded-full bg-muted px-1.5 py-0.25 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {notes.length}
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

        {/* Overflow Panel Menu */}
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
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateCitation({
                              kind: "page",
                              refId: String(selectionState.page),
                              label: `p.${selectionState.page}`,
                            })
                          }
                          className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono tabular-nums hover:bg-accent hover:text-foreground"
                        >
                          p.{selectionState.page}
                          <ArrowUpRight className="h-2.5 w-2.5" aria-hidden />
                        </button>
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
                    <div className="mb-2.5 flex items-start justify-between gap-2">
                      {(selectionState.final?.title || selectionState.partial?.title) ? (
                        <h3 className="text-sm font-semibold">
                          <FormattedText
                            text={selectionState.final?.title || selectionState.partial?.title || ""}
                            inline
                          />
                        </h3>
                      ) : (
                        <span />
                      )}
                      {(selectionState.final?.blocks || selectionState.partial?.blocks) && (
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              "sel-main",
                              blocksToClipboardMarkdown(
                                selectionState.final?.blocks ?? selectionState.partial?.blocks
                              )
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          title="Copy explanation as Markdown"
                        >
                          {copiedKey === "sel-main" ? (
                            <Check className="h-3 w-3 text-success" aria-hidden />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden />
                          )}
                        </button>
                      )}
                    </div>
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

                  {/* Clickable follow-up suggestion chips */}
                  {!selectionState.streaming &&
                    selectionState.final?.followUpSuggestions &&
                    selectionState.final.followUpSuggestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectionState.final.followUpSuggestions.map((sug, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => void onFollowUpSelection(sug)}
                            className="rounded-lg border border-border/70 bg-surface px-2.5 py-1.5 text-left text-[11.5px] text-muted-foreground transition-colors hover:border-border-strong hover:bg-accent hover:text-foreground"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    )}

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
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <BookOpen className="h-4 w-4" /> Structured Summary
                </h3>
                <div className="flex items-center gap-1.5">
                  {summary && (
                    <button
                      type="button"
                      onClick={copySummaryMarkdown}
                      className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface px-2.5 py-1.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      title="Copy summary as Markdown"
                    >
                      {copiedKey === "summary" ? (
                        <>
                          <Check className="h-3 w-3 text-success" aria-hidden />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden />
                          Copy
                        </>
                      )}
                    </button>
                  )}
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
              </div>

              {summary ? (
                <div className="space-y-4">
                  {summary.oneLiner && (
                    <div className="rounded-xl border border-border/70 bg-surface p-4 text-sm font-medium leading-relaxed shadow-[var(--shadow-xs)]">
                      <FormattedText text={summary.oneLiner} />
                    </div>
                  )}

                  {summary.contributions && summary.contributions.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Core Contributions
                      </h4>
                      <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
                        {summary.contributions.map((c, i) => (
                          <li key={i}>
                            <FormattedText text={c} inline />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {summary.problemStatement && summary.problemStatement.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Problem &amp; Motivation
                      </h4>
                      <RichContent
                        blocks={summary.problemStatement}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}

                  {summary.coreMethod && summary.coreMethod.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Core Methodology
                      </h4>
                      <RichContent
                        blocks={summary.coreMethod}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}

                  {summary.experimentalSetup && summary.experimentalSetup.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Experimental Setup &amp; Validation
                      </h4>
                      <RichContent
                        blocks={summary.experimentalSetup}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}

                  {summary.keyResults && summary.keyResults.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Key Results
                      </h4>
                      <RichContent
                        blocks={summary.keyResults}
                        citations={summary.citations}
                        onNavigateCitation={onNavigateCitation}
                      />
                    </section>
                  )}

                  {summary.limitations && summary.limitations.length > 0 && (
                    <section className="rounded-xl border border-highlight-border bg-highlight-wash/60 p-4">
                      <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-foreground/80">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                        Limitations &amp; Scope Boundaries
                      </h4>
                      <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-foreground/90">
                        {summary.limitations.map((lim, i) => (
                          <li key={i}>
                            <FormattedText text={lim} inline />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {summary.keyTakeaways && summary.keyTakeaways.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Key Takeaways
                      </h4>
                      <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed">
                        {summary.keyTakeaways.map((t, i) => (
                          <li key={i}>
                            <FormattedText text={t} inline />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {summary.openQuestions && summary.openQuestions.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Open Questions &amp; Future Directions
                      </h4>
                      <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground">
                        {summary.openQuestions.map((q, i) => (
                          <li key={i}>
                            <FormattedText text={q} inline />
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
                    Generate a thorough graduate-level breakdown covering contributions, problem,
                    methodology, equations, quantitative results, limitations, and takeaways.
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
                  <div className="flex flex-wrap gap-2">
                    {preReading.difficulty && (
                      <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 font-medium capitalize">
                        {preReading.difficulty}
                      </span>
                    )}
                    {preReading.estimatedMinutes && (
                      <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 tabular-nums">
                        ~{preReading.estimatedMinutes} min close read
                      </span>
                    )}
                  </div>

                  {preReading.overview && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4 leading-relaxed text-foreground/95">
                      <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Conceptual Overview
                      </h4>
                      <FormattedText text={preReading.overview} />
                    </section>
                  )}

                  {preReading.prerequisites && preReading.prerequisites.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Essential Prerequisites ({preReading.prerequisites.length})
                      </h4>
                      {preReading.prerequisites.map((p, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-surface p-4">
                          <div className="text-[13px] font-semibold text-foreground">
                            <FormattedText text={p.topic || ""} inline />
                          </div>
                          {p.whyItMatters && (
                            <div className="mt-1 text-muted-foreground">
                              <span className="font-medium text-foreground/80">Why it matters: </span>
                              <FormattedText text={p.whyItMatters} inline />
                            </div>
                          )}
                          {p.quickPrimer && (
                            <div className="mt-2 rounded-lg border border-background-note-border bg-background-note p-3 leading-relaxed text-foreground/90">
                              <FormattedText text={p.quickPrimer} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {preReading.keyNotation && preReading.keyNotation.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Key Notation Glossary ({preReading.keyNotation.length})
                      </h4>
                      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border/70 bg-surface">
                        {preReading.keyNotation.map((n, i) => (
                          <div key={i} className="flex items-start gap-3 p-3">
                            <span
                              className="min-w-[3.5rem] shrink-0 rounded bg-muted/50 px-1.5 py-0.5 text-center"
                              dangerouslySetInnerHTML={{
                                __html: renderKatexSafe(n.symbolTex || "", false),
                              }}
                            />
                            <div className="min-w-0 flex-1 leading-relaxed">
                              <FormattedText text={n.meaning || ""} inline />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {preReading.readingRoadmap && preReading.readingRoadmap.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Section-by-Section Reading Roadmap
                      </h4>
                      <ol className="space-y-2">
                        {preReading.readingRoadmap.map((step, i) => (
                          <li
                            key={i}
                            className="rounded-xl border border-border/70 bg-surface p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 font-semibold text-foreground">
                                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-secondary font-mono text-[10.5px] tabular-nums">
                                  {i + 1}
                                </span>
                                <span>{step.sectionLabel}</span>
                              </div>
                              {step.sectionId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onNavigateCitation({
                                      kind: "section",
                                      refId: step.sectionId!,
                                      label: step.sectionLabel,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/80 px-2 py-0.5 font-mono text-[10.5px] text-secondary-foreground transition-colors hover:bg-accent"
                                >
                                  Jump
                                  <ArrowUpRight className="h-2.5 w-2.5" aria-hidden />
                                </button>
                              )}
                            </div>
                            <div className="mt-1.5 leading-relaxed text-muted-foreground">
                              <FormattedText text={step.focus || ""} />
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-5 py-8 text-center">
                  <Compass className="mx-auto mb-2.5 h-5 w-5 text-muted-foreground/75" aria-hidden />
                  <p className="text-[13px] font-medium text-foreground">No prep guide yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
                    Get a conceptual overview, prerequisite primers, a LaTeX notation glossary, and
                    a clickable section-by-section reading roadmap.
                  </p>
                </div>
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
                    <div className="space-y-2.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Explicit Assumptions ({assumptions.explicitAssumptions.length})
                      </h4>
                      {assumptions.explicitAssumptions.map((a, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-surface p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-medium leading-relaxed text-foreground">
                              <FormattedText text={a.statement || ""} />
                            </div>
                            {a.citation && a.citation.refId && (
                              <button
                                type="button"
                                onClick={() => onNavigateCitation(a.citation!)}
                                className="shrink-0 rounded-full border border-border bg-secondary/80 px-2 py-0.5 font-mono text-[10.5px] text-secondary-foreground transition-colors hover:bg-accent"
                              >
                                {a.citation.label}
                              </button>
                            )}
                          </div>
                          {a.impactIfViolated && (
                            <div className="mt-2 rounded-lg bg-muted/40 p-2.5 leading-relaxed text-muted-foreground">
                              <span className="font-semibold text-foreground/85">If violated: </span>
                              <FormattedText text={a.impactIfViolated} inline />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {assumptions.implicitAssumptions && assumptions.implicitAssumptions.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Implicit / Hidden Assumptions ({assumptions.implicitAssumptions.length})
                      </h4>
                      {assumptions.implicitAssumptions.map((a, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-surface p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-medium leading-relaxed text-foreground">
                              <FormattedText text={a.statement || ""} inline />
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${severityPillClass(
                                a.severity
                              )}`}
                            >
                              {a.severity}
                            </span>
                          </div>
                          {a.reasoning && (
                            <div className="mt-2 leading-relaxed text-muted-foreground">
                              <FormattedText text={a.reasoning} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {assumptions.methodologicalLimits && assumptions.methodologicalLimits.length > 0 && (
                    <section className="rounded-xl border border-border/70 bg-surface p-4">
                      <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Methodological &amp; Experimental Limits
                      </h4>
                      <ul className="list-disc space-y-1.5 pl-4 leading-relaxed text-foreground/90">
                        {assumptions.methodologicalLimits.map((lim, i) => (
                          <li key={i}>
                            <FormattedText text={lim} inline />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {assumptions.reproducibilityNotes && (
                    <section className="rounded-xl border border-background-note-border bg-background-note p-4">
                      <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-background-note-accent">
                        Reproducibility Assessment
                      </h4>
                      <div className="leading-relaxed text-foreground/90">
                        <FormattedText text={assumptions.reproducibilityNotes} />
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-5 py-8 text-center">
                  <ShieldAlert className="mx-auto mb-2.5 h-5 w-5 text-muted-foreground/75" aria-hidden />
                  <p className="text-[13px] font-medium text-foreground">No audit run yet</p>
                  <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
                    Surface explicit assumptions with citations, hidden assumptions ranked by
                    severity, methodological limits, and reproducibility notes.
                  </p>
                </div>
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
              {qaTurns.length > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                    {qaTurns.length} {qaTurns.length === 1 ? "exchange" : "exchanges"}
                  </span>
                  <button
                    type="button"
                    disabled={qaStreaming}
                    onClick={() => {
                      setQaThreadId(undefined);
                      setQaTurns([]);
                      setQaError(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden />
                    New thread
                  </button>
                </div>
              )}

              {qaError && (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {qaError}
                </div>
              )}

              <div className="flex-1 space-y-3">
                {qaTurns.length === 0 ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-dashed border-border p-6 text-center">
                      <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground" />
                      <p className="mt-2 text-sm font-medium">Ask anything about this paper</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Answers use full-paper prompt caching with clickable citations and clearly
                        separated prerequisite background callouts.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <p className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        Suggested questions
                      </p>
                      <div className="flex flex-col gap-1.5">
                        {QA_STARTER_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={qaStreaming}
                            onClick={() => void submitQaQuestion(prompt)}
                            className="rounded-xl border border-border/70 bg-surface px-3 py-2 text-left text-xs text-foreground/85 transition-colors hover:border-border-strong hover:bg-accent"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  qaTurns.map((turn, idx) => (
                    <div key={idx} className="space-y-2">
                      <div className="ml-6 rounded-xl bg-foreground px-3.5 py-2.5 text-xs font-medium text-background">
                        {turn.q}
                      </div>
                      <div className="rounded-xl border border-border/70 bg-surface p-4">
                        <div className="mb-2 flex items-start justify-between gap-2">
                          {turn.answer.title ? (
                            <h4 className="text-[13px] font-semibold">
                              <FormattedText text={turn.answer.title} inline />
                            </h4>
                          ) : (
                            <span />
                          )}
                          {!turn.streaming && turn.answer.blocks && (
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  `qa-${idx}`,
                                  blocksToClipboardMarkdown(turn.answer.blocks)
                                )
                              }
                              className="inline-flex shrink-0 items-center rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              title="Copy answer as Markdown"
                            >
                              {copiedKey === `qa-${idx}` ? (
                                <Check className="h-3 w-3 text-success" aria-hidden />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden />
                              )}
                            </button>
                          )}
                        </div>
                        <RichContent
                          blocks={turn.answer.blocks}
                          citations={turn.answer.citations}
                          streaming={turn.streaming}
                          onNavigateCitation={onNavigateCitation}
                        />
                      </div>

                      {/* Follow-up suggestions on latest completed Q&A turn */}
                      {idx === qaTurns.length - 1 &&
                        !turn.streaming &&
                        turn.answer.followUpSuggestions &&
                        turn.answer.followUpSuggestions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {turn.answer.followUpSuggestions.map((sug, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                disabled={qaStreaming}
                                onClick={() => void submitQaQuestion(sug)}
                                className="rounded-lg border border-border/70 bg-surface px-2.5 py-1.5 text-left text-[11.5px] text-muted-foreground transition-colors hover:border-border-strong hover:bg-accent hover:text-foreground"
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
                  Multimodal Figure Q&amp;A is available on Scholar and Researcher plans.
                </div>
              ) : ast.figures.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  <ImageIcon className="mx-auto mb-2 h-6 w-6" />
                  <p className="font-medium text-foreground">No extracted figures found</p>
                  <p className="mt-1">
                    No figure blocks or raster images were detected in this PDF.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {ast.figures.map((fig) => {
                      const hasAnalysis = Boolean(
                        figAnswersById[fig.id]?.takeaway || figAnswersById[fig.id]?.visionSummary
                      );
                      return (
                        <button
                          key={fig.id}
                          type="button"
                          onClick={() => onSelectFigureId(fig.id)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            activeFigure?.id === fig.id
                              ? "border-primary bg-foreground text-background"
                              : "border-border bg-surface text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <span>{fig.label}</span>
                          {hasAnalysis && (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                activeFigure?.id === fig.id ? "bg-background/80" : "bg-success"
                              }`}
                              title="Vision analysis cached"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {activeFigure && (
                    <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {activeFigure.label}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigateCitation({
                                kind: "page",
                                refId: String(activeFigure.page),
                                label: `p.${activeFigure.page}`,
                              })
                            }
                            className="inline-flex items-center gap-0.5 rounded-full border border-border bg-secondary/80 px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-secondary-foreground transition-colors hover:bg-accent"
                          >
                            p.{activeFigure.page}
                            <ArrowUpRight className="h-2.5 w-2.5" aria-hidden />
                          </button>
                          {figureUrls[activeFigure.id] && (
                            <button
                              type="button"
                              onClick={() =>
                                setZoomedFigure({
                                  url: figureUrls[activeFigure.id],
                                  label: activeFigure.label,
                                  caption: activeFigure.caption,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                              title="Inspect full-size figure"
                            >
                              <Maximize2 className="h-3 w-3" aria-hidden />
                              Zoom
                            </button>
                          )}
                        </div>
                      </div>

                      {figureUrls[activeFigure.id] ? (
                        <button
                          type="button"
                          onClick={() =>
                            setZoomedFigure({
                              url: figureUrls[activeFigure.id],
                              label: activeFigure.label,
                              caption: activeFigure.caption,
                            })
                          }
                          className="group relative block w-full overflow-hidden rounded-lg border border-border/50 bg-white p-2 text-center"
                          title="Click to zoom"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={figureUrls[activeFigure.id]}
                            alt={activeFigure.label}
                            className="mx-auto max-h-64 rounded object-contain transition-transform group-hover:scale-[1.01]"
                          />
                        </button>
                      ) : (
                        <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-center text-[11.5px] text-muted-foreground">
                          Cropped preview unavailable — vision &amp; caption analysis can still use
                          the manuscript context.
                        </div>
                      )}

                      <div className="text-xs leading-relaxed text-muted-foreground">
                        <FormattedText text={activeFigure.caption} />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {FIGURE_QUICK_PROMPTS.map((qp) => (
                          <button
                            key={qp}
                            type="button"
                            disabled={figStreaming}
                            onClick={() => void askFigure(activeFigure.id, qp)}
                            className="rounded-md border border-border/70 bg-background px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-45"
                          >
                            {qp}
                          </button>
                        ))}
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void askFigure(activeFigure.id, figQuestion);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={figQuestion}
                          onChange={(e) => setFigQuestion(e.target.value)}
                          placeholder={`Ask about ${activeFigure.label}…`}
                          className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-border-strong"
                        />
                        <button
                          type="submit"
                          disabled={figStreaming}
                          className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {figStreaming ? "Analyzing…" : "Analyze"}
                        </button>
                      </form>
                    </div>
                  )}

                  {figError && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                      {figError}
                    </div>
                  )}

                  {activeFigAnswer && (
                    <div className="space-y-3 rounded-xl border border-border/70 bg-surface p-4">
                      {activeFigAnswer.title && (
                        <h4 className="text-sm font-semibold">
                          <FormattedText text={activeFigAnswer.title} inline />
                        </h4>
                      )}
                      {activeFigAnswer.takeaway && (
                        <div className="rounded-lg border border-border/60 bg-secondary/60 p-3 text-xs font-medium leading-relaxed">
                          <strong>Takeaway:</strong>{" "}
                          <FormattedText text={activeFigAnswer.takeaway} inline />
                        </div>
                      )}
                      {activeFigAnswer.visionSummary && (
                        <div className="text-xs leading-relaxed text-foreground/90">
                          <FormattedText text={activeFigAnswer.visionSummary} />
                        </div>
                      )}
                      {activeFigAnswer.variables && activeFigAnswer.variables.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activeFigAnswer.variables.map((v, i) => (
                            <span
                              key={i}
                              className="rounded-full border border-border/70 bg-muted/50 px-2.5 py-0.5 text-[11px] text-foreground/85"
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
                <div className="flex items-center gap-1.5">
                  {references.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          "refs-all",
                          references.map((r, i) => `[${i + 1}] ${r}`).join("\n")
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      {copiedKey === "refs-all" ? (
                        <>
                          <Check className="h-3 w-3 text-success" aria-hidden />
                          Copied all
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden />
                          Copy all
                        </>
                      )}
                    </button>
                  )}
                  {onOpenCitations && (
                    <button
                      type="button"
                      onClick={onOpenCitations}
                      className="rounded-md border border-border/70 bg-surface px-2.5 py-1 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-accent"
                    >
                      Cite paper (.bib)
                    </button>
                  )}
                </div>
              </div>

              {references.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-5 py-8 text-center">
                  <Library className="mx-auto mb-2.5 h-5 w-5 text-muted-foreground/75" aria-hidden />
                  <p className="text-[13px] font-medium text-foreground">
                    No bibliography section detected
                  </p>
                  <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
                    We couldn&apos;t locate a References or Bibliography section in this PDF&apos;s
                    extracted text.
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
                      placeholder="Filter references by author, title, year, arXiv, or number…"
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
                        const meta = parseReferenceMetadata(text);
                        const scholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
                          text.slice(0, 180)
                        )}`;
                        const refCopyId = `ref-${index}`;
                        const isCopied = copiedKey === refCopyId;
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
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  {meta.year && (
                                    <span className="rounded-md bg-muted/70 px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                                      {meta.year}
                                    </span>
                                  )}
                                  {meta.arxivId && (
                                    <a
                                      href={`https://arxiv.org/abs/${encodeURIComponent(meta.arxivId)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 font-mono text-[10.5px] text-foreground/85 transition-colors hover:bg-accent"
                                    >
                                      arXiv:{meta.arxivId}
                                      <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                                    </a>
                                  )}
                                  {meta.doi && (
                                    <a
                                      href={`https://doi.org/${encodeURIComponent(meta.doi)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 font-mono text-[10.5px] text-foreground/85 transition-colors hover:bg-accent"
                                    >
                                      DOI
                                      <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                                    </a>
                                  )}
                                  {meta.url && (
                                    <a
                                      href={meta.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                    >
                                      Link
                                      <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                                    </a>
                                  )}
                                  <a
                                    href={scholarUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                  >
                                    Scholar
                                    <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => void copyText(refCopyId, text)}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                  >
                                    {isCopied ? (
                                      <>
                                        <Check className="h-3 w-3 text-success" aria-hidden />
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
                  {noteError && (
                    <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                      {noteError}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void createNote(e)}
                    className="space-y-2 rounded-xl border border-border/70 bg-surface p-3.5"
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
                      No notes yet. Highlight text in the PDF or add a study note above.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {notes.map((n) => {
                        const isEditing = editingNoteId === n.id;
                        return (
                          <div
                            key={n.id}
                            className="rounded-xl border border-border/70 bg-surface p-3.5"
                          >
                            {isEditing ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={editNoteTitle}
                                  onChange={(e) => setEditNoteTitle(e.target.value)}
                                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium outline-none focus:border-border-strong"
                                />
                                <textarea
                                  rows={4}
                                  value={editNoteBody}
                                  onChange={(e) => setEditNoteBody(e.target.value)}
                                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:border-border-strong"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={savingNote}
                                    onClick={() => void saveEditedNote(n.id)}
                                    className="rounded-md bg-foreground px-3 py-1 text-[11.5px] font-medium text-background disabled:opacity-50"
                                  >
                                    {savingNote ? "Saving…" : "Save"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingNoteId(null)}
                                    className="rounded-md px-2.5 py-1 text-[11.5px] text-muted-foreground hover:bg-accent"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    <h4 className="text-xs font-semibold text-foreground">
                                      {n.title}
                                    </h4>
                                    {n.anchor?.page && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onNavigateCitation({
                                            kind: "page",
                                            refId: String(n.anchor!.page),
                                            label: `p.${n.anchor!.page}`,
                                          })
                                        }
                                        className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground hover:bg-accent hover:text-foreground"
                                      >
                                        p.{n.anchor.page}
                                        <ArrowUpRight className="h-2.5 w-2.5" aria-hidden />
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingNoteId(n.id);
                                        setEditNoteTitle(n.title);
                                        setEditNoteBody(n.content);
                                      }}
                                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                      aria-label="Edit note"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void deleteNote(n.id)}
                                      className="rounded p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                      aria-label="Delete note"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                                  <FormattedText text={n.content} />
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Figure Lightbox Modal */}
      {zoomedFigure && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setZoomedFigure(null);
          }}
        >
          <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-xl)]">
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-3">
              <span className="text-sm font-semibold">{zoomedFigure.label}</span>
              <button
                type="button"
                onClick={() => setZoomedFigure(null)}
                aria-label="Close figure preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-white p-6 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedFigure.url}
                alt={zoomedFigure.label}
                className="mx-auto max-h-[68vh] object-contain"
              />
            </div>
            {zoomedFigure.caption && (
              <div className="border-t border-border/60 bg-card px-5 py-3 text-xs leading-relaxed text-muted-foreground">
                <FormattedText text={zoomedFigure.caption} />
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
