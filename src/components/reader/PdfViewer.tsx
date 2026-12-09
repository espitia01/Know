"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Highlighter,
  List,
  Maximize,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { FEATURE_TOOLTIPS } from "@/lib/tooltips";

export interface PdfOutlineItem {
  id: string;
  label: string;
  page: number;
  level?: number;
}

export interface PdfHighlightRegion {
  pageNum: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export interface PersistedHighlight {
  id: string;
  quote: string;
  color: "yellow" | "green" | "blue" | "pink";
  page: number;
  action?: "highlight" | "explain" | "derive" | "skipped_steps" | "note";
  regions?: PdfHighlightRegion[];
  createdAt?: number;
}

export interface PdfTextSelectionPayload {
  text: string;
  page: number;
  rect: { top: number; left: number; width: number; bottom: number };
  regions: PdfHighlightRegion[];
}

interface PdfViewerProps {
  pdfUrl: string;
  targetPage?: number | null;
  outline?: PdfOutlineItem[];
  highlights: PersistedHighlight[];
  onPageChange?: (page: number) => void;
  onTextSelected: (selection: PdfTextSelectionPayload) => void;
  onSelectionClear: () => void;
  onDeleteHighlight?: (highlightId: string) => Promise<void> | void;
  onReopenHighlight?: (highlight: PersistedHighlight) => void;
}

type PdfDocumentProxy = import("pdfjs-dist").PDFDocumentProxy;

const BASELINE_SCALE = 1.35;
const MIN_SCALE = 0.7;
const MAX_SCALE = 2.6;

/**
 * Merge raw DOM client rects from a browser Range into clean, line-grouped
 * percentage boxes so multi-span PDF text selections look smooth and unified.
 */
function mergeLineRects(
  rects: DOMRect[],
  pageRect: DOMRect,
  pageNum: number
): PdfHighlightRegion[] {
  if (pageRect.width <= 0 || pageRect.height <= 0) return [];

  const filtered = rects
    .filter((r) => r.width > 1 && r.height > 1 && r.height < pageRect.height * 0.4)
    .map((r) => ({
      left: Math.max(pageRect.left, r.left),
      top: Math.max(pageRect.top, r.top),
      right: Math.min(pageRect.right, r.right),
      bottom: Math.min(pageRect.bottom, r.bottom),
    }))
    .filter((r) => r.right > r.left && r.bottom > r.top)
    .sort((a, b) => (Math.abs(a.top - b.top) < 6 ? a.left - b.left : a.top - b.top));

  const lines: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  for (const r of filtered) {
    const prev = lines[lines.length - 1];
    const h = r.bottom - r.top;
    if (
      prev &&
      Math.abs(prev.top - r.top) <= Math.max(5, h * 0.55) &&
      Math.abs(prev.bottom - r.bottom) <= Math.max(5, h * 0.55) &&
      r.left - prev.right <= Math.max(18, h * 1.4)
    ) {
      prev.left = Math.min(prev.left, r.left);
      prev.top = Math.min(prev.top, r.top);
      prev.right = Math.max(prev.right, r.right);
      prev.bottom = Math.max(prev.bottom, r.bottom);
    } else {
      lines.push({ ...r });
    }
  }

  return lines.map((l) => {
    const padX = 2;
    const padY = 1;
    const x = Math.max(0, (l.left - padX - pageRect.left) / pageRect.width);
    const y = Math.max(0, (l.top - padY - pageRect.top) / pageRect.height);
    const x2 = Math.min(1, (l.right + padX - pageRect.left) / pageRect.width);
    const y2 = Math.min(1, (l.bottom + padY - pageRect.top) / pageRect.height);
    return {
      pageNum,
      xPct: Number(x.toFixed(5)),
      yPct: Number(y.toFixed(5)),
      wPct: Number(Math.max(0.002, x2 - x).toFixed(5)),
      hPct: Number(Math.max(0.004, y2 - y).toFixed(5)),
    };
  });
}

interface PdfPageItemProps {
  pdf: PdfDocumentProxy;
  pageNum: number;
  scale: number;
  defaultSize: { width: number; height: number };
  highlights: PersistedHighlight[];
  onSelectHighlight: (hl: PersistedHighlight, anchor: { x: number; y: number }) => void;
  onBecomeVisible: (pageNum: number) => void;
}

function PdfPageItem({
  pdf,
  pageNum,
  scale,
  defaultSize,
  highlights,
  onSelectHighlight,
  onBecomeVisible,
}: PdfPageItemProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(pageNum <= 3);
  const [pageDims, setPageDims] = useState({
    width: Math.round(defaultSize.width * scale),
    height: Math.round(defaultSize.height * scale),
  });

  // Update placeholder dimensions immediately when scale changes
  useEffect(() => {
    setPageDims({
      width: Math.round(defaultSize.width * scale),
      height: Math.round(defaultSize.height * scale),
    });
  }, [defaultSize.width, defaultSize.height, scale]);

  // Lazy mount nearby pages + report current visible page
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const mountObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setInView(true);
        }
      },
      { rootMargin: "900px 0px" }
    );
    mountObserver.observe(el);

    const activeObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
            onBecomeVisible(pageNum);
          }
        }
      },
      { threshold: [0.35, 0.6] }
    );
    activeObserver.observe(el);

    return () => {
      mountObserver.disconnect();
      activeObserver.disconnect();
    };
  }, [pageNum, onBecomeVisible]);

  // Render HiDPI canvas + native PDF.js 5.4 TextLayer when in view
  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function render() {
      try {
        const pdfjs = await import("pdfjs-dist");
        const page = await pdf.getPage(pageNum);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);
        setPageDims({ width: cssW, height: cssH });

        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            canvas.width = Math.floor(viewport.width * dpr);
            canvas.height = Math.floor(viewport.height * dpr);
            canvas.style.width = `${cssW}px`;
            canvas.style.height = `${cssH}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            renderTask = page.render({ canvasContext: ctx, canvas, viewport });
            await renderTask.promise;
          }
        }

        if (cancelled) return;

        const textDiv = textLayerRef.current;
        if (textDiv) {
          textDiv.innerHTML = "";
          textDiv.style.setProperty("--total-scale-factor", String(scale));
          const textContent = await page.getTextContent();
          if (cancelled) return;
          const textLayer = new pdfjs.TextLayer({
            textContentSource: textContent,
            container: textDiv,
            viewport,
          });
          await textLayer.render();
        }
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== "RenderingCancelledException") {
          console.error(`PDF page ${pageNum} render error:`, err);
        }
      }
    }

    void render();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNum, scale, inView]);

  // Geometric click hit-test on saved highlights without blocking text selection
  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

    const el = wrapperRef.current;
    if (!el || highlights.length === 0) return;
    const rect = el.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width;
    const yPct = (e.clientY - rect.top) / rect.height;

    for (const hl of highlights) {
      const hit = (hl.regions ?? []).some(
        (r) =>
          r.pageNum === pageNum &&
          xPct >= r.xPct - 0.004 &&
          xPct <= r.xPct + r.wPct + 0.004 &&
          yPct >= r.yPct - 0.004 &&
          yPct <= r.yPct + r.hPct + 0.004
      );
      if (hit) {
        onSelectHighlight(hl, { x: e.clientX, y: e.clientY });
        return;
      }
    }
  };

  const pageRegions = highlights.flatMap((hl) =>
    (hl.regions ?? [])
      .filter((r) => r.pageNum === pageNum)
      .map((r, idx) => ({ hl, r, key: `${hl.id}-${idx}` }))
  );

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNum}
      onClick={handlePageClick}
      style={{
        width: pageDims.width,
        height: pageDims.height,
        ["--total-scale-factor" as string]: scale,
      }}
      className="know-pdf-page mx-auto overflow-hidden rounded-[6px] border border-border/60 bg-white shadow-[0_2px_12px_oklch(0_0_0/0.07)] dark:border-border/40 dark:shadow-[0_4px_20px_oklch(0_0_0/0.45)]"
    >
      <canvas ref={canvasRef} />

      {/* Persistent highlight & selection underlines layer */}
      {pageRegions.length > 0 && (
        <div className="know-highlight-overlay" aria-hidden="true">
          {pageRegions.map(({ hl, r, key }) => (
            <div
              key={key}
              className="know-highlight-rect"
              data-color={hl.action && hl.action !== "highlight" ? undefined : hl.color}
              data-action={hl.action && hl.action !== "highlight" ? hl.action : undefined}
              style={{
                left: `${r.xPct * 100}%`,
                top: `${r.yPct * 100}%`,
                width: `${r.wPct * 100}%`,
                height: `${r.hPct * 100}%`,
              }}
            />
          ))}
        </div>
      )}

      {/* Selectable transparent text layer */}
      <div ref={textLayerRef} className="textLayer" />
    </div>
  );
}

export function PdfViewer({
  pdfUrl,
  targetPage,
  outline = [],
  highlights,
  onPageChange,
  onTextSelected,
  onSelectionClear,
  onDeleteHighlight,
  onReopenHighlight,
}: PdfViewerProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const outlineRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [editingPage, setEditingPage] = useState(false);
  const [pageDraft, setPageDraft] = useState("");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [defaultPageSize, setDefaultPageSize] = useState({ width: 612, height: 792 });
  const [scale, setScale] = useState(BASELINE_SCALE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inspectedHighlight, setInspectedHighlight] = useState<{
    hl: PersistedHighlight;
    anchor: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    if (!outlineOpen) return;
    const onDown = (e: MouseEvent) => {
      if (outlineRef.current && !outlineRef.current.contains(e.target as Node)) {
        setOutlineOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOutlineOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [outlineOpen]);

  // Load PDF document once per URL
  useEffect(() => {
    let cancelled = false;
    let activeTask: { destroy: () => Promise<void> } | null = null;

    async function loadDocument() {
      setLoading(true);
      setError(null);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjs.getDocument({
          url: pdfUrl,
          withCredentials: false,
        });
        activeTask = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }

        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        if (cancelled) return;

        setDefaultPageSize({ width: vp.width, height: vp.height });
        setNumPages(doc.numPages);
        setPdf(doc);

        // Auto-fit comfortably to container width on first load
        const container = scrollContainerRef.current;
        if (container) {
          const avail = container.clientWidth - 64;
          if (avail > 320) {
            const fit = Math.min(1.5, Math.max(0.9, avail / vp.width));
            setScale(Number(fit.toFixed(2)));
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load PDF document.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadDocument();
    return () => {
      cancelled = true;
      void activeTask?.destroy?.();
    };
  }, [pdfUrl]);

  // Scroll to target page when triggered by a citation chip
  const scrollToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.min(Math.max(1, pageNum), Math.max(1, numPages));
      const el = scrollContainerRef.current?.querySelector<HTMLElement>(
        `[data-pdf-page="${clamped}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      setCurrentPage(clamped);
      onPageChange?.(clamped);
    },
    [numPages, onPageChange]
  );

  useEffect(() => {
    if (targetPage && targetPage >= 1 && numPages > 0) {
      scrollToPage(targetPage);
    }
  }, [targetPage, numPages, scrollToPage]);

  const handleFitWidth = () => {
    const container = scrollContainerRef.current;
    if (!container || defaultPageSize.width <= 0) return;
    const avail = container.clientWidth - 64;
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, avail / defaultPageSize.width));
    setScale(Number(next.toFixed(2)));
  };

  // Capture smooth text selections & per-page normalized highlight rects
  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      onSelectionClear();
      return;
    }

    const text = sel.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2) {
      onSelectionClear();
      return;
    }

    const range = sel.getRangeAt(0);
    const rawRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 1 && r.height > 1
    );
    const bounding = range.getBoundingClientRect();
    if (bounding.width <= 0 && bounding.height <= 0) return;

    const container = scrollContainerRef.current;
    const pages = container
      ? Array.from(container.querySelectorAll<HTMLElement>("[data-pdf-page]"))
      : [];

    const regions: PdfHighlightRegion[] = [];
    let primaryPage = currentPage;

    for (const pageEl of pages) {
      const pageNum = Number(pageEl.dataset.pdfPage || "1");
      const pageRect = pageEl.getBoundingClientRect();
      const pageRects = rawRects.filter(
        (r) =>
          r.right > pageRect.left &&
          r.left < pageRect.right &&
          r.bottom > pageRect.top &&
          r.top < pageRect.bottom
      );
      if (pageRects.length > 0) {
        if (regions.length === 0) primaryPage = pageNum;
        regions.push(...mergeLineRects(pageRects, pageRect, pageNum));
      }
    }

    // Fallback: project bounding box onto intersecting page if getClientRects was sparse
    if (regions.length === 0) {
      for (const pageEl of pages) {
        const pageNum = Number(pageEl.dataset.pdfPage || "1");
        const pageRect = pageEl.getBoundingClientRect();
        if (
          bounding.right > pageRect.left &&
          bounding.left < pageRect.right &&
          bounding.bottom > pageRect.top &&
          bounding.top < pageRect.bottom
        ) {
          primaryPage = pageNum;
          regions.push(...mergeLineRects([bounding], pageRect, pageNum));
          break;
        }
      }
    }

    setInspectedHighlight(null);
    onTextSelected({
      text: text.slice(0, 6000),
      page: primaryPage,
      rect: {
        top: bounding.top,
        left: bounding.left,
        width: bounding.width,
        bottom: bounding.bottom,
      },
      regions,
    });
  }, [currentPage, onSelectionClear, onTextSelected]);

  const handleVisiblePage = useCallback(
    (pageNum: number) => {
      setCurrentPage(pageNum);
      onPageChange?.(pageNum);
    },
    [onPageChange]
  );

  // Dismiss highlight inspector popover on Escape or outside scroll
  useEffect(() => {
    if (!inspectedHighlight) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInspectedHighlight(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inspectedHighlight]);

  const displayPercent = Math.round((scale / BASELINE_SCALE) * 100);

  return (
    <div className="relative flex h-full flex-col bg-muted/35 dark:bg-muted/15">
      {/* Calm, minimal PDF utility strip */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border/50 bg-background/95 px-4 text-[12px] backdrop-blur-sm">
        <div className="flex items-center gap-1">
          {outline.length > 1 && (
            <div ref={outlineRef} className="relative mr-1">
              <Tooltip content="Sections outline">
                <button
                  type="button"
                  onClick={() => setOutlineOpen((v) => !v)}
                  aria-label="Paper outline"
                  aria-expanded={outlineOpen}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    outlineOpen
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <List className="h-3.5 w-3.5" aria-hidden />
                </button>
              </Tooltip>
              {outlineOpen && (
                <div className="absolute left-0 top-full z-50 mt-1.5 max-h-80 w-72 overflow-y-auto rounded-xl border border-border/70 bg-popover p-2 text-popover-foreground shadow-[var(--shadow-lg)]">
                  <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Paper Outline
                  </p>
                  <div className="space-y-0.5">
                    {outline.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setOutlineOpen(false);
                          scrollToPage(item.page);
                        }}
                        style={{ paddingLeft: `${Math.min(28, 8 + ((item.level ?? 2) - 1) * 8)}px` }}
                        className="flex w-full items-center justify-between gap-2 rounded-md py-1.5 pr-2 text-left text-[11.5px] text-foreground/90 transition-colors hover:bg-accent"
                      >
                        <span className="truncate">{item.label}</span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                          p.{item.page}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <Tooltip content={FEATURE_TOOLTIPS["Previous page"]}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => scrollToPage(currentPage - 1)}
              aria-label="Previous page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
            </button>
          </Tooltip>
          {editingPage ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseInt(pageDraft, 10);
                setEditingPage(false);
                if (!Number.isNaN(parsed)) scrollToPage(parsed);
              }}
              className="inline-flex items-center gap-1"
            >
              <input
                autoFocus
                type="number"
                min={1}
                max={Math.max(1, numPages)}
                value={pageDraft}
                onChange={(e) => setPageDraft(e.target.value)}
                onBlur={() => setEditingPage(false)}
                className="h-6 w-12 rounded border border-border-strong bg-background px-1 text-center font-mono text-[11.5px] tabular-nums outline-none"
              />
              <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
                / {numPages || "–"}
              </span>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPageDraft(String(currentPage));
                setEditingPage(true);
              }}
              title="Click to jump to page"
              className="min-w-[4.5rem] rounded-md px-1.5 py-0.5 text-center font-mono text-[11.5px] tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {currentPage} / {numPages || "–"}
            </button>
          )}
          <Tooltip content={FEATURE_TOOLTIPS["Next page"]}>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => scrollToPage(currentPage + 1)}
              aria-label="Next page"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </Tooltip>
        </div>

        <span className="hidden text-[11.5px] text-muted-foreground/80 md:inline">
          Select text to explain, derive, or highlight
        </span>

        <div className="flex items-center gap-1">
          {highlights.length > 0 && (
            <Tooltip content={`${highlights.length} saved highlight${highlights.length === 1 ? "" : "s"} on this paper`}>
              <span className="mr-1.5 hidden items-center gap-1 rounded-full border border-border/60 bg-muted/50 px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-muted-foreground sm:inline-flex">
                <Highlighter className="h-2.5 w-2.5" aria-hidden />
                {highlights.length}
              </span>
            </Tooltip>
          )}
          <Tooltip content={FEATURE_TOOLTIPS["Zoom out"]}>
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(MIN_SCALE, Number((s - 0.15).toFixed(2))))}
              aria-label="Zoom out"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden />
            </button>
          </Tooltip>
          <span className="w-11 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
            {displayPercent}%
          </span>
          <Tooltip content={FEATURE_TOOLTIPS["Zoom in"]}>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(MAX_SCALE, Number((s + 0.15).toFixed(2))))}
              aria-label="Zoom in"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden />
            </button>
          </Tooltip>
          <Tooltip content={FEATURE_TOOLTIPS["Fit width"]}>
            <button
              type="button"
              onClick={handleFitWidth}
              aria-label="Fit width"
              className="ml-0.5 inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Maximize className="h-3 w-3" aria-hidden />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Continuous scrollable PDF surface */}
      <div
        ref={scrollContainerRef}
        data-know-pdf-scroll
        onMouseUp={handleMouseUp}
        onScroll={() => {
          if (inspectedHighlight) setInspectedHighlight(null);
        }}
        className="min-h-0 flex-1 overflow-auto px-4 py-6 sm:px-8"
      >
        {error ? (
          <div className="mx-auto mt-12 max-w-md rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-center text-[13px] text-destructive">
            {error}
          </div>
        ) : loading ? (
          <div className="flex h-full items-center justify-center">
            <div className="flex flex-col items-center gap-3 text-[13px] text-muted-foreground">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
              <span>Rendering PDF…</span>
            </div>
          </div>
        ) : pdf ? (
          <div className="space-y-4 pb-20">
            {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => (
              <PdfPageItem
                key={pageNum}
                pdf={pdf}
                pageNum={pageNum}
                scale={scale}
                defaultSize={defaultPageSize}
                highlights={highlights}
                onSelectHighlight={(hl, anchor) => setInspectedHighlight({ hl, anchor })}
                onBecomeVisible={handleVisiblePage}
              />
            ))}
          </div>
        ) : null}
      </div>

      {/* Saved highlight quick-inspect popover */}
      {inspectedHighlight && (
        <div
          style={{
            position: "fixed",
            left: Math.max(160, Math.min(window.innerWidth - 160, inspectedHighlight.anchor.x)),
            top: Math.max(80, inspectedHighlight.anchor.y - 12),
            transform: "translate(-50%, -100%)",
          }}
          className="z-[90] w-72 rounded-xl border border-border/70 bg-popover p-3 text-popover-foreground shadow-[var(--shadow-lg)]"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              {inspectedHighlight.hl.action && inspectedHighlight.hl.action !== "highlight"
                ? inspectedHighlight.hl.action.replace("_", " ")
                : "Highlight"}
            </span>
            <button
              type="button"
              onClick={() => setInspectedHighlight(null)}
              aria-label="Close highlight preview"
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          <p className="line-clamp-3 text-[12px] italic leading-relaxed text-foreground/85">
            &ldquo;{inspectedHighlight.hl.quote}&rdquo;
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-border/50 pt-2">
            {onReopenHighlight ? (
              <button
                type="button"
                onClick={() => {
                  const target = inspectedHighlight.hl;
                  setInspectedHighlight(null);
                  onReopenHighlight(target);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
              >
                <Sparkles className="h-3 w-3" aria-hidden />
                Explain again
              </button>
            ) : (
              <span />
            )}
            {onDeleteHighlight && (
              <button
                type="button"
                onClick={() => {
                  const id = inspectedHighlight.hl.id;
                  setInspectedHighlight(null);
                  void onDeleteHighlight(id);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3 w-3" aria-hidden />
                Remove
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
