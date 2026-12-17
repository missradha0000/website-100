import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bold,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Hash,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  type DetectedFontFamily,
  type PageNumberPosition,
  applyCustomPageNumbersToPdf,
  downloadBytes,
  formatFileSize,
  inspectPdfFile,
  renderSinglePdfPageWithMeta,
} from '../lib/pdfEngine';
import { LruBlobUrlCache } from '../lib/perfUtils';

interface LoadedPdf {
  id: string;
  file: File;
  pageCount: number;
  baseName: string;
}

interface PreviewEntry {
  url: string;
  pdfWidth: number;
  pdfHeight: number;
}

interface OutputNotice {
  filename: string;
  byteLength: number;
  numberedPages: number;
  totalPages: number;
  bytes: Uint8Array;
}

const POSITION_OPTIONS: {
  value: PageNumberPosition;
  label: string;
  shortLabel: string;
  row: 'top' | 'bottom';
  col: 'left' | 'center' | 'right';
}[] = [
  { value: 'top-left', label: 'Top Left', shortLabel: 'Top Left', row: 'top', col: 'left' },
  { value: 'top-center', label: 'Top Center', shortLabel: 'Top Center', row: 'top', col: 'center' },
  { value: 'top-right', label: 'Top Right', shortLabel: 'Top Right', row: 'top', col: 'right' },
  { value: 'bottom-left', label: 'Bottom Left', shortLabel: 'Bottom Left', row: 'bottom', col: 'left' },
  { value: 'bottom-center', label: 'Bottom Center', shortLabel: 'Bottom Center', row: 'bottom', col: 'center' },
  { value: 'bottom-right', label: 'Bottom Right', shortLabel: 'Bottom Right', row: 'bottom', col: 'right' },
];

const FORMAT_PRESETS: { template: string; label: string; sample: string }[] = [
  { template: '{n}', label: '{n}', sample: '1' },
  { template: 'Page {n}', label: 'Page {n}', sample: 'Page 1' },
  { template: 'Page {n} of {total}', label: 'Page {n} of {total}', sample: 'Page 1 of 10' },
  { template: '- {n} -', label: '- {n} -', sample: '- 1 -' },
];

const COLOR_PRESETS: { hex: string; label: string }[] = [
  { hex: '#18181b', label: 'Charcoal' },
  { hex: '#000000', label: 'Black' },
  { hex: '#52525b', label: 'Slate' },
  { hex: '#4f46e5', label: 'Indigo' },
  { hex: '#dc2626', label: 'Crimson' },
  { hex: '#ffffff', label: 'White' },
];

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

function cssFontFamily(family: DetectedFontFamily): string {
  switch (family) {
    case 'times':
      return 'Georgia, "Times New Roman", Times, serif';
    case 'courier':
      return '"JetBrains Mono", "Courier New", Courier, monospace';
    default:
      return 'Helvetica, Arial, "DM Sans", sans-serif';
  }
}

function parseCustomPageRange(
  input: string,
  totalPages: number
): { indices: number[]; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      indices: [],
      error: `Enter page numbers or ranges between 1 and ${totalPages} (e.g., 1-5, 8).`,
    };
  }

  const tokens = trimmed
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      indices: [],
      error: `Enter page numbers or ranges between 1 and ${totalPages}.`,
    };
  }

  const seen = new Set<number>();
  const indices: number[] = [];

  for (const token of tokens) {
    const singleMatch = /^(\d+)$/.exec(token);
    if (singleMatch) {
      const pageNum = parseInt(singleMatch[1], 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          indices: [],
          error: `Page ${pageNum} is out of range (valid: 1–${totalPages}).`,
        };
      }
      if (!seen.has(pageNum - 1)) {
        seen.add(pageNum - 1);
        indices.push(pageNum - 1);
      }
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return {
          indices: [],
          error: `Range "${token}" is outside 1–${totalPages}.`,
        };
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p - 1)) {
          seen.add(p - 1);
          indices.push(p - 1);
        }
      }
      continue;
    }

    return {
      indices: [],
      error: `Invalid page entry "${token}". Use formats like 2-8 or 1, 3, 5.`,
    };
  }

  indices.sort((a, b) => a - b);
  return { indices, error: null };
}

export function AddPageNumbersWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewFrameRef = useRef<HTMLDivElement>(null);

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Page numbering customization state
  const [position, setPosition] = useState<PageNumberPosition>('bottom-center');
  const [formatTemplate, setFormatTemplate] = useState<string>('Page {n} of {total}');
  const [startAtInput, setStartAtInput] = useState<string>('1');
  const [skipFirstPage, setSkipFirstPage] = useState<boolean>(false);
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [pageRangeInput, setPageRangeInput] = useState<string>('');
  const [fontFamily, setFontFamily] = useState<DetectedFontFamily>('helvetica');
  const [isBold, setIsBold] = useState<boolean>(false);
  const [fontSize, setFontSize] = useState<number>(12);
  const [marginOffset, setMarginOffset] = useState<number>(28);
  const [textColor, setTextColor] = useState<string>('#18181b');

  // Lazy / On-Demand single-page preview cache (bounded LRU of 5 Blob Object URLs)
  const [previewPageIndex, setPreviewPageIndex] = useState<number>(0);
  const previewCacheRef = useRef<LruBlobUrlCache>(new LruBlobUrlCache(5));
  const previewMetaRef = useRef<Map<string, { pdfWidth: number; pdfHeight: number }>>(
    new Map()
  );
  const [activePreview, setActivePreview] = useState<PreviewEntry | null>(null);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [previewWidthPx, setPreviewWidthPx] = useState<number>(380);

  // Processing & output download state
  const [processing, setProcessing] = useState<boolean>(false);
  const [outputNotice, setOutputNotice] = useState<OutputNotice | null>(null);

  const clearPreviewCache = useCallback(() => {
    previewCacheRef.current.clear();
    previewMetaRef.current.clear();
    setActivePreview(null);
  }, []);

  useEffect(() => {
    return () => {
      previewCacheRef.current.clear();
      previewMetaRef.current.clear();
    };
  }, []);

  // Measure live preview container width for exact proportional overlay scaling
  useEffect(() => {
    const el = previewFrameRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setPreviewWidthPx(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [activePreview, loadedPdf]);

  // Handle PDF selection & off-thread Web Worker validation
  const handleIncomingFile = useCallback(
    async (incoming: File[]) => {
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
      setOutputNotice(null);

      try {
        const info = await inspectPdfFile(first);
        clearPreviewCache();
        setLoadedPdf({
          id: `${first.name}-${first.size}-${Date.now()}`,
          file: first,
          pageCount: info.pageCount,
          baseName: getBaseName(first.name),
        });
        setPreviewPageIndex(0);
        setRangeMode('all');
        setPageRangeInput(info.pageCount > 1 ? `1-${info.pageCount}` : '1');
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `"${first.name}" could not be read. It may be encrypted or corrupted.`
        );
      } finally {
        setReadingFile(false);
      }
    },
    [clearPreviewCache]
  );

  const handleRemoveFile = useCallback(() => {
    clearPreviewCache();
    setLoadedPdf(null);
    setOutputNotice(null);
    setErrorMessage(null);
    setPreviewPageIndex(0);
  }, [clearPreviewCache]);

  // Lazy / On-Demand preview rendering: renders ONLY the currently viewed page
  useEffect(() => {
    if (!loadedPdf) return;
    const cacheKey = `${loadedPdf.id}:${previewPageIndex}`;
    const cachedUrl = previewCacheRef.current.get(cacheKey);
    const cachedMeta = previewMetaRef.current.get(cacheKey);

    if (cachedUrl && cachedMeta) {
      setActivePreview({
        url: cachedUrl,
        pdfWidth: cachedMeta.pdfWidth,
        pdfHeight: cachedMeta.pdfHeight,
      });
      setLoadingPreview(false);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);

    renderSinglePdfPageWithMeta(loadedPdf.file, previewPageIndex, 1.4, 820)
      .then((res) => {
        if (cancelled) {
          // LRU helper isn't needed for discarded result; revoke immediately if unmounted/switched
          if (res.url.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(res.url);
            } catch {
              // ignore
            }
          }
          return;
        }
        const evicted = previewCacheRef.current.set(cacheKey, res.url);
        for (const oldKey of evicted) {
          previewMetaRef.current.delete(oldKey);
        }
        previewMetaRef.current.set(cacheKey, {
          pdfWidth: res.pdfWidth,
          pdfHeight: res.pdfHeight,
        });
        setActivePreview(res);
        setLoadingPreview(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadingPreview(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadedPdf, previewPageIndex]);

  const parsedStartAt = useMemo(() => {
    const parsed = parseInt(startAtInput, 10);
    if (Number.isNaN(parsed)) return 1;
    return Math.max(0, Math.min(99999, parsed));
  }, [startAtInput]);

  // Compute exact list of 0-based page indices that will be stamped
  const numberingPlan = useMemo(() => {
    if (!loadedPdf) {
      return {
        targetIndices: [] as number[],
        error: null as string | null,
      };
    }

    let baseIndices: number[];
    if (rangeMode === 'custom') {
      const parsed = parseCustomPageRange(pageRangeInput, loadedPdf.pageCount);
      if (parsed.error) {
        return { targetIndices: [] as number[], error: parsed.error };
      }
      baseIndices = parsed.indices;
    } else {
      baseIndices = Array.from({ length: loadedPdf.pageCount }, (_, i) => i);
    }

    const finalIndices = skipFirstPage
      ? baseIndices.filter((idx) => idx !== 0)
      : baseIndices;

    if (finalIndices.length === 0) {
      return {
        targetIndices: [] as number[],
        error:
          'No pages remain to number. Adjust your page range or turn off Skip first page.',
      };
    }

    return {
      targetIndices: finalIndices,
      error: null as string | null,
    };
  }, [loadedPdf, rangeMode, pageRangeInput, skipFirstPage]);

  const formatLabelForStep = useCallback(
    (stepIdx: number, numberedCount: number) => {
      const template = formatTemplate.trim() || '{n}';
      const currentNum = parsedStartAt + stepIdx;
      const totalDisplayed = parsedStartAt + Math.max(1, numberedCount) - 1;
      return template
        .replace(/\{n\}/gi, String(currentNum))
        .replace(/\{total\}/gi, String(totalDisplayed));
    },
    [formatTemplate, parsedStartAt]
  );

  // Live overlay text on the currently previewed page
  const previewOverlayStatus = useMemo(() => {
    if (!loadedPdf) return { included: false, label: '', reason: '' };
    const stepIdx = numberingPlan.targetIndices.indexOf(previewPageIndex);
    if (stepIdx === -1) {
      const reason =
        skipFirstPage && previewPageIndex === 0
          ? 'Skipped first page'
          : rangeMode === 'custom'
            ? 'Outside selected page range'
            : 'Excluded';
      return { included: false, label: '', reason };
    }
    return {
      included: true,
      label: formatLabelForStep(stepIdx, numberingPlan.targetIndices.length),
      reason: '',
    };
  }, [
    loadedPdf,
    numberingPlan.targetIndices,
    previewPageIndex,
    skipFirstPage,
    rangeMode,
    formatLabelForStep,
  ]);

  const handleResetOptions = () => {
    setPosition('bottom-center');
    setFormatTemplate('Page {n} of {total}');
    setStartAtInput('1');
    setSkipFirstPage(false);
    setRangeMode('all');
    if (loadedPdf) {
      setPageRangeInput(
        loadedPdf.pageCount > 1 ? `1-${loadedPdf.pageCount}` : '1'
      );
    }
    setFontFamily('helvetica');
    setIsBold(false);
    setFontSize(12);
    setMarginOffset(28);
    setTextColor('#18181b');
    setErrorMessage(null);
  };

  const handleApplyAndDownload = async () => {
    if (!loadedPdf || processing || numberingPlan.error) return;
    setProcessing(true);
    setErrorMessage(null);
    setOutputNotice(null);

    try {
      const result = await applyCustomPageNumbersToPdf(loadedPdf.file, {
        position,
        formatTemplate: formatTemplate.trim() || '{n}',
        startAt: parsedStartAt,
        skipFirstPage,
        targetPageIndices:
          rangeMode === 'custom' ? numberingPlan.targetIndices : undefined,
        fontFamily,
        isBold,
        fontSize,
        marginOffset,
        textColor,
      });

      const outFilename = `${loadedPdf.baseName}-numbered.pdf`;
      downloadBytes(result.bytes, outFilename, 'application/pdf');
      setOutputNotice({
        filename: outFilename,
        byteLength: result.bytes.byteLength,
        numberedPages: result.numberedPages,
        totalPages: result.totalPages,
        bytes: result.bytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to add page numbers. Please verify your PDF and try again.'
      );
    } finally {
      setProcessing(false);
    }
  };

  // Overlay CSS geometry matching exact pdf-lib points
  const overlayStyle = useMemo(() => {
    if (!activePreview) return {};
    const pxPerPt = Math.max(0.2, previewWidthPx / Math.max(1, activePreview.pdfWidth));
    const safeMarginPt = Math.max(
      4,
      Math.min(
        marginOffset,
        Math.min(activePreview.pdfWidth, activePreview.pdfHeight) * 0.38
      )
    );
    const marginPx = safeMarginPt * pxPerPt;
    const scaledFontPx = Math.max(6, fontSize * pxPerPt);

    const isTop = position.startsWith('top');
    const isLeft = position.endsWith('left');
    const isRight = position.endsWith('right');

    return {
      top: isTop ? `${marginPx}px` : undefined,
      bottom: !isTop ? `${marginPx}px` : undefined,
      left: isLeft ? `${marginPx}px` : isRight ? undefined : '50%',
      right: isRight ? `${marginPx}px` : undefined,
      transform: !isLeft && !isRight ? 'translateX(-50%)' : undefined,
      fontSize: `${scaledFontPx}px`,
      lineHeight: 1,
      fontFamily: cssFontFamily(fontFamily),
      fontWeight: isBold ? 700 : 400,
      color: textColor,
    };
  }, [activePreview, previewWidthPx, marginOffset, fontSize, position, fontFamily, isBold, textColor]);

  const canApply = Boolean(loadedPdf) && !processing && !numberingPlan.error;

  return (
    <div className="space-y-5">
      {/* Hidden PDF File Input */}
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
        aria-label="Select or drag and drop a PDF file to add page numbers"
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

      {/* Error Banner */}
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

      {/* 2. POST-UPLOAD CUSTOMIZATION & LIVE PREVIEW WORKSPACE */}
      {loadedPdf && (
        <div className="space-y-5 border-t border-[#3D3D3D] pt-5">
          {/* Loaded File Info Header */}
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

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleResetOptions}
                disabled={processing}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3.5 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] hover:text-white disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleRemoveFile}
                disabled={processing}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3.5 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </div>
          </div>

          {/* Two-Column Settings + Lazy On-Demand Page Preview */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Column: Page Numbering Controls */}
            <div className="space-y-5 rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5 lg:col-span-7">
              {/* Position Selector (6 visual corners/centers) */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-white">
                    Number Position
                  </label>
                  <span className="text-xs text-[#A3A3A3]">
                    {POSITION_OPTIONS.find((p) => p.value === position)?.label}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {POSITION_OPTIONS.map((opt) => {
                    const active = position === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPosition(opt.value)}
                        className={`flex h-14 cursor-pointer flex-col justify-between rounded-lg border p-2 text-left transition-colors ${
                          active
                            ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                            : 'border-[#3D3D3D] bg-[#18181B] text-[#B3B3B3] hover:border-[#525252] hover:text-white'
                        }`}
                      >
                        <div
                          className={`flex w-full ${
                            opt.row === 'top' ? 'items-start' : 'items-end'
                          } ${
                            opt.col === 'left'
                              ? 'justify-start'
                              : opt.col === 'right'
                                ? 'justify-end'
                                : 'justify-center'
                          } ${opt.row === 'bottom' ? 'order-2' : ''}`}
                        >
                          <span
                            className={`h-1.5 w-5 rounded-sm ${
                              active ? 'bg-[#A5B4FC]' : 'bg-[#525252]'
                            }`}
                          />
                        </div>
                        <span
                          className={`block truncate text-[11px] font-medium ${
                            opt.row === 'bottom' ? 'order-1' : ''
                          }`}
                        >
                          {opt.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Format Presets + Template Input */}
              <div className="border-t border-[#323236] pt-4">
                <label className="block text-xs font-semibold text-white">
                  Number Format
                </label>

                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {FORMAT_PRESETS.map((preset) => {
                    const active = formatTemplate === preset.template;
                    return (
                      <button
                        key={preset.template}
                        type="button"
                        onClick={() => setFormatTemplate(preset.template)}
                        className={`flex min-h-[44px] cursor-pointer flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                            : 'border-[#3D3D3D] bg-[#18181B] text-[#B3B3B3] hover:border-[#525252] hover:text-white'
                        }`}
                      >
                        <span
                          data-no-translate="true"
                          className="font-mono text-xs font-semibold text-white"
                        >
                          {preset.sample}
                        </span>
                        <span
                          data-no-translate="true"
                          className="mt-0.5 truncate font-mono text-[10px] text-[#888888]"
                        >
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3">
                  <label
                    htmlFor="page-number-template"
                    className="block text-[11px] font-medium text-[#A3A3A3]"
                  >
                    Custom pattern (supports{' '}
                    <code data-no-translate="true" className="text-[#E5E5E5]">
                      {'{n}'}
                    </code>{' '}
                    and{' '}
                    <code data-no-translate="true" className="text-[#E5E5E5]">
                      {'{total}'}
                    </code>
                    )
                  </label>
                  <input
                    id="page-number-template"
                    type="text"
                    value={formatTemplate}
                    onChange={(e) => setFormatTemplate(e.target.value)}
                    placeholder="Page {n} of {total}"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3 font-mono text-sm text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
                  />
                </div>
              </div>

              {/* Start Number, Skip First Page & Page Range */}
              <div className="space-y-4 border-t border-[#323236] pt-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="start-number-input"
                      className="block text-xs font-semibold text-white"
                    >
                      Start numbering at
                    </label>
                    <input
                      id="start-number-input"
                      type="number"
                      min={0}
                      max={99999}
                      value={startAtInput}
                      onChange={(e) => setStartAtInput(e.target.value)}
                      className="mt-2 h-10 w-full rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3 font-mono text-sm tabular-nums text-white focus:border-[#6366F1] focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-[#888888]">
                      Number printed on the first numbered page
                    </p>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-white">
                      Cover page
                    </span>
                    <label className="mt-2 flex h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#525252]">
                      <span>Skip first page</span>
                      <input
                        type="checkbox"
                        checked={skipFirstPage}
                        onChange={(e) => setSkipFirstPage(e.target.checked)}
                        className="h-4 w-4 cursor-pointer rounded accent-[#6366F1]"
                      />
                    </label>
                    <p className="mt-1 text-[11px] text-[#888888]">
                      Leaves page 1 unnumbered for title covers
                    </p>
                  </div>
                </div>

                {/* Page Range Scope */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      Pages to number
                    </span>
                    <div className="flex items-center gap-1 rounded-lg border border-[#3D3D3D] bg-[#18181B] p-1">
                      <button
                        type="button"
                        onClick={() => setRangeMode('all')}
                        className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                          rangeMode === 'all'
                            ? 'bg-[#6366F1] text-white'
                            : 'text-[#A3A3A3] hover:text-white'
                        }`}
                      >
                        All pages
                      </button>
                      <button
                        type="button"
                        onClick={() => setRangeMode('custom')}
                        className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                          rangeMode === 'custom'
                            ? 'bg-[#6366F1] text-white'
                            : 'text-[#A3A3A3] hover:text-white'
                        }`}
                      >
                        Page range
                      </button>
                    </div>
                  </div>

                  {rangeMode === 'custom' && (
                    <div className="mt-2.5">
                      <input
                        type="text"
                        aria-label="Custom page range to number"
                        value={pageRangeInput}
                        onChange={(e) => setPageRangeInput(e.target.value)}
                        placeholder={
                          loadedPdf.pageCount > 1
                            ? `e.g., 2-${loadedPdf.pageCount}`
                            : '1'
                        }
                        className="h-10 w-full rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3 font-mono text-sm tabular-nums text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
                      />
                      {numberingPlan.error ? (
                        <p className="mt-1.5 text-xs text-amber-300">
                          {numberingPlan.error}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-[#888888]">
                          Valid pages: 1–{loadedPdf.pageCount}. Use commas and hyphens (e.g.,{' '}
                          <span data-no-translate="true" className="font-mono text-[#B3B3B3]">
                            2-5, 8
                          </span>
                          ).
                        </p>
                      )}
                    </div>
                  )}

                  {rangeMode === 'all' && numberingPlan.error && (
                    <p className="mt-1.5 text-xs text-amber-300">
                      {numberingPlan.error}
                    </p>
                  )}
                </div>
              </div>

              {/* Typography, Margin Offset & Text Color */}
              <div className="space-y-4 border-t border-[#323236] pt-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Font Family & Weight */}
                  <div>
                    <label
                      htmlFor="font-family-select"
                      className="block text-xs font-semibold text-white"
                    >
                      Font
                    </label>
                    <div className="mt-2 flex items-center gap-2">
                      <select
                        id="font-family-select"
                        value={fontFamily}
                        onChange={(e) =>
                          setFontFamily(e.target.value as DetectedFontFamily)
                        }
                        className="h-10 flex-1 cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3 text-sm text-white focus:border-[#6366F1] focus:outline-none"
                      >
                        <option value="helvetica">Helvetica (Sans)</option>
                        <option value="times">Times Roman (Serif)</option>
                        <option value="courier">Courier (Mono)</option>
                      </select>
                      <button
                        type="button"
                        aria-label="Toggle bold text"
                        aria-pressed={isBold}
                        onClick={() => setIsBold((b) => !b)}
                        className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                          isBold
                            ? 'border-[#6366F1] bg-[#6366F1]/22 text-white'
                            : 'border-[#3D3D3D] bg-[#18181B] text-[#A3A3A3] hover:text-white'
                        }`}
                      >
                        <Bold className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Text Color */}
                  <div>
                    <label
                      htmlFor="text-color-picker"
                      className="block text-xs font-semibold text-white"
                    >
                      Text Color
                    </label>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        id="text-color-picker"
                        type="color"
                        aria-label="Custom text color"
                        value={textColor}
                        onChange={(e) => setTextColor(e.target.value)}
                        className="h-10 w-11 shrink-0 cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#18181B] p-1"
                      />
                      <div className="flex flex-1 flex-wrap items-center gap-1.5">
                        {COLOR_PRESETS.map((c) => {
                          const selected =
                            textColor.toLowerCase() === c.hex.toLowerCase();
                          return (
                            <button
                              key={c.hex}
                              type="button"
                              title={c.label}
                              aria-label={`Set text color to ${c.label}`}
                              onClick={() => setTextColor(c.hex)}
                              style={{ backgroundColor: c.hex }}
                              className={`h-7 w-7 cursor-pointer rounded-md border transition-transform ${
                                selected
                                  ? 'scale-110 border-[#6366F1] ring-2 ring-[#6366F1]/50'
                                  : 'border-[#4D4D4D] hover:border-white/70'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Font Size & Margin Offset */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="font-size-range" className="font-semibold text-white">
                        Font Size
                      </label>
                      <span
                        data-no-translate="true"
                        className="font-mono tabular-nums text-[#D4D4D4]"
                      >
                        {fontSize} pt
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <input
                        id="font-size-range"
                        type="range"
                        min={8}
                        max={36}
                        step={1}
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="h-2 flex-1 cursor-pointer accent-[#6366F1]"
                      />
                      <input
                        type="number"
                        aria-label="Font size in points"
                        min={6}
                        max={72}
                        value={fontSize}
                        onChange={(e) => {
                          const n = parseInt(e.target.value, 10);
                          if (!Number.isNaN(n)) {
                            setFontSize(Math.max(6, Math.min(72, n)));
                          }
                        }}
                        className="h-9 w-16 rounded-lg border border-[#3D3D3D] bg-[#18181B] px-2 text-center font-mono text-xs tabular-nums text-white focus:border-[#6366F1] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="margin-offset-range" className="font-semibold text-white">
                        Margin Offset
                      </label>
                      <span
                        data-no-translate="true"
                        className="font-mono tabular-nums text-[#D4D4D4]"
                      >
                        {marginOffset} pt
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <input
                        id="margin-offset-range"
                        type="range"
                        min={8}
                        max={96}
                        step={2}
                        value={marginOffset}
                        onChange={(e) => setMarginOffset(Number(e.target.value))}
                        className="h-2 flex-1 cursor-pointer accent-[#6366F1]"
                      />
                      <input
                        type="number"
                        aria-label="Margin offset in points"
                        min={4}
                        max={144}
                        value={marginOffset}
                        onChange={(e) => {
                          const n = parseInt(e.target.value, 10);
                          if (!Number.isNaN(n)) {
                            setMarginOffset(Math.max(4, Math.min(144, n)));
                          }
                        }}
                        className="h-9 w-16 rounded-lg border border-[#3D3D3D] bg-[#18181B] px-2 text-center font-mono text-xs tabular-nums text-white focus:border-[#6366F1] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Bar & Primary CTA */}
              <div className="border-t border-[#323236] pt-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 text-xs text-[#A3A3A3]">
                    {numberingPlan.targetIndices.length > 0 ? (
                      <p className="truncate">
                        Will number{' '}
                        <span
                          data-no-translate="true"
                          className="font-mono font-semibold tabular-nums text-white"
                        >
                          {numberingPlan.targetIndices.length}
                        </span>{' '}
                        of{' '}
                        <span
                          data-no-translate="true"
                          className="font-mono tabular-nums text-white"
                        >
                          {loadedPdf.pageCount}
                        </span>{' '}
                        {loadedPdf.pageCount === 1 ? 'page' : 'pages'}
                        <span aria-hidden="true" className="mx-1.5 text-[#525252]">
                          ·
                        </span>
                        Sample:{' '}
                        <span
                          data-no-translate="true"
                          className="font-mono text-[#E5E5E5]"
                        >
                          &ldquo;
                          {formatLabelForStep(
                            0,
                            numberingPlan.targetIndices.length
                          )}
                          &rdquo;
                        </span>
                      </p>
                    ) : (
                      <p className="text-amber-300">
                        Select at least one page to number
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!canApply}
                    onClick={() => void handleApplyAndDownload()}
                    className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#6366F1] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Numbering PDF…</span>
                      </>
                    ) : (
                      <>
                        <Hash className="h-4 w-4" aria-hidden="true" />
                        <span>Add Page Numbers &amp; Download</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: On-Demand Live Single-Page Preview */}
            <div className="flex flex-col rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold text-white">
                    Live Preview
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[#8E8E98]">
                    Renders the active page on demand
                  </p>
                </div>

                {/* Page Stepper */}
                <div className="flex items-center rounded-lg border border-[#3D3D3D] bg-[#18181B]">
                  <button
                    type="button"
                    aria-label="Previous preview page"
                    disabled={previewPageIndex <= 0}
                    onClick={() =>
                      setPreviewPageIndex((p) => Math.max(0, p - 1))
                    }
                    className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {loadedPdf.pageCount <= 250 ? (
                    <select
                      aria-label="Preview page"
                      value={previewPageIndex}
                      onChange={(e) => setPreviewPageIndex(Number(e.target.value))}
                      className="h-8 cursor-pointer border-x border-[#3D3D3D] bg-transparent px-2 font-mono text-xs tabular-nums text-white focus:outline-none"
                    >
                      {Array.from({ length: loadedPdf.pageCount }, (_, idx) => (
                        <option
                          key={idx}
                          value={idx}
                          className="bg-[#18181B] text-white"
                        >
                          {idx + 1} / {loadedPdf.pageCount}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex items-center gap-1 border-x border-[#3D3D3D] px-2 font-mono text-xs tabular-nums">
                      <input
                        type="number"
                        aria-label="Preview page number"
                        min={1}
                        max={loadedPdf.pageCount}
                        value={previewPageIndex + 1}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            setPreviewPageIndex(
                              Math.max(0, Math.min(loadedPdf.pageCount - 1, val - 1))
                            );
                          }
                        }}
                        className="w-11 bg-transparent text-center text-white focus:outline-none"
                      />
                      <span className="text-[#8E8E98]">/ {loadedPdf.pageCount}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    aria-label="Next preview page"
                    disabled={previewPageIndex >= loadedPdf.pageCount - 1}
                    onClick={() =>
                      setPreviewPageIndex((p) =>
                        Math.min(loadedPdf.pageCount - 1, p + 1)
                      )
                    }
                    className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Page Canvas Frame with Live Positioned Page Number Overlay */}
              <div className="mt-4 flex flex-1 items-center justify-center rounded-lg border border-[#323236] bg-[#18181B] p-4">
                <div
                  ref={previewFrameRef}
                  className="relative w-full max-w-[380px] overflow-hidden bg-white shadow-[0_16px_44px_rgba(0,0,0,0.55)] ring-1 ring-white/10"
                  style={{
                    aspectRatio: activePreview
                      ? `${activePreview.pdfWidth} / ${activePreview.pdfHeight}`
                      : '210 / 297',
                  }}
                >
                  {activePreview && (
                    <img
                      src={activePreview.url}
                      alt={`${loadedPdf.file.name} page ${previewPageIndex + 1} preview`}
                      draggable={false}
                      className="block h-full w-full select-none object-contain"
                    />
                  )}

                  {activePreview && previewOverlayStatus.included && (
                    <span
                      data-no-translate="true"
                      style={overlayStyle}
                      className="pointer-events-none absolute whitespace-nowrap select-none"
                    >
                      {previewOverlayStatus.label}
                    </span>
                  )}

                  {loadingPreview && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#18181B]/70">
                      <span className="inline-flex items-center gap-2 rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 py-1.5 text-xs text-[#E5E5E5]">
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin text-[#A5B4FC]"
                          aria-hidden="true"
                        />
                        <span>Rendering page {previewPageIndex + 1}…</span>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Per-Page Status Readout */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A3A3A3]">
                <span data-no-translate="true" className="font-mono tabular-nums">
                  Page {previewPageIndex + 1} of {loadedPdf.pageCount}
                </span>
                {previewOverlayStatus.included ? (
                  <span data-no-translate="true" className="font-mono text-[#E5E5E5]">
                    Prints: &ldquo;{previewOverlayStatus.label}&rdquo;
                  </span>
                ) : (
                  <span className="text-amber-300">
                    {previewOverlayStatus.reason}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Instant Download Confirmation Strip */}
          {outputNotice && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs text-emerald-200">
              <div className="flex items-center gap-2.5">
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span>
                  Downloaded{' '}
                  <span data-no-translate="true" className="font-semibold text-white">
                    {outputNotice.filename}
                  </span>{' '}
                  <span aria-hidden="true" className="mx-1 text-emerald-400/70">
                    ·
                  </span>
                  <span data-no-translate="true" className="font-mono tabular-nums">
                    {outputNotice.numberedPages} numbered{' '}
                    {outputNotice.numberedPages === 1 ? 'page' : 'pages'}
                  </span>{' '}
                  <span aria-hidden="true" className="mx-1 text-emerald-400/70">
                    ·
                  </span>
                  <span data-no-translate="true" className="font-mono tabular-nums">
                    {formatFileSize(outputNotice.byteLength)}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadBytes(
                      outputNotice.bytes,
                      outputNotice.filename,
                      'application/pdf'
                    )
                  }
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-100 transition-colors hover:bg-emerald-500/25"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download Again</span>
                </button>
                <button
                  type="button"
                  aria-label="Dismiss download confirmation"
                  onClick={() => setOutputNotice(null)}
                  className="cursor-pointer rounded p-1.5 text-emerald-300 transition-colors hover:bg-emerald-500/20 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
