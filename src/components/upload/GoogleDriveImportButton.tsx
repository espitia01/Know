"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Loader2, RefreshCw, Search, X } from "lucide-react";
import { apiFetch, ClientApiError } from "@/lib/client/api";
import {
  clearGoogleWorkspaceToken,
  getCachedGoogleWorkspaceToken,
  useAuth,
} from "@/components/providers/AuthProvider";
import { GoogleWorkspaceIcon } from "@/components/ui/GoogleLogo";

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
}

interface GoogleDriveImportButtonProps {
  onImported: (paperId: string) => void;
  onError: (msg: string) => void;
  compact?: boolean;
  autoOpen?: boolean;
}

function formatFileSize(raw?: string): string {
  const bytes = Number(raw || 0);
  if (!bytes || Number.isNaN(bytes)) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function GoogleDriveImportButton({
  onImported,
  onError,
  compact = false,
  autoOpen = false,
}: GoogleDriveImportButtonProps) {
  const { connectGoogleWorkspace } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  const fetchDriveFiles = useCallback(async (token: string): Promise<DriveFileItem[]> => {
    const q =
      "(mimeType='application/pdf' or mimeType='application/vnd.google-apps.document') and trashed=false";
    const params = new URLSearchParams({
      q,
      orderBy: "modifiedTime desc",
      pageSize: "50",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      fields: "files(id,name,mimeType,modifiedTime,size)",
    });
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      throw new Error("TOKEN_EXPIRED");
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new Error(
        body?.error?.message || "Could not list files from Google Workspace Drive."
      );
    }
    const data = (await res.json()) as { files?: DriveFileItem[] };
    return data.files ?? [];
  }, []);

  const openWorkspacePicker = useCallback(
    async (forceReauth = false) => {
      setModalOpen(true);
      setLoadingFiles(true);
      setModalError(null);
      try {
        let token = forceReauth ? null : getCachedGoogleWorkspaceToken();
        if (!token) {
          token = await connectGoogleWorkspace();
        }
        try {
          const list = await fetchDriveFiles(token);
          setAccessToken(token);
          setFiles(list);
        } catch (err) {
          if (err instanceof Error && err.message === "TOKEN_EXPIRED") {
            clearGoogleWorkspaceToken();
            const freshToken = await connectGoogleWorkspace();
            const list = await fetchDriveFiles(freshToken);
            setAccessToken(freshToken);
            setFiles(list);
          } else {
            throw err;
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not connect to Google Workspace Drive.";
        setModalError(msg);
      } finally {
        setLoadingFiles(false);
      }
    },
    [connectGoogleWorkspace, fetchDriveFiles]
  );

  useEffect(() => {
    if (autoOpen) {
      void openWorkspacePicker(false);
    }
  }, [autoOpen, openWorkspacePicker]);

  const handleImport = async (file: DriveFileItem) => {
    if (!accessToken) return;
    setImportingId(file.id);
    setModalError(null);
    try {
      const res = await apiFetch<{ paperId: string }>("/api/v1/papers/import-drive", {
        method: "POST",
        body: JSON.stringify({
          fileId: file.id,
          accessToken,
          filename: file.name,
          mimeType: file.mimeType,
        }),
      });
      setModalOpen(false);
      onImported(res.paperId);
    } catch (err) {
      const msg =
        err instanceof ClientApiError
          ? err.message
          : "Failed to import file from Google Workspace.";
      setModalError(msg);
      onError(msg);
    } finally {
      setImportingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.name.toLowerCase().includes(q));
  }, [files, search]);

  return (
    <>
      <button
        type="button"
        onClick={() => void openWorkspacePicker(false)}
        className={
          compact
            ? "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-border-strong hover:bg-accent"
            : "inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-[13px] font-medium text-foreground shadow-[var(--shadow-xs)] transition-colors hover:border-border-strong hover:bg-accent"
        }
      >
        <GoogleWorkspaceIcon className="h-4 w-4 shrink-0" />
        <span>{compact ? "Google Workspace" : "Import from Google Workspace"}</span>
      </button>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !importingId) setModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gws-import-title"
            className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-[var(--shadow-lg)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <GoogleWorkspaceIcon className="h-4 w-4 shrink-0" />
                <div>
                  <h2 id="gws-import-title" className="text-[14px] font-semibold tracking-tight">
                    Import from Google Workspace
                  </h2>
                  <p className="text-[11.5px] text-muted-foreground">
                    Select any PDF or Google Doc from My Drive or Shared Drives
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={loadingFiles || Boolean(importingId)}
                  onClick={() => void openWorkspacePicker(true)}
                  title="Switch Google account / refresh"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  disabled={Boolean(importingId)}
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="border-b border-border/60 px-5 py-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search PDFs and Google Docs…"
                  className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-[12.5px] outline-none focus:border-border-strong"
                />
              </div>
            </div>

            {/* Body */}
            <div className="min-h-[220px] flex-1 overflow-y-auto px-3 py-2">
              {modalError && (
                <div className="mx-2 my-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
                  {modalError}
                </div>
              )}

              {loadingFiles ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Loading your Google Workspace files…</span>
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  {files.length === 0
                    ? "No PDFs or Google Docs found in your Google Workspace Drive."
                    : `No files match "${search}".`}
                </div>
              ) : (
                <div className="space-y-1">
                  {filtered.map((file) => {
                    const isDoc = file.mimeType === "application/vnd.google-apps.document";
                    const isBusy = importingId === file.id;
                    const sizeLabel = formatFileSize(file.size);
                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-accent/60"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-foreground">
                              {file.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {isDoc ? "Google Doc (exports as PDF)" : "PDF"}
                              {sizeLabel ? ` · ${sizeLabel}` : ""}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(importingId)}
                          onClick={() => void handleImport(file)}
                          className="shrink-0 rounded-lg bg-foreground px-3 py-1.5 text-[11.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-45"
                        >
                          {isBusy ? (
                            <span className="inline-flex items-center gap-1.5">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              Importing…
                            </span>
                          ) : (
                            "Import"
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
