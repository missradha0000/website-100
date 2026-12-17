import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Layers,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type PdfMetadataSnapshot,
  type RemovePdfMetadataOptions,
  type StampPreviewSession,
  downloadBytes,
  formatFileSize,
  inspectPdfMetadata,
  openStampPreviewSession,
  removePdfMetadata,
  renderStampSessionPage,
} from '../lib/pdfEngine';
import { releaseCanvas } from '../lib/perfUtils';

interface LoadedPdfDoc {
  id: string;
  file: File;
  baseName: string;
}

interface ExportNotice {
  filename: string;
  byteLength: number;
  totalPages: number;
  strippedFields: string[];
  bytes: Uint8Array;
}

type SelectiveFieldKey = Exclude<keyof RemovePdfMetadataOptions, 'stripAll'>;

interface ScrubFieldRow {
  key: SelectiveFieldKey;
  label: string;
  getBeforeValue: (snap: PdfMetadataSnapshot) => string;
}

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

function formatIsoDateLabel(iso: string | null): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not set';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const DEFAULT_SCRUB_OPTIONS: RemovePdfMetadataOptions = {
  stripAll: true,
  title: true,
  author: true,
  subject: true,
  keywords: true,
  creator: true,
  producer: true,
  dates: true,
};

const SCRUB_FIELD_ROWS: ScrubFieldRow[] = [
  {
    key: 'title',
    label: 'Title',
    getBeforeValue: (s) => s.title || '',
  },
  {
    key: 'author',
    label: 'Author',
    getBeforeValue: (s) => s.author || '',
  },
  {
    key: 'subject',
    label: 'Subject',
    getBeforeValue: (s) => s.subject || '',
  },
  {
    key: 'keywords',
    label: 'Keywords',
    getBeforeValue: (s) => s.keywords || '',
  },
  {
    key: 'creator',
    label: 'Creator Application',
    getBeforeValue: (s) => s.creator || '',
  },
  {
    key: 'producer',
    label: 'PDF Producer',
    getBeforeValue: (s) => s.producer || '',
  },
  {
    key: 'dates',
    label: 'Dates (Created & Modified)',
    getBeforeValue: (s) => {
      const c = formatIsoDateLabel(s.creationDateIso);
      const m = formatIsoDateLabel(s.modificationDateIso);
      if (c === 'Not set' && m === 'Not set') return '';
      return `Created: ${c} · Modified: ${m}`;
    },
  },
];

export function RemoveMetadataWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Full-screen editor state
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lazy single-page preview session
  const [previewSession, setPreviewSession] =
    useState<StampPreviewSession | null>(null);
  const previewSessionRef = useRef<StampPreviewSession | null>(null);
  const activeRenderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const loadGenRef = useRef(0);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loadingPage, setLoadingPage] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Read-only inspected metadata & removal options
  const [originalMetadata, setOriginalMetadata] =
    useState<PdfMetadataSnapshot | null>(null);
  const [scrubOptions, setScrubOptions] =
    useState<RemovePdfMetadataOptions>(DEFAULT_SCRUB_OPTIONS);

  // Export feedback
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const clearWorkspaceData = useCallback(() => {
    loadGenRef.current += 1;
    try {
      activeRenderTaskRef.current?.cancel();
    } catch {
      // ignore
    }
    activeRenderTaskRef.current = null;
    if (previewSessionRef.current) {
      void previewSessionRef.current.destroy();
      previewSessionRef.current = null;
    }
    setPreviewSession(null);
    if (canvasRef.current) {
      canvasRef.current.style.width = '';
      canvasRef.current.style.height = '';
    }
    releaseCanvas(canvasRef.current);
    setCurrentPage(0);
    setOriginalMetadata(null);
    setScrubOptions(DEFAULT_SCRUB_OPTIONS);
    setMobileInspectorOpen(false);
    setExportNotice(null);
  }, []);

  useEffect(() => {
    if (!isEditing || !loadedPdf) return;
    const prevOverflow = document.body.style.overflow;
    const canvas = canvasRef.current;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      activeRenderTaskRef.current = null;
      if (previewSessionRef.current) {
        void previewSessionRef.current.destroy();
        previewSessionRef.current = null;
      }
      releaseCanvas(canvas);
    };
  }, [isEditing, loadedPdf]);

  // Render ONLY the visible active page on demand via pdfjs-dist Web Worker
  useEffect(() => {
    if (!isEditing || !previewSession) return;
    let cancelled = false;
    setLoadingPage(true);

    try {
      activeRenderTaskRef.current?.cancel();
    } catch {
      // ignore
    }
    activeRenderTaskRef.current = null;

    const timer = window.setTimeout(async () => {
      const targetCanvas = canvasRef.current;
      if (!targetCanvas || cancelled) return;

      try {
        await renderStampSessionPage(
          previewSession,
          currentPage,
          targetCanvas,
          zoom,
          {
            shouldCancel: () => cancelled,
            onRenderTask: (task) => {
              activeRenderTaskRef.current = task;
            },
          }
        );
        if (!cancelled) {
          setErrorMessage(null);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '';
        if (!cancelled && errMsg !== 'PAGE_RENDER_CANCELLED') {
          setErrorMessage(
            errMsg || 'Could not render this PDF page for preview.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingPage(false);
        }
      }
    }, 16);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
    };
  }, [isEditing, previewSession, currentPage, zoom]);

  const handleLoadPdf = useCallback(
    async (fileList: FileList | File[] | null) => {
      const files = fileList ? Array.from(fileList) : [];
      if (files.length === 0) return;

      const file = files[0];
      const looksPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (!looksPdf) {
        setErrorMessage(
          `"${file.name}" is not a PDF file. Please choose a valid .pdf document.`
        );
        return;
      }

      try {
        const headerBytes = new Uint8Array(
          await file.slice(0, 8).arrayBuffer()
        );
        const headerStr = String.fromCharCode(...headerBytes);
        if (!headerStr.includes('%PDF-')) {
          setErrorMessage(
            `"${file.name}" does not have a valid PDF file header.`
          );
          return;
        }
      } catch {
        setErrorMessage(`Could not read "${file.name}".`);
        return;
      }

      const id = `${file.name}-${file.size}-${Date.now()}`;
      clearWorkspaceData();
      const myGen = ++loadGenRef.current;

      setErrorMessage(null);
      setLoadedPdf({
        id,
        file,
        baseName: getBaseName(file.name),
      });
      // Immediately enter full-screen workspace
      setIsEditing(true);
      setReadingFile(true);

      try {
        const [session, snapshot] = await Promise.all([
          openStampPreviewSession(file),
          inspectPdfMetadata(file),
        ]);

        if (loadGenRef.current !== myGen) {
          void session.destroy();
          return;
        }

        previewSessionRef.current = session;
        setPreviewSession(session);
        setTotalPages(Math.max(session.totalPages, snapshot.totalPages));
        setCurrentPage(0);
        setOriginalMetadata(Object.freeze({ ...snapshot }));
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not inspect metadata from this PDF document.'
        );
      } finally {
        if (loadGenRef.current === myGen) {
          setReadingFile(false);
        }
      }
    },
    [clearWorkspaceData]
  );

  const handleExitEditor = () => {
    clearWorkspaceData();
    setIsEditing(false);
    setLoadedPdf(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleToggleStripAll = (checked: boolean) => {
    setScrubOptions({
      stripAll: checked,
      title: checked,
      author: checked,
      subject: checked,
      keywords: checked,
      creator: checked,
      producer: checked,
      dates: checked,
    });
    setExportNotice(null);
  };

  const handleToggleField = (key: SelectiveFieldKey) => {
    setScrubOptions((prev) => {
      const next = {
        ...prev,
        [key]: !prev[key],
      };
      const allSelected =
        next.title &&
        next.author &&
        next.subject &&
        next.keywords &&
        next.creator &&
        next.producer &&
        next.dates;
      return {
        ...next,
        stripAll: allSelected,
      };
    });
    setExportNotice(null);
  };

  const selectedScrubCount = useMemo(() => {
    if (scrubOptions.stripAll) return SCRUB_FIELD_ROWS.length;
    return SCRUB_FIELD_ROWS.filter((r) => scrubOptions[r.key]).length;
  }, [scrubOptions]);

  const detectedCount = useMemo(() => {
    if (!originalMetadata) return 0;
    let count = SCRUB_FIELD_ROWS.filter(
      (r) => r.getBeforeValue(originalMetadata).length > 0
    ).length;
    if (originalMetadata.hasXmpMetadata) count += 1;
    return count;
  }, [originalMetadata]);

  const handleExportCleanPdf = async () => {
    if (
      !loadedPdf ||
      exporting ||
      readingFile ||
      selectedScrubCount === 0
    ) {
      return;
    }
    setExporting(true);
    setErrorMessage(null);

    try {
      const res = await removePdfMetadata(loadedPdf.file, scrubOptions);
      const outName = `${loadedPdf.baseName}-clean.pdf`;
      downloadBytes(res.bytes, outName, 'application/pdf');
      setExportNotice({
        filename: outName,
        byteLength: res.bytes.byteLength,
        totalPages: res.totalPages,
        strippedFields: res.strippedFields,
        bytes: res.bytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to strip metadata and export clean PDF.'
      );
    } finally {
      setExporting(false);
    }
  };

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".pdf,application/pdf"
      onChange={(e) => {
        void handleLoadPdf(e.target.files);
        e.target.value = '';
      }}
      className="hidden"
    />
  );

  const inspectorBody = (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain p-4 text-zinc-200 space-y-4">
      {/* Privacy Explanation Note */}
      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-3 text-[11px] leading-relaxed text-zinc-300">
        <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-300">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>Why Strip PDF Metadata for Privacy?</span>
        </div>
        <p className="text-zinc-400">
          PDFs often embed hidden identity details—your name, organization,
          computer username, editing software, creation dates, and XMP streams.
          Remove all metadata or choose specific fields below before sharing.
        </p>
      </div>

      {/* Strip All Master Option */}
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 transition hover:border-indigo-400/50">
        <input
          type="checkbox"
          checked={scrubOptions.stripAll}
          onChange={(e) => handleToggleStripAll(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-600 bg-zinc-900 accent-indigo-500"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-white">
              Strip All Metadata
            </span>
            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
              Recommended for Privacy
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-zinc-400">
            Clears every Document Info field, creation/modification timestamps
            {originalMetadata?.hasXmpMetadata
              ? ', and the embedded catalog XMP metadata stream.'
              : ', plus any hidden XMP metadata packets.'}
          </p>
        </div>
      </label>

      {/* Field-by-field Before / Action Inspection */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          <ShieldOff className="h-3.5 w-3.5 text-indigo-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Fields Found & Removal Plan
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">
          {selectedScrubCount}/{SCRUB_FIELD_ROWS.length} selected
        </span>
      </div>

      {readingFile ? (
        <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 text-xs text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Inspecting embedded PDF metadata...
        </div>
      ) : (
        <div className="space-y-2.5">
          {SCRUB_FIELD_ROWS.map((row) => {
            const isChecked = scrubOptions.stripAll || scrubOptions[row.key];
            const beforeVal = originalMetadata
              ? row.getBeforeValue(originalMetadata)
              : '';
            const hasValue = beforeVal.length > 0;

            return (
              <label
                key={row.key}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                  isChecked
                    ? 'border-zinc-700/90 bg-zinc-950/60 hover:border-zinc-600'
                    : 'border-zinc-800/70 bg-zinc-950/25 opacity-75 hover:opacity-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => handleToggleField(row.key)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-600 bg-zinc-900 accent-indigo-500"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-200">
                      {row.label}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        isChecked
                          ? 'bg-red-500/15 text-red-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {isChecked ? 'Will Clear' : 'Keep'}
                    </span>
                  </div>

                  <div className="mt-1 text-[11px] leading-snug">
                    <span className="font-medium text-zinc-500">Before: </span>
                    {hasValue ? (
                      <span
                        className={`break-all font-mono ${
                          isChecked
                            ? 'text-zinc-300 line-through decoration-red-400/70'
                            : 'text-zinc-300'
                        }`}
                      >
                        {beforeVal}
                      </span>
                    ) : (
                      <span className="italic text-zinc-500">Not set</span>
                    )}
                  </div>
                </div>
              </label>
            );
          })}

          {originalMetadata?.hasXmpMetadata && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/50 px-3 py-2 text-[11px]">
              <span className="text-zinc-300">Hidden XMP Packet Stream</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  scrubOptions.stripAll
                    ? 'bg-red-500/15 text-red-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {scrubOptions.stripAll
                  ? 'Detected · Will Scrub'
                  : 'Detected · Enable Strip All'}
              </span>
            </div>
          )}
        </div>
      )}

      {exportNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px] leading-relaxed text-emerald-200">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Clean PDF Exported</span>
          </div>
          <p className="text-emerald-200/80">
            Cleared {exportNotice.strippedFields.join(', ')} from{' '}
            {exportNotice.totalPages}{' '}
            {exportNotice.totalPages === 1 ? 'page' : 'pages'}.
          </p>
        </div>
      )}

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-zinc-400">
        {selectedScrubCount === 0
          ? 'Select at least one metadata category or enable Strip All above to export.'
          : `${detectedCount} metadata ${detectedCount === 1 ? 'item' : 'items'} detected in source · clean PDF exports locally via pdf-lib without touching page text or graphics.`}
      </div>
    </div>
  );

  const editorPortal =
    isEditing && loadedPdf && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-50 flex flex-col bg-[#121215] text-zinc-100">
            {/* Top Bar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-[#18181B] px-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={handleExitEditor}
                  title="Back to PDF picker"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 transition hover:bg-zinc-800 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 hover:text-white"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
                  <span className="hidden sm:inline">Open</span>
                </button>

                <div className="min-w-0 pl-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-white">
                      {loadedPdf.file.name}
                    </span>
                    <span className="hidden rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 md:inline-block">
                      {totalPages} {totalPages === 1 ? 'page' : 'pages'} ·{' '}
                      {formatFileSize(loadedPdf.file.size)}
                    </span>
                    {!readingFile && (
                      <span className="hidden rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 xl:inline-block">
                        {detectedCount} detected
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {exportNotice && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(
                        exportNotice.bytes,
                        exportNotice.filename,
                        'application/pdf'
                      )
                    }
                    className="hidden items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 lg:inline-flex"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved ({formatFileSize(exportNotice.byteLength)})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                  Metadata
                </button>

                <button
                  type="button"
                  disabled={
                    exporting || readingFile || selectedScrubCount === 0
                  }
                  onClick={handleExportCleanPdf}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Cleaning PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Clean PDF</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {errorMessage && (
              <div className="flex items-center justify-between gap-3 border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {errorMessage}
                </span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="text-red-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Main Split Workspace */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Left / Center Isolated PDF Preview & Scroll/Zoom Container */}
              <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#0f0f12]">
                <div className="relative min-h-0 flex-1 overflow-auto overscroll-contain">
                  <div className="mx-auto flex min-h-full w-max min-w-full items-center justify-center p-4 sm:p-8">
                    <div className="relative shrink-0 shadow-2xl ring-1 ring-white/10">
                      <canvas ref={canvasRef} className="block" />

                      {(readingFile || loadingPage) && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-zinc-950/35 backdrop-blur-[1px]">
                          <div className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/95 px-3 py-1.5 text-xs text-zinc-200 shadow-lg">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                            <span>Rendering page...</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Navigation & Zoom Bar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-[#18181B] px-3 py-2 sm:px-5">
                  <div className="hidden items-center gap-2 text-xs text-zinc-400 sm:flex">
                    <Layers className="h-3.5 w-3.5 text-zinc-500" />
                    <span>
                      {scrubOptions.stripAll
                        ? 'Privacy Scrub: Strip All Metadata'
                        : `Privacy Scrub: ${selectedScrubCount} selected`}
                    </span>
                  </div>

                  {/* Page Pagination */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 0}
                      onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-[78px] text-center text-xs font-medium text-zinc-200">
                      {currentPage + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages - 1}
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages - 1, p + 1))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Zoom Controls */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((z) =>
                          Math.max(0.6, Number((z - 0.15).toFixed(2)))
                        )
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[48px] text-center text-xs font-mono text-zinc-200">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((z) =>
                          Math.min(2.2, Number((z + 0.15).toFixed(2)))
                        )
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1.15)}
                      className="hidden h-8 items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 sm:inline-flex"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop Right-Hand Metadata Scrub Inspector Sidebar */}
              <aside className="hidden min-h-0 w-80 shrink-0 border-l border-zinc-800 bg-[#18181B] lg:flex lg:flex-col xl:w-96">
                {inspectorBody}
              </aside>
            </div>

            {/* Mobile Inspector Slide-over Drawer */}
            {mobileInspectorOpen && (
              <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs lg:hidden">
                <div className="flex h-full w-full max-w-sm flex-col border-l border-zinc-800 bg-[#18181B]">
                  <div className="flex h-13 shrink-0 items-center justify-between border-b border-zinc-800 px-4">
                    <span className="text-sm font-semibold text-white">
                      Remove PDF Metadata
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileInspectorOpen(false)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {inspectorBody}
                  </div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="w-full space-y-4">
      {hiddenFileInput}
      {editorPortal}

      {/* Initial PDF Picker Screen (immediately enters full-screen editor on file select) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingUpload(true);
        }}
        onDragLeave={() => setIsDraggingUpload(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingUpload(false);
          void handleLoadPdf(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`flex min-h-[340px] w-full shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors sm:min-h-[390px] ${
          isDraggingUpload
            ? 'border-indigo-500 bg-indigo-500/10'
            : 'border-zinc-700/80 bg-[#18181B] hover:border-indigo-500/60 hover:bg-zinc-900/90'
        }`}
      >
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 text-indigo-400 shadow-inner">
          <Upload className="h-6 w-6" />
        </div>

        <h3 className="text-lg font-semibold text-white sm:text-xl">
          Select PDF to Remove Metadata
        </h3>
        <p className="mt-2 max-w-md text-sm text-zinc-400">
          Drop any PDF here to open the privacy metadata scrubber. Inspect and
          strip hidden author names, editing history, dates, and XMP metadata
          locally.
        </p>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
        >
          <FolderOpen className="h-4 w-4" />
          Choose PDF File
        </button>

        <p className="mt-4 text-xs text-zinc-500">
          100% client-side execution — your PDF never leaves your device.
        </p>
      </div>

      {errorMessage && !isEditing && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
