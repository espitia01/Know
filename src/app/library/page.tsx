"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Folder,
  FolderPlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { UserMenu } from "@/components/ui/UserMenu";
import { BibtexModal } from "@/components/ui/BibtexModal";
import { GoogleDriveImportButton } from "@/components/upload/GoogleDriveImportButton";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFirebaseClient } from "@/lib/firebase/client";
import { apiFetch } from "@/lib/client/api";
import { generateBibtex } from "@/lib/paper/bibtex";
import type { PaperDoc } from "@/lib/paper/schema";

interface WorkspaceSummary {
  id: string;
  name: string;
  description?: string;
  paperIds: string[];
}

function buildFallbackBibtex(paper: PaperDoc): string {
  return generateBibtex({
    title: paper.title || "Untitled",
    authors: (paper.authors ?? []).map((a) => (typeof a === "string" ? { name: a } : a)),
    year: paper.year ?? undefined,
    venue: paper.venue ?? undefined,
    doi: paper.doi ?? undefined,
  });
}

export default function LibraryPage() {
  const router = useRouter();
  const { firebaseUser, loading, refreshMe } = useAuth();
  const [papers, setPapers] = useState<PaperDoc[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [sidebarTab, setSidebarTab] = useState<"folders" | "workspaces">("folders");
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [customFolders, setCustomFolders] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("know-custom-folders:v1");
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [deleteFolderConfirm, setDeleteFolderConfirm] = useState<string | null>(null);
  const [confirmDeletePaperId, setConfirmDeletePaperId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedPapers, setSelectedPapers] = useState<Set<string>>(new Set());
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [movingPaperId, setMovingPaperId] = useState<string | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bibtexModal, setBibtexModal] = useState<{
    open: boolean;
    bibtex: string;
    label: string;
    count: number;
  }>({ open: false, bibtex: "", label: "", count: 0 });
  const dragPaperRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem("know-custom-folders:v1", JSON.stringify(customFolders));
    } catch {
      // ignore storage errors
    }
  }, [customFolders]);

  useEffect(() => {
    if (!firebaseUser) return;
    const { db } = getFirebaseClient();
    const q = query(
      collection(db, "papers"),
      where("uid", "==", firebaseUser.uid),
      orderBy("updatedAt", "desc")
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPapers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PaperDoc, "id">),
          }))
        );
      },
      (err) => console.error("Papers snapshot error:", err)
    );
    return () => unsub();
  }, [firebaseUser]);

  const loadWorkspaces = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const res = await apiFetch<{ workspaces: WorkspaceSummary[] }>("/api/v1/workspaces");
      setWorkspaces(res.workspaces);
    } catch {
      // Non-fatal
    }
  }, [firebaseUser]);

  useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const allFolders = useMemo(() => {
    const set = new Set<string>(customFolders);
    for (const p of papers) {
      if (p.folder) set.add(p.folder);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [papers, customFolders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return papers.filter((p) => {
      if (activeFolder === "" && p.folder) return false;
      if (activeFolder && p.folder !== activeFolder) return false;
      if (!q) return true;
      const authorText = (p.authors ?? [])
        .map((a) => (typeof a === "string" ? a : a.name))
        .join(" ");
      const hay = `${p.title} ${authorText} ${p.folder ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [papers, activeFolder, search]);

  const handleMoveToFolder = useCallback(async (paperId: string, folder: string) => {
    setMovingPaperId(null);
    setError(null);
    try {
      await apiFetch(`/api/v1/papers/${paperId}`, {
        method: "PATCH",
        body: JSON.stringify({ folder: folder || null }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move paper.");
    }
  }, []);

  const handleCreateFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setCreatingFolder(false);
      return;
    }
    setCustomFolders((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setActiveFolder(trimmed);
    setNewFolderName("");
    setCreatingFolder(false);
  };

  const handleDeleteFolder = async (folder: string) => {
    const inFolder = papers.filter((p) => p.folder === folder);
    for (const p of inFolder) {
      try {
        await apiFetch(`/api/v1/papers/${p.id}`, {
          method: "PATCH",
          body: JSON.stringify({ folder: null }),
        });
      } catch {
        // continue
      }
    }
    setCustomFolders((prev) => prev.filter((f) => f !== folder));
    if (activeFolder === folder) setActiveFolder(null);
    setDeleteFolderConfirm(null);
  };

  const toggleSelectPaper = (id: string) => {
    setSelectedPapers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedPapers.size === filtered.length && filtered.length > 0) {
      setSelectedPapers(new Set());
    } else {
      setSelectedPapers(new Set(filtered.map((p) => p.id)));
    }
  };

  const handleBulkDelete = async () => {
    setBulkDeleting(true);
    setError(null);
    for (const id of [...selectedPapers]) {
      try {
        await apiFetch(`/api/v1/papers/${id}`, { method: "DELETE" });
      } catch {
        // continue
      }
    }
    setSelectedPapers(new Set());
    setBulkDeleteConfirm(false);
    setBulkDeleting(false);
    await refreshMe();
  };

  const handleSingleDelete = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/papers/${id}`, { method: "DELETE" });
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete paper.");
    }
  };

  const openBibtexForPapers = (subset: PaperDoc[], label: string) => {
    const entries = subset.map(buildFallbackBibtex).join("\n\n");
    setBibtexModal({
      open: true,
      bibtex: entries,
      label,
      count: subset.length,
    });
  };

  if (loading) {
    return (
      <main className="bg-mesh flex h-screen items-center justify-center text-sm text-muted-foreground">
        Loading library…
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <main className="bg-mesh relative flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-foreground">
        <div className="absolute right-5 top-5">
          <ThemeToggle />
        </div>
        <Image src="/logo.png" alt="Know" width={48} height={48} className="rounded-xl" />
        <h1 className="font-display text-xl font-semibold">Sign in to open your library</h1>
        <Link
          href="/sign-in"
          className="rounded-md bg-foreground px-5 py-2 text-[13px] font-medium text-background transition-opacity hover:opacity-90"
        >
          Sign in
        </Link>
      </main>
    );
  }

  const unfiledCount = papers.filter((p) => !p.folder).length;

  return (
    <>
      <main className="bg-mesh flex h-screen flex-1 flex-col overflow-hidden text-foreground">
        {/* Polished h-14 Library Header */}
        <header className="relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border/60 bg-background px-5">
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="-ml-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground ring-focus"
            aria-label="Back to dashboard"
            title="Back to dashboard"
          >
            &larr;
          </button>
          <div className="h-4 w-px bg-border/70" />
          <Image src="/logo.png" alt="Know" width={20} height={20} className="rounded-[5px]" />
          <h1 className="font-display text-[15px] font-semibold tracking-tight text-foreground">
            Library
          </h1>
          <div className="flex-1" />
          <span className="text-[12px] font-medium tabular-nums text-muted-foreground">
            {papers.length} paper{papers.length !== 1 ? "s" : ""}
          </span>
          <GoogleDriveImportButton
            compact
            onError={(msg) => setError(msg)}
            onImported={(paperId) => {
              void refreshMe();
              router.push(`/paper/${paperId}`);
            }}
          />
          <Link
            href="/dashboard"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border/60 bg-background px-2.5 text-[12px] font-medium text-foreground/90 transition-colors hover:bg-accent/60"
            title="Upload a PDF or import from Google Workspace"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Upload
          </Link>
          <button
            type="button"
            onClick={() => {
              const label =
                activeFolder === null
                  ? "All papers"
                  : activeFolder === ""
                    ? "Unfiled papers"
                    : `Folder: ${activeFolder}`;
              openBibtexForPapers(filtered, label);
            }}
            disabled={filtered.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            title="Export BibTeX citations for visible papers"
          >
            <svg
              className="h-3.5 w-3.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
              aria-hidden
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.666 3.888A2.25 2.25 0 0013.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 01-.75.75H9.75a.75.75 0 01-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 01-2.25 2.25H6.75A2.25 2.25 0 014.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 011.927-.184"
              />
            </svg>
            Citations
          </button>
          <ThemeToggle />
          <UserMenu />
        </header>

        {/* Two-Pane Body (exact v1 sidebar + scrollable list) */}
        <div className="flex flex-1 overflow-hidden">
          <aside className="w-56 shrink-0 space-y-4 overflow-y-auto border-r border-border/50 bg-background p-4">
            <input
              type="search"
              placeholder="Search papers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-card/60 px-3 text-[13px] text-foreground shadow-[var(--shadow-xs)] outline-none placeholder:text-muted-foreground/70 focus:border-border-strong"
            />

            {/* Folders | Workspaces segmented switcher */}
            <div className="grid grid-cols-2 rounded-lg border border-border/60 bg-muted/40 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setSidebarTab("folders")}
                className={`rounded-md py-1.5 transition-colors ${
                  sidebarTab === "folders"
                    ? "bg-background text-foreground shadow-[var(--shadow-xs)]"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Folders
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("workspaces")}
                className={`rounded-md py-1.5 transition-colors ${
                  sidebarTab === "workspaces"
                    ? "bg-background text-foreground shadow-[var(--shadow-xs)]"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Workspaces
              </button>
            </div>

            {sidebarTab === "folders" ? (
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveFolder(null)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] transition-colors ${
                    activeFolder === null
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }`}
                >
                  <span>All papers</span>
                  <span className="text-[11px] tabular-nums opacity-70">{papers.length}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveFolder("")}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverFolder("__unfiled__");
                  }}
                  onDragLeave={() => setDragOverFolder(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverFolder(null);
                    const pid = e.dataTransfer.getData("text/plain") || dragPaperRef.current;
                    if (pid) void handleMoveToFolder(pid, "");
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] transition-colors ${
                    dragOverFolder === "__unfiled__"
                      ? "border border-foreground/40 bg-accent"
                      : activeFolder === ""
                        ? "bg-accent font-medium text-foreground"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                  }`}
                >
                  <span>Unfiled</span>
                  <span className="text-[11px] tabular-nums opacity-70">{unfiledCount}</span>
                </button>

                {allFolders.length > 0 && <div className="my-2 h-px bg-border/50" />}

                {allFolders.map((folder) => {
                  const count = papers.filter((p) => p.folder === folder).length;
                  return (
                    <div key={folder} className="group/f relative">
                      {deleteFolderConfirm === folder ? (
                        <div className="flex items-center gap-1.5 rounded-lg border border-destructive/20 bg-destructive/10 px-2.5 py-2">
                          <span className="flex-1 truncate text-[11px] text-destructive">
                            Remove folder?
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFolder(folder)}
                            className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-medium text-white"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteFolderConfirm(null)}
                            className="text-[10px] text-muted-foreground"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverFolder(folder);
                          }}
                          onDragLeave={() => setDragOverFolder(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverFolder(null);
                            const pid = e.dataTransfer.getData("text/plain") || dragPaperRef.current;
                            if (pid) void handleMoveToFolder(pid, folder);
                          }}
                          className={`flex items-center rounded-lg transition-colors ${
                            dragOverFolder === folder
                              ? "border border-foreground/40 bg-accent"
                              : activeFolder === folder
                                ? "bg-accent font-medium text-foreground"
                                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveFolder(folder)}
                            className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-[12.5px]"
                          >
                            <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
                            <span className="truncate">{folder}</span>
                          </button>
                          <span className="pr-2 text-[11px] tabular-nums opacity-70 group-hover/f:hidden">
                            {count}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDeleteFolderConfirm(folder)}
                            aria-label={`Remove folder ${folder}`}
                            className="mr-1.5 hidden rounded p-1 text-muted-foreground/70 hover:text-destructive group-hover/f:inline-flex"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {creatingFolder ? (
                  <div className="pt-1">
                    <input
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleCreateFolder();
                        if (e.key === "Escape") {
                          setCreatingFolder(false);
                          setNewFolderName("");
                        }
                      }}
                      onBlur={handleCreateFolder}
                      placeholder="Folder name…"
                      className="h-8 w-full rounded-md border border-border-strong bg-background px-2.5 text-[12px] outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCreatingFolder(true)}
                    className="mt-2 flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
                  >
                    <FolderPlus className="h-3.5 w-3.5" aria-hidden />
                    New folder
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                {workspaces.length === 0 ? (
                  <div className="py-6 text-center">
                    <Bookmark className="mx-auto mb-2 h-7 w-7 text-muted-foreground/45" aria-hidden />
                    <p className="text-[12px] text-muted-foreground/80">No saved workspaces</p>
                    <p className="mt-1 text-[11px] text-muted-foreground/65">
                      Group papers for cross-paper synthesis
                    </p>
                  </div>
                ) : (
                  workspaces.map((ws) => (
                    <Link
                      key={ws.id}
                      href={`/workspaces/${ws.id}`}
                      className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-accent/70"
                    >
                      <p className="truncate text-[12px] font-medium text-foreground/90">
                        {ws.name}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-muted-foreground/80">
                        {ws.paperIds.length} paper{ws.paperIds.length !== 1 ? "s" : ""}
                      </p>
                    </Link>
                  ))
                )}
                <Link
                  href="/workspaces"
                  className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-border/60 py-1.5 text-[11.5px] font-medium text-foreground/85 transition-colors hover:bg-accent"
                >
                  <Plus className="h-3 w-3" aria-hidden />
                  Manage workspaces
                </Link>
              </div>
            )}
          </aside>

          {/* Right Paper List */}
          <div className="flex-1 overflow-y-auto p-6">
            {error && (
              <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-[12px] text-destructive">
                {error}
              </div>
            )}

            {/* Bulk Selection Toolbar */}
            {selectedPapers.size > 0 && (
              <div className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5">
                <span className="text-[12px] font-semibold text-foreground/90">
                  {selectedPapers.size} selected
                </span>
                <div className="h-4 w-px bg-border" />
                {!bulkDeleteConfirm ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setBulkDeleteConfirm(true)}
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/10"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openBibtexForPapers(
                          papers.filter((p) => selectedPapers.has(p.id)),
                          `${selectedPapers.size} selected papers`
                        )
                      }
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
                    >
                      Export Citations
                    </button>
                    <div className="flex-1" />
                    <button
                      type="button"
                      onClick={() => setSelectedPapers(new Set())}
                      className="text-[11px] text-muted-foreground/80 transition-colors hover:text-muted-foreground"
                    >
                      Clear
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-[11px] text-destructive">
                      Delete {selectedPapers.size} paper{selectedPapers.size > 1 ? "s" : ""}?
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleBulkDelete()}
                      disabled={bulkDeleting}
                      className="rounded-md bg-destructive px-2.5 py-1 text-[11px] font-medium text-white transition-opacity disabled:opacity-50"
                    >
                      {bulkDeleting ? "Deleting…" : "Confirm"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkDeleteConfirm(false)}
                      className="text-[11px] text-muted-foreground/80 hover:text-muted-foreground"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            )}

            {filtered.length === 0 ? (
              <div className="flex h-full items-center justify-center">
                <div className="space-y-3 text-center">
                  <Folder className="mx-auto h-10 w-10 text-muted-foreground/45" aria-hidden />
                  <p className="text-[14px] text-muted-foreground">
                    {papers.length === 0
                      ? "Your library is empty."
                      : "No papers match this filter."}
                  </p>
                  {papers.length === 0 && (
                    <Link
                      href="/dashboard"
                      className="inline-block rounded-md bg-foreground px-4 py-2 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90"
                    >
                      Upload your first paper
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-4xl space-y-2">
                <div className="flex items-center justify-between px-2 pb-1 text-[11.5px] text-muted-foreground">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedPapers.size === filtered.length && filtered.length > 0}
                      onChange={toggleSelectAll}
                      className="h-3.5 w-3.5 rounded accent-foreground"
                    />
                    <span>
                      {activeFolder === null
                        ? "All papers"
                        : activeFolder === ""
                          ? "Unfiled"
                          : activeFolder}{" "}
                      ({filtered.length})
                    </span>
                  </label>
                  <span className="hidden text-[11px] text-muted-foreground/75 sm:inline">
                    Drag a paper onto a folder to organize
                  </span>
                </div>

                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {filtered.map((paper) => {
                    const checked = selectedPapers.has(paper.id);
                    return (
                      <div
                        key={paper.id}
                        draggable
                        onDragStart={(e) => {
                          dragPaperRef.current = paper.id;
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", paper.id);
                        }}
                        onDragEnd={() => {
                          dragPaperRef.current = null;
                          setDragOverFolder(null);
                        }}
                        className="group relative flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/40"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectPaper(paper.id)}
                          aria-label={`Select ${paper.title}`}
                          className="h-3.5 w-3.5 shrink-0 rounded accent-foreground"
                        />

                        <Link href={`/paper/${paper.id}`} className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-medium text-foreground">
                            {paper.title || `paper-${paper.id}`}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                            {paper.status === "ready" ? (
                              <span className="inline-flex items-center gap-1 text-success">
                                <CheckCircle2 className="h-3 w-3" aria-hidden />
                                Ready
                              </span>
                            ) : paper.status === "failed" ? (
                              <span className="inline-flex items-center gap-1 text-destructive">
                                <AlertCircle className="h-3 w-3" aria-hidden />
                                Failed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-muted-foreground">
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                                {paper.statusMessage || "Processing…"}
                              </span>
                            )}
                            {paper.pageCount ? (
                              <span className="tabular-nums">{paper.pageCount} pp</span>
                            ) : null}
                            {paper.authors && paper.authors.length > 0 && (
                              <span className="truncate">
                                {paper.authors
                                  .slice(0, 2)
                                  .map((a) => (typeof a === "string" ? a : a.name))
                                  .join(", ")}
                                {paper.authors.length > 2 ? " et al." : ""}
                              </span>
                            )}
                            {paper.folder && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-accent/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                                <Folder className="h-2.5 w-2.5" aria-hidden />
                                {paper.folder}
                              </span>
                            )}
                          </div>
                        </Link>

                        {/* Row Actions */}
                        <div className="relative flex shrink-0 items-center gap-1">
                          {paper.status === "failed" && (
                            <button
                              type="button"
                              onClick={async () => {
                                setError(null);
                                try {
                                  await apiFetch(`/api/v1/papers/${paper.id}/ingest`, {
                                    method: "POST",
                                  });
                                } catch (err) {
                                  setError(
                                    err instanceof Error ? err.message : "Could not retry OCR."
                                  );
                                }
                              }}
                              className="rounded-md border border-border/70 px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
                            >
                              Retry
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setMovingPaperId((cur) => (cur === paper.id ? null : paper.id))
                            }
                            className="rounded-md px-2 py-1 text-[11px] text-muted-foreground opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100"
                            title="Move to folder"
                          >
                            Folder
                          </button>

                          {movingPaperId === paper.id && (
                            <div className="absolute right-8 top-full z-40 mt-1 w-44 rounded-lg border border-border bg-popover p-1.5 shadow-[var(--shadow-md)]">
                              <button
                                type="button"
                                onClick={() => void handleMoveToFolder(paper.id, "")}
                                className={`w-full rounded-md px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                                  !paper.folder ? "bg-accent font-medium" : "hover:bg-accent/50"
                                }`}
                              >
                                Unfiled
                              </button>
                              {allFolders.map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => void handleMoveToFolder(paper.id, f)}
                                  className={`w-full truncate rounded-md px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                                    paper.folder === f
                                      ? "bg-accent font-medium"
                                      : "hover:bg-accent/50"
                                  }`}
                                >
                                  {f}
                                </button>
                              ))}
                            </div>
                          )}

                          {confirmDeletePaperId === paper.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeletePaperId(null);
                                  void handleSingleDelete(paper.id);
                                }}
                                className="rounded bg-destructive px-2 py-0.5 text-[10.5px] font-medium text-white"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePaperId(null)}
                                className="rounded px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-accent"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePaperId(paper.id)}
                              aria-label={`Delete ${paper.title}`}
                              title="Delete paper"
                              className="rounded-md p-1.5 text-muted-foreground/70 opacity-0 transition-all hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <BibtexModal
        open={bibtexModal.open}
        onClose={() => setBibtexModal((b) => ({ ...b, open: false }))}
        bibtex={bibtexModal.bibtex}
        label={bibtexModal.label}
        count={bibtexModal.count}
      />
    </>
  );
}
