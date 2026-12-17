import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FolderOpen,
  Info,
  Layers,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type PdfMetadataInput,
  type PdfMetadataSnapshot,
  type StampPreviewSession,
  downloadBytes,
  formatFileSize,
  inspectPdfMetadata,
  openStampPreviewSession,
  renderStampSessionPage,
  updatePdfMetadata,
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
  bytes: Uint8Array;
}

const EMPTY_METADATA: PdfMetadataInput = {
  title: '',
  author: '',
  subject: '',
  keywords: '',
  creator: '',
  producer: '',
};

interface MetadataFieldConfig {
  key: keyof PdfMetadataInput;
  label: string;
  placeholder: string;
  multiline?: boolean;
}

const METADATA_FIELDS: MetadataFieldConfig[] = [
  {
    key: 'title',
    label: 'Title',
    placeholder: 'Document title',
  },
  {
    key: 'author',
    label: 'Author',
    placeholder: 'Author or organization name',
  },
  {
    key: 'subject',
    label: 'Subject',
    placeholder: 'Short description or topic',
  },
  {
    key: 'keywords',
    label: 'Keywords',
    placeholder: 'Comma or space separated keywords (e.g. invoice, 2026, finance)',
    multiline: true,
  },
  {
    key: 'creator',
    label: 'Creator Application',
    placeholder: 'e.g. Microsoft Word, Figma, Writer',
  },
  {
    key: 'producer',
    label: 'PDF Producer',
    placeholder: 'e.g. Tveezal Sutra, Acrobat Distiller',
  },
];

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

export function EditMetadataWorkspace() {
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

  // Metadata state (immutable "before" snapshot read on load + editable current fields)
  const [originalMetadata, setOriginalMetadata] =
    useState<PdfMetadataSnapshot | null>(null);
  const [formState, setFormState] = useState<PdfMetadataInput>(EMPTY_METADATA);
  const [lastExportedAtIso, setLastExportedAtIso] = useState<string | null>(
    null
  );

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
    setFormState(EMPTY_METADATA);
    setLastExportedAtIso(null);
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
      // Immediately enter full-screen workspace (no stuck picker)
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
        setFormState({
          title: snapshot.title,
          author: snapshot.author,
          subject: snapshot.subject,
          keywords: snapshot.keywords,
          creator: snapshot.creator,
          producer: snapshot.producer,
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not read metadata from this PDF document.'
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

  const updateField = (key: keyof PdfMetadataInput, value: string) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
    setExportNotice(null);
  };

  const handleResetField = (key: keyof PdfMetadataInput) => {
    if (!originalMetadata) return;
    setFormState((prev) => ({
      ...prev,
      [key]: originalMetadata[key],
    }));
    setExportNotice(null);
  };

  const handleResetToOriginal = () => {
    if (!originalMetadata) return;
    setFormState({
      title: originalMetadata.title,
      author: originalMetadata.author,
      subject: originalMetadata.subject,
      keywords: originalMetadata.keywords,
      creator: originalMetadata.creator,
      producer: originalMetadata.producer,
    });
    setExportNotice(null);
  };

  const handleClearAll = () => {
    setFormState({ ...EMPTY_METADATA });
    setExportNotice(null);
  };

  const modifiedFieldCount = useMemo(() => {
    if (!originalMetadata) return 0;
    return METADATA_FIELDS.filter(
      ({ key }) => formState[key] !== originalMetadata[key]
    ).length;
  }, [formState, originalMetadata]);

  const handleExportPdf = async () => {
    if (!loadedPdf || exporting || readingFile) return;
    setExporting(true);
    setErrorMessage(null);

    try {
      const res = await updatePdfMetadata(loadedPdf.file, formState);
      const outName = `${loadedPdf.baseName}-metadata.pdf`;
      downloadBytes(res.bytes, outName, 'application/pdf');
      setExportNotice({
        filename: outName,
        byteLength: res.bytes.byteLength,
        totalPages: res.totalPages,
        bytes: res.bytes,
      });
      setLastExportedAtIso(res.modificationDateIso);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export updated PDF metadata.'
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
      {/* Beginner-friendly Metadata Note */}
      <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/8 p-3 text-[11px] leading-relaxed text-zinc-300">
        <div className="mb-1 flex items-center gap-1.5 font-semibold text-indigo-300">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>What is PDF Metadata?</span>
        </div>
        <p className="text-zinc-400">
          Metadata is hidden document information—such as title, author,
          subject, keywords, creator software, and dates—read by PDF viewers
          and search engines. Compare the original values below with your edits,
          or clear them before sharing privately.
        </p>
      </div>

      {/* Header Actions: Reset All / Clear All */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Tag className="h-3.5 w-3.5 text-indigo-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Document Properties
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!originalMetadata || modifiedFieldCount === 0}
            onClick={handleResetToOriginal}
            title="Restore all fields to original PDF metadata"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Reset All
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            title="Clear all editable metadata fields"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
          >
            <Eraser className="h-3 w-3" />
            Clear All
          </button>
        </div>
      </div>

      {readingFile ? (
        <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 text-xs text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Reading original PDF metadata...
        </div>
      ) : (
        <div className="space-y-3.5">
          {METADATA_FIELDS.map((field) => {
            const originalValue = originalMetadata
              ? originalMetadata[field.key]
              : '';
            const currentValue = formState[field.key];
            const isModified =
              originalMetadata !== null && currentValue !== originalValue;

            return (
              <div
                key={field.key}
                className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-zinc-200">
                    {field.label}
                  </label>
                  {isModified && (
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                        Edited
                      </span>
                      <button
                        type="button"
                        onClick={() => handleResetField(field.key)}
                        title={`Reset ${field.label} to original value`}
                        className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-400 transition hover:text-white"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {field.multiline ? (
                  <textarea
                    rows={2}
                    value={currentValue}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                ) : (
                  <input
                    type="text"
                    value={currentValue}
                    onChange={(e) => updateField(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                )}

                <div className="mt-1.5 flex items-baseline gap-1.5 text-[11px] leading-snug">
                  <span className="shrink-0 font-medium text-zinc-500">
                    Original:
                  </span>
                  {originalValue ? (
                    <span
                      className={`break-all font-mono ${
                        isModified ? 'text-amber-300/90' : 'text-zinc-400'
                      }`}
                    >
                      {originalValue}
                    </span>
                  ) : (
                    <span className="italic text-zinc-500">Not set</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Embedded Timestamps */}
      {originalMetadata && (
        <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <Calendar className="h-3.5 w-3.5 text-zinc-500" />
            Embedded Timestamps
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Original Created</span>
              <span className="font-mono text-[11px] text-zinc-200">
                {formatIsoDateLabel(originalMetadata.creationDateIso)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Original Modified</span>
              <span className="font-mono text-[11px] text-zinc-200">
                {formatIsoDateLabel(originalMetadata.modificationDateIso)}
              </span>
            </div>
            {lastExportedAtIso && (
              <div className="flex items-center justify-between gap-2 border-t border-zinc-800/80 pt-1.5">
                <span className="text-emerald-400">New Modified (Saved)</span>
                <span className="font-mono text-[11px] text-emerald-300">
                  {formatIsoDateLabel(lastExportedAtIso)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 px-3.5 py-2.5 text-[11px] leading-relaxed text-zinc-400">
        {modifiedFieldCount > 0
          ? `${modifiedFieldCount} metadata ${modifiedFieldCount === 1 ? 'field' : 'fields'} changed from original.`
          : 'All metadata fields currently match the original loaded PDF.'}{' '}
        Updates save locally via{' '}
        <span className="text-zinc-200">pdf-lib</span> from a fresh byte copy
        without altering page layout or fonts.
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
                    {modifiedFieldCount > 0 && (
                      <span className="hidden rounded border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 xl:inline-block">
                        {modifiedFieldCount} edited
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
                  disabled={exporting || readingFile}
                  onClick={handleExportPdf}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Updated PDF</span>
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
                      {formState.title
                        ? `Title: ${formState.title}`
                        : 'Untitled PDF'}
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

              {/* Desktop Right-Hand Metadata Inspector Sidebar */}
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
                      PDF Document Metadata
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
          Select PDF to Edit Metadata
        </h3>
        <p className="mt-2 max-w-md text-sm text-zinc-400">
          Drop any PDF here to open the full-screen metadata editor. View and
          update document title, author, subject, keywords, creator, and
          producer locally.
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
