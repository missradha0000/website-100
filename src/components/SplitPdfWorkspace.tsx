import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Layers,
  LayoutGrid,
  Loader2,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  createZipFromFiles,
  downloadBytes,
  formatFileSize,
  formatPageIndicesToRange,
  inspectPdfFile,
  parseSplitRangeGroups,
  renderPdfThumbnails,
  splitPdfByGroups,
  type SplitPdfOutputItem,
} from '../lib/pdfEngine';
import { revokeAllObjectUrls, revokeObjectUrlSafe } from '../lib/perfUtils';

type SplitMode = 'ranges' | 'every-n';
type RangeOutputMode = 'combined' | 'separate';

interface LoadedPdf {
  id: string;
  file: File;
  pageCount: number;
  baseName: string;
}

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

export function SplitPdfWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);

  // Split mode & options
  const [splitMode, setSplitMode] = useState<SplitMode>('ranges');
  const [rangeInput, setRangeInput] = useState('');
  const [rangeOutputMode, setRangeOutputMode] =
    useState<RangeOutputMode>('combined');
  const [everyNInput, setEveryNInput] = useState('1');

  // Optional visual page selector (off by default so pdfjs-dist runs only when user requests it)
  const [showVisualPicker, setShowVisualPicker] = useState(false);
  const [visualSelectedSet, setVisualSelectedSet] = useState<Set<number>>(
    () => new Set()
  );
  const [thumbMap, setThumbMap] = useState<Record<number, string>>({});
  const thumbUrlsRef = useRef<Map<number, string>>(new Map());
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const renderedThumbPagesRef = useRef<Set<number>>(new Set());
  const visualGridRef = useRef<HTMLDivElement>(null);
  const [visiblePickerPages, setVisiblePickerPages] = useState<Set<number>>(
    () => new Set()
  );

  // Output & status state
  const [splitting, setSplitting] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<SplitPdfOutputItem[]>([]);

  const clearOutputs = () => {
    setOutputs([]);
  };

  const clearThumbnailCache = () => {
    revokeAllObjectUrls(thumbUrlsRef.current.values());
    thumbUrlsRef.current.clear();
    renderedThumbPagesRef.current.clear();
    setThumbMap({});
    setVisiblePickerPages(new Set());
  };

  // Always revoke created Blob Object URLs on unmount to keep mobile memory clean
  useEffect(() => {
    const urls = thumbUrlsRef.current;
    return () => {
      revokeAllObjectUrls(urls.values());
      urls.clear();
    };
  }, []);

  // For large PDFs (> 45 pages), observe visual picker tiles lazily as user scrolls
  useEffect(() => {
    if (!showVisualPicker || !loadedPdf || loadedPdf.pageCount <= 45) return;
    const container = visualGridRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idxStr = (entry.target as HTMLElement).dataset.splitPage;
          if (!idxStr) continue;
          const pageIdx = Number(idxStr);
          if (!Number.isNaN(pageIdx) && !renderedThumbPagesRef.current.has(pageIdx)) {
            newlyVisible.push(pageIdx);
          }
        }
        if (newlyVisible.length > 0) {
          setVisiblePickerPages((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const p of newlyVisible) {
              if (!next.has(p)) {
                next.add(p);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      },
      { rootMargin: '500px 0px' }
    );

    const tiles = container.querySelectorAll<HTMLElement>('[data-split-page]');
    tiles.forEach((tile) => observer.observe(tile));

    return () => observer.disconnect();
  }, [showVisualPicker, loadedPdf]);

  // Lazily stream thumbnails ONLY when the user toggles Visual Page Picker ON
  useEffect(() => {
    if (!showVisualPicker || !loadedPdf) {
      setLoadingThumbs(false);
      return;
    }

    const isLargeDoc = loadedPdf.pageCount > 45;
    const missingIndices: number[] = [];
    for (let i = 0; i < loadedPdf.pageCount; i++) {
      if (renderedThumbPagesRef.current.has(i)) continue;
      if (isLargeDoc && i >= 36 && !visiblePickerPages.has(i)) continue;
      missingIndices.push(i);
    }
    if (missingIndices.length === 0) {
      setLoadingThumbs(false);
      return;
    }

    let cancelled = false;
    setLoadingThumbs(true);

    renderPdfThumbnails(loadedPdf.file, 0.55, {
      batchSize: 6,
      targetWidthPx: 320,
      pageIndices: missingIndices,
      useBlobUrl: true,
      shouldCancel: () => cancelled,
      onBatchRendered: (batch) => {
        if (cancelled) {
          for (const item of batch) revokeObjectUrlSafe(item.dataUrl);
          return;
        }
        for (const item of batch) {
          const oldUrl = thumbUrlsRef.current.get(item.pageIndex);
          if (oldUrl && oldUrl !== item.dataUrl) {
            revokeObjectUrlSafe(oldUrl);
          }
          thumbUrlsRef.current.set(item.pageIndex, item.dataUrl);
          renderedThumbPagesRef.current.add(item.pageIndex);
        }
        setThumbMap((prev) => {
          const next = { ...prev };
          for (const item of batch) {
            next[item.pageIndex] = item.dataUrl;
          }
          return next;
        });
      },
    })
      .catch(() => {
        // Fallback placeholder tiles remain usable if preview rendering fails
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingThumbs(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [showVisualPicker, loadedPdf, visiblePickerPages]);

  const handleIncomingFile = async (incoming: File[]) => {
    const first = incoming[0];
    if (!first) return;

    const looksLikePdf =
      first.type === 'application/pdf' || /\.pdf$/i.test(first.name);
    if (!looksLikePdf) {
      setErrorMessage(
        `"${first.name}" is not a PDF file. Please select a valid .pdf document.`
      );
      return;
    }

    setReadingFile(true);
    setErrorMessage(null);
    setOutputs([]);

    try {
      const info = await inspectPdfFile(first);
      clearThumbnailCache();
      const nextId = `${first.name}-${first.size}-${Date.now()}`;
      setLoadedPdf({
        id: nextId,
        file: first,
        pageCount: info.pageCount,
        baseName: getBaseName(first.name),
      });

      // Set sensible default range (e.g., "1-3" or "1")
      const defaultEnd = Math.min(info.pageCount, 3);
      const defaultRange =
        info.pageCount === 1 ? '1' : `1-${defaultEnd}`;
      setRangeInput(defaultRange);
      setEveryNInput('1');
      setShowVisualPicker(false);

      const initialSet = new Set<number>();
      for (let i = 0; i < defaultEnd; i++) {
        initialSet.add(i);
      }
      setVisualSelectedSet(initialSet);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : `"${first.name}" could not be read. It may be encrypted or corrupted.`
      );
    } finally {
      setReadingFile(false);
    }
  };

  const handleClearFile = () => {
    clearThumbnailCache();
    setLoadedPdf(null);
    setRangeInput('');
    setEveryNInput('1');
    setShowVisualPicker(false);
    setVisualSelectedSet(new Set());
    setOutputs([]);
    setErrorMessage(null);
  };

  // Live validation & planned output groups
  const splitPlan = useMemo(() => {
    if (!loadedPdf) {
      return {
        groups: [] as {
          filename: string;
          rangeLabel: string;
          pageIndices: number[];
        }[],
        totalOutputPages: 0,
        validationError: null as string | null,
      };
    }

    if (splitMode === 'ranges') {
      const parsed = parseSplitRangeGroups(rangeInput, loadedPdf.pageCount);
      if (parsed.error) {
        return {
          groups: [],
          totalOutputPages: 0,
          validationError: parsed.error,
        };
      }

      if (rangeOutputMode === 'combined') {
        const cleanLabel = formatPageIndicesToRange(parsed.flatIndices) || 'selected';
        return {
          groups: [
            {
              filename: `${loadedPdf.baseName}-extracted.pdf`,
              rangeLabel: `Pages ${cleanLabel}`,
              pageIndices: parsed.flatIndices,
            },
          ],
          totalOutputPages: parsed.flatIndices.length,
          validationError: null,
        };
      }

      const separateGroups = parsed.groups.map((grp, idx) => ({
        filename: `${loadedPdf.baseName}-part-${idx + 1}-${grp.label}.pdf`,
        rangeLabel: grp.label.replace(/-/g, ' '),
        pageIndices: grp.indices,
      }));
      return {
        groups: separateGroups,
        totalOutputPages: parsed.flatIndices.length,
        validationError: null,
      };
    }

    // Split Every N Pages
    const trimmedN = everyNInput.trim();
    if (!/^\d+$/.test(trimmedN)) {
      return {
        groups: [],
        totalOutputPages: 0,
        validationError: `Enter a whole number between 1 and ${loadedPdf.pageCount}.`,
      };
    }
    const n = parseInt(trimmedN, 10);
    if (n < 1 || n > loadedPdf.pageCount) {
      return {
        groups: [],
        totalOutputPages: 0,
        validationError: `Chunk size must be between 1 and ${loadedPdf.pageCount} pages.`,
      };
    }

    const chunkGroups: {
      filename: string;
      rangeLabel: string;
      pageIndices: number[];
    }[] = [];

    for (let start = 0; start < loadedPdf.pageCount; start += n) {
      const end = Math.min(start + n, loadedPdf.pageCount);
      const indices: number[] = [];
      for (let p = start; p < end; p++) {
        indices.push(p);
      }
      const partNumber = chunkGroups.length + 1;
      const startHuman = start + 1;
      const endHuman = end;
      const pageTag =
        startHuman === endHuman
          ? `page-${startHuman}`
          : `pages-${startHuman}-${endHuman}`;
      chunkGroups.push({
        filename: `${loadedPdf.baseName}-part-${partNumber}-${pageTag}.pdf`,
        rangeLabel:
          startHuman === endHuman
            ? `Page ${startHuman}`
            : `Pages ${startHuman}–${endHuman}`,
        pageIndices: indices,
      });
    }

    return {
      groups: chunkGroups,
      totalOutputPages: loadedPdf.pageCount,
      validationError: null,
    };
  }, [loadedPdf, splitMode, rangeInput, rangeOutputMode, everyNInput]);

  // Sync range text edits into visual selection highlight when valid
  const handleRangeInputChange = (value: string) => {
    setRangeInput(value);
    clearOutputs();
    if (loadedPdf) {
      const parsed = parseSplitRangeGroups(value, loadedPdf.pageCount);
      if (!parsed.error) {
        setVisualSelectedSet(new Set(parsed.flatIndices));
      }
    }
  };

  const handleToggleVisualPage = (pageIndex: number) => {
    setVisualSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(pageIndex)) {
        next.delete(pageIndex);
      } else {
        next.add(pageIndex);
      }
      setRangeInput(formatPageIndicesToRange(Array.from(next)));
      clearOutputs();
      return next;
    });
  };

  const handleSelectAllVisualPages = () => {
    if (!loadedPdf) return;
    const all = new Set<number>();
    for (let i = 0; i < loadedPdf.pageCount; i++) {
      all.add(i);
    }
    setVisualSelectedSet(all);
    setRangeInput(loadedPdf.pageCount === 1 ? '1' : `1-${loadedPdf.pageCount}`);
    clearOutputs();
  };

  const handleClearVisualPages = () => {
    setVisualSelectedSet(new Set());
    setRangeInput('');
    clearOutputs();
  };

  const canSplit =
    Boolean(loadedPdf) &&
    !readingFile &&
    !splitting &&
    !splitPlan.validationError &&
    splitPlan.groups.length > 0;

  const handleSplitPdf = async () => {
    if (!loadedPdf || !canSplit) return;

    setSplitting(true);
    setErrorMessage(null);
    setOutputs([]);

    try {
      const generated = await splitPdfByGroups(loadedPdf.file, splitPlan.groups);
      setOutputs(generated);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to split the PDF. Please verify the file and try again.'
      );
    } finally {
      setSplitting(false);
    }
  };

  const handleDownloadSingle = (item: SplitPdfOutputItem) => {
    downloadBytes(item.bytes, item.filename, 'application/pdf');
  };

  const handleDownloadZip = async () => {
    if (!loadedPdf || outputs.length === 0 || zipping) return;
    setZipping(true);
    setErrorMessage(null);
    try {
      const zipBytes = await createZipFromFiles(
        outputs.map((item) => ({
          filename: item.filename,
          bytes: item.bytes,
        }))
      );
      downloadBytes(
        zipBytes,
        `${loadedPdf.baseName}-split-pdfs.zip`,
        'application/zip'
      );
    } catch {
      setErrorMessage('Could not create ZIP archive. Try downloading individual PDFs below.');
    } finally {
      setZipping(false);
    }
  };

  const totalOutputBytes = useMemo(
    () => outputs.reduce((acc, item) => acc + item.bytes.byteLength, 0),
    [outputs]
  );

  const quickChunkPresets = useMemo(() => {
    if (!loadedPdf) return [];
    return [1, 2, 5, 10].filter((n) => n <= loadedPdf.pageCount);
  }, [loadedPdf]);

  return (
    <div className="space-y-5">
      {/* Hidden PDF file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleIncomingFile(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* 1. NON-SHRINKING FULL-WIDTH UPLOAD DROP-ZONE */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Select or drag and drop a PDF file to split"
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
            void handleIncomingFile(Array.from(e.dataTransfer.files));
          }
        }}
        className={`group flex min-h-[340px] w-full shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6366F1] sm:min-h-[390px] ${
          isDraggingUpload
            ? 'border-[#6366F1] bg-[#6366F1]/12'
            : 'border-[#4D4D4D] bg-[#222222] hover:border-[#A5B4FC] hover:bg-[#262626]'
        }`}
      >
        {readingFile ? (
          <Loader2
            className="mb-4 h-7 w-7 animate-spin text-[#A5B4FC]"
            aria-hidden="true"
          />
        ) : (
          <Upload
            className="mb-4 h-7 w-7 text-[#A3A3A3] transition-colors group-hover:text-[#A5B4FC]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        )}

        <p className="text-sm text-[#B3B3B3] sm:text-base">
          <span className="font-semibold text-white">
            {loadedPdf ? 'Click to select another PDF file' : 'Click to select a PDF file'}
          </span>{' '}
          or drag and drop
        </p>
        <p className="mt-2.5 text-xs text-[#888888]">PDF file</p>
      </div>

      {/* CLEAR ERROR ALERT (INVALID / ENCRYPTED / CORRUPTED PDF) */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
              aria-hidden="true"
            />
            <p className="text-xs leading-relaxed">{errorMessage}</p>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErrorMessage(null)}
            className="shrink-0 cursor-pointer rounded p-1 text-red-300 transition-colors hover:bg-red-500/20 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 2. POST-UPLOAD SPLIT WORKSPACE (HIDDEN UNTIL A PDF IS LOADED) */}
      {loadedPdf && (
        <div className="space-y-5 border-t border-[#3D3D3D] pt-5">
          {/* Loaded PDF File Info Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3D3D3D] bg-[#222222] p-4">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <FileText
                className="h-5 w-5 shrink-0 text-[#F87171]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p
                  data-no-translate="true"
                  title={loadedPdf.file.name}
                  className="truncate text-sm font-semibold text-white"
                >
                  {loadedPdf.file.name}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#A3A3A3]">
                  <span
                    data-no-translate="true"
                    className="font-mono font-semibold tabular-nums text-[#E5E5E5]"
                  >
                    Total: {loadedPdf.pageCount}{' '}
                    {loadedPdf.pageCount === 1 ? 'page' : 'pages'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span data-no-translate="true" className="font-mono tabular-nums">
                    {formatFileSize(loadedPdf.file.size)}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClearFile}
              disabled={splitting}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>

          {/* Split Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="PDF split mode"
              className="inline-flex items-center gap-1 rounded-lg border border-[#3D3D3D] bg-[#222222] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={splitMode === 'ranges'}
                onClick={() => {
                  setSplitMode('ranges');
                  clearOutputs();
                }}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
                  splitMode === 'ranges'
                    ? 'bg-[#6366F1] text-white'
                    : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Page Ranges</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={splitMode === 'every-n'}
                onClick={() => {
                  setSplitMode('every-n');
                  clearOutputs();
                }}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 text-xs font-semibold transition-colors ${
                  splitMode === 'every-n'
                    ? 'bg-[#6366F1] text-white'
                    : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Split Every N Pages</span>
              </button>
            </div>

            {splitMode === 'ranges' && (
              <button
                type="button"
                onClick={() => setShowVisualPicker((v) => !v)}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                  showVisualPicker
                    ? 'border-[#6366F1] bg-[#6366F1]/15 text-white'
                    : 'border-[#3D3D3D] bg-[#222222] text-[#D4D4D4] hover:border-[#525252] hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {showVisualPicker ? 'Hide Visual Picker' : 'Pick Pages Visually'}
                </span>
              </button>
            )}
          </div>

          {/* Mode Controls Panel */}
          {splitMode === 'ranges' ? (
            <div className="space-y-4 rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5">
              <div>
                <label
                  htmlFor="split-page-ranges-input"
                  className="block text-xs font-semibold text-white"
                >
                  Page Ranges (1–{loadedPdf.pageCount})
                </label>
                <input
                  id="split-page-ranges-input"
                  type="text"
                  value={rangeInput}
                  onChange={(e) => handleRangeInputChange(e.target.value)}
                  placeholder={`e.g. 1-3, 5, ${Math.min(7, loadedPdf.pageCount)}-${loadedPdf.pageCount}`}
                  className={`mt-2 h-11 w-full rounded-lg border bg-[#18181B] px-3.5 font-mono text-sm text-white placeholder-[#777777] focus:outline-none ${
                    splitPlan.validationError
                      ? 'border-amber-400/70 focus:border-amber-400'
                      : 'border-[#3D3D3D] focus:border-[#6366F1]'
                  }`}
                />
                {splitPlan.validationError ? (
                  <p className="mt-1.5 text-xs text-amber-300">
                    {splitPlan.validationError}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-[#9A9A9A]">
                    Selected{' '}
                    <span
                      data-no-translate="true"
                      className="font-mono tabular-nums text-[#E5E5E5]"
                    >
                      {splitPlan.totalOutputPages}
                    </span>{' '}
                    {splitPlan.totalOutputPages === 1 ? 'page' : 'pages'} · Will create{' '}
                    <span
                      data-no-translate="true"
                      className="font-mono tabular-nums text-[#E5E5E5]"
                    >
                      {splitPlan.groups.length}
                    </span>{' '}
                    {splitPlan.groups.length === 1 ? 'PDF file' : 'PDF files'}
                  </p>
                )}
              </div>

              {/* Combined vs Separate Range Output Toggle */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                    rangeOutputMode === 'combined'
                      ? 'border-[#6366F1] bg-[#6366F1]/10'
                      : 'border-[#3D3D3D] bg-[#1B1B1F] hover:border-[#525252]'
                  }`}
                >
                  <input
                    type="radio"
                    name="split-range-output-mode"
                    checked={rangeOutputMode === 'combined'}
                    onChange={() => {
                      setRangeOutputMode('combined');
                      clearOutputs();
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#6366F1]"
                  />
                  <span>
                    <span className="block text-xs font-semibold text-white">
                      Extract into 1 PDF
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#9A9A9A]">
                      Combines all entered ranges into a single extracted PDF file.
                    </span>
                  </span>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                    rangeOutputMode === 'separate'
                      ? 'border-[#6366F1] bg-[#6366F1]/10'
                      : 'border-[#3D3D3D] bg-[#1B1B1F] hover:border-[#525252]'
                  }`}
                >
                  <input
                    type="radio"
                    name="split-range-output-mode"
                    checked={rangeOutputMode === 'separate'}
                    onChange={() => {
                      setRangeOutputMode('separate');
                      clearOutputs();
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#6366F1]"
                  />
                  <span>
                    <span className="block text-xs font-semibold text-white">
                      Split each range into its own PDF
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#9A9A9A]">
                      Creates a separate PDF for each comma-separated range.
                    </span>
                  </span>
                </label>
              </div>

              {/* Optional Visual Page Picker (only loads pdfjs-dist when user turns it on) */}
              {showVisualPicker && (
                <div className="space-y-3 border-t border-[#3D3D3D] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-[#A3A3A3]">
                      <span>Click pages to include or exclude them</span>
                      {loadingThumbs && (
                        <span className="inline-flex items-center gap-1 text-[#A5B4FC]">
                          <Loader2
                            className="h-3 w-3 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Loading previews…</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSelectAllVisualPages}
                        className="cursor-pointer rounded border border-[#3D3D3D] bg-[#2A2A2A] px-2.5 py-1 text-[11px] font-medium text-[#D4D4D4] hover:border-[#525252] hover:text-white"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={handleClearVisualPages}
                        className="cursor-pointer rounded border border-[#3D3D3D] bg-[#2A2A2A] px-2.5 py-1 text-[11px] font-medium text-[#D4D4D4] hover:border-[#525252] hover:text-white"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div
                    ref={visualGridRef}
                    className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9"
                  >
                    {Array.from({ length: loadedPdf.pageCount }, (_, pageIdx) => {
                      const selected = visualSelectedSet.has(pageIdx);
                      const src = thumbMap[pageIdx];
                      return (
                        <button
                          key={pageIdx}
                          data-split-page={pageIdx}
                          type="button"
                          onClick={() => handleToggleVisualPage(pageIdx)}
                          aria-pressed={selected}
                          className={`relative flex cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-colors ${
                            selected
                              ? 'border-[#6366F1] bg-[#282834]'
                              : 'border-[#3D3D3D] bg-[#18181B] opacity-65 hover:opacity-100'
                          }`}
                        >
                          <div className="relative flex aspect-[3/4] items-center justify-center bg-[#18181B] p-1">
                            {src ? (
                              <img
                                src={src}
                                alt={`Page ${pageIdx + 1}`}
                                draggable={false}
                                decoding="async"
                                className="max-h-full max-w-full rounded-[2px] bg-white object-contain"
                              />
                            ) : (
                              <span
                                data-no-translate="true"
                                className="font-mono text-[10px] text-[#777777]"
                              >
                                p. {pageIdx + 1}
                              </span>
                            )}

                            <span
                              className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded border text-white ${
                                selected
                                  ? 'border-[#6366F1] bg-[#6366F1]'
                                  : 'border-[#525252] bg-[#18181B]/85'
                              }`}
                            >
                              {selected && (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              )}
                            </span>
                          </div>
                          <div className="border-t border-[#3D3D3D] bg-[#222222] px-1.5 py-1 text-center">
                            <span
                              data-no-translate="true"
                              className="font-mono text-[10px] font-medium tabular-nums text-[#E5E5E5]"
                            >
                              Page {pageIdx + 1}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Split Every N Pages Panel */
            <div className="space-y-4 rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="w-full sm:max-w-xs">
                  <label
                    htmlFor="split-every-n-input"
                    className="block text-xs font-semibold text-white"
                  >
                    Pages per Split File (1–{loadedPdf.pageCount})
                  </label>
                  <input
                    id="split-every-n-input"
                    type="number"
                    min={1}
                    max={loadedPdf.pageCount}
                    step={1}
                    value={everyNInput}
                    onChange={(e) => {
                      setEveryNInput(e.target.value);
                      clearOutputs();
                    }}
                    className={`mt-2 h-11 w-full rounded-lg border bg-[#18181B] px-3.5 font-mono text-sm text-white focus:outline-none ${
                      splitPlan.validationError
                        ? 'border-amber-400/70 focus:border-amber-400'
                        : 'border-[#3D3D3D] focus:border-[#6366F1]'
                    }`}
                  />
                </div>

                {quickChunkPresets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {quickChunkPresets.map((n) => {
                      const active = everyNInput.trim() === String(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setEveryNInput(String(n));
                            clearOutputs();
                          }}
                          className={`h-9 cursor-pointer rounded-lg border px-3 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#6366F1] bg-[#6366F1] text-white'
                              : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:border-[#525252] hover:text-white'
                          }`}
                        >
                          Every {n} {n === 1 ? 'page' : 'pages'}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {splitPlan.validationError ? (
                <p className="text-xs text-amber-300">{splitPlan.validationError}</p>
              ) : (
                <p className="text-xs text-[#9A9A9A]">
                  Will split into{' '}
                  <span
                    data-no-translate="true"
                    className="font-mono tabular-nums text-[#E5E5E5]"
                  >
                    {splitPlan.groups.length}
                  </span>{' '}
                  {splitPlan.groups.length === 1 ? 'PDF file' : 'PDF files'} (
                  <span data-no-translate="true" className="font-mono text-[#D4D4D4]">
                    {splitPlan.groups
                      .slice(0, 4)
                      .map((g) => g.rangeLabel)
                      .join(', ')}
                    {splitPlan.groups.length > 4
                      ? `, +${splitPlan.groups.length - 4} more`
                      : ''}
                  </span>
                  )
                </p>
              )}
            </div>
          )}

          {/* Primary Full-Width Split CTA */}
          <button
            type="button"
            disabled={!canSplit}
            onClick={() => void handleSplitPdf()}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#6366F1] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {splitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Splitting PDF locally…</span>
              </>
            ) : (
              <>
                <Scissors className="h-4 w-4" aria-hidden="true" />
                <span>
                  {splitPlan.groups.length === 1
                    ? `Extract PDF (${splitPlan.totalOutputPages} ${
                        splitPlan.totalOutputPages === 1 ? 'page' : 'pages'
                      })`
                    : `Split PDF${
                        splitPlan.groups.length > 0
                          ? ` (${splitPlan.groups.length} files)`
                          : ''
                      }`}
                </span>
              </>
            )}
          </button>

          {/* 3. FAST DOWNLOAD RESULT PANEL */}
          {outputs.length === 1 && (
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    Split PDF Ready
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#D4D4D4]">
                    <span data-no-translate="true" className="truncate">
                      {outputs[0].filename}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span data-no-translate="true" className="font-mono tabular-nums">
                      {outputs[0].pageCount}{' '}
                      {outputs[0].pageCount === 1 ? 'page' : 'pages'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span data-no-translate="true" className="font-mono tabular-nums">
                      {formatFileSize(outputs[0].bytes.byteLength)}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadSingle(outputs[0])}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download PDF</span>
              </button>
            </div>
          )}

          {outputs.length > 1 && (
            <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {outputs.length} Split PDFs Ready
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#D4D4D4]">
                      <span>Download all bundled as one ZIP or pick individual files below</span>
                      <span aria-hidden="true">·</span>
                      <span data-no-translate="true" className="font-mono tabular-nums">
                        {formatFileSize(totalOutputBytes)} total
                      </span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={zipping}
                  onClick={() => void handleDownloadZip()}
                  className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
                >
                  {zipping ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Building ZIP…</span>
                    </>
                  ) : (
                    <>
                      <Archive className="h-4 w-4" aria-hidden="true" />
                      <span>Download All (.zip)</span>
                    </>
                  )}
                </button>
              </div>

              {/* Compact list for optional individual downloads */}
              <div className="max-h-72 divide-y divide-[#3D3D3D] overflow-y-auto rounded-lg border border-[#3D3D3D] bg-[#18181B]">
                {outputs.map((item, idx) => (
                  <div
                    key={`${item.filename}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        data-no-translate="true"
                        title={item.filename}
                        className="truncate text-xs font-medium text-white"
                      >
                        {item.filename}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#9A9A9A]">
                        <span data-no-translate="true">{item.rangeLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span data-no-translate="true">
                          {formatFileSize(item.bytes.byteLength)}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(item)}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#6366F1] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
