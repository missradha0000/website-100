import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  createZipFromFiles,
  downloadBytes,
  formatFileSize,
  formatPageIndicesToRange,
  inspectPdfFile,
  parseSplitRangeGroups,
  renderPdfThumbnails,
  renderSinglePdfPage,
  splitPdfByGroups,
  type SplitPdfOutputItem,
} from '../lib/pdfEngine';
import {
  LruBlobUrlCache,
  revokeAllObjectUrls,
  revokeObjectUrlSafe,
} from '../lib/perfUtils';

type SplitMode = 'ranges' | 'odd' | 'even' | 'every-n' | 'all-pages';
type OutputChoice = 'combined' | 'separate';

interface LoadedPdf {
  id: string;
  file: File;
  pageCount: number;
  baseName: string;
}

const SPLIT_MODE_OPTIONS: { value: SplitMode; label: string; hint: string }[] = [
  {
    value: 'ranges',
    label: 'Page Ranges (e.g., 1-3, 5, 7-9)',
    hint: 'Type page numbers or ranges, or click pages below to select them.',
  },
  {
    value: 'odd',
    label: 'Odd Pages Only (1, 3, 5...)',
    hint: 'Automatically selects every odd-numbered page in your PDF.',
  },
  {
    value: 'even',
    label: 'Even Pages Only (2, 4, 6...)',
    hint: 'Automatically selects every even-numbered page in your PDF.',
  },
  {
    value: 'every-n',
    label: 'Split Every N Pages',
    hint: 'Divides your document into equal multi-page PDF chunks.',
  },
  {
    value: 'all-pages',
    label: 'Extract All Pages (1 PDF per page)',
    hint: 'Saves each selected page as its own individual PDF inside a ZIP.',
  },
];

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

function buildParityIndices(pageCount: number, parity: 'odd' | 'even'): number[] {
  const indices: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    const humanPage = i + 1;
    if (parity === 'odd' && humanPage % 2 === 1) indices.push(i);
    if (parity === 'even' && humanPage % 2 === 0) indices.push(i);
  }
  return indices;
}

function buildAllIndicesSet(pageCount: number): Set<number> {
  const set = new Set<number>();
  for (let i = 0; i < pageCount; i++) {
    set.add(i);
  }
  return set;
}

export function SplitPdfWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loadedPdf, setLoadedPdf] = useState<LoadedPdf | null>(null);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);

  // Unified Split Mode + Output Choice
  const [splitMode, setSplitMode] = useState<SplitMode>('ranges');
  const [outputChoice, setOutputChoice] = useState<OutputChoice>('combined');
  const [rangeInput, setRangeInput] = useState('');
  const [everyNInput, setEveryNInput] = useState('2');

  // Built-in 11-column Visual Page Preview state (Blob Object URLs + Lazy Streaming)
  const [visualSelectedSet, setVisualSelectedSet] = useState<Set<number>>(
    () => new Set()
  );
  const [thumbMap, setThumbMap] = useState<Record<number, string>>({});
  const thumbUrlsRef = useRef<Map<number, string>>(new Map());
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const renderedThumbPagesRef = useRef<Set<number>>(new Set());
  const visualGridRef = useRef<HTMLDivElement>(null);
  const [visibleGridPages, setVisibleGridPages] = useState<Set<number>>(
    () => new Set()
  );
  const [activeTapPage, setActiveTapPage] = useState<number | null>(null);
  const [priorityThumbPage, setPriorityThumbPage] = useState<number | null>(null);

  // Sticky bottom bar refs & visibility (auto-hides when top or bottom Split CTA is visible)
  const topSplitBtnRef = useRef<HTMLDivElement>(null);
  const bottomSplitBtnRef = useRef<HTMLDivElement>(null);
  const [showFloatingSplitBar, setShowFloatingSplitBar] = useState(false);

  // Frameless Large Page Viewer Modal state (on-demand high-res rendering + bounded LRU)
  const [viewerPageIndex, setViewerPageIndex] = useState<number | null>(null);
  const [highResMap, setHighResMap] = useState<Record<string, string>>({});
  const highResCacheRef = useRef<LruBlobUrlCache>(new LruBlobUrlCache(6));
  const highResRequestedRef = useRef<Set<string>>(new Set());
  const [loadingHighRes, setLoadingHighRes] = useState(false);

  // Processing & output state
  const [splitting, setSplitting] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<SplitPdfOutputItem[]>([]);

  const clearOutputs = useCallback(() => {
    setOutputs([]);
  }, []);

  const clearAllPreviewCaches = useCallback(() => {
    revokeAllObjectUrls(thumbUrlsRef.current.values());
    thumbUrlsRef.current.clear();
    renderedThumbPagesRef.current.clear();
    setThumbMap({});
    setVisibleGridPages(new Set());

    highResCacheRef.current.clear();
    highResRequestedRef.current.clear();
    setHighResMap({});
    setViewerPageIndex(null);
    setActiveTapPage(null);
    setPriorityThumbPage(null);
  }, []);

  // Release all Blob Object URLs cleanly when leaving Split PDF
  useEffect(() => {
    const thumbUrls = thumbUrlsRef.current;
    const highResCache = highResCacheRef.current;
    return () => {
      revokeAllObjectUrls(thumbUrls.values());
      thumbUrls.clear();
      highResCache.clear();
    };
  }, []);

  // Lazy IntersectionObserver for large PDFs (> 44 pages, e.g., 400–700+ pages)
  useEffect(() => {
    if (!loadedPdf || loadedPdf.pageCount <= 44) return;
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
          setVisibleGridPages((prev) => {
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
      { rootMargin: '700px 0px' }
    );

    const tiles = container.querySelectorAll<HTMLElement>('[data-split-page]');
    tiles.forEach((tile) => observer.observe(tile));

    return () => observer.disconnect();
  }, [loadedPdf]);

  // Continuous small-batch row-by-row thumbnail streaming (pauses immediately for clicked/zoomed priority pages)
  useEffect(() => {
    if (!loadedPdf) {
      setLoadingThumbs(false);
      return;
    }

    if (viewerPageIndex !== null || priorityThumbPage !== null) {
      return;
    }

    const isLargeDoc = loadedPdf.pageCount > 44;
    const missingIndices: number[] = [];
    for (let i = 0; i < loadedPdf.pageCount; i++) {
      if (renderedThumbPagesRef.current.has(i)) continue;
      if (isLargeDoc && i >= 44 && !visibleGridPages.has(i)) continue;
      missingIndices.push(i);
    }

    if (missingIndices.length === 0) {
      setLoadingThumbs(false);
      return;
    }

    let cancelled = false;
    setLoadingThumbs(true);

    renderPdfThumbnails(loadedPdf.file, 0.72, {
      batchSize: 6,
      targetWidthPx: 400,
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
        // Fallback page number tiles remain interactive if thumbnail rendering fails
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingThumbs(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadedPdf, visibleGridPages, viewerPageIndex, priorityThumbPage]);

  // Priority single-page thumbnail render when user clicks an unrendered card ahead of queued pages
  useEffect(() => {
    if (!loadedPdf || priorityThumbPage === null || viewerPageIndex !== null) {
      return;
    }

    const targetPage = priorityThumbPage;
    if (renderedThumbPagesRef.current.has(targetPage)) {
      setPriorityThumbPage((curr) => (curr === targetPage ? null : curr));
      return;
    }

    let cancelled = false;
    setLoadingThumbs(true);

    renderPdfThumbnails(loadedPdf.file, 0.72, {
      batchSize: 1,
      targetWidthPx: 400,
      pageIndices: [targetPage],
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
        // Ignore single-page priority fallback errors
      })
      .finally(() => {
        if (!cancelled) {
          setPriorityThumbPage((curr) => (curr === targetPage ? null : curr));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadedPdf, priorityThumbPage, viewerPageIndex]);

  // Lazy On-Demand High-Res rendering ONLY when the frameless Large Page Viewer Modal is open
  useEffect(() => {
    if (!loadedPdf || viewerPageIndex === null) {
      setLoadingHighRes(false);
      return;
    }

    const key = `${loadedPdf.id}:${viewerPageIndex}`;
    const cachedUrl = highResCacheRef.current.get(key);
    if (cachedUrl) {
      setLoadingHighRes(false);
      return;
    }
    if (highResRequestedRef.current.has(key)) {
      return;
    }

    let cancelled = false;
    highResRequestedRef.current.add(key);
    setLoadingHighRes(true);

    renderSinglePdfPage(loadedPdf.file, viewerPageIndex, 1.9, 1600, true)
      .then((blobUrl) => {
        if (cancelled) {
          revokeObjectUrlSafe(blobUrl);
          highResRequestedRef.current.delete(key);
          return;
        }
        const evicted = highResCacheRef.current.set(key, blobUrl);
        for (const evictedKey of evicted) {
          highResRequestedRef.current.delete(evictedKey);
        }
        setHighResMap(highResCacheRef.current.toRecord());
      })
      .catch(() => {
        highResRequestedRef.current.delete(key);
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingHighRes(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [loadedPdf, viewerPageIndex]);

  // Keyboard navigation & body scroll lock when Large Page Viewer Modal is open
  useEffect(() => {
    if (viewerPageIndex === null || !loadedPdf) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewerPageIndex(null);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewerPageIndex((curr) => (curr !== null && curr > 0 ? curr - 1 : curr));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewerPageIndex((curr) =>
          curr !== null && curr < loadedPdf.pageCount - 1 ? curr + 1 : curr
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [viewerPageIndex, loadedPdf]);

  // Smart auto-hiding sticky bottom Split bar while scrolled across the Page Preview grid
  useEffect(() => {
    if (!loadedPdf || viewerPageIndex !== null) {
      setShowFloatingSplitBar(false);
      return;
    }

    const updateFloatingBarVisibility = () => {
      const topEl = topSplitBtnRef.current;
      const bottomEl = bottomSplitBtnRef.current;
      if (!topEl || !bottomEl) {
        setShowFloatingSplitBar(false);
        return;
      }

      const topRect = topEl.getBoundingClientRect();
      const bottomRect = bottomEl.getBoundingClientRect();
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight;

      const topScrolledAbove = topRect.bottom <= 12;
      const bottomNotReachedYet = bottomRect.top >= viewportHeight - 12;
      setShowFloatingSplitBar(topScrolledAbove && bottomNotReachedYet);
    };

    updateFloatingBarVisibility();

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        () => {
          updateFloatingBarVisibility();
        },
        { threshold: [0, 0.05, 1] }
      );
      if (topSplitBtnRef.current) observer.observe(topSplitBtnRef.current);
      if (bottomSplitBtnRef.current) observer.observe(bottomSplitBtnRef.current);
    }

    window.addEventListener('scroll', updateFloatingBarVisibility, { passive: true });
    window.addEventListener('resize', updateFloatingBarVisibility, { passive: true });

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', updateFloatingBarVisibility);
      window.removeEventListener('resize', updateFloatingBarVisibility);
    };
  }, [loadedPdf, viewerPageIndex, outputs.length]);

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
      clearAllPreviewCaches();

      const nextId = `${first.name}-${first.size}-${Date.now()}`;
      setLoadedPdf({
        id: nextId,
        file: first,
        pageCount: info.pageCount,
        baseName: getBaseName(first.name),
      });

      const defaultEnd = Math.min(info.pageCount, 3);
      const defaultRange = info.pageCount === 1 ? '1' : `1-${defaultEnd}`;
      setSplitMode('ranges');
      setOutputChoice('combined');
      setRangeInput(defaultRange);
      setEveryNInput(info.pageCount >= 2 ? '2' : '1');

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
    clearAllPreviewCaches();
    setLoadedPdf(null);
    setSplitMode('ranges');
    setOutputChoice('combined');
    setRangeInput('');
    setEveryNInput('2');
    setVisualSelectedSet(new Set());
    setOutputs([]);
    setErrorMessage(null);
  };

  // Switch split mode via unified dropdown & immediately sync visual page selection
  const handleSplitModeChange = (nextMode: SplitMode) => {
    setSplitMode(nextMode);
    clearOutputs();
    if (!loadedPdf) return;

    if (nextMode === 'odd') {
      const oddIndices = buildParityIndices(loadedPdf.pageCount, 'odd');
      setVisualSelectedSet(new Set(oddIndices));
      setRangeInput(formatPageIndicesToRange(oddIndices));
    } else if (nextMode === 'even') {
      const evenIndices = buildParityIndices(loadedPdf.pageCount, 'even');
      setVisualSelectedSet(new Set(evenIndices));
      setRangeInput(formatPageIndicesToRange(evenIndices));
    } else if (nextMode === 'every-n') {
      setVisualSelectedSet(buildAllIndicesSet(loadedPdf.pageCount));
      setOutputChoice('separate');
    } else if (nextMode === 'all-pages') {
      setVisualSelectedSet(buildAllIndicesSet(loadedPdf.pageCount));
      setOutputChoice('separate');
    } else {
      // 'ranges': keep current visual selection reflected in rangeInput
      const sorted = Array.from(visualSelectedSet).sort((a, b) => a - b);
      if (sorted.length > 0) {
        setRangeInput(formatPageIndicesToRange(sorted));
      } else {
        const defaultEnd = Math.min(loadedPdf.pageCount, 3);
        const initialSet = new Set<number>();
        for (let i = 0; i < defaultEnd; i++) initialSet.add(i);
        setVisualSelectedSet(initialSet);
        setRangeInput(loadedPdf.pageCount === 1 ? '1' : `1-${defaultEnd}`);
      }
    }
  };

  // Typing in Page Ranges syncs directly into visual preview highlight
  const handleRangeInputChange = (value: string) => {
    setRangeInput(value);
    clearOutputs();
    if (!loadedPdf) return;
    if (!value.trim()) {
      setVisualSelectedSet(new Set());
      return;
    }
    const parsed = parseSplitRangeGroups(value, loadedPdf.pageCount);
    if (!parsed.error) {
      setVisualSelectedSet(new Set(parsed.flatIndices));
    }
  };

  // Clicking a page card or its Exclude/Include corner button prioritizes rendering & toggles selection
  const handleToggleVisualPage = useCallback(
    (pageIndex: number) => {
      if (!loadedPdf) return;

      if (!renderedThumbPagesRef.current.has(pageIndex)) {
        setPriorityThumbPage(pageIndex);
      }

      setVisualSelectedSet((prev) => {
        const next = new Set(prev);
        if (next.has(pageIndex)) {
          next.delete(pageIndex);
        } else {
          next.add(pageIndex);
        }

        const sorted = Array.from(next).sort((a, b) => a - b);
        const formatted = formatPageIndicesToRange(sorted);

        if (splitMode === 'odd' || splitMode === 'even') {
          setRangeInput(formatted);
          setSplitMode('ranges');
        } else if (splitMode === 'ranges') {
          setRangeInput(formatted);
        }

        clearOutputs();
        return next;
      });
    },
    [loadedPdf, splitMode, clearOutputs]
  );

  const handleSelectAllVisualPages = () => {
    if (!loadedPdf) return;
    const all = buildAllIndicesSet(loadedPdf.pageCount);
    setVisualSelectedSet(all);
    setRangeInput(loadedPdf.pageCount === 1 ? '1' : `1-${loadedPdf.pageCount}`);
    if (splitMode === 'odd' || splitMode === 'even') {
      setSplitMode('ranges');
    }
    clearOutputs();
  };

  const handleClearVisualPages = () => {
    setVisualSelectedSet(new Set());
    setRangeInput('');
    if (splitMode === 'odd' || splitMode === 'even') {
      setSplitMode('ranges');
    }
    clearOutputs();
  };

  // Live validation & planned output groups across all 5 modes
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

      if (outputChoice === 'combined') {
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

    if (splitMode === 'odd' || splitMode === 'even') {
      const indices = buildParityIndices(loadedPdf.pageCount, splitMode);
      if (indices.length === 0) {
        return {
          groups: [],
          totalOutputPages: 0,
          validationError: `This PDF has only ${loadedPdf.pageCount} page, so there are no even pages.`,
        };
      }

      if (outputChoice === 'combined') {
        return {
          groups: [
            {
              filename: `${loadedPdf.baseName}-${splitMode}-pages.pdf`,
              rangeLabel: `${splitMode === 'odd' ? 'Odd' : 'Even'} Pages (${indices.length})`,
              pageIndices: indices,
            },
          ],
          totalOutputPages: indices.length,
          validationError: null,
        };
      }

      return {
        groups: indices.map((pIdx) => ({
          filename: `${loadedPdf.baseName}-page-${pIdx + 1}.pdf`,
          rangeLabel: `Page ${pIdx + 1}`,
          pageIndices: [pIdx],
        })),
        totalOutputPages: indices.length,
        validationError: null,
      };
    }

    const activeIndices = Array.from(visualSelectedSet).sort((a, b) => a - b);
    if (activeIndices.length === 0) {
      return {
        groups: [],
        totalOutputPages: 0,
        validationError: 'Select at least one page in the visual preview below.',
      };
    }

    if (splitMode === 'all-pages') {
      return {
        groups: activeIndices.map((pIdx) => ({
          filename: `${loadedPdf.baseName}-page-${pIdx + 1}.pdf`,
          rangeLabel: `Page ${pIdx + 1}`,
          pageIndices: [pIdx],
        })),
        totalOutputPages: activeIndices.length,
        validationError: null,
      };
    }

    // Split Every N Pages
    const trimmedN = everyNInput.trim();
    if (!/^\d+$/.test(trimmedN)) {
      return {
        groups: [],
        totalOutputPages: 0,
        validationError: `Enter a whole number between 1 and ${activeIndices.length}.`,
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

    for (let start = 0; start < activeIndices.length; start += n) {
      const slice = activeIndices.slice(start, start + n);
      const partNumber = chunkGroups.length + 1;
      const compactRange = formatPageIndicesToRange(slice);
      const fileTag =
        slice.length === 1
          ? `page-${slice[0] + 1}`
          : `pages-${slice[0] + 1}-${slice[slice.length - 1] + 1}`;
      chunkGroups.push({
        filename: `${loadedPdf.baseName}-part-${partNumber}-${fileTag}.pdf`,
        rangeLabel: slice.length === 1 ? `Page ${slice[0] + 1}` : `Pages ${compactRange}`,
        pageIndices: slice,
      });
    }

    return {
      groups: chunkGroups,
      totalOutputPages: activeIndices.length,
      validationError: null,
    };
  }, [loadedPdf, splitMode, rangeInput, outputChoice, everyNInput, visualSelectedSet]);

  const effectiveOutputChoice: OutputChoice =
    splitMode === 'every-n' || splitMode === 'all-pages' ? 'separate' : outputChoice;
  const isSeparateOnlyMode = splitMode === 'every-n' || splitMode === 'all-pages';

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
      setErrorMessage(
        'Could not create ZIP archive. Try downloading individual PDFs below.'
      );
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

  const activeModeMeta =
    SPLIT_MODE_OPTIONS.find((opt) => opt.value === splitMode) ??
    SPLIT_MODE_OPTIONS[0];

  const loadedThumbsCount = useMemo(() => {
    if (!loadedPdf) return 0;
    let count = 0;
    for (let i = 0; i < loadedPdf.pageCount; i++) {
      if (thumbMap[i]) count++;
    }
    return count;
  }, [loadedPdf, thumbMap]);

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
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3.5 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>

          {/* Unified Split Mode Dropdown & Options Card */}
          <div className="space-y-4 rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Single Clean Split Mode Selector Dropdown */}
              <div>
                <label
                  htmlFor="split-mode-select"
                  className="block text-xs font-semibold text-white"
                >
                  Split Mode
                </label>
                <div className="relative mt-2">
                  <select
                    id="split-mode-select"
                    value={splitMode}
                    onChange={(e) =>
                      handleSplitModeChange(e.target.value as SplitMode)
                    }
                    className="h-11 w-full cursor-pointer appearance-none rounded-lg border border-[#3D3D3D] bg-[#18181B] pl-3.5 pr-10 text-sm font-medium text-white transition-colors hover:border-[#525252] focus:border-[#6366F1] focus:outline-none"
                  >
                    {SPLIT_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3A3A3]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1.5 text-xs text-[#9A9A9A]">{activeModeMeta.hint}</p>
              </div>

              {/* Mode-Specific Parameter Control */}
              <div>
                {splitMode === 'ranges' && (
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
                  </div>
                )}

                {(splitMode === 'odd' || splitMode === 'even') && (
                  <div>
                    <span className="block text-xs font-semibold text-white">
                      Matched {splitMode === 'odd' ? 'Odd' : 'Even'} Pages
                    </span>
                    <div className="mt-2 flex h-11 items-center rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3.5 font-mono text-sm text-[#D4D4D4]">
                      <span data-no-translate="true" className="truncate tabular-nums">
                        {rangeInput || 'None'}
                      </span>
                    </div>
                  </div>
                )}

                {splitMode === 'every-n' && (
                  <div>
                    <label
                      htmlFor="split-every-n-input"
                      className="block text-xs font-semibold text-white"
                    >
                      Pages per Split File (1–{loadedPdf.pageCount})
                    </label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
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
                        className={`h-11 w-28 rounded-lg border bg-[#18181B] px-3.5 font-mono text-sm text-white focus:outline-none ${
                          splitPlan.validationError
                            ? 'border-amber-400/70 focus:border-amber-400'
                            : 'border-[#3D3D3D] focus:border-[#6366F1]'
                        }`}
                      />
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
                            className={`h-11 cursor-pointer whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                              active
                                ? 'border-[#6366F1] bg-[#6366F1] text-white'
                                : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:border-[#525252] hover:text-white'
                            }`}
                          >
                            Every {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {splitMode === 'all-pages' && (
                  <div>
                    <span className="block text-xs font-semibold text-white">
                      Selected Pages to Extract
                    </span>
                    <div className="mt-2 flex h-11 items-center rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3.5 font-mono text-sm text-[#D4D4D4]">
                      <span data-no-translate="true" className="tabular-nums">
                        {visualSelectedSet.size} of {loadedPdf.pageCount}{' '}
                        {loadedPdf.pageCount === 1 ? 'page' : 'pages'}
                      </span>
                    </div>
                  </div>
                )}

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
            </div>

            {/* Clean Two Output Choices */}
            <div className="grid grid-cols-1 gap-2.5 border-t border-[#343434] pt-4 sm:grid-cols-2">
              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                  isSeparateOnlyMode
                    ? 'cursor-not-allowed border-[#323232] bg-[#1B1B1F]/50 opacity-50'
                    : effectiveOutputChoice === 'combined'
                      ? 'cursor-pointer border-[#6366F1] bg-[#6366F1]/10'
                      : 'cursor-pointer border-[#3D3D3D] bg-[#1B1B1F] hover:border-[#525252]'
                }`}
              >
                <input
                  type="radio"
                  name="split-output-choice"
                  disabled={isSeparateOnlyMode}
                  checked={effectiveOutputChoice === 'combined'}
                  onChange={() => {
                    setOutputChoice('combined');
                    clearOutputs();
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#6366F1] disabled:cursor-not-allowed"
                />
                <span>
                  <span className="block text-xs font-semibold text-white">
                    Extract into 1 PDF
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#9A9A9A]">
                    {isSeparateOnlyMode
                      ? 'Disabled for chunked and per-page extraction modes.'
                      : 'Combines all selected pages into a single PDF download.'}
                  </span>
                </span>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors ${
                  effectiveOutputChoice === 'separate'
                    ? 'border-[#6366F1] bg-[#6366F1]/10'
                    : 'border-[#3D3D3D] bg-[#1B1B1F] hover:border-[#525252]'
                }`}
              >
                <input
                  type="radio"
                  name="split-output-choice"
                  checked={effectiveOutputChoice === 'separate'}
                  onChange={() => {
                    setOutputChoice('separate');
                    clearOutputs();
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#6366F1]"
                />
                <span>
                  <span className="block text-xs font-semibold text-white">
                    Split into separate PDFs (.zip)
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[#9A9A9A]">
                    Creates separate PDF files for each range, chunk, or page and bundles them in a ZIP.
                  </span>
                </span>
              </label>
            </div>
          </div>

          {/* Primary Split CTA directly before Page Preview (no scrolling past all pages needed) */}
          <div ref={topSplitBtnRef}>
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
          </div>

          {/* 3. BUILT-IN VISUAL PAGE PREVIEW (11 PER ROW ON DESKTOP, STREAMING ROW-BY-ROW) */}
          <div className="space-y-3 border-t border-[#3D3D3D] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-white">
                  Page Preview
                </span>
                <span aria-hidden="true" className="text-[#525252]">
                  ·
                </span>
                <span className="text-[#A3A3A3]">
                  Click any page card to toggle selection, or zoom to inspect
                </span>
                {loadingThumbs && (
                  <>
                    <span aria-hidden="true" className="text-[#525252]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#A5B4FC]">
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>
                        Loading previews (
                        <span
                          data-no-translate="true"
                          className="font-mono tabular-nums"
                        >
                          {loadedThumbsCount}/{loadedPdf.pageCount}
                        </span>
                        )…
                      </span>
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span
                  data-no-translate="true"
                  className="mr-1 font-mono text-xs tabular-nums text-[#A3A3A3]"
                >
                  {visualSelectedSet.size}/{loadedPdf.pageCount} selected
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllVisualPages}
                  className="inline-flex h-8 cursor-pointer items-center whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] hover:text-white"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={handleClearVisualPages}
                  className="inline-flex h-8 cursor-pointer items-center whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#525252] hover:text-white"
                >
                  Clear Selection
                </button>
              </div>
            </div>

            <div
              ref={visualGridRef}
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-[repeat(11,minmax(0,1fr))]"
            >
              {Array.from({ length: loadedPdf.pageCount }, (_, pageIdx) => {
                const selected = visualSelectedSet.has(pageIdx);
                const thumbSrc = thumbMap[pageIdx];
                const isTapSelected = activeTapPage === pageIdx;

                return (
                  <div
                    key={pageIdx}
                    data-split-page={pageIdx}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selected}
                    aria-label={`${selected ? 'Deselect' : 'Select'} Page ${pageIdx + 1}`}
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveTapPage(pageIdx);
                      handleToggleVisualPage(pageIdx);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleToggleVisualPage(pageIdx);
                      }
                    }}
                    className={`group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-colors focus-visible:border-[#6366F1] focus-visible:outline-none ${
                      selected
                        ? 'border-[#6366F1] bg-[#262632]'
                        : 'border-[#3D3D3D] bg-[#222222] opacity-60 hover:border-[#525252] hover:opacity-95'
                    }`}
                  >
                    {/* Thumbnail Stage — crisp preview streaming row-by-row */}
                    <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden bg-[#18181B] p-1">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={`${loadedPdf.file.name} page ${pageIdx + 1}`}
                          draggable={false}
                          decoding="async"
                          className="pointer-events-none max-h-full max-w-full select-none rounded-[2px] bg-white object-contain shadow-xs"
                        />
                      ) : (
                        <div className="pointer-events-none flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-[2px] bg-[#232327] text-[#777777]">
                          <FileText
                            className={`h-5 w-5 ${
                              loadingThumbs ? 'animate-pulse text-[#888888]' : ''
                            }`}
                            aria-hidden="true"
                          />
                          <span
                            data-no-translate="true"
                            className="font-mono text-[10px] tabular-nums"
                          >
                            p. {pageIdx + 1}
                          </span>
                        </div>
                      )}

                      {/* Top-left Corner Zoom / Open Modal Button */}
                      <button
                        type="button"
                        title="Open large page viewer"
                        aria-label={`Zoom Page ${pageIdx + 1}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveTapPage(pageIdx);
                          if (!renderedThumbPagesRef.current.has(pageIdx)) {
                            setPriorityThumbPage(pageIdx);
                          }
                          setViewerPageIndex(pageIdx);
                        }}
                        className={`absolute left-1.5 top-1.5 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#525252]/90 bg-[#18181B]/90 text-[#E5E5E5] transition-all hover:border-[#6366F1] hover:bg-[#6366F1] hover:text-white focus-visible:opacity-100 ${
                          isTapSelected
                            ? 'opacity-100'
                            : 'opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100'
                        }`}
                      >
                        <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      {/* Top-right Corner Exclude / Re-Include Button */}
                      <button
                        type="button"
                        title={selected ? 'Exclude page' : 'Include page'}
                        aria-label={
                          selected
                            ? `Exclude Page ${pageIdx + 1}`
                            : `Include Page ${pageIdx + 1}`
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveTapPage(pageIdx);
                          handleToggleVisualPage(pageIdx);
                        }}
                        className={`absolute right-1.5 top-1.5 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded border text-white transition-all focus-visible:opacity-100 ${
                          selected
                            ? `border-[#525252]/90 bg-[#18181B]/90 text-[#E5E5E5] hover:border-red-500 hover:bg-red-600 hover:text-white ${
                                isTapSelected
                                  ? 'opacity-100'
                                  : 'opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100'
                              }`
                            : 'border-[#6366F1] bg-[#6366F1] opacity-100 hover:bg-[#4F46E5]'
                        }`}
                      >
                        {selected ? (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {/* Always-visible Page Number & Explicit Selection Checkmark */}
                    <div
                      className={`flex items-center justify-between gap-1 border-t px-1.5 py-1.5 ${
                        selected
                          ? 'border-[#6366F1]/40 bg-[#252538]'
                          : 'border-[#3D3D3D] bg-[#222222]'
                      }`}
                    >
                      <span
                        data-no-translate="true"
                        className="truncate font-mono text-[10px] font-semibold tabular-nums text-white"
                      >
                        Page {pageIdx + 1}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          selected
                            ? 'border-[#6366F1] bg-[#6366F1] text-white'
                            : 'border-[#525252] bg-[#18181B] text-transparent'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Primary Full-Width Split CTA at bottom of Page Preview */}
          <div ref={bottomSplitBtnRef}>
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
          </div>

          {/* 4. FAST DOWNLOAD RESULT PANEL */}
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
                      <span>
                        Download all bundled as one ZIP or pick individual files below
                      </span>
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

      {/* FRAMELESS LARGE PAGE VIEWER MODAL (PORTALED ABOVE ALL CHROME, ON-DEMAND HIGH-RES) */}
      {loadedPdf &&
        viewerPageIndex !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Page preview: ${loadedPdf.file.name}, Page ${viewerPageIndex + 1}`}
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                setViewerPageIndex(null);
              }
            }}
            className="fixed inset-0 z-[9999] flex flex-col bg-[#0D0D10]/94 backdrop-blur-md"
          >
            {/* Minimal Floating Top Bar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6"
            >
              <div className="min-w-0 flex-1">
                <p
                  data-no-translate="true"
                  title={loadedPdf.file.name}
                  className="truncate text-sm font-semibold text-white"
                >
                  {loadedPdf.file.name}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-[#A3A3A3]">
                  <span data-no-translate="true" className="text-[#E5E5E5]">
                    Page {viewerPageIndex + 1} of {loadedPdf.pageCount}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      visualSelectedSet.has(viewerPageIndex)
                        ? 'text-emerald-400'
                        : 'text-[#9A9A9A]'
                    }
                  >
                    {visualSelectedSet.has(viewerPageIndex)
                      ? 'Included in Split'
                      : 'Excluded'}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleToggleVisualPage(viewerPageIndex);
                  }}
                  className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                    visualSelectedSet.has(viewerPageIndex)
                      ? 'border-white/15 bg-[#1C1C22]/90 text-[#E5E5E5] hover:border-red-500/70 hover:bg-red-600/20 hover:text-red-200'
                      : 'border-[#6366F1] bg-[#6366F1] text-white hover:bg-[#4F46E5]'
                  }`}
                >
                  {visualSelectedSet.has(viewerPageIndex) ? (
                    <>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Exclude Page</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Include Page</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  aria-label="Close page preview"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setViewerPageIndex(null);
                  }}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1C1C22]/90 text-[#E5E5E5] transition-colors hover:border-white/30 hover:bg-[#272730] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Open Frameless Document Stage */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                if (e.target === e.currentTarget) {
                  setViewerPageIndex(null);
                }
              }}
              className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-14 py-2 sm:px-20 sm:py-4"
            >
              <button
                type="button"
                aria-label="Previous page"
                disabled={viewerPageIndex <= 0}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setViewerPageIndex((curr) =>
                    curr !== null && curr > 0 ? curr - 1 : curr
                  );
                }}
                className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#1C1C22]/85 text-white transition-colors hover:border-[#6366F1] hover:bg-[#6366F1] disabled:cursor-not-allowed disabled:opacity-25 sm:left-5"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              {(() => {
                const highResKey = `${loadedPdf.id}:${viewerPageIndex}`;
                const previewSrc = highResMap[highResKey] || thumbMap[viewerPageIndex];
                return previewSrc ? (
                  <img
                    src={previewSrc}
                    alt={`${loadedPdf.file.name} page ${viewerPageIndex + 1}`}
                    draggable={false}
                    onClick={(e) => e.stopPropagation()}
                    className="max-h-[calc(100vh-8.5rem)] max-w-full select-none bg-white object-contain shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-[#A3A3A3]">
                    <Loader2
                      className="h-7 w-7 animate-spin text-[#A5B4FC]"
                      aria-hidden="true"
                    />
                    <span className="text-xs">Rendering page preview…</span>
                  </div>
                );
              })()}

              {loadingHighRes && (
                <div className="pointer-events-none absolute bottom-3 right-4 flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1C1C22]/90 px-2.5 py-1 text-[11px] text-[#A5B4FC]">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span>Sharpening…</span>
                </div>
              )}

              <button
                type="button"
                aria-label="Next page"
                disabled={viewerPageIndex >= loadedPdf.pageCount - 1}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setViewerPageIndex((curr) =>
                    curr !== null && curr < loadedPdf.pageCount - 1
                      ? curr + 1
                      : curr
                  );
                }}
                className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#1C1C22]/85 text-white transition-colors hover:border-[#6366F1] hover:bg-[#6366F1] disabled:cursor-not-allowed disabled:opacity-25 sm:right-5"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Minimal Bottom Controls Strip */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-center gap-3 px-4 py-3 text-xs text-[#A3A3A3]"
            >
              <button
                type="button"
                disabled={viewerPageIndex <= 0}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setViewerPageIndex((curr) =>
                    curr !== null && curr > 0 ? curr - 1 : curr
                  );
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#1C1C22]/90 px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>

              <span
                data-no-translate="true"
                className="font-mono text-xs tabular-nums text-[#D4D4D4]"
              >
                {viewerPageIndex + 1} / {loadedPdf.pageCount}
              </span>

              <button
                type="button"
                disabled={viewerPageIndex >= loadedPdf.pageCount - 1}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setViewerPageIndex((curr) =>
                    curr !== null && curr < loadedPdf.pageCount - 1
                      ? curr + 1
                      : curr
                  );
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#1C1C22]/90 px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span className="ml-2 hidden text-[11px] text-[#7A7A7A] sm:inline">
                ← / → navigate · Esc close
              </span>
            </div>
          </div>,
          document.body
        )}

      {/* SMART AUTO-HIDING STICKY BOTTOM SPLIT BAR (VISIBLE WHILE SCROLLED THROUGH PAGES, AUTO-HIDES AT BOTTOM) */}
      {loadedPdf &&
        showFloatingSplitBar &&
        viewerPageIndex === null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 px-4">
            <div className="pointer-events-auto mx-auto flex max-w-4xl items-center justify-between gap-3 rounded-xl border border-[#3D3D3D] bg-[#18181B]/95 px-4 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md">
              <div className="min-w-0 flex-1 text-xs">
                {splitPlan.validationError ? (
                  <p className="truncate text-amber-300">
                    {splitPlan.validationError}
                  </p>
                ) : (
                  <p className="truncate text-[#D4D4D4]">
                    <span
                      data-no-translate="true"
                      className="font-mono font-semibold tabular-nums text-white"
                    >
                      {splitPlan.totalOutputPages}
                    </span>{' '}
                    of{' '}
                    <span
                      data-no-translate="true"
                      className="font-mono tabular-nums"
                    >
                      {loadedPdf.pageCount}
                    </span>{' '}
                    {loadedPdf.pageCount === 1 ? 'page' : 'pages'}
                    <span aria-hidden="true" className="mx-1.5 text-[#525252]">
                      ·
                    </span>
                    <span
                      data-no-translate="true"
                      className="font-mono tabular-nums text-white"
                    >
                      {splitPlan.groups.length}
                    </span>{' '}
                    {splitPlan.groups.length === 1 ? 'PDF file' : 'PDF files'}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!canSplit}
                onClick={() => void handleSplitPdf()}
                className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#6366F1] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45 sm:px-5 sm:text-sm"
              >
                {splitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Splitting…</span>
                  </>
                ) : (
                  <>
                    <Scissors className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {splitPlan.groups.length === 1
                        ? `Extract PDF (${splitPlan.totalOutputPages})`
                        : `Split PDF${
                            splitPlan.groups.length > 0
                              ? ` (${splitPlan.groups.length})`
                              : ''
                          }`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
