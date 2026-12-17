import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Droplet,
  FolderOpen,
  Grid3X3,
  Image as ImageIcon,
  Layers,
  Loader2,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type DetectedFontFamily,
  type WatermarkCanvasMeta,
  type WatermarkLayer,
  type WatermarkPosition,
  applyWatermarkFullPdf,
  downloadBytes,
  formatFileSize,
  renderWatermarkPreviewPage,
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

const NINE_POINT_POSITIONS: { value: WatermarkPosition; label: string }[] = [
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-center', label: 'Top Center' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'middle-left', label: 'Middle Left' },
  { value: 'center', label: 'Center' },
  { value: 'middle-right', label: 'Middle Right' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-center', label: 'Bottom Center' },
  { value: 'bottom-right', label: 'Bottom Right' },
];

const TEXT_PRESETS = ['CONFIDENTIAL', 'DRAFT', 'COPY', 'DO NOT DISTRIBUTE'];
const ROTATION_PRESETS = [-45, 0, 45, 90];
const COLOR_PRESETS: { hex: string; label: string }[] = [
  { hex: '#dc2626', label: 'Crimson' },
  { hex: '#18181b', label: 'Charcoal' },
  { hex: '#4f46e5', label: 'Indigo' },
  { hex: '#64748b', label: 'Slate' },
  { hex: '#059669', label: 'Emerald' },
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

function getPreviewAnchors(position: WatermarkPosition): { nx: number; ny: number }[] {
  if (position === 'tiled') {
    const xs = [0.2, 0.5, 0.8];
    const ys = [0.2, 0.5, 0.8];
    const pts: { nx: number; ny: number }[] = [];
    for (const ny of ys) {
      for (const nx of xs) {
        pts.push({ nx, ny });
      }
    }
    return pts;
  }

  const nx = position.endsWith('left')
    ? 0.2
    : position.endsWith('right')
      ? 0.8
      : 0.5;
  const ny = position.startsWith('top')
    ? 0.82
    : position.startsWith('bottom')
      ? 0.18
      : 0.5;
  return [{ nx, ny }];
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

export function AddWatermarkWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Full-screen editor transition state (mounts immediately upon PDF selection)
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active page preview state (lazy / on-demand active page only)
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageMeta, setPageMeta] = useState<WatermarkCanvasMeta | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Watermark configuration state
  const [mode, setMode] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [fontFamily, setFontFamily] = useState<DetectedFontFamily>('helvetica');
  const [isBold, setIsBold] = useState(true);
  const [fontSize, setFontSize] = useState(56);
  const [textColor, setTextColor] = useState('#dc2626');

  // Optional Image Watermark state (tracked Blob URL revoked on change/exit)
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const [imageScale, setImageScale] = useState(0.36);

  // Placement & style settings
  const [opacityPercent, setOpacityPercent] = useState(30);
  const [rotation, setRotation] = useState(-45);
  const [position, setPosition] = useState<WatermarkPosition>('center');
  const [layer, setLayer] = useState<WatermarkLayer>('over');
  const [rangeMode, setRangeMode] = useState<'all' | 'custom'>('all');
  const [pageRangeInput, setPageRangeInput] = useState('1');

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const clearImageWatermark = useCallback(() => {
    revokeObjectUrlSafe(imageUrlRef.current);
    imageUrlRef.current = null;
    setImagePreviewUrl(null);
    setImageFile(null);
  }, []);

  const clearWorkspaceData = useCallback(() => {
    releaseCanvas(canvasRef.current);
    setPageMeta(null);
    setCurrentPage(0);
    setMobileInspectorOpen(false);
    setExportNotice(null);
  }, []);

  // Lock body scroll & ensure canvas/image buffers release on close or unmount
  useEffect(() => {
    if (!isEditing || !loadedPdf) return;
    const prevOverflow = document.body.style.overflow;
    const canvas = canvasRef.current;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      releaseCanvas(canvas);
    };
  }, [isEditing, loadedPdf]);

  useEffect(() => {
    return () => {
      revokeObjectUrlSafe(imageUrlRef.current);
      imageUrlRef.current = null;
    };
  }, []);

  // Immediately replace upload picker with full-screen editor upon valid PDF selection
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
        setRangeMode('all');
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
    clearImageWatermark();
    setIsEditing(false);
    setLoadedPdf(null);
    setTotalPages(1);
    setErrorMessage(null);
  }, [clearWorkspaceData, clearImageWatermark]);

  // Lazy / On-Demand rendering: renders ONLY the active page when opened, paged, or zoomed
  useEffect(() => {
    if (!isEditing || !loadedPdf || !canvasRef.current) return;
    let cancelled = false;
    setLoadingPage(true);
    setErrorMessage(null);

    renderWatermarkPreviewPage(
      loadedPdf.file,
      currentPage,
      canvasRef.current,
      zoom,
      { shouldCancel: () => cancelled }
    )
      .then((meta) => {
        if (cancelled) return;
        setTotalPages(meta.totalPages);
        setPageMeta(meta);
        setPageRangeInput((prev) =>
          prev === '1' && meta.totalPages > 1 ? `1-${meta.totalPages}` : prev
        );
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
    };
  }, [isEditing, loadedPdf, currentPage, zoom]);

  const handleWatermarkImageSelect = useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;

      const isSupportedRaster =
        file.type === 'image/png' ||
        file.type === 'image/jpeg' ||
        /\.(png|jpe?g)$/i.test(file.name);

      if (!isSupportedRaster || file.size <= 0) {
        setErrorMessage(
          `"${file.name}" is not supported. Upload a valid PNG or JPG image for image watermarks.`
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
    },
    []
  );

  // Page range target indices validation
  const pagePlan = useMemo(() => {
    if (rangeMode === 'all') {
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
  }, [rangeMode, pageRangeInput, totalPages]);

  const isCurrentPageTargeted = useMemo(() => {
    if (rangeMode === 'all') return true;
    if (pagePlan.error) return false;
    return pagePlan.targetIndices.includes(currentPage);
  }, [rangeMode, pagePlan, currentPage]);

  const validationIssue = useMemo(() => {
    if (pagePlan.error) return pagePlan.error;
    if (mode === 'text' && !text.trim()) {
      return 'Enter watermark text before exporting.';
    }
    if (mode === 'image' && !imageFile) {
      return 'Select a PNG or JPG watermark image before exporting.';
    }
    return null;
  }, [pagePlan.error, mode, text, imageFile]);

  const goToPage = (targetPage: number) => {
    if (!loadedPdf) return;
    const clamped = Math.max(0, Math.min(totalPages - 1, targetPage));
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
  };

  const handleResetWatermark = () => {
    setMode('text');
    setText('CONFIDENTIAL');
    setFontFamily('helvetica');
    setIsBold(true);
    setFontSize(56);
    setTextColor('#dc2626');
    clearImageWatermark();
    setImageScale(0.36);
    setOpacityPercent(30);
    setRotation(-45);
    setPosition('center');
    setLayer('over');
    setRangeMode('all');
    setPageRangeInput(totalPages > 1 ? `1-${totalPages}` : '1');
    setErrorMessage(null);
  };

  const handleExportPdf = async () => {
    if (!loadedPdf || exporting || validationIssue) return;
    setExporting(true);
    setErrorMessage(null);
    setExportNotice(null);

    try {
      const result = await applyWatermarkFullPdf(loadedPdf.file, {
        mode,
        text: text.trim() || 'CONFIDENTIAL',
        fontFamily,
        isBold,
        fontSize,
        textColor,
        imageFile,
        imageScale,
        opacity: opacityPercent / 100,
        rotation,
        position,
        layer,
        targetPageIndices:
          rangeMode === 'custom' ? pagePlan.targetIndices : undefined,
      });

      const outFilename = `${loadedPdf.baseName}-watermarked.pdf`;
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
          : 'Failed to export watermarked PDF. Please verify your file and try again.'
      );
    } finally {
      setExporting(false);
    }
  };

  const previewAnchors = useMemo(
    () => getPreviewAnchors(position),
    [position]
  );

  // Shared Right-Hand Watermark Inspector Panel (desktop fixed sidebar + mobile drawer)
  const renderWatermarkInspector = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#2D2D34] px-4 py-3">
        <div className="flex items-center gap-2">
          <Droplet className="h-4 w-4 text-[#A5B4FC]" aria-hidden="true" />
          <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-white">
            Watermark Settings
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleResetWatermark}
            title="Reset settings"
            className="cursor-pointer rounded px-2 py-1 text-[11px] text-[#A3A3A3] transition-colors hover:bg-white/10 hover:text-white"
          >
            Reset
          </button>
          <button
            type="button"
            aria-label="Close watermark inspector"
            onClick={() => setMobileInspectorOpen(false)}
            className="cursor-pointer rounded p-1 text-[#A3A3A3] hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {/* Mode Switch: Text vs Image */}
        <div>
          <span className="mb-2 block text-[11px] font-medium text-[#A3A3A3]">
            Watermark Type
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
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Text</span>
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
              <span>Image</span>
            </button>
          </div>
        </div>

        {/* Text Mode Controls */}
        {mode === 'text' ? (
          <div className="space-y-3.5 border-t border-[#2D2D34] pt-4">
            <div>
              <label
                htmlFor="wm-text-input"
                className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]"
              >
                Watermark Text
              </label>
              <input
                id="wm-text-input"
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="CONFIDENTIAL"
                className="h-9 w-full rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setText(preset)}
                    className={`cursor-pointer rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                      text === preset
                        ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                        : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:border-[#525252] hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="wm-font-select"
                className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]"
              >
                Font &amp; Weight
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="wm-font-select"
                  value={fontFamily}
                  onChange={(e) =>
                    setFontFamily(e.target.value as DetectedFontFamily)
                  }
                  className="h-9 flex-1 cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#222226] px-2.5 text-xs text-white focus:border-[#6366F1] focus:outline-none"
                >
                  <option value="helvetica">Helvetica</option>
                  <option value="times">Times Roman</option>
                  <option value="courier">Courier</option>
                </select>
                <button
                  type="button"
                  aria-label="Toggle bold text"
                  aria-pressed={isBold}
                  onClick={() => setIsBold((b) => !b)}
                  className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                    isBold
                      ? 'border-[#6366F1] bg-[#6366F1]/22 text-white'
                      : 'border-[#3D3D3D] bg-[#222226] text-[#A3A3A3] hover:text-white'
                  }`}
                >
                  <Bold className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <label htmlFor="wm-fontsize-range" className="font-medium text-[#A3A3A3]">
                  Font Size
                </label>
                <span data-no-translate="true" className="font-mono tabular-nums text-white">
                  {fontSize} pt
                </span>
              </div>
              <input
                id="wm-fontsize-range"
                type="range"
                min={12}
                max={140}
                step={2}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="h-2 w-full cursor-pointer accent-[#6366F1]"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                Color
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Watermark text color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                  className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#222226] p-1"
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
                        aria-label={`Set color ${c.label}`}
                        onClick={() => setTextColor(c.hex)}
                        style={{ backgroundColor: c.hex }}
                        className={`h-6 w-6 cursor-pointer rounded border transition-transform ${
                          selected
                            ? 'scale-110 border-[#6366F1] ring-2 ring-[#6366F1]/50'
                            : 'border-[#4D4D4D] hover:border-white/75'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Image Mode Controls */
          <div className="space-y-3.5 border-t border-[#2D2D34] pt-4">
            <input
              ref={imageInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleWatermarkImageSelect(Array.from(e.target.files));
                  e.target.value = '';
                }
              }}
              className="hidden"
            />

            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                Logo / Stamp Image (PNG or JPG)
              </span>

              {imageFile && imagePreviewUrl ? (
                <div className="flex items-center gap-3 rounded-lg border border-[#3D3D3D] bg-[#222226] p-2.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded border border-[#3D3D3D] bg-[#141417]">
                    <img
                      src={imagePreviewUrl}
                      alt={imageFile.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      data-no-translate="true"
                      className="truncate text-xs font-medium text-white"
                    >
                      {imageFile.name}
                    </p>
                    <p
                      data-no-translate="true"
                      className="mt-0.5 font-mono text-[10px] tabular-nums text-[#8E8E98]"
                    >
                      {formatFileSize(imageFile.size)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="cursor-pointer rounded border border-[#3D3D3D] bg-[#18181B] px-2 py-1 text-[10px] text-[#E5E5E5] hover:border-[#6366F1]"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      aria-label="Remove watermark image"
                      onClick={clearImageWatermark}
                      className="cursor-pointer rounded border border-[#3D3D3D] bg-[#18181B] px-2 py-1 text-[10px] text-red-300 hover:border-red-500/50"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#4D4D4D] bg-[#222226] px-4 py-5 text-center transition-colors hover:border-[#6366F1] hover:bg-[#26262C]"
                >
                  <ImageIcon className="h-5 w-5 text-[#A5B4FC]" aria-hidden="true" />
                  <span className="text-xs font-medium text-white">
                    Upload PNG or JPG
                  </span>
                  <span className="text-[10px] text-[#8E8E98]">
                    Transparent PNG logos recommended
                  </span>
                </button>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <label htmlFor="wm-img-scale" className="font-medium text-[#A3A3A3]">
                  Image Scale
                </label>
                <span data-no-translate="true" className="font-mono tabular-nums text-white">
                  {Math.round(imageScale * 100)}%
                </span>
              </div>
              <input
                id="wm-img-scale"
                type="range"
                min={10}
                max={95}
                step={2}
                value={Math.round(imageScale * 100)}
                onChange={(e) => setImageScale(Number(e.target.value) / 100)}
                className="h-2 w-full cursor-pointer accent-[#6366F1]"
              />
            </div>
          </div>
        )}

        {/* Opacity & Rotation */}
        <div className="space-y-4 border-t border-[#2D2D34] pt-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <label htmlFor="wm-opacity-range" className="font-medium text-[#A3A3A3]">
                Opacity
              </label>
              <span data-no-translate="true" className="font-mono tabular-nums text-white">
                {opacityPercent}%
              </span>
            </div>
            <input
              id="wm-opacity-range"
              type="range"
              min={10}
              max={100}
              step={5}
              value={opacityPercent}
              onChange={(e) => setOpacityPercent(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[#6366F1]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <label htmlFor="wm-rotation-range" className="font-medium text-[#A3A3A3]">
                Rotation
              </label>
              <span data-no-translate="true" className="font-mono tabular-nums text-white">
                {rotation}°
              </span>
            </div>
            <input
              id="wm-rotation-range"
              type="range"
              min={-180}
              max={180}
              step={5}
              value={rotation}
              onChange={(e) => setRotation(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[#6366F1]"
            />
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {ROTATION_PRESETS.map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => setRotation(deg)}
                  className={`h-8 cursor-pointer rounded border font-mono text-[11px] tabular-nums transition-colors ${
                    rotation === deg
                      ? 'border-[#6366F1] bg-[#6366F1]/22 text-white'
                      : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:border-[#525252] hover:text-white'
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Position: 9-Point Grid + Center Diagonal + Tiled */}
        <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#A3A3A3]">
              Position
            </span>
            <button
              type="button"
              onClick={() => {
                setPosition('center');
                setRotation(-45);
              }}
              className="cursor-pointer text-[11px] font-medium text-[#A5B4FC] hover:text-white"
            >
              Center Diagonal
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#141417] p-2">
            {NINE_POINT_POSITIONS.map((pt) => {
              const active = position === pt.value;
              return (
                <button
                  key={pt.value}
                  type="button"
                  title={pt.label}
                  aria-label={`Position ${pt.label}`}
                  onClick={() => setPosition(pt.value)}
                  className={`flex h-9 cursor-pointer items-center justify-center rounded border transition-colors ${
                    active
                      ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                      : 'border-[#2D2D34] bg-[#222226] text-[#8E8E98] hover:border-[#525252] hover:text-white'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      active ? 'bg-[#A5B4FC]' : 'bg-[#525252]'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setPosition('tiled')}
            className={`flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors ${
              position === 'tiled'
                ? 'border-[#6366F1] bg-[#6366F1]/22 text-white'
                : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:border-[#525252] hover:text-white'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tiled Across Page (3×3)</span>
          </button>
        </div>

        {/* Layer: Over vs Behind Page Content */}
        <div className="border-t border-[#2D2D34] pt-4">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#A3A3A3]">
            <Layers className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
            <span>Layer</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222226] p-1">
            <button
              type="button"
              onClick={() => setLayer('over')}
              className={`h-9 cursor-pointer rounded-md text-xs font-medium transition-colors ${
                layer === 'over'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              Over Content
            </button>
            <button
              type="button"
              onClick={() => setLayer('behind')}
              className={`h-9 cursor-pointer rounded-md text-xs font-medium transition-colors ${
                layer === 'behind'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              Behind Content
            </button>
          </div>
        </div>

        {/* Page Range Selector */}
        <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
          <span className="block text-[11px] font-medium text-[#A3A3A3]">
            Pages to Watermark
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222226] p-1">
            <button
              type="button"
              onClick={() => setRangeMode('all')}
              className={`h-9 cursor-pointer rounded-md text-xs font-medium transition-colors ${
                rangeMode === 'all'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              All Pages
            </button>
            <button
              type="button"
              onClick={() => setRangeMode('custom')}
              className={`h-9 cursor-pointer rounded-md text-xs font-medium transition-colors ${
                rangeMode === 'custom'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#B3B3B3] hover:text-white'
              }`}
            >
              Custom Range
            </button>
          </div>

          {rangeMode === 'custom' && (
            <div>
              <input
                type="text"
                aria-label="Custom page range"
                value={pageRangeInput}
                onChange={(e) => setPageRangeInput(e.target.value)}
                placeholder={totalPages > 1 ? `1-${totalPages}` : '1'}
                className="h-9 w-full rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 font-mono text-xs tabular-nums text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
              />
              {pagePlan.error ? (
                <p className="mt-1.5 text-[11px] text-amber-300">
                  {pagePlan.error}
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-[#8E8E98]">
                  Stamping {pagePlan.targetIndices.length} of {totalPages} pages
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
      {/* Hidden PDF File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleIncomingPdf(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* 1. INITIAL CLEAN UPLOAD PICKER (IMMEDIATELY REPLACED BY FULL-SCREEN EDITOR ON FILE SELECT) */}
      {(!isEditing || !loadedPdf) && (
        <div className="space-y-4">
          <div
            role="button"
            tabIndex={0}
            aria-label="Select or drag and drop a PDF file to open in the full-screen watermark editor"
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
                void handleIncomingPdf(Array.from(e.dataTransfer.files));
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
              <span className="font-semibold text-white">Click to select a PDF file</span>{' '}
              or drag and drop
            </p>
            <p className="mt-2.5 text-xs text-[#888888]">
              Opens immediately in full-screen watermark editor · PDF file
            </p>
          </div>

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
        </div>
      )}

      {/* 2. DEDICATED FULL-SCREEN WATERMARK EDITOR WORKSPACE */}
      {isEditing &&
        loadedPdf &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="application"
            aria-label={`Full-screen PDF watermark editor for ${loadedPdf.file.name}`}
            className="fixed inset-0 z-[9990] flex flex-col bg-[#121215] text-white"
          >
            {/* Top Editor Header Bar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#2D2D34] bg-[#18181B] px-3 sm:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExitEditor}
                  aria-label="Back to upload screen"
                  title="Exit watermark editor"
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
                  <span>Watermark</span>
                </button>

                <button
                  type="button"
                  disabled={exporting || readingFile || Boolean(validationIssue)}
                  onClick={() => void handleExportPdf()}
                  title={validationIssue ?? 'Apply watermark and download PDF'}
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
                      <span>Export PDF</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Top Error / Export Feedback Strip */}
            {(errorMessage || exportNotice || validationIssue) && (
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
                        ({exportNotice.stampedPages}/{exportNotice.totalPages} pages ·{' '}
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

            {/* Main Split Editor Stage: Center Live Canvas + Right Watermark Inspector */}
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {/* Center Scrollable PDF Preview Stage */}
              <div className="relative flex min-w-0 flex-1 items-start justify-center overflow-auto bg-[#121215] p-4 sm:p-8">
                <div
                  className="relative inline-block shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
                  style={{
                    width: pageMeta ? `${pageMeta.viewportWidth}px` : undefined,
                    height: pageMeta ? `${pageMeta.viewportHeight}px` : undefined,
                  }}
                >
                  <canvas ref={canvasRef} className="block bg-white" />

                  {/* Real-time proportional Watermark Overlay */}
                  {!loadingPage && pageMeta && isCurrentPageTargeted && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${
                        layer === 'behind' ? 'mix-blend-multiply' : ''
                      }`}
                    >
                      {previewAnchors.map((anchor, idx) => {
                        const leftPct = anchor.nx * 100;
                        const topPct = (1 - anchor.ny) * 100;
                        const baseOp = opacityPercent / 100;
                        const previewOp =
                          layer === 'behind'
                            ? Math.max(0.08, +(baseOp * 0.65).toFixed(3))
                            : baseOp;

                        if (mode === 'image') {
                          if (!imagePreviewUrl) return null;
                          const factor = position === 'tiled' ? 0.55 : 1;
                          const imgWidthPx =
                            pageMeta.viewportWidth * imageScale * factor;
                          return (
                            <div
                              key={idx}
                              style={{
                                position: 'absolute',
                                left: `${leftPct}%`,
                                top: `${topPct}%`,
                                width: `${imgWidthPx}px`,
                                opacity: previewOp,
                                transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                                transformOrigin: 'center center',
                              }}
                            >
                              <img
                                src={imagePreviewUrl}
                                alt=""
                                draggable={false}
                                className="block h-auto w-full select-none"
                              />
                            </div>
                          );
                        }

                        const effectiveFontPx =
                          (position === 'tiled'
                            ? Math.max(10, fontSize * 0.58)
                            : fontSize) * pageMeta.scale;

                        return (
                          <div
                            key={idx}
                            data-no-translate="true"
                            style={{
                              position: 'absolute',
                              left: `${leftPct}%`,
                              top: `${topPct}%`,
                              color: textColor,
                              opacity: previewOp,
                              fontSize: `${effectiveFontPx}px`,
                              lineHeight: 1,
                              fontFamily: cssFontFamily(fontFamily),
                              fontWeight: isBold ? 700 : 400,
                              whiteSpace: 'nowrap',
                              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                              transformOrigin: 'center center',
                            }}
                          >
                            {text.trim() || 'CONFIDENTIAL'}
                          </div>
                        );
                      })}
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

              {/* Right-Hand Watermark Inspector Panel (Desktop Fixed) */}
              <aside className="hidden w-80 shrink-0 border-l border-[#2D2D34] bg-[#18181B] lg:block xl:w-[340px]">
                {renderWatermarkInspector()}
              </aside>

              {/* Mobile / Tablet Slide-Over Inspector Drawer */}
              {mobileInspectorOpen && (
                <div className="fixed inset-0 z-40 flex justify-end bg-black/55 lg:hidden">
                  <div
                    className="flex-1"
                    onClick={() => setMobileInspectorOpen(false)}
                  />
                  <aside className="h-full w-80 max-w-[88vw] border-l border-[#2D2D34] bg-[#18181B] shadow-2xl">
                    {renderWatermarkInspector()}
                  </aside>
                </div>
              )}
            </div>

            {/* Bottom Page Navigation & Zoom Bar */}
            <footer className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-[#2D2D34] bg-[#18181B] px-3 sm:px-5">
              {/* Left: Target / Layer Status */}
              <div className="min-w-0 truncate text-xs text-[#A3A3A3]">
                {isCurrentPageTargeted ? (
                  <span>
                    Page {currentPage + 1}:{' '}
                    <span className="text-[#E5E5E5]">
                      {layer === 'behind' ? 'Behind content' : 'Over content'}
                    </span>
                  </span>
                ) : (
                  <span className="text-amber-300">
                    Page {currentPage + 1}: Excluded from range
                  </span>
                )}
              </div>

              {/* Center: < current / total > */}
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

              {/* Right: Zoom Controls */}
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
