"use client";

import Image from "next/image";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import {
  AlertCircle,
  BookOpen,
  Columns2,
  FileText,
  Folder,
  ListTree,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { BibtexModal } from "@/components/ui/BibtexModal";
import { PaperLoadingScreen } from "@/components/paper/PaperLoadingScreen";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import type { Capability } from "@/lib/billing/tiers";
import type { PaperAST, PaperDoc } from "@/lib/paper/schema";
import type { CitationRef, StudyAnswer } from "@/lib/server/ai/schemas";
import { MarkdownReader } from "@/components/reader/MarkdownReader";
import { PdfViewer } from "@/components/reader/PdfViewer";
import {
  SelectionToolbar,
  type HighlightColor,
  type SelectionAction,
} from "@/components/reader/SelectionToolbar";
import {
  DEFAULT_READER_PREFS,
  ReaderFontMenu,
  type ReaderPrefs,
} from "@/components/reader/ReaderFontMenu";
import { KeyboardShortcuts } from "@/components/reader/KeyboardShortcuts";
import { ExportMenu } from "@/components/export/ExportMenu";
import {
  AnalysisPane,
  type AnalysisTab,
  type NoteItem,
  type PanelPosition,
  type SelectionState,
} from "@/components/analysis/AnalysisPane";

interface PaperWorkspaceResponse {
  paper: PaperDoc;
  pdfUrl: string | null;
  ast: PaperAST | null;
  figureUrls: Record<string, string>;
  analyses: Record<string, { structured?: unknown }>;
  notes: NoteItem[];
}

const READER_PREFS_KEY = "know-reader-prefs:v1";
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
  const [liveStatus, setLiveStatus] = useState<{
    status: PaperDoc["status"];
    statusMessage: string;
    error: string | null;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [readerMode, setReaderMode] = useState<"markdown" | "pdf" | "split">("markdown");
  const [readerPrefs, setReaderPrefs] = useState<ReaderPrefs>(DEFAULT_READER_PREFS);
  const [showOutline, setShowOutline] = useState(false);
  const [pdfPage, setPdfPage] = useState(1);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);

  // v1 Resizable + Dockable Analysis Panel state
  const [panelVisible, setPanelVisible] = useState(true);
  const [panelPos, setPanelPos] = useState<PanelPosition>("right");
  const [panelWidth, setPanelWidth] = useState(420);
  const [panelHeight, setPanelHeight] = useState(340);
  const [focusMode, setFocusMode] = useState(false);
  const dragStateRef = useRef<{ startCoord: number; startSize: number } | null>(null);

  // Header controls: editable title, folder picker, BibTeX modal
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [folderDraft, setFolderDraft] = useState("");
  const [bibtexOpen, setBibtexOpen] = useState(false);
  const folderRef = useRef<HTMLDivElement>(null);

  // Analysis & selection state
  const [activeTab, setActiveTab] = useState<AnalysisTab>("summary");
  const [capability, setCapability] = useState<Capability>("fast");
  const [selectedFigureId, setSelectedFigureId] = useState<string | null>(null);
  const [pendingSelection, setPendingSelection] = useState<{
    text: string;
    sectionId?: string;
    rect?: { top: number; left: number; width: number; bottom: number };
  } | null>(null);
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);

  // Hydrate persisted reader prefs & panel position
  useEffect(() => {
    try {
      const rawPrefs = window.localStorage.getItem(READER_PREFS_KEY);
      if (rawPrefs) setReaderPrefs({ ...DEFAULT_READER_PREFS, ...JSON.parse(rawPrefs) });
      const rawPos = window.localStorage.getItem(PANEL_POS_KEY);
      if (rawPos === "right" || rawPos === "bottom" || rawPos === "left") {
        setPanelPos(rawPos);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateReaderPrefs = useCallback((next: ReaderPrefs) => {
    setReaderPrefs(next);
    try {
      window.localStorage.setItem(READER_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore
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

  // Close folder menu on outside click / Escape
  useEffect(() => {
    if (!folderMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (folderRef.current && !folderRef.current.contains(e.target as Node)) {
        setFolderMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFolderMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [folderMenuOpen]);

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

  // Listen in real time for OCR status transitions -> auto-reload workspace once ready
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
    setFolderMenuOpen(false);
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
      const next = Math.max(200, Math.min(window.innerHeight - 160, startSize + delta));
      setPanelHeight(next);
    } else {
      const delta = panelPos === "left" ? e.clientX - startCoord : startCoord - e.clientX;
      const next = Math.max(300, Math.min(window.innerWidth - 320, startSize + delta));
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
    opts: { sectionId?: string; question?: string; threadId?: string } = {}
  ) => {
    setPanelVisible(true);
    setActiveTab("selection");
    setPendingSelection(null);
    setSelectionState({
      threadId: opts.threadId,
      selectedText,
      action,
      streaming: true,
    });

    try {
      await apiStream<Partial<StudyAnswer>, StudyAnswer>(
        `/api/v1/papers/${paperId}/stream/selection`,
        {
          action,
          selectedText,
          sectionId: opts.sectionId,
          question: opts.question,
          threadId: opts.threadId,
          capability,
        },
        {
          onMeta: (m) => {
            if (typeof m.threadId === "string") {
              setSelectionState((prev) =>
                prev ? { ...prev, threadId: m.threadId as string } : prev
              );
            }
          },
          onPartial: (p) => {
            setSelectionState((prev) => (prev ? { ...prev, partial: p, streaming: true } : prev));
          },
          onFinal: (f) => {
            setSelectionState((prev) =>
              prev ? { ...prev, final: f.output, streaming: false } : prev
            );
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
        setPdfPage(pageNum);
        if (readerMode === "markdown") setReaderMode("split");
      }
      return;
    }

    if (citation.kind === "figure") {
      setSelectedFigureId(citation.refId);
      const el = document.getElementById(citation.refId);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    let targetSectionId = citation.refId;
    if (citation.kind === "equation" && workspace?.ast) {
      const eq = workspace.ast.equations.find((e) => e.id === citation.refId);
      if (eq) targetSectionId = eq.sectionId;
    } else if (citation.kind === "table" && workspace?.ast) {
      const tbl = workspace.ast.tables.find((t) => t.id === citation.refId);
      if (tbl) targetSectionId = tbl.sectionId;
    }

    setHighlightedSectionId(targetSectionId);
    const el = document.getElementById(targetSectionId);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => setHighlightedSectionId(null), 2600);
  };

  const handleHighlightSelection = async (color: HighlightColor) => {
    if (!pendingSelection) return;
    try {
      await apiFetch(`/api/v1/papers/${paperId}/highlights`, {
        method: "POST",
        body: JSON.stringify({
          quote: pendingSelection.text,
          sectionId: pendingSelection.sectionId ?? null,
          page: pdfPage,
          color,
        }),
      });
    } finally {
      setPendingSelection(null);
    }
  };

  const handleSaveSelectionNote = async () => {
    if (!pendingSelection) return;
    try {
      await apiFetch(`/api/v1/papers/${paperId}/notes`, {
        method: "POST",
        body: JSON.stringify({
          title: pendingSelection.text.slice(0, 60),
          content: `> ${pendingSelection.text}\n`,
          anchor: {
            quote: pendingSelection.text.slice(0, 500),
            sectionId: pendingSelection.sectionId,
            page: pdfPage,
          },
        }),
      });
      setPanelVisible(true);
      setActiveTab("notes");
      void fetchWorkspace();
    } finally {
      setPendingSelection(null);
    }
  };

  const status = liveStatus?.status ?? workspace?.paper.status;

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
        {/* Single sleek v1 h-12 reader header (no double navbar!) */}
        {!focusMode && (
          <header className="relative z-30 flex h-12 shrink-0 items-center gap-2 border-b border-border/50 bg-background px-4">
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="-ml-1 shrink-0 rounded-md p-1 text-muted-foreground/80 transition-colors hover:text-foreground ring-focus"
              aria-label="Back to dashboard"
              title="Back to dashboard"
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
            <Image
              src="/logo.png"
              alt="Know"
              width={18}
              height={18}
              className="shrink-0 rounded-md opacity-90"
            />
            <div className="mx-0.5 h-3.5 w-px shrink-0 bg-border/70" />

            {/* Editable paper title */}
            <div className="flex min-w-0 flex-1 items-center">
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
                  className="w-full max-w-md rounded border border-border-strong bg-background px-2 py-0.5 text-[13px] font-medium text-foreground outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!workspace?.paper.title) return;
                    setTitleDraft(workspace.paper.title);
                    setEditingTitle(true);
                  }}
                  title="Click to rename paper"
                  className="max-w-full truncate rounded px-1 py-0.5 text-left text-[13px] font-medium tracking-[-0.005em] text-foreground transition-colors hover:bg-accent/50"
                >
                  {workspace?.paper.title || "Loading paper…"}
                </button>
              )}
            </div>

            {workspace?.ast && (
              <div className="flex shrink-0 items-center gap-1.5">
                {/* Folder assignment */}
                <div ref={folderRef} className="relative hidden md:block">
                  <button
                    type="button"
                    onClick={() => setFolderMenuOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground/90"
                    title="Assign to folder"
                  >
                    <Folder className="h-3.5 w-3.5" aria-hidden />
                    <span className="max-w-[90px] truncate">
                      {workspace.paper.folder || "No folder"}
                    </span>
                  </button>
                  {folderMenuOpen && (
                    <div className="absolute right-0 top-full z-50 mt-1 w-56 space-y-1.5 rounded-lg border border-border/60 bg-popover p-2 shadow-[var(--shadow-md)]">
                      <button
                        type="button"
                        onClick={() => void handleSaveFolder(null)}
                        className={`w-full rounded-md px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                          !workspace.paper.folder ? "bg-accent font-medium" : "hover:bg-accent/50"
                        }`}
                      >
                        Unfiled
                      </button>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (folderDraft.trim()) void handleSaveFolder(folderDraft.trim());
                        }}
                        className="flex gap-1 border-t border-border/50 pt-1.5"
                      >
                        <input
                          value={folderDraft}
                          onChange={(e) => setFolderDraft(e.target.value)}
                          placeholder="Folder name…"
                          className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-[11.5px] outline-none focus:border-border-strong"
                        />
                        <button
                          type="submit"
                          className="rounded-md bg-foreground px-2 py-1 text-[11px] font-medium text-background"
                        >
                          Save
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                {/* Outline toggle */}
                <button
                  type="button"
                  onClick={() => setShowOutline((v) => !v)}
                  title="Toggle section outline"
                  aria-pressed={showOutline}
                  className={`hidden items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors lg:inline-flex ${
                    showOutline
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }`}
                >
                  <ListTree className="h-3.5 w-3.5" aria-hidden />
                  Outline
                </button>

                {/* Markdown / PDF / Split segmented pill */}
                <div className="inline-flex rounded-md border border-border/60 bg-muted/40 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setReaderMode("markdown")}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                      readerMode === "markdown"
                        ? "bg-background text-foreground shadow-[var(--shadow-xs)]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <BookOpen className="h-3 w-3" aria-hidden />
                    <span className="hidden sm:inline">Markdown</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReaderMode("pdf")}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                      readerMode === "pdf"
                        ? "bg-background text-foreground shadow-[var(--shadow-xs)]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <FileText className="h-3 w-3" aria-hidden />
                    <span className="hidden sm:inline">PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReaderMode("split")}
                    className={`hidden items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors xl:inline-flex ${
                      readerMode === "split"
                        ? "bg-background text-foreground shadow-[var(--shadow-xs)]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Columns2 className="h-3 w-3" aria-hidden />
                    Split
                  </button>
                </div>

                {/* v1 Aa ReaderFontMenu */}
                <ReaderFontMenu prefs={readerPrefs} onChange={updateReaderPrefs} />

                {/* Citations (BibTeX modal) */}
                <button
                  type="button"
                  onClick={() => setBibtexOpen(true)}
                  className="hidden items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground sm:inline-flex"
                  title="Export BibTeX citation"
                >
                  Citation
                </button>

                {/* Phase 2 Exports */}
                <ExportMenu
                  paperId={paperId}
                  paperTitle={workspace.paper.title}
                  tier={me?.user.tier ?? "free"}
                />

                {/* Show / Hide Analysis */}
                <button
                  type="button"
                  onClick={() => setPanelVisible((v) => !v)}
                  className={`shrink-0 px-1.5 text-[11.5px] font-medium transition-colors ${
                    panelVisible
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground/90"
                  }`}
                >
                  {panelVisible ? "Hide Analysis" : "Show Analysis"}
                </button>

                {/* Focus Mode */}
                <button
                  type="button"
                  onClick={toggleFocusMode}
                  title="Focus mode (⌘⇧F)"
                  aria-label="Enter focus mode"
                  className="shrink-0 rounded-md p-1 text-muted-foreground/75 transition-colors hover:text-foreground ring-focus"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            )}

            <ThemeToggle />
            <UserMenu />
          </header>
        )}

        {/* Main Content Area */}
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
              <h2 className="text-lg font-semibold tracking-tight">OCR processing failed</h2>
              <p className="max-w-md text-xs text-muted-foreground">
                {liveStatus?.error || "Could not parse this PDF. Please try re-uploading."}
              </p>
            </div>
          ) : (
            <PaperLoadingScreen
              title="Preparing your paper"
              subtitle={liveStatus?.statusMessage || "Running academic OCR and indexing sections…"}
            />
          )
        ) : !workspace?.ast ? (
          <PaperLoadingScreen
            title="Opening paper"
            subtitle="Loading manuscript and study tools…"
          />
        ) : (
          <div
            className={`flex min-h-0 flex-1 overflow-hidden ${isBottom ? "flex-col" : "flex-row"}`}
          >
            {/* Reader Column */}
            <div
              className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-background"
              style={{ order: panelPos === "left" ? 3 : 1 }}
            >
              {/* Collapsible Section Outline */}
              {showOutline && !focusMode && (
                <nav
                  aria-label="Paper outline"
                  className="hidden w-52 shrink-0 overflow-y-auto border-r border-border/50 bg-card/50 p-3 lg:block"
                >
                  <div className="mb-2 flex items-center justify-between px-2 py-1">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Contents
                    </span>
                    <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
                      {workspace.ast.sections.length}
                    </span>
                  </div>
                  <ul className="space-y-0.5 text-[12px]">
                    {workspace.ast.sections.map((s) => {
                      const active = highlightedSectionId === s.id;
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() =>
                              handleNavigateCitation({
                                kind: "section",
                                refId: s.id,
                                label: s.title,
                              })
                            }
                            className={`w-full truncate rounded-md px-2 py-1.5 text-left transition-colors ${
                              active
                                ? "bg-accent font-medium text-foreground"
                                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                            }`}
                            style={{ paddingLeft: `${Math.min(3, s.level - 1) * 10 + 8}px` }}
                          >
                            {s.number && (
                              <span className="mr-1.5 font-mono text-[10.5px] tabular-nums opacity-70">
                                {s.number}
                              </span>
                            )}
                            {s.title}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              )}

              {(readerMode === "markdown" || readerMode === "split") && (
                <div className="min-w-0 flex-1 overflow-y-auto">
                  <MarkdownReader
                    ast={workspace.ast}
                    figureUrls={workspace.figureUrls}
                    readerPrefs={readerPrefs}
                    highlightedSectionId={highlightedSectionId}
                    onTextSelected={(sel) => setPendingSelection(sel)}
                    onInspectFigure={(figId) => {
                      setSelectedFigureId(figId);
                      setPanelVisible(true);
                      setActiveTab("figures");
                    }}
                  />
                </div>
              )}

              {(readerMode === "pdf" || readerMode === "split") && workspace.pdfUrl && (
                <div className="min-w-0 flex-1 border-l border-border">
                  <PdfViewer
                    pdfUrl={workspace.pdfUrl}
                    initialPage={pdfPage}
                    onPageChange={setPdfPage}
                  />
                </div>
              )}
            </div>

            {/* v1 Draggable Resize Handle */}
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
                  tier={me?.user.tier ?? "free"}
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  capability={capability}
                  onCapabilityChange={setCapability}
                  selectionState={selectionState}
                  onFollowUpSelection={async (question) => {
                    if (!selectionState) return;
                    await runSelectionStream("follow_up", selectionState.selectedText, {
                      question,
                      threadId: selectionState.threadId,
                    });
                  }}
                  initialAnalyses={workspace.analyses}
                  initialNotes={workspace.notes}
                  selectedFigureId={selectedFigureId}
                  onSelectFigureId={setSelectedFigureId}
                  onNavigateCitation={handleNavigateCitation}
                  onRefreshUsage={refreshMe}
                  panelPosition={panelPos}
                  onCyclePosition={cyclePanelPosition}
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
        rect={pendingSelection?.rect}
        onAction={(action) => {
          if (!pendingSelection) return;
          void runSelectionStream(action, pendingSelection.text, {
            sectionId: pendingSelection.sectionId,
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
