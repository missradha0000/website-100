import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Download,
  FileStack,
  FileText,
  GripVertical,
  Info,
  LayoutGrid,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadBytes,
  formatFileSize,
  generateSamplePdf,
  inspectPdfFile,
  mergePdfDocumentsAdvanced,
  parseOrderedPageRange,
  renderPdfThumbnails,
  type MergePageStep,
} from '../lib/pdfEngine';

interface QueuedMergeFile {
  id: string;
  file: File;
  pageCount: number;
  pageRange: string;
}

interface PageModeItem {
  uid: string;
  fileId: string;
  fileName: string;
  pageIndex: number; // 0-based inside source file
  rotationDelta: number; // 0, 90, 180, 270
}

type MergeMode = 'file' | 'page';
type SortOption =
  | 'manual'
  | 'name-asc'
  | 'name-desc'
  | 'size-asc'
  | 'size-desc'
  | 'pages-desc'
  | 'pages-asc';

interface MergedOutput {
  bytes: Uint8Array;
  fileName: string;
  totalPages: number;
  byteLength: number;
}

function makeFileId(file: File): string {
  return `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeOutputFileName(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|]+/g, '');
  if (!cleaned) return 'tveezal-merged.pdf';
  return /\.pdf$/i.test(cleaned) ? cleaned : `${cleaned}.pdf`;
}

export function MergePdfWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pdfFiles, setPdfFiles] = useState<QueuedMergeFile[]>([]);
  const [mode, setMode] = useState<MergeMode>('file');
  const [sortOption, setSortOption] = useState<SortOption>('manual');
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);

  // Drag-and-drop reorder state for File Mode
  const [draggedFileId, setDraggedFileId] = useState<string | null>(null);
  const [dragOverFileId, setDragOverFileId] = useState<string | null>(null);

  // Page Mode state & lazy thumbnail cache keyed by `${fileId}:${pageIndex}`
  const [pageItems, setPageItems] = useState<PageModeItem[]>([]);
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const loadedThumbFilesRef = useRef<Set<string>>(new Set());
  const [draggedPageUid, setDraggedPageUid] = useState<string | null>(null);
  const [dragOverPageUid, setDragOverPageUid] = useState<string | null>(null);

  // Merge options
  const [sequentialPageLabels, setSequentialPageLabels] = useState(true);
  const [optimizeOutput, setOptimizeOutput] = useState(true);
  const [outputFileName, setOutputFileName] = useState('tveezal-merged.pdf');

  // Processing & status state
  const [readingFiles, setReadingFiles] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [merging, setMerging] = useState(false);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const [mergedOutput, setMergedOutput] = useState<MergedOutput | null>(null);

  const clearMergedOutput = () => {
    setMergedOutput(null);
  };

  // Validate page ranges for every file in File Mode
  const fileRangeAnalysis = useMemo(() => {
    const map = new Map<string, { indices: number[]; error: string | null }>();
    let hasError = false;
    let totalSelectedPages = 0;

    for (const item of pdfFiles) {
      const parsed = parseOrderedPageRange(item.pageRange, item.pageCount);
      map.set(item.id, parsed);
      if (parsed.error) {
        hasError = true;
      } else {
        totalSelectedPages += parsed.indices.length;
      }
    }

    return { map, hasError, totalSelectedPages };
  }, [pdfFiles]);

  // Synchronize newly added / removed files into Page Mode list while preserving custom page order
  const appendPagesForFiles = (addedFiles: QueuedMergeFile[]) => {
    const newPages: PageModeItem[] = [];
    for (const f of addedFiles) {
      for (let p = 0; p < f.pageCount; p++) {
        newPages.push({
          uid: `${f.id}-p${p}-${Math.random().toString(36).slice(2, 6)}`,
          fileId: f.id,
          fileName: f.file.name,
          pageIndex: p,
          rotationDelta: 0,
        });
      }
    }
    setPageItems((prev) => [...prev, ...newPages]);
  };

  // Lazily render thumbnails only when the user opens Page Mode
  useEffect(() => {
    if (mode !== 'page' || pdfFiles.length === 0) return;

    const filesNeedingThumbs = pdfFiles.filter(
      (item) => !loadedThumbFilesRef.current.has(item.id)
    );
    if (filesNeedingThumbs.length === 0) return;

    let cancelled = false;
    setLoadingThumbs(true);

    (async () => {
      try {
        for (const item of filesNeedingThumbs) {
          if (cancelled) break;
          loadedThumbFilesRef.current.add(item.id);
          try {
            const rendered = await renderPdfThumbnails(item.file, 0.36);
            if (cancelled) break;
            setThumbMap((prev) => {
              const next = { ...prev };
              for (const r of rendered) {
                next[`${item.id}:${r.pageIndex}`] = r.dataUrl;
              }
              return next;
            });
          } catch {
            // Allow graceful fallback tile without breaking Page Mode
          }
        }
      } finally {
        if (!cancelled) {
          setLoadingThumbs(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mode, pdfFiles]);

  const handleIncomingFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    setReadingFiles(true);
    clearMergedOutput();

    const accepted: QueuedMergeFile[] = [];
    const errors: string[] = [];

    for (const file of incoming) {
      const looksLikePdf =
        file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (!looksLikePdf) {
        errors.push(`"${file.name}" skipped — only PDF files are supported.`);
        continue;
      }
      try {
        const info = await inspectPdfFile(file);
        accepted.push({
          id: makeFileId(file),
          file,
          pageCount: info.pageCount,
          pageRange: '',
        });
      } catch (err) {
        errors.push(
          err instanceof Error
            ? err.message
            : `"${file.name}" could not be read.`
        );
      }
    }

    if (accepted.length > 0) {
      setPdfFiles((prev) => [...prev, ...accepted]);
      appendPagesForFiles(accepted);
      setSortOption('manual');
    }

    setErrorMessages(errors);
    setReadingFiles(false);
  };

  const handleLoadSamples = async () => {
    setLoadingSample(true);
    setErrorMessages([]);
    try {
      const [s1, s2] = await Promise.all([
        generateSamplePdf('primary'),
        generateSamplePdf('secondary'),
      ]);
      await handleIncomingFiles([s1, s2]);
    } catch {
      setErrorMessages(['Could not generate sample PDF documents.']);
    } finally {
      setLoadingSample(false);
    }
  };

  const handleClearAll = () => {
    setPdfFiles([]);
    setPageItems([]);
    setThumbMap({});
    loadedThumbFilesRef.current.clear();
    setSortOption('manual');
    setErrorMessages([]);
    setMergedOutput(null);
  };

  const handleRemoveFile = (fileId: string) => {
    setPdfFiles((prev) => prev.filter((item) => item.id !== fileId));
    setPageItems((prev) => prev.filter((pg) => pg.fileId !== fileId));
    loadedThumbFilesRef.current.delete(fileId);
    clearMergedOutput();
  };

  const handleUpdatePageRange = (fileId: string, nextRange: string) => {
    setPdfFiles((prev) =>
      prev.map((item) =>
        item.id === fileId ? { ...item, pageRange: nextRange } : item
      )
    );
    clearMergedOutput();
  };

  const handleMoveFile = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pdfFiles.length) return;
    setPdfFiles((prev) => {
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
    setSortOption('manual');
    clearMergedOutput();
  };

  const handleDropReorderFile = (targetFileId: string) => {
    if (!draggedFileId || draggedFileId === targetFileId) {
      setDraggedFileId(null);
      setDragOverFileId(null);
      return;
    }
    setPdfFiles((prev) => {
      const fromIdx = prev.findIndex((f) => f.id === draggedFileId);
      const toIdx = prev.findIndex((f) => f.id === targetFileId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setSortOption('manual');
    setDraggedFileId(null);
    setDragOverFileId(null);
    clearMergedOutput();
  };

  const applySortOrder = (nextSort: SortOption) => {
    setSortOption(nextSort);
    if (nextSort === 'manual') return;
    setPdfFiles((prev) => {
      const copy = [...prev];
      switch (nextSort) {
        case 'name-asc':
          copy.sort((a, b) =>
            a.file.name.localeCompare(b.file.name, undefined, { numeric: true })
          );
          break;
        case 'name-desc':
          copy.sort((a, b) =>
            b.file.name.localeCompare(a.file.name, undefined, { numeric: true })
          );
          break;
        case 'size-asc':
          copy.sort((a, b) => a.file.size - b.file.size);
          break;
        case 'size-desc':
          copy.sort((a, b) => b.file.size - a.file.size);
          break;
        case 'pages-asc':
          copy.sort((a, b) => a.pageCount - b.pageCount);
          break;
        case 'pages-desc':
          copy.sort((a, b) => b.pageCount - a.pageCount);
          break;
      }
      return copy;
    });
    clearMergedOutput();
  };

  const handleReverseOrder = () => {
    if (mode === 'file') {
      setPdfFiles((prev) => [...prev].reverse());
      setSortOption('manual');
    } else {
      setPageItems((prev) => [...prev].reverse());
    }
    clearMergedOutput();
  };

  // --- Page Mode Handlers ---
  const handleMovePage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pageItems.length) return;
    setPageItems((prev) => {
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
    clearMergedOutput();
  };

  const handleRotatePage = (uid: string) => {
    setPageItems((prev) =>
      prev.map((pg) =>
        pg.uid === uid
          ? { ...pg, rotationDelta: (pg.rotationDelta + 90) % 360 }
          : pg
      )
    );
    clearMergedOutput();
  };

  const handleRemovePage = (uid: string) => {
    setPageItems((prev) => prev.filter((pg) => pg.uid !== uid));
    clearMergedOutput();
  };

  const handleDropReorderPage = (targetUid: string) => {
    if (!draggedPageUid || draggedPageUid === targetUid) {
      setDraggedPageUid(null);
      setDragOverPageUid(null);
      return;
    }
    setPageItems((prev) => {
      const fromIdx = prev.findIndex((p) => p.uid === draggedPageUid);
      const toIdx = prev.findIndex((p) => p.uid === targetUid);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
    setDraggedPageUid(null);
    setDragOverPageUid(null);
    clearMergedOutput();
  };

  const handleRebuildPageModeFromFiles = () => {
    const rebuilt: PageModeItem[] = [];
    for (const f of pdfFiles) {
      const parsed = parseOrderedPageRange(f.pageRange, f.pageCount);
      const indices =
        parsed.error === null
          ? parsed.indices
          : Array.from({ length: f.pageCount }, (_, i) => i);
      for (const pIdx of indices) {
        rebuilt.push({
          uid: `${f.id}-p${pIdx}-${Math.random().toString(36).slice(2, 6)}`,
          fileId: f.id,
          fileName: f.file.name,
          pageIndex: pIdx,
          rotationDelta: 0,
        });
      }
    }
    setPageItems(rebuilt);
    clearMergedOutput();
  };

  // --- Merge Execution ---
  const activeSelectedPageCount =
    mode === 'file' ? fileRangeAnalysis.totalSelectedPages : pageItems.length;

  const canMerge =
    !merging &&
    !readingFiles &&
    pdfFiles.length > 0 &&
    activeSelectedPageCount > 0 &&
    (mode === 'page' || !fileRangeAnalysis.hasError);

  const handleMergePdfs = async () => {
    if (!canMerge) return;

    setMerging(true);
    setErrorMessages([]);
    setMergedOutput(null);

    try {
      const fileLookup = new Map(pdfFiles.map((item) => [item.id, item.file]));
      const steps: MergePageStep[] = [];

      if (mode === 'file') {
        for (const item of pdfFiles) {
          const parsed = parseOrderedPageRange(item.pageRange, item.pageCount);
          if (parsed.error) {
            throw new Error(`"${item.file.name}": ${parsed.error}`);
          }
          for (const pageIndex of parsed.indices) {
            steps.push({
              fileId: item.id,
              file: item.file,
              pageIndex,
            });
          }
        }
      } else {
        for (const pg of pageItems) {
          const srcFile = fileLookup.get(pg.fileId);
          if (!srcFile) continue;
          steps.push({
            fileId: pg.fileId,
            file: srcFile,
            pageIndex: pg.pageIndex,
            rotationDelta: pg.rotationDelta,
          });
        }
      }

      if (steps.length === 0) {
        throw new Error('No pages are selected to merge.');
      }

      const result = await mergePdfDocumentsAdvanced(steps, {
        sequentialPageLabels,
        optimizeOutput,
      });

      setMergedOutput({
        bytes: result.bytes,
        fileName: normalizeOutputFileName(outputFileName),
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      });
    } catch (err) {
      setErrorMessages([
        err instanceof Error
          ? err.message
          : 'Failed to merge PDFs. Please verify your files and try again.',
      ]);
    } finally {
      setMerging(false);
    }
  };

  const handleDownloadMerged = () => {
    if (!mergedOutput) return;
    downloadBytes(mergedOutput.bytes, mergedOutput.fileName);
  };

  const totalRawPages = useMemo(
    () => pdfFiles.reduce((acc, f) => acc + f.pageCount, 0),
    [pdfFiles]
  );

  return (
    <div className="space-y-5">
      {/* Hidden shared multi-PDF file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleIncomingFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* 1. PERSISTENT DROP-ZONE AT THE TOP */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Select or drag and drop PDF files to merge"
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (e.dataTransfer.types.includes('Files')) {
            setIsDraggingUpload(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDraggingUpload(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingUpload(false);
          if (e.dataTransfer.files?.length) {
            void handleIncomingFiles(Array.from(e.dataTransfer.files));
          }
        }}
        className={`group flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center transition-colors focus-visible:border-[#6366F1] focus-visible:outline-none ${
          pdfFiles.length === 0 ? 'min-h-[210px] py-10' : 'py-6'
        } ${
          isDraggingUpload
            ? 'border-[#6366F1] bg-[#6366F1]/12'
            : 'border-[#4D4D4D] bg-[#222222] hover:border-[#A5B4FC] hover:bg-[#262626]'
        }`}
      >
        {readingFiles ? (
          <Loader2
            className="mb-3 h-7 w-7 animate-spin text-[#A5B4FC]"
            aria-hidden="true"
          />
        ) : (
          <Upload
            className="mb-3 h-7 w-7 text-[#A3A3A3] transition-colors group-hover:text-[#A5B4FC]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        )}

        <p className="text-sm text-[#B3B3B3] sm:text-base">
          <span className="font-semibold text-white">
            {pdfFiles.length === 0
              ? 'Click to select PDF files'
              : 'Drop more PDF files here'}
          </span>{' '}
          or drag and drop anytime
        </p>
        <p className="mt-1.5 text-xs text-[#888888]">
          Multiple PDF files supported · 100% browser-side processing with zero server uploads
        </p>

        {pdfFiles.length === 0 && (
          <button
            type="button"
            disabled={loadingSample || readingFiles}
            onClick={(e) => {
              e.stopPropagation();
              void handleLoadSamples();
            }}
            className="mt-5 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3.5 py-2 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#6366F1] hover:text-white disabled:opacity-50"
          >
            {loadingSample ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
            )}
            <span>{loadingSample ? 'Loading samples…' : 'Try with Sample PDFs'}</span>
          </button>
        )}
      </div>

      {/* ACTION BAR DIRECTLY BELOW DROP-ZONE */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={readingFiles}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222222] px-3.5 text-xs font-semibold text-white transition-colors hover:border-[#6366F1] hover:bg-[#2C2C32] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
            <span>Add More Files</span>
          </button>

          <button
            type="button"
            onClick={handleClearAll}
            disabled={pdfFiles.length === 0 || merging}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222222] px-3.5 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear All</span>
          </button>

          <div className="flex items-center gap-1.5">
            <label htmlFor="merge-pdf-sort" className="sr-only">
              Sort uploaded PDFs
            </label>
            <select
              id="merge-pdf-sort"
              value={sortOption}
              disabled={pdfFiles.length < 2 || mode !== 'file'}
              onChange={(e) => applySortOrder(e.target.value as SortOption)}
              className="h-10 cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] focus:border-[#6366F1] focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            >
              <option value="manual">Sort: Custom Order</option>
              <option value="name-asc">Sort: Name (A–Z)</option>
              <option value="name-desc">Sort: Name (Z–A)</option>
              <option value="size-asc">Sort: Size (Smallest)</option>
              <option value="size-desc">Sort: Size (Largest)</option>
              <option value="pages-desc">Sort: Pages (Most)</option>
              <option value="pages-asc">Sort: Pages (Fewest)</option>
            </select>

            <button
              type="button"
              title="Reverse current order"
              aria-label="Reverse current order"
              disabled={
                (mode === 'file' ? pdfFiles.length < 2 : pageItems.length < 2) ||
                merging
              }
              onClick={handleReverseOrder}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Reverse</span>
            </button>
          </div>
        </div>

        {/* Unboxed quiet summary metadata (zero pills) */}
        <div className="flex items-center gap-2 text-xs text-[#A3A3A3]">
          <span className="font-mono tabular-nums text-white">{pdfFiles.length}</span>
          <span>{pdfFiles.length === 1 ? 'file' : 'files'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-white">
            {activeSelectedPageCount}
          </span>
          <span>
            {activeSelectedPageCount === 1 ? 'page' : 'pages'} selected
            {totalRawPages > 0 && activeSelectedPageCount !== totalRawPages
              ? ` of ${totalRawPages}`
              : ''}
          </span>
        </div>
      </div>

      {/* CLEAR ERROR ALERTS (CORRUPTED / PASSWORD-PROTECTED / INVALID FILES) */}
      {errorMessages.length > 0 && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
              aria-hidden="true"
            />
            <div className="space-y-1 text-xs leading-relaxed">
              {errorMessages.map((msg, idx) => (
                <p key={idx}>{msg}</p>
              ))}
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErrorMessages([])}
            className="shrink-0 cursor-pointer rounded p-1 text-red-300 transition-colors hover:bg-red-500/20 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 2. MODE SWITCHER & HOW IT WORKS HELPER */}
      <div className="space-y-4 border-t border-[#3D3D3D] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Merge workflow mode"
            className="inline-flex items-center gap-1 rounded-lg border border-[#3D3D3D] bg-[#222222] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'file'}
              onClick={() => {
                setMode('file');
                clearMergedOutput();
              }}
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
                mode === 'file'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              <FileStack className="h-3.5 w-3.5" aria-hidden="true" />
              <span>File Mode</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'page'}
              onClick={() => {
                setMode('page');
                clearMergedOutput();
              }}
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
                mode === 'page'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Page Mode</span>
            </button>
          </div>

          {mode === 'page' && pdfFiles.length > 0 && (
            <button
              type="button"
              onClick={handleRebuildPageModeFromFiles}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sync Pages from File Mode</span>
            </button>
          )}
        </div>

        {/* Compact "How it works" helper box */}
        <div className="flex items-start gap-2.5 rounded-xl border border-[#3D3D3D] bg-[#222222] px-4 py-3 text-xs leading-relaxed text-[#B3B3B3]">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[#A5B4FC]"
            aria-hidden="true"
          />
          {mode === 'file' ? (
            <p>
              <span className="font-semibold text-white">How File Mode works:</span>{' '}
              Drag cards by the grip handle or use the up/down arrows to set your merge order.
              Enter optional page ranges such as{' '}
              <span className="font-mono text-[#D4D4D4]">1-3, 5</span> to pick specific pages
              from any PDF, or leave the Pages field blank to include every page.
            </p>
          ) : (
            <p>
              <span className="font-semibold text-white">How Page Mode works:</span>{' '}
              Drag individual page thumbnails (or use the left/right buttons) to interleave and
              reorder pages across all uploaded PDFs, rotate pages 90°, or remove pages you do
              not need before merging.
            </p>
          )}
        </div>

        {/* FILE LIST (FILE MODE) OR PAGE THUMBNAIL GRID (PAGE MODE) */}
        {pdfFiles.length === 0 ? (
          <div className="rounded-xl border border-[#3D3D3D] bg-[#222222]/60 px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#D4D4D4]">
              No PDF files added yet
            </p>
            <p className="mt-1 text-xs text-[#888888]">
              Upload two or more PDFs above to reorder them, pick optional page ranges, and merge into a single document.
            </p>
          </div>
        ) : mode === 'file' ? (
          <div className="space-y-3">
            {pdfFiles.map((item, idx) => {
              const analysis = fileRangeAnalysis.map.get(item.id);
              const selectedCount = analysis?.indices.length ?? item.pageCount;
              const rangeError = analysis?.error ?? null;
              const isDragged = draggedFileId === item.id;
              const isDragTarget =
                dragOverFileId === item.id && draggedFileId !== item.id;

              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedFileId(item.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (draggedFileId && draggedFileId !== item.id) {
                      setDragOverFileId(item.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverFileId === item.id) {
                      setDragOverFileId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropReorderFile(item.id);
                  }}
                  onDragEnd={() => {
                    setDraggedFileId(null);
                    setDragOverFileId(null);
                  }}
                  className={`flex flex-col gap-3 rounded-xl border p-4 transition-colors lg:flex-row lg:items-center lg:justify-between ${
                    isDragTarget
                      ? 'border-[#6366F1] bg-[#282834]'
                      : 'border-[#3D3D3D] bg-[#222222]'
                  } ${isDragged ? 'opacity-60' : 'opacity-100'}`}
                >
                  {/* Left: Drag Handle, Order Controls & File Metadata */}
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div
                      title="Drag to reorder"
                      className="flex shrink-0 cursor-grab items-center text-[#7A7A7A] active:cursor-grabbing"
                    >
                      <GripVertical className="h-4 w-4" aria-hidden="true" />
                    </div>

                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        aria-label={`Move ${item.file.name} up`}
                        disabled={idx === 0}
                        onClick={() => handleMoveFile(idx, -1)}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] transition-colors hover:border-[#6366F1] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${item.file.name} down`}
                        disabled={idx === pdfFiles.length - 1}
                        onClick={() => handleMoveFile(idx, 1)}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] transition-colors hover:border-[#6366F1] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>

                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2A2A2A] font-mono text-xs font-semibold tabular-nums text-[#D4D4D4]">
                      {idx + 1}
                    </span>

                    <FileText
                      className="h-5 w-5 shrink-0 text-[#F87171]"
                      aria-hidden="true"
                    />

                    <div className="min-w-0 flex-1">
                      <p
                        title={item.file.name}
                        className="truncate text-sm font-semibold text-white"
                      >
                        {item.file.name}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#A3A3A3]">
                        <span className="font-mono tabular-nums text-[#D4D4D4]">
                          Total: {item.pageCount}{' '}
                          {item.pageCount === 1 ? 'page' : 'pages'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatFileSize(item.file.size)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Right: Optional Page Range Input + Remove Button */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start lg:items-center lg:gap-3">
                    <div className="w-full sm:w-64">
                      <label
                        htmlFor={`pages-input-${item.id}`}
                        className="sr-only"
                      >
                        Pages for {item.file.name} (e.g., 1-3, 5)
                      </label>
                      <input
                        id={`pages-input-${item.id}`}
                        type="text"
                        value={item.pageRange}
                        onChange={(e) =>
                          handleUpdatePageRange(item.id, e.target.value)
                        }
                        placeholder="Pages (e.g., 1-3, 5) — blank = all"
                        className={`h-10 w-full rounded-lg border bg-[#1B1B1F] px-3 font-mono text-xs text-white placeholder-[#777777] focus:outline-none ${
                          rangeError
                            ? 'border-amber-400/70 focus:border-amber-400'
                            : 'border-[#3D3D3D] focus:border-[#6366F1]'
                        }`}
                      />
                      <p
                        className={`mt-1 text-[11px] ${
                          rangeError ? 'text-amber-300' : 'text-[#888888]'
                        }`}
                      >
                        {rangeError
                          ? rangeError
                          : item.pageRange.trim()
                            ? `Selected ${selectedCount} of ${item.pageCount} ${
                                item.pageCount === 1 ? 'page' : 'pages'
                              }`
                            : `All ${item.pageCount} ${
                                item.pageCount === 1 ? 'page' : 'pages'
                              } included`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveFile(item.id)}
                      aria-label={`Delete ${item.file.name}`}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* PAGE MODE VISUAL GRID */
          <div className="space-y-3">
            {loadingThumbs && (
              <div className="flex items-center gap-2 text-xs text-[#A5B4FC]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Rendering page thumbnails locally…</span>
              </div>
            )}

            {pageItems.length === 0 ? (
              <div className="rounded-xl border border-[#3D3D3D] bg-[#222222] p-8 text-center">
                <p className="text-sm text-[#D4D4D4]">
                  All pages have been removed from the queue.
                </p>
                <button
                  type="button"
                  onClick={handleRebuildPageModeFromFiles}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3.5 py-2 text-xs font-medium text-white hover:border-[#6366F1]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restore All Pages</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {pageItems.map((pg, idx) => {
                  const thumbSrc = thumbMap[`${pg.fileId}:${pg.pageIndex}`];
                  const isDragged = draggedPageUid === pg.uid;
                  const isDragTarget =
                    dragOverPageUid === pg.uid && draggedPageUid !== pg.uid;

                  return (
                    <div
                      key={pg.uid}
                      draggable
                      onDragStart={(e) => {
                        setDraggedPageUid(pg.uid);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', pg.uid);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (draggedPageUid && draggedPageUid !== pg.uid) {
                          setDragOverPageUid(pg.uid);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverPageUid === pg.uid) {
                          setDragOverPageUid(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropReorderPage(pg.uid);
                      }}
                      onDragEnd={() => {
                        setDraggedPageUid(null);
                        setDragOverPageUid(null);
                      }}
                      className={`flex flex-col overflow-hidden rounded-xl border transition-colors ${
                        isDragTarget
                          ? 'border-[#6366F1] bg-[#282834]'
                          : 'border-[#3D3D3D] bg-[#222222]'
                      } ${isDragged ? 'opacity-55' : 'opacity-100'}`}
                    >
                      <div className="relative flex aspect-[3/4] cursor-grab items-center justify-center overflow-hidden bg-[#18181B] p-2.5 active:cursor-grabbing">
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={`${pg.fileName} page ${pg.pageIndex + 1}`}
                            style={{
                              transform: `rotate(${pg.rotationDelta}deg)`,
                            }}
                            className="max-h-full max-w-full object-contain transition-transform duration-150"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-[#777777]">
                            <FileText className="h-6 w-6" aria-hidden="true" />
                            <span className="font-mono text-[11px] tabular-nums">
                              Page {pg.pageIndex + 1}
                            </span>
                          </div>
                        )}

                        <span className="absolute left-2 top-2 rounded bg-[#222222]/90 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-white">
                          #{idx + 1}
                        </span>
                      </div>

                      <div className="border-t border-[#3D3D3D] px-2.5 py-2">
                        <p
                          title={pg.fileName}
                          className="truncate text-[11px] font-medium text-[#D4D4D4]"
                        >
                          {pg.fileName}
                        </p>
                        <p className="font-mono text-[10px] tabular-nums text-[#888888]">
                          Source p. {pg.pageIndex + 1}
                          {pg.rotationDelta !== 0 ? ` · ${pg.rotationDelta}°` : ''}
                        </p>

                        <div className="mt-2 flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Move page earlier"
                              disabled={idx === 0}
                              onClick={() => handleMovePage(idx, -1)}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white disabled:opacity-30"
                            >
                              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Move page later"
                              disabled={idx === pageItems.length - 1}
                              onClick={() => handleMovePage(idx, 1)}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white disabled:opacity-30"
                            >
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Rotate page 90 degrees"
                              onClick={() => handleRotatePage(pg.uid)}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white"
                            >
                              <RotateCw className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Remove page"
                              onClick={() => handleRemovePage(pg.uid)}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. MERGE OPTIONS, LARGE PRIMARY CTA & INSTANT DOWNLOAD */}
      <div className="space-y-4 border-t border-[#3D3D3D] pt-5">
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5 lg:grid-cols-12 lg:items-center">
          <div className="space-y-3 lg:col-span-8">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#E5E5E5]">
              <input
                type="checkbox"
                checked={sequentialPageLabels}
                onChange={(e) => {
                  setSequentialPageLabels(e.target.checked);
                  clearMergedOutput();
                }}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-[#525252] accent-[#6366F1]"
              />
              <span>
                <span className="font-medium text-white">
                  Keep clean sequential page numbering
                </span>
                <span className="block text-xs text-[#9A9A9A]">
                  Resets PDF page labels to continuous numbering (1, 2, 3…) across the merged document.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#E5E5E5]">
              <input
                type="checkbox"
                checked={optimizeOutput}
                onChange={(e) => {
                  setOptimizeOutput(e.target.checked);
                  clearMergedOutput();
                }}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-[#525252] accent-[#6366F1]"
              />
              <span>
                <span className="font-medium text-white">
                  Remove duplicate font streams &amp; optimize metadata
                </span>
                <span className="block text-xs text-[#9A9A9A]">
                  Shares copied document resources, strips redundant metadata, and saves compact object streams.
                </span>
              </span>
            </label>
          </div>

          <div className="lg:col-span-4">
            <label
              htmlFor="merge-output-filename"
              className="block text-xs font-medium text-[#B3B3B3]"
            >
              Output Filename
            </label>
            <input
              id="merge-output-filename"
              type="text"
              value={outputFileName}
              onChange={(e) => {
                setOutputFileName(e.target.value);
                clearMergedOutput();
              }}
              placeholder="tveezal-merged.pdf"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#3D3D3D] bg-[#1B1B1F] px-3 text-sm text-white placeholder-[#777777] focus:border-[#6366F1] focus:outline-none"
            />
          </div>
        </div>

        {/* Full-Width Primary CTA */}
        <button
          type="button"
          disabled={!canMerge}
          onClick={() => void handleMergePdfs()}
          className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#6366F1] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {merging ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Merging PDFs locally…</span>
            </>
          ) : (
            <>
              <FileStack className="h-4 w-4" aria-hidden="true" />
              <span>
                Merge PDFs
                {activeSelectedPageCount > 0
                  ? ` (${activeSelectedPageCount} ${
                      activeSelectedPageCount === 1 ? 'page' : 'pages'
                    })`
                  : ''}
              </span>
            </>
          )}
        </button>

        {/* Instant Download Ready Card */}
        {mergedOutput && (
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-white">
                  Merged PDF Ready
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#D4D4D4]">
                  <span>{mergedOutput.fileName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {mergedOutput.totalPages}{' '}
                    {mergedOutput.totalPages === 1 ? 'page' : 'pages'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatFileSize(mergedOutput.byteLength)}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadMerged}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Merged PDF</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
