"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { doc, onSnapshot } from "firebase/firestore";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Columns2,
  Copy,
  FileText,
  ListTree,
  Loader2,
  Type,
} from "lucide-react";
import { Navbar } from "@/components/ui/Navbar";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch, apiStream, ClientApiError } from "@/lib/client/api";
import type { Capability } from "@/lib/billing/tiers";
import type { PaperAST, PaperDoc } from "@/lib/paper/schema";
import type { CitationRef, StudyAnswer } from "@/lib/server/ai/schemas";
import { MarkdownReader } from "@/components/reader/MarkdownReader";
import { PdfViewer } from "@/components/reader/PdfViewer";
import { SelectionToolbar, type SelectionAction } from "@/components/reader/SelectionToolbar";
import { ExportMenu } from "@/components/export/ExportMenu";
import {
  AnalysisPane,
  type AnalysisTab,
  type NoteItem,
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

export default function PaperWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: paperId } = use(params);
  const { firebaseUser, me, refreshMe } = useAuth();

  const [workspace, setWorkspace] = useState<PaperWorkspaceResponse | null>(null);
  const [liveStatus, setLiveStatus] = useState<{
    status: PaperDoc["status"];
    statusMessage: string;
    error: string | null;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [readerMode, setReaderMode] = useState<"markdown" | "pdf" | "split">("markdown");
  const [fontFamily, setFontFamily] = useState<"serif" | "sans">("serif");
  const [showOutline, setShowOutline] = useState(true);
  const [pdfPage, setPdfPage] = useState(1);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);
  const [copiedBibtex, setCopiedBibtex] = useState(false);

  const [activeTab, setActiveTab] = useState<AnalysisTab>("summary");
  const [capability, setCapability] = useState<Capability>("fast");
  const [selectedFigureId, setSelectedFigureId] = useState<string | null>(null);
  const [pendingSelection, setPendingSelection] = useState<{
    text: string;
    sectionId?: string;
  } | null>(null);
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);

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

  const runSelectionStream = async (
    action: SelectionAction | "follow_up",
    selectedText: string,
    opts: { sectionId?: string; question?: string; threadId?: string } = {}
  ) => {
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

  const copyBibtex = async () => {
    if (!workspace?.ast?.bibtex) return;
    await navigator.clipboard.writeText(workspace.ast.bibtex);
    setCopiedBibtex(true);
    setTimeout(() => setCopiedBibtex(false), 2000);
  };

  const handleHighlightSelection = async () => {
    if (!pendingSelection) return;
    try {
      await apiFetch(`/api/v1/papers/${paperId}/highlights`, {
        method: "POST",
        body: JSON.stringify({
          quote: pendingSelection.text,
          sectionId: pendingSelection.sectionId ?? null,
          page: pdfPage,
          color: "yellow",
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
      setActiveTab("notes");
      void fetchWorkspace();
    } finally {
      setPendingSelection(null);
    }
  };

  const status = liveStatus?.status ?? workspace?.paper.status;

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Navbar />

      {/* Workspace Toolbar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/library"
            className="inline-flex items-center gap-1 rounded-sm border border-border bg-background px-2 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Library
          </Link>
          <span className="truncate font-semibold text-foreground">
            {workspace?.paper.title || "Loading paper…"}
          </span>
        </div>

        {workspace?.ast && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowOutline((v) => !v)}
              title="Toggle outline"
              className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 font-medium transition-colors ${
                showOutline
                  ? "border-blueprint bg-blueprint text-blueprint-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <ListTree className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Outline</span>
            </button>

            <div className="inline-flex border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setReaderMode("markdown")}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 font-medium transition-colors ${
                  readerMode === "markdown"
                    ? "bg-blueprint text-blueprint-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <BookOpen className="h-3 w-3" />
                Markdown
              </button>
              <button
                type="button"
                onClick={() => setReaderMode("pdf")}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 font-medium transition-colors ${
                  readerMode === "pdf"
                    ? "bg-blueprint text-blueprint-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileText className="h-3 w-3" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => setReaderMode("split")}
                className={`hidden items-center gap-1 px-2.5 py-0.5 font-medium transition-colors lg:inline-flex ${
                  readerMode === "split"
                    ? "bg-blueprint text-blueprint-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Columns2 className="h-3 w-3" />
                Split
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFontFamily((f) => (f === "serif" ? "sans" : "serif"))}
              title={fontFamily === "serif" ? "Switch to sans-serif reading face" : "Switch to STIX serif reading face"}
              aria-label="Toggle reading font"
              className="inline-flex items-center gap-1 rounded-sm border border-border bg-background px-2 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Type className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void copyBibtex()}
              className="inline-flex items-center gap-1 rounded-sm border border-border bg-background px-2.5 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {copiedBibtex ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{copiedBibtex ? "Copied" : "BibTeX"}</span>
            </button>

            <ExportMenu
              paperId={paperId}
              paperTitle={workspace.paper.title}
              tier={me?.user.tier ?? "free"}
            />
          </div>
        )}
      </div>

      {/* Main Content */}
      {loadError ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-md border border-destructive/40 bg-destructive/10 p-6 text-center text-sm text-destructive">
            <AlertCircle className="mx-auto mb-2 h-6 w-6" />
            {loadError}
          </div>
        </div>
      ) : status && status !== "ready" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          {status === "failed" ? (
            <>
              <AlertCircle className="h-8 w-8 text-destructive" />
              <h2 className="text-lg font-bold tracking-tight">OCR processing failed</h2>
              <p className="max-w-md text-xs text-muted-foreground">
                {liveStatus?.error || "Could not parse this PDF. Please try re-uploading."}
              </p>
            </>
          ) : (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-amber" />
              <h2 className="text-lg font-bold tracking-tight">Preparing your paper…</h2>
              <p className="font-mono text-xs text-muted-foreground">
                {liveStatus?.statusMessage || "Running Datalab Marker OCR and indexing sections"}
              </p>
            </>
          )}
        </div>
      ) : !workspace?.ast ? (
        <div className="flex flex-1 items-center justify-center font-mono text-xs text-muted-foreground">
          Loading study workspace…
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Collapsible Section Outline with subtle optical drafting ticks */}
          {showOutline && (
            <nav
              aria-label="Paper outline"
              className="drafting-ruler-light hidden w-60 shrink-0 overflow-y-auto border-r border-border bg-card py-4 pl-5 pr-3 lg:block"
            >
              <div className="mb-3 flex items-center justify-between border-b border-border pb-2 px-1">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Index
                </span>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {workspace.ast.sections.length} sec
                </span>
              </div>
              <ul className="space-y-0.5 text-xs">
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
                        className={`w-full truncate rounded-sm px-2 py-1.5 text-left transition-colors ${
                          active
                            ? "bg-amber-wash font-semibold text-foreground"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground"
                        }`}
                        style={{ paddingLeft: `${Math.min(3, s.level - 1) * 10 + 8}px` }}
                      >
                        {s.number && (
                          <span className="mr-1.5 font-mono text-[11px] tabular-nums opacity-75">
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

          {/* Reader Pane */}
          <div className="flex min-w-0 flex-1 overflow-hidden bg-surface">
            {(readerMode === "markdown" || readerMode === "split") && (
              <div className="min-w-0 flex-1 overflow-y-auto">
                <MarkdownReader
                  ast={workspace.ast}
                  figureUrls={workspace.figureUrls}
                  fontFamily={fontFamily}
                  highlightedSectionId={highlightedSectionId}
                  onTextSelected={(sel) => setPendingSelection(sel)}
                  onInspectFigure={(figId) => {
                    setSelectedFigureId(figId);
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

          {/* Right-hand Study Analysis Pane */}
          <div className="w-[380px] shrink-0 xl:w-[440px]">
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
            />
          </div>
        </div>
      )}

      <SelectionToolbar
        selectedText={pendingSelection?.text || ""}
        onAction={(action) => {
          if (!pendingSelection) return;
          void runSelectionStream(action, pendingSelection.text, {
            sectionId: pendingSelection.sectionId,
          });
        }}
        onHighlight={() => void handleHighlightSelection()}
        onSaveNote={() => void handleSaveSelectionNote()}
        onDismiss={() => setPendingSelection(null)}
      />
    </div>
  );
}
