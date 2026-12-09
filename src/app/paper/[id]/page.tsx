"use client";

import Image from "next/image";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import {
  AlertCircle,
  BookOpen,
  Download,
  FileCode2,
  FileText,
  Folder,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  Presentation,
  Printer,
  Quote,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { BibtexModal } from "@/components/ui/BibtexModal";
import { Tooltip } from "@/components/ui/Tooltip";
import { PaperLoadingScreen } from "@/components/paper/PaperLoadingScreen";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import { hasFeature, type Capability } from "@/lib/billing/tiers";
import type { PaperAST, PaperDoc } from "@/lib/paper/schema";
import type { CitationRef, ContentBlock, FigureAnalysis, StudyAnswer } from "@/lib/server/ai/schemas";
import {
  PdfViewer,
  type PdfTextSelectionPayload,
  type PersistedHighlight,
} from "@/components/reader/PdfViewer";
import {
  SelectionToolbar,
  type HighlightColor,
  type SelectionAction,
} from "@/components/reader/SelectionToolbar";
import { KeyboardShortcuts } from "@/components/reader/KeyboardShortcuts";
import {
  AnalysisPane,
  type AnalysisTab,
  type NoteItem,
  type PanelPosition,
  type QaTurn,
  type SelectionHistoryItem,
  type SelectionState,
} from "@/components/analysis/AnalysisPane";
import { FEATURE_TOOLTIPS } from "@/lib/tooltips";
import { selectionLooksLikeMath } from "@/lib/selectionMath";

interface PersistedThreadMessage {
  id: string;
  role: "user" | "assistant";
  text?: string;
  title?: string | null;
  blocks?: ContentBlock[];
  citations?: CitationRef[];
  createdAt?: number;
}

interface PersistedThread {
  id: string;
  kind?: "selection" | "qa" | "figure";
  title?: string;
  anchor?: {
    quote?: string;
    page?: number;
    action?: "explain" | "derive" | "skipped_steps" | "follow_up";
    figureId?: string;
  } | null;
  messages?: PersistedThreadMessage[];
}

interface PersistedFigureCache {
  id: string;
  visionSummary?: string;
  variables?: string[];
  takeaway?: string;
}

interface PaperWorkspaceResponse {
  paper: PaperDoc;
  pdfUrl: string | null;
  ast: PaperAST | null;
  figureUrls: Record<string, string>;
  figureAnalyses?: Record<string, PersistedFigureCache>;
  analyses: Record<string, { structured?: unknown }>;
  threads?: PersistedThread[];
  notes: NoteItem[];
  highlights?: PersistedHighlight[];
}

function pairThreadTurns(messages: PersistedThreadMessage[]): QaTurn[] {
  const turns: QaTurn[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === "user") {
      const next = messages[i + 1];
      if (next && next.role === "assistant") {
        turns.push({
          q: msg.text || "",
          answer: {
            title: next.title || undefined,
            blocks: next.blocks ?? [],
            citations: next.citations ?? [],
          },
          streaming: false,
        });
        i++;
      }
    }
  }
  return turns;
}

const PANEL_POS_KEY = "know-panel-pos:v1";

export default function PaperWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: paperId } = use(params);
  const router = useRouter();
  const { firebaseUser, me, refreshMe } = useAuth();

  const [workspace, setWorkspace] = useState<PaperWorkspaceResponse | null>(null);
  const [highlights, setHighlights] = useState<PersistedHighlight[]>([]);
  const [liveStatus, setLiveStatus] = useState<{
    status: PaperDoc["status"];
    statusMessage: string;
    error: string | null;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentPdfPage, setCurrentPdfPage] = useState(1);
  const [jumpToPage, setJumpToPage] = useState<number | null>(null);

  // Resizable + Dockable Analysis Panel state
  const [panelVisible, setPanelVisible] = useState(true);
  const [panelPos, setPanelPos] = useState<PanelPosition>("right");
  const [panelWidth, setPanelWidth] = useState(440);
  const [panelHeight, setPanelHeight] = useState(340);
  const [focusMode, setFocusMode] = useState(false);
  const dragStateRef = useRef<{ startCoord: number; startSize: number } | null>(null);

  // Clean header menu & modals
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [paperMenuOpen, setPaperMenuOpen] = useState(false);
  const [folderDraft, setFolderDraft] = useState("");
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [bibtexOpen, setBibtexOpen] = useState(false);
  const paperMenuRef = useRef<HTMLDivElement>(null);

  // Analysis & selection state (hydrated from Firestore on load)
  const [activeTab, setActiveTab] = useState<AnalysisTab>("summary");
  const [capability, setCapability] = useState<Capability>("fast");
  const [selectedFigureId, setSelectedFigureId] = useState<string | null>(null);
  const [pendingSelection, setPendingSelection] = useState<PdfTextSelectionPayload | null>(null);
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);
  const [selectionHistory, setSelectionHistory] = useState<SelectionHistoryItem[]>([]);
  const [initialQaTurns, setInitialQaTurns] = useState<QaTurn[]>([]);
  const [initialQaThreadId, setInitialQaThreadId] = useState<string | undefined>();
  const [initialFigureAnalyses, setInitialFigureAnalyses] = useState<
    Record<string, Partial<FigureAnalysis>>
  >({});

  // Hydrate persisted panel position
  useEffect(() => {
    try {
      const rawPos = window.localStorage.getItem(PANEL_POS_KEY);
      if (rawPos === "right" || rawPos === "bottom" || rawPos === "left") {
        setPanelPos(rawPos);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const cyclePanelPosition = useCallback(() => {
    setPanelPos((cur) => {
      const next: PanelPosition = cur === "right" ? "bottom" : cur === "bottom" ? "left" : "right";
      try {
        window.localStorage.setItem(PANEL_POS_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Close paper menu on outside click / Escape
  useEffect(() => {
    if (!paperMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (paperMenuRef.current && !paperMenuRef.current.contains(e.target as Node)) {
        setPaperMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPaperMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [paperMenuOpen]);

  // Escape exits focus mode
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFocusMode(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode]);

  const toggleFocusMode = useCallback(() => {
    setFocusMode((cur) => {
      const next = !cur;
      if (next) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      return next;
    });
  }, []);

  const fetchWorkspace = useCallback(async () => {
    try {
      const data = await apiFetch<PaperWorkspaceResponse>(`/api/v1/papers/${paperId}`);
      setWorkspace(data);
      setHighlights(data.highlights ?? []);

      // Hydrate persisted selection threads, Q&A thread, and cached figure analyses
      const threads = data.threads ?? [];
      const hydratedSelections: SelectionHistoryItem[] = [];
      for (const t of threads) {
        if (t.kind !== "selection") continue;
        const turns = pairThreadTurns(t.messages ?? []);
        if (turns.length === 0) continue;
        const first = turns[0];
        const finalAnswer: StudyAnswer = {
          title: first.answer.title || t.title || "Passage analysis",
          blocks: (first.answer.blocks ?? []) as ContentBlock[],
          citations: (first.answer.citations ?? []) as CitationRef[],
          followUpSuggestions: [],
        };
        hydratedSelections.push({
          threadId: t.id,
          selectedText: t.anchor?.quote || t.title || "",
          action: t.anchor?.action || "explain",
          page: t.anchor?.page,
          final: finalAnswer,
          followUps: turns.slice(1),
        });
      }
      setSelectionHistory(hydratedSelections);

      const latestQa = threads.find((t) => t.kind === "qa" && (t.messages?.length ?? 0) > 0);
      if (latestQa) {
        setInitialQaThreadId(latestQa.id);
        setInitialQaTurns(pairThreadTurns(latestQa.messages ?? []));
      }

      const figMap: Record<string, Partial<FigureAnalysis>> = {};
      if (data.figureAnalyses) {
        for (const [figId, cached] of Object.entries(data.figureAnalyses)) {
          figMap[figId] = {
            visionSummary: cached.visionSummary,
            variables: cached.variables,
            takeaway: cached.takeaway,
          };
        }
      }
      for (const t of threads) {
        if (t.kind !== "figure" || !t.anchor?.figureId) continue;
        const fid = t.anchor.figureId;
        if (figMap[fid]?.blocks && figMap[fid].blocks!.length > 0) continue;
        const turns = pairThreadTurns(t.messages ?? []);
        const last = turns[turns.length - 1];
        if (last) {
          figMap[fid] = {
            ...figMap[fid],
            title: last.answer.title,
            blocks: last.answer.blocks,
            citations: last.answer.citations,
          };
        }
      }
      setInitialFigureAnalyses(figMap);

      setLiveStatus({
        status: data.paper.status,
        statusMessage: data.paper.statusMessage,
        error: data.paper.error,
      });
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load paper.");
    }
  }, [paperId]);

  useEffect(() => {
    if (!firebaseUser) return;
    void fetchWorkspace();
  }, [firebaseUser, fetchWorkspace]);

  // Real-time OCR status listener -> auto-reload once ready
  useEffect(() => {
    if (!firebaseUser) return;
    const { db } = getFirebaseClient();
    const unsub = onSnapshot(doc(db, "papers", paperId), (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() as Partial<PaperDoc>;
      if (d.status) {
        setLiveStatus({
          status: d.status,
          statusMessage: d.statusMessage || d.status,
          error: d.error ?? null,
        });
        if (d.status === "ready" && !workspace?.ast) {
          void fetchWorkspace();
        }
      }
    });
    return () => unsub();
  }, [firebaseUser, paperId, workspace?.ast, fetchWorkspace]);

  const handleRenamePaper = async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (!trimmed || !workspace || trimmed === workspace.paper.title) return;
    setWorkspace((prev) =>
      prev ? { ...prev, paper: { ...prev.paper, title: trimmed } } : prev
    );
    try {
      await apiFetch(`/api/v1/papers/${paperId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: trimmed }),
      });
    } catch {
      // non-fatal
    }
  };

  const handleSaveFolder = async (folderName: string | null) => {
    setFolderDraft("");
    setWorkspace((prev) =>
      prev ? { ...prev, paper: { ...prev.paper, folder: folderName } } : prev
    );
    try {
      await apiFetch(`/api/v1/papers/${paperId}`, {
        method: "PATCH",
        body: JSON.stringify({ folder: folderName }),
      });
    } catch {
      // non-fatal
    }
  };

  const handleExportDownload = async (
    format: "pptx" | "latex" | "markdown" | "html" | "bibtex",
    ext: string
  ) => {
    setExportingFormat(format);
    setExportError(null);
    try {
      const { auth } = getFirebaseClient();
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/v1/papers/${paperId}/export`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ format }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(json?.error?.message || `Export failed (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = (workspace?.paper.title || "paper")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 50);
      a.href = url;
      a.download = `${slug || "paper"}${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setPaperMenuOpen(false);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExportingFormat(null);
    }
  };

  // Persist a highlight (color or analyzed action) to Firestore + optimistic local render
  const persistHighlight = useCallback(
    async (payload: {
      quote: string;
      color: HighlightColor;
      page: number;
      action: "highlight" | "explain" | "derive" | "skipped_steps" | "note";
      regions: PdfTextSelectionPayload["regions"];
    }) => {
      const tempId = `temp_${Date.now()}`;
      const optimistic: PersistedHighlight = {
        id: tempId,
        quote: payload.quote,
        color: payload.color,
        page: payload.page,
        action: payload.action,
        regions: payload.regions,
        createdAt: Date.now(),
      };
      setHighlights((prev) => [optimistic, ...prev]);

      try {
        const saved = await apiFetch<PersistedHighlight>(`/api/v1/papers/${paperId}/highlights`, {
          method: "POST",
          body: JSON.stringify({
            quote: payload.quote,
            color: payload.color,
            page: payload.page,
            action: payload.action,
            regions: payload.regions,
          }),
        });
        setHighlights((prev) => prev.map((h) => (h.id === tempId ? saved : h)));
      } catch {
        // Keep optimistic highlight visible for the session if offline/restricted
      }
    },
    [paperId]
  );

  const handleDeleteHighlight = useCallback(
    async (highlightId: string) => {
      setHighlights((prev) => prev.filter((h) => h.id !== highlightId));
      if (highlightId.startsWith("temp_")) return;
      try {
        await apiFetch(`/api/v1/papers/${paperId}/highlights/${highlightId}`, {
          method: "DELETE",
        });
      } catch {
        // ignore
      }
    },
    [paperId]
  );

  // Drag resize handlers
  const isBottom = panelPos === "bottom";

  const onDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      startCoord: isBottom ? e.clientY : e.clientX,
      startSize: isBottom ? panelHeight : panelWidth,
    };
  };

  const onDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    const { startCoord, startSize } = dragStateRef.current;
    if (isBottom) {
      const delta = startCoord - e.clientY;
      const next = Math.max(220, Math.min(window.innerHeight - 160, startSize + delta));
      setPanelHeight(next);
    } else {
      const delta = panelPos === "left" ? e.clientX - startCoord : startCoord - e.clientX;
      const next = Math.max(320, Math.min(window.innerWidth - 360, startSize + delta));
      setPanelWidth(next);
    }
  };

  const onDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const runSelectionStream = async (
    action: SelectionAction | "follow_up",
    selectedText: string,
    opts: {
      page?: number;
      regions?: PdfTextSelectionPayload["regions"];
      question?: string;
      threadId?: string;
    } = {}
  ) => {
    setPanelVisible(true);
    setActiveTab("selection");
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();

    const isFollowUp = action === "follow_up" && Boolean(opts.question);

    // Persist subtle passage underline on PDF for Explain/Derive/Steps
    if (action !== "follow_up" && opts.regions && opts.regions.length > 0) {
      void persistHighlight({
        quote: selectedText,
        color: action === "explain" ? "blue" : action === "derive" ? "pink" : "yellow",
        page: opts.page ?? currentPdfPage,
        action,
        regions: opts.regions,
      });
    }

    let resolvedThreadId = opts.threadId;

    if (isFollowUp) {
      setSelectionState((prev) =>
        prev
          ? {
              ...prev,
              streaming: true,
              error: undefined,
              followUps: [
                ...(prev.followUps ?? []),
                { q: opts.question!, answer: {}, streaming: true },
              ],
            }
          : prev
      );
    } else {
      setSelectionState({
        threadId: opts.threadId,
        selectedText,
        action,
        page: opts.page ?? currentPdfPage,
        streaming: true,
        followUps: [],
      });
    }

    try {
      await apiStream<Partial<StudyAnswer>, StudyAnswer>(
        `/api/v1/papers/${paperId}/stream/selection`,
        {
          action,
          selectedText,
          question: opts.question,
          page: opts.page ?? currentPdfPage,
          threadId: opts.threadId,
          capability,
        },
        {
          onMeta: (m) => {
            if (typeof m.threadId === "string") {
              resolvedThreadId = m.threadId;
              setSelectionState((prev) =>
                prev ? { ...prev, threadId: m.threadId as string } : prev
              );
            }
          },
          onPartial: (p) => {
            if (isFollowUp) {
              setSelectionState((prev) => {
                if (!prev) return prev;
                const list = [...(prev.followUps ?? [])];
                if (list.length > 0) {
                  list[list.length - 1] = { ...list[list.length - 1], answer: p, streaming: true };
                }
                return { ...prev, followUps: list, streaming: true };
              });
            } else {
              setSelectionState((prev) => (prev ? { ...prev, partial: p, streaming: true } : prev));
            }
          },
          onFinal: (f) => {
            if (isFollowUp) {
              let updatedFollowUps: QaTurn[] = [];
              setSelectionState((prev) => {
                if (!prev) return prev;
                const list = [...(prev.followUps ?? [])];
                if (list.length > 0) {
                  list[list.length - 1] = {
                    ...list[list.length - 1],
                    answer: f.output,
                    streaming: false,
                  };
                }
                updatedFollowUps = list;
                return { ...prev, followUps: list, streaming: false };
              });
              if (resolvedThreadId) {
                const tid = resolvedThreadId;
                setSelectionHistory((prev) =>
                  prev.map((item) =>
                    item.threadId === tid ? { ...item, followUps: updatedFollowUps } : item
                  )
                );
              }
            } else {
              setSelectionState((prev) =>
                prev ? { ...prev, final: f.output, streaming: false } : prev
              );
              const tid = resolvedThreadId || `local_${Date.now()}`;
              const newItem: SelectionHistoryItem = {
                threadId: tid,
                selectedText,
                action,
                page: opts.page ?? currentPdfPage,
                final: f.output,
                followUps: [],
                updatedAt: Date.now(),
              };
              setSelectionHistory((prev) => [
                newItem,
                ...prev.filter((item) => item.threadId !== tid),
              ]);
            }
          },
          onError: (err) => {
            setSelectionState((prev) =>
              prev ? { ...prev, error: err.message, streaming: false } : prev
            );
          },
        }
      );
      await refreshMe();
    } catch (err) {
      setSelectionState((prev) =>
        prev
          ? {
              ...prev,
              error: err instanceof ClientApiError ? err.message : "Selection analysis failed.",
              streaming: false,
            }
          : prev
      );
    }
  };

  const handleNavigateCitation = (citation: CitationRef) => {
    if (citation.kind === "page") {
      const pageNum = parseInt(citation.refId, 10);
      if (!Number.isNaN(pageNum)) {
        setJumpToPage(pageNum);
      }
      return;
    }

    if (citation.kind === "figure") {
      setSelectedFigureId(citation.refId);
      setPanelVisible(true);
      setActiveTab("figures");
      const fig = workspace?.ast?.figures.find((f) => f.id === citation.refId);
      if (fig?.page) setJumpToPage(fig.page);
      return;
    }

    if (citation.kind === "section" && workspace?.ast) {
      const sec = workspace.ast.sections.find((s) => s.id === citation.refId);
      if (sec?.pageStart) setJumpToPage(sec.pageStart);
    } else if (citation.kind === "equation" && workspace?.ast) {
      const eq = workspace.ast.equations.find((e) => e.id === citation.refId);
      if (eq?.page) setJumpToPage(eq.page);
    } else if (citation.kind === "table" && workspace?.ast) {
      const tbl = workspace.ast.tables.find((t) => t.id === citation.refId);
      if (tbl?.page) setJumpToPage(tbl.page);
    }
  };

  const handleHighlightSelection = async (color: HighlightColor) => {
    if (!pendingSelection) return;
    const sel = pendingSelection;
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();
    await persistHighlight({
      quote: sel.text,
      color,
      page: sel.page,
      action: "highlight",
      regions: sel.regions,
    });
  };

  const handleSaveSelectionNote = async () => {
    if (!pendingSelection) return;
    const sel = pendingSelection;
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();
    try {
      if (sel.regions.length > 0) {
        void persistHighlight({
          quote: sel.text,
          color: "yellow",
          page: sel.page,
          action: "note",
          regions: sel.regions,
        });
      }
      await apiFetch(`/api/v1/papers/${paperId}/notes`, {
        method: "POST",
        body: JSON.stringify({
          title: sel.text.slice(0, 60),
          content: `> ${sel.text}\n`,
          anchor: {
            quote: sel.text.slice(0, 500),
            page: sel.page,
          },
        }),
      });
      setPanelVisible(true);
      setActiveTab("notes");
      void fetchWorkspace();
    } catch {
      // non-fatal
    }
  };

  const status = liveStatus?.status ?? workspace?.paper.status;
  const tier = me?.user.tier ?? "free";

  const exportOptions: Array<{
    format: "pptx" | "latex" | "markdown" | "html" | "bibtex";
    label: string;
    ext: string;
    icon: typeof Presentation;
    locked: boolean;
  }> = [
    {
      format: "pptx",
      label: "Slide Deck",
      ext: ".pptx",
      icon: Presentation,
      locked: !hasFeature(tier, "export_pptx"),
    },
    {
      format: "latex",
      label: "LaTeX Guide",
      ext: ".tex",
      icon: FileCode2,
      locked: !hasFeature(tier, "export_latex"),
    },
    { format: "markdown", label: "Study Markdown", ext: ".md", icon: FileText, locked: false },
    { format: "html", label: "Printable HTML", ext: ".html", icon: Printer, locked: false },
    {
      format: "bibtex",
      label: "BibTeX File",
      ext: ".bib",
      icon: BookOpen,
      locked: !hasFeature(tier, "bibtex"),
    },
  ];

  return (
    <>
      <KeyboardShortcuts
        onSelectTab={(tab) => {
          setPanelVisible(true);
          setActiveTab(tab);
        }}
        onTogglePanel={() => setPanelVisible((v) => !v)}
        onToggleFocusMode={toggleFocusMode}
      />

      <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
        {/* Simpler, slightly taller (h-14) professional Paper Reader top bar */}
        {!focusMode && (
          <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border/60 bg-background px-5">
            <Tooltip content={FEATURE_TOOLTIPS["Back to dashboard"]}>
              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="-ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground ring-focus"
                aria-label="Back to dashboard"
              >
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.75}
                  aria-hidden
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                  />
                </svg>
              </button>
            </Tooltip>

            <Image
              src="/logo.png"
              alt="Know"
              width={20}
              height={20}
              className="shrink-0 rounded-[5px]"
            />
            <div className="h-4 w-px shrink-0 bg-border/70" />

            {/* Editable paper title */}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {editingTitle ? (
                <input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => void handleRenamePaper()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleRenamePaper();
                    if (e.key === "Escape") setEditingTitle(false);
                  }}
                  className="w-full max-w-lg rounded-md border border-border-strong bg-background px-2.5 py-1 text-[13.5px] font-medium text-foreground outline-none"
                />
              ) : (
                <Tooltip content="Click to rename paper">
                  <button
                    type="button"
                    onClick={() => {
                      if (!workspace?.paper.title) return;
                      setTitleDraft(workspace.paper.title);
                      setEditingTitle(true);
                    }}
                    className="max-w-full truncate rounded-md px-1.5 py-1 text-left text-[13.5px] font-medium tracking-[-0.01em] text-foreground transition-colors hover:bg-accent/50"
                  >
                    {workspace?.paper.title || "Loading paper…"}
                  </button>
                </Tooltip>
              )}

              {workspace?.paper.folder && (
                <span className="hidden shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground sm:inline-flex">
                  <Folder className="h-2.5 w-2.5" aria-hidden />
                  {workspace.paper.folder}
                </span>
              )}
            </div>

            {/* Clean, minimal right cluster */}
            <div className="flex shrink-0 items-center gap-2">
              {workspace?.ast && (
                <>
                  <Tooltip content={FEATURE_TOOLTIPS["Toggle analysis"]}>
                    <button
                      type="button"
                      onClick={() => setPanelVisible((v) => !v)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors ring-focus ${
                        panelVisible
                          ? "border-border/70 bg-muted/40 text-foreground hover:bg-accent/70"
                          : "border-border/50 bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                      }`}
                    >
                      {panelVisible ? (
                        <PanelRightClose className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <PanelRightOpen className="h-3.5 w-3.5" aria-hidden />
                      )}
                      <span className="hidden sm:inline">
                        {panelVisible ? "Hide Analysis" : "Show Analysis"}
                      </span>
                    </button>
                  </Tooltip>

                  {/* Unified Paper Actions Dropdown (Folder, Citations, Export, Focus, Shortcuts) */}
                  <div ref={paperMenuRef} className="relative">
                    <Tooltip content={FEATURE_TOOLTIPS["Paper menu"]}>
                      <button
                        type="button"
                        onClick={() => setPaperMenuOpen((v) => !v)}
                        aria-label="Paper actions menu"
                        aria-expanded={paperMenuOpen}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border/50 bg-background text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground ring-focus"
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden />
                      </button>
                    </Tooltip>

                    {paperMenuOpen && (
                      <div className="absolute right-0 top-full z-50 mt-2 w-64 space-y-3 rounded-xl border border-border/70 bg-popover p-3 text-popover-foreground shadow-[var(--shadow-lg)]">
                        {/* Folder */}
                        <div className="space-y-1.5">
                          <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                            Folder
                          </p>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (folderDraft.trim()) void handleSaveFolder(folderDraft.trim());
                            }}
                            className="flex gap-1.5"
                          >
                            <input
                              value={folderDraft}
                              onChange={(e) => setFolderDraft(e.target.value)}
                              placeholder={workspace.paper.folder || "Assign folder…"}
                              className="min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 py-1 text-[12px] outline-none focus:border-border-strong"
                            />
                            <button
                              type="submit"
                              className="rounded-md bg-foreground px-2.5 py-1 text-[11px] font-medium text-background"
                            >
                              Set
                            </button>
                          </form>
                          {workspace.paper.folder && (
                            <button
                              type="button"
                              onClick={() => void handleSaveFolder(null)}
                              className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              Remove from &ldquo;{workspace.paper.folder}&rdquo;
                            </button>
                          )}
                        </div>

                        <div className="h-px bg-border/60" />

                        {/* Export & Citation */}
                        <div className="space-y-0.5">
                          <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/75">
                            Export &amp; Citations
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setPaperMenuOpen(false);
                              setBibtexOpen(true);
                            }}
                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] text-foreground/90 transition-colors hover:bg-accent"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Quote className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                              View BibTeX citation
                            </span>
                            <span className="font-mono text-[10.5px] text-muted-foreground">
                              .bib
                            </span>
                          </button>

                          {exportOptions.map((opt) => {
                            const Icon = opt.icon;
                            return (
                              <button
                                key={opt.format}
                                type="button"
                                disabled={opt.locked || exportingFormat !== null}
                                onClick={() => void handleExportDownload(opt.format, opt.ext)}
                                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <span className="inline-flex items-center gap-2">
                                  <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                                  {exportingFormat === opt.format ? "Exporting…" : opt.label}
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground">
                                  {opt.ext}
                                  {opt.locked ? (
                                    <Lock className="h-3 w-3" aria-hidden />
                                  ) : (
                                    <Download className="h-3 w-3 opacity-60" aria-hidden />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                          {exportError && (
                            <p className="px-2 pt-1 text-[11px] text-destructive">{exportError}</p>
                          )}
                        </div>

                        <div className="h-px bg-border/60" />

                        {/* Reading controls */}
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPaperMenuOpen(false);
                              toggleFocusMode();
                            }}
                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] text-foreground/90 transition-colors hover:bg-accent"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Maximize2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                              Focus mode
                            </span>
                            <kbd className="font-mono text-[10px] text-muted-foreground">⌘⇧F</kbd>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPaperMenuOpen(false);
                              document.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }));
                            }}
                            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] text-foreground/90 transition-colors hover:bg-accent"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Keyboard className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                              Keyboard shortcuts
                            </span>
                            <kbd className="font-mono text-[10px] text-muted-foreground">?</kbd>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              <ThemeToggle />
              <UserMenu />
            </div>
          </header>
        )}

        {/* Main Content Area — PDF-only Reader + Resizable/Dockable Study Pane */}
        {loadError ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="max-w-md rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-center text-sm text-destructive">
              <AlertCircle className="mx-auto mb-2 h-6 w-6" />
              {loadError}
            </div>
          </div>
        ) : status && status !== "ready" ? (
          status === "failed" ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle className="h-8 w-8 text-destructive" />
              <h2 className="text-lg font-semibold tracking-tight">Paper processing failed</h2>
              <p className="max-w-md text-xs text-muted-foreground">
                {liveStatus?.error || "Could not parse this PDF. Please try again or re-upload."}
              </p>
              <div className="mt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setLiveStatus({
                        status: "queued",
                        statusMessage: "Retrying academic OCR…",
                        error: null,
                      });
                      await apiFetch(`/api/v1/papers/${paperId}/ingest`, { method: "POST" });
                    } catch (err) {
                      setLiveStatus({
                        status: "failed",
                        statusMessage: "Retry failed",
                        error: err instanceof Error ? err.message : "Could not retry OCR.",
                      });
                    }
                  }}
                  className="rounded-md bg-foreground px-4 py-2 text-xs font-medium text-background transition-opacity hover:opacity-90"
                >
                  Retry OCR
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/library")}
                  className="rounded-md border border-border px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                >
                  Back to Library
                </button>
              </div>
            </div>
          ) : (
            <PaperLoadingScreen
              title="Preparing your paper"
              subtitle={liveStatus?.statusMessage || "Extracting text, equations, and figures…"}
            />
          )
        ) : !workspace?.ast || !workspace.pdfUrl ? (
          <PaperLoadingScreen
            title="Opening paper"
            subtitle="Loading PDF and study tools…"
          />
        ) : (
          <div
            className={`flex min-h-0 flex-1 overflow-hidden ${isBottom ? "flex-col" : "flex-row"}`}
          >
            {/* Native-feel continuous PDF Reader Column */}
            <div
              className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
              style={{ order: panelPos === "left" ? 3 : 1 }}
            >
              <div className="min-w-0 flex-1 overflow-hidden">
                <PdfViewer
                  pdfUrl={workspace.pdfUrl}
                  targetPage={jumpToPage}
                  outline={workspace.ast.sections.map((s) => ({
                    id: s.id,
                    label: s.number ? `${s.number} ${s.title}` : s.title,
                    page: s.pageStart,
                    level: s.level,
                  }))}
                  highlights={highlights}
                  onPageChange={(p) => {
                    setCurrentPdfPage(p);
                    if (jumpToPage === p) setJumpToPage(null);
                  }}
                  onTextSelected={(sel) => setPendingSelection(sel)}
                  onSelectionClear={() => setPendingSelection(null)}
                  onDeleteHighlight={handleDeleteHighlight}
                  onReopenHighlight={(hl) => {
                    const normalized = hl.quote.trim().toLowerCase();
                    const saved = selectionHistory.find(
                      (item) =>
                        item.selectedText.trim().toLowerCase() === normalized ||
                        item.selectedText.trim().toLowerCase().includes(normalized) ||
                        normalized.includes(item.selectedText.trim().toLowerCase())
                    );
                    if (saved) {
                      setPanelVisible(true);
                      setActiveTab("selection");
                      setSelectionState({
                        threadId: saved.threadId,
                        selectedText: saved.selectedText,
                        action: saved.action,
                        page: saved.page,
                        streaming: false,
                        final: saved.final,
                        followUps: saved.followUps ?? [],
                      });
                      return;
                    }
                    void runSelectionStream("explain", hl.quote, { page: hl.page });
                  }}
                />
              </div>
            </div>

            {/* Draggable Resize Handle */}
            {panelVisible && (
              <div
                onPointerDown={onDragStart}
                onPointerMove={onDragMove}
                onPointerUp={onDragEnd}
                onPointerCancel={onDragEnd}
                onLostPointerCapture={onDragEnd}
                role="separator"
                aria-orientation={isBottom ? "horizontal" : "vertical"}
                aria-label="Resize analysis panel"
                style={{ order: 2 }}
                className={`drag-handle group relative z-10 flex shrink-0 items-center justify-center ${
                  isBottom ? "h-2.5 w-full cursor-row-resize" : "h-full w-2 cursor-col-resize"
                }`}
              >
                <div
                  className={`pointer-events-none rounded-full bg-foreground/10 transition-colors group-hover:bg-foreground/30 ${
                    isBottom ? "h-[2px] w-10" : "h-10 w-[2px]"
                  }`}
                />
              </div>
            )}

            {/* Dockable, Resizable Study Analysis Pane */}
            {panelVisible && (
              <div
                className={`relative z-20 shrink-0 overflow-hidden ${
                  isBottom
                    ? "border-t border-border bg-background"
                    : panelPos === "right"
                      ? "know-reader-analysis-shell know-reader-analysis-shell-right"
                      : "know-reader-analysis-shell know-reader-analysis-shell-left"
                }`}
                style={{
                  order: panelPos === "left" ? 1 : 3,
                  ...(isBottom ? { height: panelHeight } : { width: panelWidth }),
                }}
              >
                <AnalysisPane
                  paperId={paperId}
                  ast={workspace.ast}
                  figureUrls={workspace.figureUrls}
                  tier={tier}
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  capability={capability}
                  onCapabilityChange={setCapability}
                  selectionState={selectionState}
                  selectionHistory={selectionHistory}
                  onSelectHistoryItem={(item) => {
                    setSelectionState({
                      threadId: item.threadId,
                      selectedText: item.selectedText,
                      action: item.action,
                      page: item.page,
                      streaming: false,
                      final: item.final,
                      followUps: item.followUps ?? [],
                    });
                  }}
                  hasHighlights={highlights.length > 0}
                  onFollowUpSelection={async (question) => {
                    if (!selectionState) return;
                    await runSelectionStream("follow_up", selectionState.selectedText, {
                      question,
                      threadId: selectionState.threadId,
                      page: selectionState.page,
                    });
                  }}
                  initialAnalyses={workspace.analyses}
                  initialNotes={workspace.notes}
                  initialQaTurns={initialQaTurns}
                  initialQaThreadId={initialQaThreadId}
                  initialFigureAnalyses={initialFigureAnalyses}
                  selectedFigureId={selectedFigureId}
                  onSelectFigureId={setSelectedFigureId}
                  onNavigateCitation={handleNavigateCitation}
                  onRefreshUsage={refreshMe}
                  panelPosition={panelPos}
                  onCyclePosition={cyclePanelPosition}
                  onOpenCitations={() => setBibtexOpen(true)}
                />
              </div>
            )}
          </div>
        )}

        {/* Focus mode floating exit & panel chip */}
        {focusMode && (
          <div className="fixed bottom-4 right-4 z-50 flex items-center gap-1.5 rounded-lg border border-border/60 bg-popover/95 px-2 py-1 text-[11px] shadow-[var(--shadow-md)] backdrop-blur-sm">
            <button
              type="button"
              onClick={() => setPanelVisible((v) => !v)}
              className="rounded px-2 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {panelVisible ? "Hide Analysis" : "Show Analysis"}
            </button>
            <div className="h-3.5 w-px bg-border" />
            <button
              type="button"
              onClick={toggleFocusMode}
              className="inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-foreground transition-colors hover:bg-accent"
            >
              <Minimize2 className="h-3 w-3" aria-hidden />
              Exit focus (Esc)
            </button>
          </div>
        )}
      </div>

      <SelectionToolbar
        selectedText={pendingSelection?.text || ""}
        hasMath={pendingSelection ? selectionLooksLikeMath(pendingSelection.text) : false}
        rect={pendingSelection?.rect}
        onAction={(action) => {
          if (!pendingSelection) return;
          void runSelectionStream(action, pendingSelection.text, {
            page: pendingSelection.page,
            regions: pendingSelection.regions,
          });
        }}
        onHighlight={(color) => void handleHighlightSelection(color)}
        onSaveNote={() => void handleSaveSelectionNote()}
        onDismiss={() => setPendingSelection(null)}
      />

      <BibtexModal
        open={bibtexOpen}
        onClose={() => setBibtexOpen(false)}
        bibtex={workspace?.ast?.bibtex || ""}
        label={workspace?.paper.title || "Current paper"}
        count={workspace?.ast?.bibtex ? 1 : 0}
      />
    </>
  );
}
