import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Stamp,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type DetectedFontFamily,
  type StampPreviewSession,
  type StampStyle,
  type WatermarkCanvasMeta,
  applyStampFullPdf,
  downloadBytes,
  formatFileSize,
  openStampPreviewSession,
  renderStampSessionPage,
} from '../lib/pdfEngine';
import { releaseCanvas, revokeObjectUrlSafe } from '../lib/perfUtils';

interface LoadedPdfDoc {
  id: string;
  file: File;
  baseName: string;
}

interface ExportNotice {
  filename: string;
  byteLength: number;
  stampedPages: number;
  totalPages: number;
  bytes: Uint8Array;
}

const STAMP_PRESETS: { label: string; color: string }[] = [
  { label: 'APPROVED', color: '#16a34a' },
  { label: 'DRAFT', color: '#d97706' },
  { label: 'PAID', color: '#059669' },
  { label: 'CONFIDENTIAL', color: '#dc2626' },
  { label: 'VERIFIED', color: '#4f46e5' },
  { label: 'RECEIVED', color: '#0284c7' },
];

const STAMP_COLORS: { hex: string; label: string }[] = [
  { hex: '#16a34a', label: 'Emerald' },
  { hex: '#dc2626', label: 'Crimson' },
  { hex: '#4f46e5', label: 'Indigo' },
  { hex: '#d97706', label: 'Amber' },
  { hex: '#0284c7', label: 'Cobalt' },
  { hex: '#18181b', label: 'Charcoal' },
];

const ROTATION_PRESETS = [-14, 0, 14, -45];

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

function parsePageRange(
  input: string,
  totalPages: number
): { indices: number[]; error: string | null } {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      indices: [],
      error: `Enter page numbers or ranges between 1 and ${totalPages} (e.g., 1-3, 5).`,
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
      error: `Invalid entry "${token}". Use formats like 1-3, 5.`,
    };
  }

  indices.sort((a, b) => a - b);
  return { indices, error: null };
}

export function AddStampsWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stampImageInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Full-screen editor state (immediately replaces picker on valid PDF selection)
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lazy single-page preview state (session cached per PDF, active page rendered on demand)
  const [previewSession, setPreviewSession] =
    useState<StampPreviewSession | null>(null);
  const previewSessionRef = useRef<StampPreviewSession | null>(null);
  const activeRenderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageMeta, setPageMeta] = useState<WatermarkCanvasMeta | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Stamp mode & style state
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [stampText, setStampText] = useState('APPROVED');
  const [stampStyle, setStampStyle] = useState<StampStyle>('double-border');
  const [stampColor, setStampColor] = useState('#16a34a');
  const [fontFamily, setFontFamily] = useState<DetectedFontFamily>('helvetica');

  // Optional uploaded image stamp (tracked Blob URL)
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);

  // Placement & target pages
  const [normX, setNormX] = useState(0.72);
  const [normY, setNormY] = useState(0.22);
  const [normWidth, setNormWidth] = useState(0.25);
  const [rotation, setRotation] = useState(-14);
  const [opacityPercent, setOpacityPercent] = useState(90);
  const [isDraggingStamp, setIsDraggingStamp] = useState(false);

  const [targetScope, setTargetScope] = useState<'current' | 'all' | 'custom'>(
    'current'
  );
  const [pageRangeInput, setPageRangeInput] = useState('1');

  // Export feedback
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const clearImageStamp = useCallback(() => {
    revokeObjectUrlSafe(imageUrlRef.current);
    imageUrlRef.current = null;
    setImagePreviewUrl(null);
    setImageFile(null);
  }, []);

  const clearWorkspaceData = useCallback(() => {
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
    setPageMeta(null);
    setCurrentPage(0);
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
      if (canvas) {
        canvas.style.width = '';
        canvas.style.height = '';
      }
      releaseCanvas(canvas);
    };
  }, [isEditing, loadedPdf]);

  useEffect(() => {
    return () => {
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      if (previewSessionRef.current) {
        void previewSessionRef.current.destroy();
        previewSessionRef.current = null;
      }
      revokeObjectUrlSafe(imageUrlRef.current);
      imageUrlRef.current = null;
    };
  }, []);

  const handleIncomingPdf = useCallback(
    async (incoming: File[]) => {
      const first = incoming[0];
      if (!first) return;

      const looksLikePdf =
        first.type === 'application/pdf' || /\.pdf$/i.test(first.name);
      if (!looksLikePdf || first.size <= 0) {
        setErrorMessage(
          `"${first.name}" is not a PDF file. Please select a valid .pdf document.`
        );
        return;
      }

      setReadingFile(true);
      setErrorMessage(null);

      try {
        const headerText = await first.slice(0, 1024).text();
        if (!headerText.includes('%PDF-')) {
          setErrorMessage(
            `"${first.name}" does not appear to be a valid PDF document.`
          );
          return;
        }

        clearWorkspaceData();
        setTotalPages(1);
        setTargetScope('current');
        setPageRangeInput('1');
        setLoadedPdf({
          id: `${first.name}-${first.size}-${Date.now()}`,
          file: first,
          baseName: getBaseName(first.name),
        });
        setIsEditing(true);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `"${first.name}" could not be opened. Please try another PDF file.`
        );
      } finally {
        setReadingFile(false);
      }
    },
    [clearWorkspaceData]
  );

  const handleExitEditor = useCallback(() => {
    clearWorkspaceData();
    clearImageStamp();
    setIsEditing(false);
    setLoadedPdf(null);
    setTotalPages(1);
    setErrorMessage(null);
  }, [clearWorkspaceData, clearImageStamp]);

  // Step A: Open cached pdfjs-dist Web Worker session once per selected PDF
  useEffect(() => {
    if (!isEditing || !loadedPdf) return;
    let cancelled = false;
    setLoadingPage(true);
    setErrorMessage(null);
    setPreviewSession(null);

    let openedSession: StampPreviewSession | null = null;
    openStampPreviewSession(loadedPdf.file)
      .then((session) => {
        if (cancelled) {
          void session.destroy();
          return;
        }
        openedSession = session;
        previewSessionRef.current = session;
        setTotalPages(session.totalPages);
        setPageRangeInput((prev) =>
          prev === '1' && session.totalPages > 1
            ? `1-${session.totalPages}`
            : prev
        );
        setPreviewSession(session);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'This PDF could not be opened for preview.'
        );
        setLoadingPage(false);
      });

    return () => {
      cancelled = true;
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      activeRenderTaskRef.current = null;
      if (openedSession) {
        void openedSession.destroy();
        if (previewSessionRef.current === openedSession) {
          previewSessionRef.current = null;
        }
      }
    };
  }, [isEditing, loadedPdf]);

  // Step B: Lazy / On-Demand rendering of ONLY the active page when paged or zoomed
  useEffect(() => {
    if (!isEditing || !previewSession || !canvasRef.current) return;
    let cancelled = false;
    setLoadingPage(true);
    setErrorMessage(null);

    try {
      activeRenderTaskRef.current?.cancel();
    } catch {
      // ignore
    }
    activeRenderTaskRef.current = null;

    renderStampSessionPage(
      previewSession,
      currentPage,
      canvasRef.current,
      zoom,
      {
        shouldCancel: () => cancelled,
        onRenderTask: (task) => {
          activeRenderTaskRef.current = task;
        },
      }
    )
      .then((meta) => {
        if (cancelled) return;
        setTotalPages(meta.totalPages);
        setPageMeta(meta);
        setLoadingPage(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof Error && err.message === 'PAGE_RENDER_CANCELLED') {
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? `Failed to render page ${currentPage + 1}: ${err.message}`
            : `Failed to render page ${currentPage + 1}.`
        );
        setLoadingPage(false);
      });

    return () => {
      cancelled = true;
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
    };
  }, [isEditing, previewSession, currentPage, zoom]);

  const handleStampImageSelect = useCallback((files: File[]) => {
    const file = files[0];
    if (!file) return;

    const valid =
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      /\.(png|jpe?g)$/i.test(file.name);
    if (!valid || file.size <= 0) {
      setErrorMessage(
        `"${file.name}" is not supported. Upload a valid PNG or JPG stamp image.`
      );
      return;
    }

    setErrorMessage(null);
    revokeObjectUrlSafe(imageUrlRef.current);
    const url = URL.createObjectURL(file);
    imageUrlRef.current = url;
    setImagePreviewUrl(url);
    setImageFile(file);
    setMode('image');
  }, []);

  const pagePlan = useMemo(() => {
    if (targetScope === 'current') {
      return {
        targetIndices: [currentPage],
        error: null as string | null,
      };
    }
    if (targetScope === 'all') {
      return {
        targetIndices: Array.from({ length: totalPages }, (_, i) => i),
        error: null as string | null,
      };
    }
    const parsed = parsePageRange(pageRangeInput, totalPages);
    return {
      targetIndices: parsed.indices,
      error: parsed.error,
    };
  }, [targetScope, currentPage, totalPages, pageRangeInput]);

  const isCurrentPageTargeted = useMemo(() => {
    if (targetScope === 'current' || targetScope === 'all') return true;
    if (pagePlan.error) return false;
    return pagePlan.targetIndices.includes(currentPage);
  }, [targetScope, pagePlan, currentPage]);

  const validationIssue = useMemo(() => {
    if (pagePlan.error) return pagePlan.error;
    if (mode === 'text' && !stampText.trim()) {
      return 'Enter stamp text or pick a preset before exporting.';
    }
    if (mode === 'image' && !imageFile) {
      return 'Upload a PNG or JPG image stamp before exporting.';
    }
    return null;
  }, [pagePlan.error, mode, stampText, imageFile]);

  const handleStampPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pageMeta) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = normX;
    const startY = normY;
    const boxW = Math.max(1, pageMeta.viewportWidth);
    const boxH = Math.max(1, pageMeta.viewportHeight);
    setIsDraggingStamp(true);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / boxW;
      const dy = (ev.clientY - startClientY) / boxH;
      setNormX(Math.max(0.05, Math.min(0.95, +(startX + dx).toFixed(4))));
      setNormY(Math.max(0.05, Math.min(0.95, +(startY + dy).toFixed(4))));
    };

    const onUp = () => {
      setIsDraggingStamp(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleStampResizeDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!pageMeta) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startWidth = normWidth;
    const boxW = Math.max(1, pageMeta.viewportWidth);

    const onMove = (ev: PointerEvent) => {
      const deltaFrac = ((ev.clientX - startClientX) * 2) / boxW;
      setNormWidth(
        Math.max(0.1, Math.min(0.65, +(startWidth + deltaFrac).toFixed(3)))
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const goToPage = (targetPage: number) => {
    if (!loadedPdf) return;
    const clamped = Math.max(0, Math.min(totalPages - 1, targetPage));
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
  };

  const handleResetStamp = () => {
    setMode('text');
    setStampText('APPROVED');
    setStampStyle('double-border');
    setStampColor('#16a34a');
    setFontFamily('helvetica');
    clearImageStamp();
    setNormX(0.72);
    setNormY(0.22);
    setNormWidth(0.25);
    setRotation(-14);
    setOpacityPercent(90);
    setTargetScope('current');
    setPageRangeInput(totalPages > 1 ? `1-${totalPages}` : '1');
    setErrorMessage(null);
  };

  const handleExportPdf = async () => {
    if (!loadedPdf || exporting || validationIssue) return;
    setExporting(true);
    setErrorMessage(null);
    setExportNotice(null);

    try {
      const result = await applyStampFullPdf(loadedPdf.file, {
        mode,
        text: stampText.trim() || 'APPROVED',
        stampStyle,
        color: stampColor,
        fontFamily,
        imageFile,
        normX,
        normY,
        normWidth,
        rotation,
        opacity: opacityPercent / 100,
        targetPageIndices:
          targetScope === 'all' ? undefined : pagePlan.targetIndices,
      });

      const outFilename = `${loadedPdf.baseName}-stamped.pdf`;
      downloadBytes(result.bytes, outFilename, 'application/pdf');
      setExportNotice({
        filename: outFilename,
        byteLength: result.bytes.byteLength,
        stampedPages: result.stampedPages,
        totalPages: result.totalPages,
        bytes: result.bytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export stamped PDF. Please verify your file and try again.'
      );
    } finally {
      setExporting(false);
    }
  };

  // Approximate visual stamp sizing matched to worker proportional font sizing
  const stampBoxStyle = useMemo(() => {
    if (!pageMeta) return null;
    const boxW = pageMeta.viewportWidth * normWidth;
    const label = stampText.trim() || 'APPROVED';
    const estCharWidthFactor =
      fontFamily === 'courier' ? 0.62 : fontFamily === 'times' ? 0.56 : 0.6;
    const unitWidth = Math.max(0.5, label.length * estCharWidthFactor);
    const fontPx = Math.min(
      boxW * 0.25,
      Math.max(7 * pageMeta.scale, (boxW * 0.78) / unitWidth)
    );
    const finalW = Math.max(boxW, fontPx * unitWidth + fontPx * 1.15);
    const finalH = fontPx * 1.95;
    return {
      widthPx: finalW,
      heightPx: finalH,
      fontPx,
      label,
    };
  }, [pageMeta, normWidth, stampText, fontFamily]);

  const renderStampInspector = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#2D2D34] px-4 py-3">
        <div className="flex items-center gap-2">
          <Stamp className="h-4 w-4 text-[#A5B4FC]" aria-hidden="true" />
          <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-white">
            Stamp Studio
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleResetStamp}
            title="Reset stamp settings"
            className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] text-[#A3A3A3] transition-colors hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            aria-label="Close stamp inspector"
            onClick={() => setMobileInspectorOpen(false)}
            className="cursor-pointer rounded p-1 text-[#A3A3A3] hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {/* Stamp Mode: Rubber Stamp vs Upload Image */}
        <div>
          <span className="mb-2 block text-[11px] font-medium text-[#A3A3A3]">
            Stamp Source
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222226] p-1">
            <button
              type="button"
              onClick={() => setMode('text')}
              className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors ${
                mode === 'text'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              <Stamp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rubber Stamp</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('image')}
              className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors ${
                mode === 'image'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Image Stamp</span>
            </button>
          </div>
        </div>

        {/* Text / Preset Stamp Controls */}
        {mode === 'text' ? (
          <div className="space-y-4 border-t border-[#2D2D34] pt-4">
            {/* Built-in Stamp Presets */}
            <div>
              <span className="mb-2 block text-[11px] font-medium text-[#A3A3A3]">
                Built-In Stamp Presets
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {STAMP_PRESETS.map((preset) => {
                  const selected =
                    stampText.trim().toUpperCase() === preset.label;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setStampText(preset.label);
                        setStampColor(preset.color);
                      }}
                      className={`flex h-9 cursor-pointer items-center justify-center rounded-lg border px-2 font-mono text-[10px] font-bold tracking-wider transition-all ${
                        selected
                          ? 'bg-white/10 ring-1 ring-[#6366F1]'
                          : 'bg-[#222226] hover:bg-[#2A2A30]'
                      }`}
                      style={{
                        borderColor: selected ? '#6366F1' : `${preset.color}88`,
                        color: preset.color,
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Stamp Text */}
            <div>
              <label
                htmlFor="stamp-text-input"
                className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]"
              >
                Custom Stamp Text
              </label>
              <input
                id="stamp-text-input"
                type="text"
                maxLength={42}
                value={stampText}
                onChange={(e) => setStampText(e.target.value)}
                placeholder="APPROVED"
                className="h-9 w-full rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-semibold uppercase tracking-wide text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
              />
            </div>

            {/* Stamp Border Style & Font */}
            <div className="space-y-3">
              <div>
                <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                  Border Style
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'double-border', label: 'Double' },
                      { id: 'single-border', label: 'Outline' },
                      { id: 'solid-badge', label: 'Solid' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStampStyle(st.id)}
                      className={`h-8 cursor-pointer rounded-md border text-[11px] font-medium transition-colors ${
                        stampStyle === st.id
                          ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                          : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                  Typeface
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'helvetica', label: 'Sans' },
                      { id: 'times', label: 'Serif' },
                      { id: 'courier', label: 'Mono' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFontFamily(f.id)}
                      className={`h-8 cursor-pointer rounded-md border text-[11px] font-medium transition-colors ${
                        fontFamily === f.id
                          ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                          : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Ink Color Swatches */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                Stamp Ink Color
              </span>
              <div className="grid grid-cols-6 gap-1.5">
                {STAMP_COLORS.map((c) => {
                  const selected =
                    stampColor.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      aria-label={c.label}
                      onClick={() => setStampColor(c.hex)}
                      className={`flex h-8 cursor-pointer items-center justify-center rounded-md border transition-all ${
                        selected
                          ? 'border-white ring-1 ring-[#6366F1]'
                          : 'border-[#3D3D3D] bg-[#222226] hover:border-[#525252]'
                      }`}
                    >
                      <span
                        className="h-4 w-4 rounded-full border border-white/25"
                        style={{ backgroundColor: c.hex }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Upload PNG / JPG Image Stamp */
          <div className="space-y-3 border-t border-[#2D2D34] pt-4">
            <input
              ref={stampImageInputRef}
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (list.length > 0) handleStampImageSelect(list);
              }}
              className="hidden"
            />

            {imagePreviewUrl && imageFile ? (
              <div className="rounded-lg border border-[#3D3D3D] bg-[#222226] p-3">
                <div className="flex items-center justify-center rounded-md border border-[#35353C] bg-[#18181B] p-3">
                  <img
                    src={imagePreviewUrl}
                    alt="Uploaded stamp preview"
                    className="max-h-24 max-w-full object-contain"
                  />
                </div>
                <p
                  data-no-translate="true"
                  className="mt-2 truncate text-[11px] font-medium text-[#E5E5E5]"
                >
                  {imageFile.name}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stampImageInputRef.current?.click()}
                    className="flex-1 cursor-pointer rounded-md border border-[#3D3D3D] bg-[#18181B] px-2.5 py-1.5 text-[11px] font-medium text-[#E5E5E5] hover:border-[#6366F1]"
                  >
                    Replace Image
                  </button>
                  <button
                    type="button"
                    onClick={clearImageStamp}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#3D3D3D] bg-[#18181B] px-2.5 py-1.5 text-[11px] text-red-300 hover:border-red-500/50"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => stampImageInputRef.current?.click()}
                className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#40404A] bg-[#222226] px-4 py-7 text-center transition-colors hover:border-[#6366F1]"
              >
                <Upload className="mb-2 h-5 w-5 text-[#A5B4FC]" aria-hidden="true" />
                <span className="text-xs font-semibold text-white">
                  Upload PNG or JPG Stamp
                </span>
                <span className="mt-1 text-[11px] text-[#8E8E98]">
                  Company seal, badge, or transparent PNG emblem
                </span>
              </button>
            )}
          </div>
        )}

        {/* Scale, Angle, Opacity & Quick Position */}
        <div className="space-y-4 border-t border-[#2D2D34] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#A3A3A3]">
              Quick Position
            </span>
            <div className="flex items-center gap-1">
              {[
                { label: 'Top Right', x: 0.72, y: 0.2 },
                { label: 'Center', x: 0.5, y: 0.5 },
                { label: 'Bottom Right', x: 0.72, y: 0.8 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setNormX(preset.x);
                    setNormY(preset.y);
                  }}
                  className="cursor-pointer rounded border border-[#3D3D3D] bg-[#222226] px-2 py-0.5 text-[10px] text-[#D4D4D4] hover:border-[#6366F1] hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="stamp-scale-slider"
                className="text-[11px] font-medium text-[#A3A3A3]"
              >
                Stamp Size
              </label>
              <span className="font-mono text-[11px] tabular-nums text-white">
                {Math.round(normWidth * 100)}%
              </span>
            </div>
            <input
              id="stamp-scale-slider"
              type="range"
              min={10}
              max={65}
              value={Math.round(normWidth * 100)}
              onChange={(e) => setNormWidth(Number(e.target.value) / 100)}
              className="w-full accent-[#6366F1]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="stamp-rotation-slider"
                className="text-[11px] font-medium text-[#A3A3A3]"
              >
                Rotation Angle
              </label>
              <span className="font-mono text-[11px] tabular-nums text-white">
                {rotation}°
              </span>
            </div>
            <input
              id="stamp-rotation-slider"
              type="range"
              min={-180}
              max={180}
              value={rotation}
              onChange={(e) => setRotation(Number(e.target.value))}
              className="w-full accent-[#6366F1]"
            />
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {ROTATION_PRESETS.map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => setRotation(deg)}
                  className={`h-7 cursor-pointer rounded border font-mono text-[10px] transition-colors ${
                    rotation === deg
                      ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                      : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="stamp-opacity-slider"
                className="text-[11px] font-medium text-[#A3A3A3]"
              >
                Opacity
              </label>
              <span className="font-mono text-[11px] tabular-nums text-white">
                {opacityPercent}%
              </span>
            </div>
            <input
              id="stamp-opacity-slider"
              type="range"
              min={20}
              max={100}
              value={opacityPercent}
              onChange={(e) => setOpacityPercent(Number(e.target.value))}
              className="w-full accent-[#6366F1]"
            />
          </div>
        </div>

        {/* Target Pages */}
        <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A3A3A3]">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pages to Stamp</span>
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setTargetScope('current')}
              className={`h-8 cursor-pointer rounded-md border px-1.5 text-[11px] font-medium transition-colors ${
                targetScope === 'current'
                  ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                  : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
              }`}
            >
              Page {currentPage + 1}
            </button>
            <button
              type="button"
              onClick={() => setTargetScope('all')}
              className={`h-8 cursor-pointer rounded-md border px-1.5 text-[11px] font-medium transition-colors ${
                targetScope === 'all'
                  ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                  : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
              }`}
            >
              All ({totalPages})
            </button>
            <button
              type="button"
              onClick={() => setTargetScope('custom')}
              className={`h-8 cursor-pointer rounded-md border px-1.5 text-[11px] font-medium transition-colors ${
                targetScope === 'custom'
                  ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                  : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
              }`}
            >
              Custom
            </button>
          </div>

          {targetScope === 'custom' && (
            <div>
              <input
                type="text"
                aria-label="Custom page range"
                value={pageRangeInput}
                onChange={(e) => setPageRangeInput(e.target.value)}
                placeholder={`e.g. 1-3, 5 (max ${totalPages})`}
                className="h-9 w-full rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 font-mono text-xs text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
              />
              {pagePlan.error ? (
                <p className="mt-1 text-[11px] text-amber-300">{pagePlan.error}</p>
              ) : (
                <p className="mt-1 text-[11px] text-[#8E8E98]">
                  Will stamp {pagePlan.targetIndices.length} of {totalPages} pages.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (list.length > 0) void handleIncomingPdf(list);
        }}
        className="hidden"
      />

      {/* 1. CLEAN INITIAL PDF PICKER (Immediately hidden once PDF is chosen) */}
      {(!isEditing || !loadedPdf) && (
        <div className="mx-auto w-full max-w-3xl space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingUpload(true);
            }}
            onDragLeave={() => setIsDraggingUpload(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingUpload(false);
              const dropped = Array.from(e.dataTransfer.files);
              if (dropped.length > 0) void handleIncomingPdf(dropped);
            }}
            onClick={() => !readingFile && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !readingFile) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            aria-label="Choose a PDF file to stamp"
            className={`group flex min-h-[340px] w-full shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors sm:min-h-[390px] sm:px-10 ${
              isDraggingUpload
                ? 'border-[#6366F1] bg-[#6366F1]/10'
                : 'border-[#3D3D3D] bg-[#262626] hover:border-[#6366F1]/80 hover:bg-[#2A2A2D]'
            }`}
          >
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#3D3D3D] bg-[#1E1E22] text-[#A5B4FC] transition-transform duration-200 group-hover:scale-105">
              {readingFile ? (
                <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
              ) : (
                <Stamp className="h-7 w-7" aria-hidden="true" />
              )}
            </div>

            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              {readingFile
                ? 'Opening Add Stamps editor…'
                : 'Drop your PDF file here to add stamps'}
            </h2>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[#A3A3A3] sm:text-sm">
              Pick APPROVED, DRAFT, PAID, or CONFIDENTIAL rubber stamps, customize
              text or upload PNG/JPG seals, and export 100% locally.
            </p>

            <button
              type="button"
              disabled={readingFile}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="mt-6 inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#6366F1] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Select PDF File</span>
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setErrorMessage(null)}
                className="cursor-pointer rounded p-1 text-red-300 hover:bg-red-500/20 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 2. DEDICATED FULL-SCREEN ADD STAMPS WORKSPACE */}
      {isEditing &&
        loadedPdf &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="application"
            aria-label={`Full-screen PDF stamp editor for ${loadedPdf.file.name}`}
            className="fixed inset-0 z-[9990] flex flex-col bg-[#121215] text-white"
          >
            {/* Top Bar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#2D2D34] bg-[#18181B] px-3 sm:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExitEditor}
                  aria-label="Back to upload screen"
                  title="Exit stamp editor"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#222226] text-[#E5E5E5] transition-colors hover:border-[#6366F1] hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <div className="min-w-0 flex-1">
                  <p
                    data-no-translate="true"
                    title={loadedPdf.file.name}
                    className="truncate text-sm font-semibold text-white"
                  >
                    {loadedPdf.file.name}
                  </p>
                  <p className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#8E8E98]">
                    <span data-no-translate="true">
                      {totalPages} {totalPages === 1 ? 'page' : 'pages'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span data-no-translate="true">
                      {formatFileSize(loadedPdf.file.size)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#525252] hover:text-white"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen((v) => !v)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#6366F1] lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
                  <span>Stamp</span>
                </button>

                <button
                  type="button"
                  disabled={exporting || readingFile || Boolean(validationIssue)}
                  onClick={() => void handleExportPdf()}
                  title={validationIssue ?? 'Apply stamp and download PDF'}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#6366F1] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45 sm:px-4"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Exporting…</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download Stamped PDF</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Feedback Strip */}
            {(errorMessage || validationIssue || exportNotice) && (
              <div className="shrink-0 border-b border-[#2D2D34] bg-[#18181B] px-4 py-2">
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-3 text-xs text-red-300"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                      <span>{errorMessage}</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Dismiss error"
                      onClick={() => setErrorMessage(null)}
                      className="cursor-pointer rounded p-1 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {!errorMessage && validationIssue && (
                  <div className="flex items-center gap-2 text-xs text-amber-300">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{validationIssue}</span>
                  </div>
                )}

                {!errorMessage && !validationIssue && exportNotice && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span>
                        Exported{' '}
                        <span data-no-translate="true" className="font-semibold text-white">
                          {exportNotice.filename}
                        </span>{' '}
                        ({exportNotice.stampedPages}/{exportNotice.totalPages}{' '}
                        {exportNotice.totalPages === 1 ? 'page' : 'pages'} ·{' '}
                        {formatFileSize(exportNotice.byteLength)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          downloadBytes(
                            exportNotice.bytes,
                            exportNotice.filename,
                            'application/pdf'
                          )
                        }
                        className="cursor-pointer rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                      >
                        Download Again
                      </button>
                      <button
                        type="button"
                        aria-label="Dismiss export notice"
                        onClick={() => setExportNotice(null)}
                        className="cursor-pointer rounded p-1 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Main Split Editor Stage */}
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {/* Left/Center Scrollable Live PDF Canvas */}
              <div className="relative flex min-w-0 flex-1 items-start justify-center overflow-auto bg-[#121215] p-4 sm:p-8">
                <div
                  className="relative inline-block shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
                  style={{
                    width: pageMeta ? `${pageMeta.viewportWidth}px` : undefined,
                    height: pageMeta ? `${pageMeta.viewportHeight}px` : undefined,
                  }}
                >
                  <canvas ref={canvasRef} className="block" />

                  {/* Live Draggable & Resizable Stamp Overlay */}
                  {!loadingPage &&
                    pageMeta &&
                    isCurrentPageTargeted &&
                    (mode === 'image' ? Boolean(imagePreviewUrl) : Boolean(stampBoxStyle)) && (
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label="Draggable stamp placement. Drag or press arrow keys to position."
                        onPointerDown={handleStampPointerDown}
                        onKeyDown={(e) => {
                          const step = e.shiftKey ? 0.04 : 0.01;
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            setNormX((x) => Math.max(0.05, +(x - step).toFixed(4)));
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            setNormX((x) => Math.min(0.95, +(x + step).toFixed(4)));
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setNormY((y) => Math.max(0.05, +(y - step).toFixed(4)));
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setNormY((y) => Math.min(0.95, +(y + step).toFixed(4)));
                          }
                        }}
                        style={{
                          position: 'absolute',
                          left: `${normX * 100}%`,
                          top: `${normY * 100}%`,
                          width:
                            mode === 'image'
                              ? `${pageMeta.viewportWidth * normWidth}px`
                              : `${stampBoxStyle!.widthPx}px`,
                          height:
                            mode === 'image'
                              ? undefined
                              : `${stampBoxStyle!.heightPx}px`,
                          transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                          transformOrigin: 'center center',
                          opacity: opacityPercent / 100,
                        }}
                        className={`group touch-none select-none ${
                          isDraggingStamp
                            ? 'cursor-grabbing ring-2 ring-[#6366F1]/70'
                            : 'cursor-grab hover:ring-1 hover:ring-[#6366F1]/70'
                        }`}
                      >
                        {mode === 'image' && imagePreviewUrl ? (
                          <img
                            src={imagePreviewUrl}
                            alt="Stamp preview"
                            draggable={false}
                            className="pointer-events-none block h-auto w-full select-none"
                          />
                        ) : (
                          stampBoxStyle && (
                            <div
                              data-no-translate="true"
                              className="flex h-full w-full items-center justify-center relative"
                              style={{
                                backgroundColor:
                                  stampStyle === 'solid-badge'
                                    ? stampColor
                                    : `${stampColor}14`,
                                borderColor: stampColor,
                                borderStyle: 'solid',
                                borderWidth:
                                  stampStyle === 'solid-badge'
                                    ? 0
                                    : `${Math.max(1.8, stampBoxStyle.fontPx * 0.12)}px`,
                                color:
                                  stampStyle === 'solid-badge'
                                    ? '#ffffff'
                                    : stampColor,
                                fontFamily: cssFontFamily(fontFamily),
                                fontWeight: 700,
                                fontSize: `${stampBoxStyle.fontPx}px`,
                                lineHeight: 1,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {stampStyle === 'double-border' && (
                                <span
                                  aria-hidden="true"
                                  style={{
                                    position: 'absolute',
                                    inset: `${Math.max(2, stampBoxStyle.fontPx * 0.17)}px`,
                                    borderColor: stampColor,
                                    borderStyle: 'solid',
                                    borderWidth: `${Math.max(0.85, stampBoxStyle.fontPx * 0.055)}px`,
                                    pointerEvents: 'none',
                                  }}
                                />
                              )}
                              <span>{stampBoxStyle.label}</span>
                            </div>
                          )
                        )}

                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded bg-[#18181B]/95 px-1.5 py-0.5 text-[10px] font-medium text-[#E5E5E5] shadow group-hover:inline-flex"
                        >
                          <Move className="h-2.5 w-2.5 text-[#A5B4FC]" />
                          <span>Drag to place</span>
                        </span>

                        <button
                          type="button"
                          aria-label="Resize stamp"
                          title="Drag to resize stamp"
                          onPointerDown={handleStampResizeDown}
                          className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#6366F1] shadow opacity-85 transition-opacity group-hover:opacity-100"
                        />
                      </div>
                    )}

                  {loadingPage && (
                    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#18181B]/75 backdrop-blur-[1px]">
                      <span className="inline-flex items-center gap-2 rounded-lg border border-[#3D3D3D] bg-[#222226] px-4 py-2 text-xs font-medium text-[#E5E5E5]">
                        <Loader2
                          className="h-4 w-4 animate-spin text-[#A5B4FC]"
                          aria-hidden="true"
                        />
                        <span>Rendering page {currentPage + 1}…</span>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right-Hand Stamp Inspector Panel (Desktop Fixed) */}
              <aside className="hidden w-80 shrink-0 border-l border-[#2D2D34] bg-[#18181B] lg:block xl:w-[340px]">
                {renderStampInspector()}
              </aside>

              {/* Mobile / Tablet Slide-Over Stamp Drawer */}
              {mobileInspectorOpen && (
                <div className="fixed inset-0 z-40 flex justify-end bg-black/55 lg:hidden">
                  <div
                    className="flex-1"
                    onClick={() => setMobileInspectorOpen(false)}
                  />
                  <aside className="h-full w-80 max-w-[88vw] border-l border-[#2D2D34] bg-[#18181B] shadow-2xl">
                    {renderStampInspector()}
                  </aside>
                </div>
              )}
            </div>

            {/* Bottom Page Navigation & Zoom Bar */}
            <footer className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-[#2D2D34] bg-[#18181B] px-3 sm:px-5">
              <div className="min-w-0 truncate font-mono text-[11px] tabular-nums text-[#A3A3A3]">
                {isCurrentPageTargeted ? (
                  <span>
                    {targetScope === 'all'
                      ? `All ${totalPages} pages`
                      : targetScope === 'current'
                        ? `Page ${currentPage + 1} only`
                        : `${pagePlan.targetIndices.length} selected`}{' '}
                    · {Math.round(normX * 100)}%, {Math.round(normY * 100)}%
                  </span>
                ) : (
                  <span className="text-amber-300">
                    Page {currentPage + 1}: Excluded from custom range
                  </span>
                )}
              </div>

              <div className="flex items-center rounded-lg border border-[#3D3D3D] bg-[#222226]">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage <= 0}
                  onClick={() => goToPage(currentPage - 1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <div className="flex items-center gap-1 border-x border-[#3D3D3D] px-2.5 font-mono text-xs tabular-nums">
                  {totalPages <= 300 ? (
                    <select
                      aria-label="Current page"
                      value={currentPage}
                      onChange={(e) => goToPage(Number(e.target.value))}
                      className="cursor-pointer bg-transparent text-white focus:outline-none"
                    >
                      {Array.from({ length: totalPages }, (_, idx) => (
                        <option
                          key={idx}
                          value={idx}
                          className="bg-[#18181B] text-white"
                        >
                          {idx + 1} / {totalPages}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={totalPages}
                        aria-label="Current page number"
                        value={currentPage + 1}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            goToPage(val - 1);
                          }
                        }}
                        className="w-12 bg-transparent text-center text-white focus:outline-none"
                      />
                      <span data-no-translate="true" className="text-[#8E8E98]">
                        / {totalPages}
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentPage >= totalPages - 1}
                  onClick={() => goToPage(currentPage + 1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center rounded-lg border border-[#3D3D3D] bg-[#222226]">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() =>
                    setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))
                  }
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Reset zoom to 115%"
                  onClick={() => setZoom(1.15)}
                  className="cursor-pointer px-2 font-mono text-xs tabular-nums text-[#E5E5E5] hover:text-white"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() =>
                    setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))
                  }
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </footer>
          </div>,
          document.body
        )}
    </>
  );
}
