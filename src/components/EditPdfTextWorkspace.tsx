import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  Eraser,
  FolderOpen,
  GripHorizontal,
  Italic,
  Loader2,
  PaintBucket,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Underline,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type DetectedFontFamily,
  type EditableTextBlock,
  type RenderedPageMeta,
  downloadBytes,
  exportEditedPdf,
  formatFileSize,
  renderPageAndExtractText,
} from '../lib/pdfEngine';
import { releaseCanvas } from '../lib/perfUtils';

interface EditPdfTextWorkspaceProps {
  file?: File;
  onReplaceFile?: () => void;
}

interface LoadedPdfDoc {
  id: string;
  file: File;
  baseName: string;
}

interface DragInteraction {
  kind: 'move' | 'resize';
  blockId: string;
  startClientX: number;
  startClientY: number;
  startPdfX: number;
  startPdfY: number;
  startPdfWidth: number;
  startPdfHeight: number;
}

interface ExportNotice {
  filename: string;
  byteLength: number;
  appliedEdits: number;
  bytes: Uint8Array;
}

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

export function EditPdfTextWorkspace({
  file: externalFile,
  onReplaceFile,
}: EditPdfTextWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stagePageRef = useRef<HTMLDivElement>(null);

  // Uploaded PDF state (when isEditing + loadedPdf are active, full-screen editor replaces upload screen)
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active page navigation & on-demand rendering state
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.25);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageMeta, setPageMeta] = useState<RenderedPageMeta | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [placeMode, setPlaceMode] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Persisted edits across pages
  const [editsById, setEditsById] = useState<Record<string, EditableTextBlock>>({});
  const [customBlocks, setCustomBlocks] = useState<EditableTextBlock[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Pointer drag / resize state
  const dragStateRef = useRef<DragInteraction | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const clearWorkspaceData = useCallback(() => {
    releaseCanvas(canvasRef.current);
    setPageMeta(null);
    setEditsById({});
    setCustomBlocks([]);
    setSelectedId(null);
    setCurrentPage(0);
    setPlaceMode(false);
    setMobileInspectorOpen(false);
    setExportNotice(null);
  }, []);

  // Lock body scroll while Full-Screen Editor is open & release portal canvas buffers on close/unmount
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

  // Immediately open full-screen editor after lightweight PDF header check (no full-file blocking parse)
  const handleIncomingFile = useCallback(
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

  useEffect(() => {
    if (externalFile) {
      void handleIncomingFile([externalFile]);
    }
  }, [externalFile, handleIncomingFile]);

  const handleExitEditor = useCallback(() => {
    clearWorkspaceData();
    setIsEditing(false);
    setLoadedPdf(null);
    setTotalPages(1);
    setErrorMessage(null);
    if (onReplaceFile) {
      onReplaceFile();
    }
  }, [clearWorkspaceData, onReplaceFile]);

  // Lazy / On-Demand rendering: renders ONLY the active page when switched or zoomed
  useEffect(() => {
    if (!isEditing || !loadedPdf || !canvasRef.current) return;
    let cancelled = false;
    setLoadingPage(true);
    setErrorMessage(null);

    renderPageAndExtractText(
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

  const currentPageBlocks: EditableTextBlock[] = useMemo(() => {
    const detected =
      pageMeta?.pageIndex === currentPage
        ? pageMeta.textBlocks.map((b) => editsById[b.id] ?? b)
        : [];
    const customOnPage = customBlocks.filter((b) => b.pageIndex === currentPage);
    return [...detected, ...customOnPage];
  }, [pageMeta, currentPage, editsById, customBlocks]);

  const selectedBlock = useMemo(
    () => currentPageBlocks.find((b) => b.id === selectedId) ?? null,
    [currentPageBlocks, selectedId]
  );

  const currentCustomBlocks = useMemo(
    () => customBlocks.filter((b) => b.pageIndex === currentPage),
    [customBlocks, currentPage]
  );

  const updateBlock = useCallback(
    (block: EditableTextBlock, patch: Partial<EditableTextBlock>) => {
      const updated: EditableTextBlock = { ...block, ...patch };
      if (block.isCustom) {
        setCustomBlocks((prev) =>
          prev.map((item) => (item.id === block.id ? updated : item))
        );
      } else {
        setEditsById((prev) => ({ ...prev, [block.id]: updated }));
      }
      setExportNotice(null);
    },
    []
  );

  const deleteOrResetBlock = useCallback(
    (block: EditableTextBlock) => {
      if (block.isCustom) {
        setCustomBlocks((prev) => prev.filter((item) => item.id !== block.id));
        if (selectedId === block.id) {
          setSelectedId(null);
        }
      } else {
        setEditsById((prev) => {
          const next = { ...prev };
          delete next[block.id];
          return next;
        });
      }
      setExportNotice(null);
    },
    [selectedId]
  );

  const eraseDetectedBlock = useCallback(
    (block: EditableTextBlock) => {
      if (block.isCustom) return;
      updateBlock(block, {
        text: '',
        hasBgMask: true,
      });
    },
    [updateBlock]
  );

  const createCustomTextOverlay = useCallback(
    (pdfX: number, pdfY: number, withMask = true) => {
      if (!loadedPdf || !pageMeta) return;
      const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const clampedX = Math.max(12, Math.min(pageMeta.pdfWidth - 180, pdfX));
      const clampedY = Math.max(24, Math.min(pageMeta.pdfHeight - 24, pdfY));

      const newBlock: EditableTextBlock = {
        id,
        pageIndex: currentPage,
        originalText: '',
        text: 'New text block',
        pdfX: Math.round(clampedX * 10) / 10,
        pdfY: Math.round(clampedY * 10) / 10,
        pdfWidth: 190,
        pdfHeight: 24,
        fontFamily: 'helvetica',
        fontSize: 13,
        isBold: false,
        isItalic: false,
        isUnderline: false,
        textAlign: 'left',
        letterSpacing: 0,
        lineHeight: 1.2,
        direction: 'ltr',
        textColor: '#18181b',
        bgColor: '#ffffff',
        hasBgMask: withMask,
        isCustom: true,
      };
      setCustomBlocks((prev) => [...prev, newBlock]);
      setSelectedId(id);
      setPlaceMode(false);
      setExportNotice(null);
    },
    [loadedPdf, pageMeta, currentPage]
  );

  const handleAddTextButton = () => {
    if (!pageMeta) return;
    const offset = (customBlocks.length % 6) * 18;
    createCustomTextOverlay(
      pageMeta.pdfWidth * 0.14 + offset,
      pageMeta.pdfHeight * 0.66 - offset,
      true
    );
  };

  // Pointer drag / resize handlers for repositioning overlays smoothly on the PDF page
  const handleStartDrag = (
    e: React.PointerEvent<HTMLElement>,
    block: EditableTextBlock,
    kind: 'move' | 'resize'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(block.id);

    dragStateRef.current = {
      kind,
      blockId: block.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPdfX: block.pdfX,
      startPdfY: block.pdfY,
      startPdfWidth: block.pdfWidth,
      startPdfHeight: block.pdfHeight,
    };
    setActiveDragId(block.id);
  };

  useEffect(() => {
    if (!activeDragId || !pageMeta) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const target = currentPageBlocks.find((b) => b.id === drag.blockId);
      if (!target) return;

      const dxPdf = (e.clientX - drag.startClientX) / pageMeta.scale;
      const dyPdf = (e.clientY - drag.startClientY) / pageMeta.scale;

      if (drag.kind === 'move') {
        const nextX = Math.max(
          0,
          Math.min(pageMeta.pdfWidth - 24, drag.startPdfX + dxPdf)
        );
        const nextY = Math.max(
          8,
          Math.min(pageMeta.pdfHeight - 8, drag.startPdfY - dyPdf)
        );
        updateBlock(target, {
          pdfX: Math.round(nextX * 10) / 10,
          pdfY: Math.round(nextY * 10) / 10,
        });
      } else {
        const nextW = Math.max(
          40,
          Math.min(pageMeta.pdfWidth - drag.startPdfX, drag.startPdfWidth + dxPdf)
        );
        const nextH = Math.max(
          target.fontSize * 1.25,
          Math.min(pageMeta.pdfHeight * 0.65, drag.startPdfHeight + dyPdf)
        );
        updateBlock(target, {
          pdfWidth: Math.round(nextW * 10) / 10,
          pdfHeight: Math.round(nextH * 10) / 10,
        });
      }
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
      setActiveDragId(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [activeDragId, pageMeta, currentPageBlocks, updateBlock]);

  const modifiedBlocksList = useMemo(
    () => [...Object.values(editsById), ...customBlocks],
    [editsById, customBlocks]
  );

  const modifiedCount = modifiedBlocksList.length;

  const handleExportPdf = async () => {
    if (!loadedPdf || exporting) return;
    setExporting(true);
    setErrorMessage(null);
    setExportNotice(null);

    try {
      const outBytes = await exportEditedPdf(loadedPdf.file, modifiedBlocksList);
      const outFilename = `${loadedPdf.baseName}-edited.pdf`;
      downloadBytes(outBytes, outFilename, 'application/pdf');
      setExportNotice({
        filename: outFilename,
        byteLength: outBytes.byteLength,
        appliedEdits: modifiedBlocksList.length,
        bytes: outBytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export the edited PDF. Please check your file and try again.'
      );
    } finally {
      setExporting(false);
    }
  };

  const goToPage = (targetPage: number) => {
    if (!loadedPdf) return;
    const clamped = Math.max(0, Math.min(totalPages - 1, targetPage));
    if (clamped === currentPage) return;
    setSelectedId(null);
    setCurrentPage(clamped);
  };

  // Shared Format Inspector content rendered in the right-hand panel (desktop) or drawer (mobile)
  const renderFormatInspector = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#2D2D34] px-4 py-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[#A5B4FC]" aria-hidden="true" />
          <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-white">
            Format
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close format inspector"
          onClick={() => setMobileInspectorOpen(false)}
          className="rounded p-1 text-[#A3A3A3] hover:bg-[#2A2A32] hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {/* Add / Place Text Block Actions */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]">
            Text Blocks
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!pageMeta || loadingPage}
              onClick={handleAddTextButton}
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Text</span>
            </button>
            <button
              type="button"
              disabled={!pageMeta || loadingPage}
              onClick={() => setPlaceMode((v) => !v)}
              aria-pressed={placeMode}
              className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                placeMode
                  ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                  : 'border-[#3D3D3D] bg-[#222226] text-[#D4D4D4] hover:border-[#525252] hover:text-white'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{placeMode ? 'Placing…' : 'Place'}</span>
            </button>
          </div>
        </div>

        {selectedBlock ? (
          <>
            {/* Selected Text Input */}
            <div className="space-y-1.5 border-t border-[#2D2D34] pt-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="inspector-text-content"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]"
                >
                  {selectedBlock.isCustom ? 'Added Text Block' : 'Selected PDF Text'}
                </label>
                <span className="font-mono text-[10px] text-[#A5B4FC]">
                  p.{currentPage + 1}
                </span>
              </div>
              <textarea
                id="inspector-text-content"
                rows={3}
                value={selectedBlock.text}
                onChange={(e) =>
                  updateBlock(selectedBlock, { text: e.target.value })
                }
                placeholder="Type text here..."
                className="w-full resize-y rounded-lg border border-[#3D3D3D] bg-[#141417] p-2.5 text-xs text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
              />
            </div>

            {/* Font Family & Font Size */}
            <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]">
                Font & Style
              </p>

              <div className="grid grid-cols-[1fr_78px] gap-2">
                <select
                  aria-label="Font family"
                  value={selectedBlock.fontFamily}
                  onChange={(e) =>
                    updateBlock(selectedBlock, {
                      fontFamily: e.target.value as DetectedFontFamily,
                    })
                  }
                  className="h-9 cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#141417] px-2.5 text-xs text-white focus:border-[#6366F1] focus:outline-none"
                >
                  <option value="helvetica">Helvetica</option>
                  <option value="times">Times Roman</option>
                  <option value="courier">Courier Mono</option>
                </select>

                <div className="flex h-9 items-center rounded-lg border border-[#3D3D3D] bg-[#141417] px-2">
                  <input
                    type="number"
                    min={6}
                    max={96}
                    step={0.5}
                    aria-label="Font size"
                    value={selectedBlock.fontSize}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val) && val >= 6 && val <= 96) {
                        updateBlock(selectedBlock, { fontSize: val });
                      }
                    }}
                    className="w-full bg-transparent font-mono text-xs tabular-nums text-white focus:outline-none"
                  />
                  <span className="text-[10px] text-[#7A7A85]">pt</span>
                </div>
              </div>

              {/* Bold, Italic, Underline + Text Color */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Bold"
                    aria-pressed={selectedBlock.isBold}
                    onClick={() =>
                      updateBlock(selectedBlock, { isBold: !selectedBlock.isBold })
                    }
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                      selectedBlock.isBold
                        ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                        : 'border-[#3D3D3D] bg-[#141417] text-[#D4D4D4] hover:text-white'
                    }`}
                  >
                    <Bold className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Italic"
                    aria-pressed={selectedBlock.isItalic}
                    onClick={() =>
                      updateBlock(selectedBlock, { isItalic: !selectedBlock.isItalic })
                    }
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                      selectedBlock.isItalic
                        ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                        : 'border-[#3D3D3D] bg-[#141417] text-[#D4D4D4] hover:text-white'
                    }`}
                  >
                    <Italic className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-label="Underline"
                    aria-pressed={Boolean(selectedBlock.isUnderline)}
                    onClick={() =>
                      updateBlock(selectedBlock, {
                        isUnderline: !selectedBlock.isUnderline,
                      })
                    }
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                      selectedBlock.isUnderline
                        ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                        : 'border-[#3D3D3D] bg-[#141417] text-[#D4D4D4] hover:text-white'
                    }`}
                  >
                    <Underline className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <label
                  className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#3D3D3D] bg-[#141417] px-2.5 text-xs text-[#D4D4D4]"
                  title="Text color"
                >
                  <input
                    type="color"
                    aria-label="Text color"
                    value={selectedBlock.textColor}
                    onChange={(e) =>
                      updateBlock(selectedBlock, { textColor: e.target.value })
                    }
                    className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  <span data-no-translate="true" className="font-mono text-[11px]">
                    {selectedBlock.textColor}
                  </span>
                </label>
              </div>
            </div>

            {/* Alignment & Text Direction */}
            <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]">
                Alignment & Direction
              </p>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { value: 'left', icon: AlignLeft, label: 'Align left' },
                      { value: 'center', icon: AlignCenter, label: 'Align center' },
                      { value: 'right', icon: AlignRight, label: 'Align right' },
                    ] as const
                  ).map(({ value, icon: Icon, label }) => {
                    const active = (selectedBlock.textAlign ?? 'left') === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-label={label}
                        aria-pressed={active}
                        onClick={() => updateBlock(selectedBlock, { textAlign: value })}
                        className={`flex h-8 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                          active
                            ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                            : 'border-[#3D3D3D] bg-[#141417] text-[#D4D4D4] hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center overflow-hidden rounded-lg border border-[#3D3D3D] bg-[#141417]">
                  {(['ltr', 'rtl'] as const).map((dir) => {
                    const active = (selectedBlock.direction ?? 'ltr') === dir;
                    return (
                      <button
                        key={dir}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateBlock(selectedBlock, { direction: dir })}
                        className={`h-8 cursor-pointer px-2.5 font-mono text-[11px] uppercase transition-colors ${
                          active
                            ? 'bg-[#6366F1] text-white'
                            : 'text-[#A3A3A3] hover:text-white'
                        }`}
                      >
                        {dir}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Spacing Controls */}
            <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]">
                Spacing
              </p>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="inspector-letter-spacing"
                    className="mb-1 block text-[11px] text-[#A3A3A3]"
                  >
                    Letter (pt)
                  </label>
                  <input
                    id="inspector-letter-spacing"
                    type="number"
                    min={-2}
                    max={14}
                    step={0.5}
                    value={selectedBlock.letterSpacing ?? 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val) && val >= -2 && val <= 14) {
                        updateBlock(selectedBlock, { letterSpacing: val });
                      }
                    }}
                    className="h-8 w-full rounded-lg border border-[#3D3D3D] bg-[#141417] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[#6366F1] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inspector-line-height"
                    className="mb-1 block text-[11px] text-[#A3A3A3]"
                  >
                    Line Height
                  </label>
                  <input
                    id="inspector-line-height"
                    type="number"
                    min={0.9}
                    max={2.4}
                    step={0.05}
                    value={selectedBlock.lineHeight ?? 1.2}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val) && val >= 0.9 && val <= 2.4) {
                        updateBlock(selectedBlock, { lineHeight: val });
                      }
                    }}
                    className="h-8 w-full rounded-lg border border-[#3D3D3D] bg-[#141417] px-2.5 font-mono text-xs tabular-nums text-white focus:border-[#6366F1] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Optional Background Cover Mask */}
            <div className="space-y-2.5 border-t border-[#2D2D34] pt-4">
              <div className="flex items-center justify-between">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-white">
                  <input
                    type="checkbox"
                    checked={selectedBlock.hasBgMask !== false}
                    onChange={(e) =>
                      updateBlock(selectedBlock, { hasBgMask: e.target.checked })
                    }
                    className="accent-[#6366F1]"
                  />
                  <PaintBucket className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
                  <span>Background Mask</span>
                </label>

                {selectedBlock.hasBgMask !== false && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateBlock(selectedBlock, { bgColor: '#ffffff' })}
                      className="cursor-pointer rounded border border-[#3D3D3D] bg-[#141417] px-1.5 py-0.5 text-[10px] text-[#D4D4D4] hover:text-white"
                    >
                      White
                    </button>
                    <input
                      type="color"
                      aria-label="Background mask color"
                      value={selectedBlock.bgColor}
                      onChange={(e) =>
                        updateBlock(selectedBlock, { bgColor: e.target.value })
                      }
                      className="h-5 w-5 cursor-pointer rounded border border-[#3D3D3D] bg-transparent p-0"
                    />
                  </div>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-[#8E8E98]">
                Covers original wording cleanly beneath your replacement text.
              </p>
            </div>

            {/* Block Removal / Mask Out / Reset Actions */}
            <div className="space-y-2 border-t border-[#2D2D34] pt-4">
              {!selectedBlock.isCustom && (
                <button
                  type="button"
                  onClick={() => eraseDetectedBlock(selectedBlock)}
                  className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-amber-400/60 hover:text-amber-200"
                >
                  <Eraser className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>Mask Out Original Text</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => deleteOrResetBlock(selectedBlock)}
                className={`flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  selectedBlock.isCustom
                    ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:border-red-500 hover:bg-red-500/20 hover:text-white'
                    : 'border-[#3D3D3D] bg-[#222226] text-[#D4D4D4] hover:border-[#525252] hover:text-white'
                }`}
              >
                {selectedBlock.isCustom ? (
                  <>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove Text Block</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset Block to Original</span>
                  </>
                )}
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-3 border-t border-[#2D2D34] pt-4 text-[#9A9A9A]">
            <p className="leading-relaxed">
              Click any outlined PDF text block to edit inline, or use{' '}
              <span className="font-medium text-white">Add Text</span> to place a new
              draggable overlay with an optional background cover box.
            </p>
            {currentCustomBlocks.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E98]">
                  Added on Page {currentPage + 1}
                </p>
                <div className="space-y-1">
                  {currentCustomBlocks.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#3D3D3D] bg-[#141417] px-2.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className="min-w-0 flex-1 cursor-pointer truncate text-left text-xs text-[#E5E5E5] hover:text-white"
                      >
                        {item.text || '(Empty text box)'}
                      </button>
                      <button
                        type="button"
                        aria-label="Remove added text box"
                        onClick={() => deleteOrResetBlock(item)}
                        className="shrink-0 cursor-pointer rounded p-1 text-[#8E8E98] hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Hidden PDF File Input shared by Upload Screen and Full-Screen "Open" button */}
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

      {/* INITIAL UPLOAD PICKER (REPLACED BY FULL-SCREEN EDITOR AS SOON AS A PDF IS SELECTED) */}
      {(!isEditing || !loadedPdf) && (
        <div className="space-y-4">
          <div
            role="button"
            tabIndex={0}
            aria-label="Select or drag and drop a PDF file to open in the full-screen text editor"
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
              <span className="font-semibold text-white">Click to select a PDF file</span>{' '}
              or drag and drop
            </p>
            <p className="mt-2.5 text-xs text-[#888888]">
              Opens immediately in full-screen PDF text editor · PDF file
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

      {/* DEDICATED FULL-SCREEN PDF TEXT EDITOR (REPLACES UPLOAD SCREEN ON SELECTION) */}
      {isEditing &&
        loadedPdf &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="application"
            aria-label={`Full-screen PDF text editor for ${loadedPdf.file.name}`}
            className="fixed inset-0 z-[9990] flex flex-col bg-[#121215] text-white"
          >
            {/* Top Full-Screen Editor Header Bar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#2D2D34] bg-[#18181B] px-3 sm:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExitEditor}
                  aria-label="Back to upload screen"
                  title="Exit editor"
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
                      {formatFileSize(loadedPdf.file.size)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {modifiedCount} {modifiedCount === 1 ? 'edit' : 'edits'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={!pageMeta || loadingPage}
                  onClick={handleAddTextButton}
                  className="hidden h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#6366F1] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 sm:inline-flex"
                >
                  <Plus className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
                  <span>Add Text</span>
                </button>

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
                  <span>Format</span>
                </button>

                <button
                  type="button"
                  disabled={exporting || readingFile}
                  onClick={() => void handleExportPdf()}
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
                      <span>Export</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Editor Error / Export Feedback Strip */}
            {(errorMessage || exportNotice) && (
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

                {exportNotice && !errorMessage && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span>
                        Exported{' '}
                        <span data-no-translate="true" className="font-semibold text-white">
                          {exportNotice.filename}
                        </span>{' '}
                        ({formatFileSize(exportNotice.byteLength)})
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

            {/* Main Split Editor Stage: Canvas Viewport + Right Format Inspector */}
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {/* Interactive Center PDF Canvas Stage */}
              <div
                className="relative flex min-w-0 flex-1 items-start justify-center overflow-auto bg-[#121215] p-4 sm:p-8"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setSelectedId(null);
                  }
                }}
              >
                <div
                  ref={stagePageRef}
                  onClick={(e) => {
                    if (placeMode && pageMeta && stagePageRef.current) {
                      const rect = stagePageRef.current.getBoundingClientRect();
                      const clickPxX = e.clientX - rect.left;
                      const clickPxY = e.clientY - rect.top;
                      const pdfX = clickPxX / pageMeta.scale;
                      const pdfY =
                        pageMeta.pdfHeight - clickPxY / pageMeta.scale - 6;
                      createCustomTextOverlay(pdfX, pdfY, true);
                      return;
                    }
                    if (e.target === e.currentTarget || e.target === canvasRef.current) {
                      setSelectedId(null);
                    }
                  }}
                  className={`relative inline-block shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10 ${
                    placeMode ? 'cursor-crosshair' : ''
                  }`}
                  style={{
                    width: pageMeta ? `${pageMeta.viewportWidth}px` : undefined,
                    height: pageMeta ? `${pageMeta.viewportHeight}px` : undefined,
                  }}
                >
                  <canvas ref={canvasRef} className="block bg-white" />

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

                  {/* Detected PDF Text & Added Editable Text Overlays */}
                  {!loadingPage &&
                    pageMeta &&
                    currentPageBlocks.map((block) => {
                      const isSelected = block.id === selectedId;
                      const isEdited =
                        block.isCustom || block.id in editsById;
                      const showMask = block.hasBgMask !== false;

                      const leftPx = block.pdfX * pageMeta.scale;
                      const topPx =
                        (pageMeta.pdfHeight - block.pdfY - block.fontSize * 0.96) *
                        pageMeta.scale;
                      const boxWidthPx = Math.max(
                        block.pdfWidth * pageMeta.scale + 10,
                        block.fontSize * pageMeta.scale * 2.5
                      );
                      const boxHeightPx = Math.max(
                        block.pdfHeight * pageMeta.scale,
                        block.fontSize * 1.32 * pageMeta.scale,
                        20
                      );

                      const align =
                        block.textAlign ?? (block.direction === 'rtl' ? 'right' : 'left');
                      const dir = block.direction ?? 'ltr';
                      const letterSpacingPx =
                        (block.letterSpacing ?? 0) * pageMeta.scale;
                      const lineHeightRatio = block.lineHeight ?? 1.2;
                      const lineCount = Math.max(1, block.text.split('\n').length);

                      return (
                        <div
                          key={block.id}
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (placeMode) return;
                            setSelectedId(block.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (
                              (e.key === 'Delete' || e.key === 'Backspace') &&
                              block.isCustom
                            ) {
                              e.preventDefault();
                              deleteOrResetBlock(block);
                              return;
                            }
                            const step = e.shiftKey ? 5 : 1;
                            if (e.key === 'ArrowLeft') {
                              e.preventDefault();
                              updateBlock(block, {
                                pdfX: Math.max(0, block.pdfX - step),
                              });
                            } else if (e.key === 'ArrowRight') {
                              e.preventDefault();
                              updateBlock(block, {
                                pdfX: Math.min(pageMeta.pdfWidth - 20, block.pdfX + step),
                              });
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              updateBlock(block, {
                                pdfY: Math.min(pageMeta.pdfHeight - 8, block.pdfY + step),
                              });
                            } else if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              updateBlock(block, {
                                pdfY: Math.max(8, block.pdfY - step),
                              });
                            }
                          }}
                          style={{
                            left: `${leftPx - 2}px`,
                            top: `${topPx - 2}px`,
                            width: block.isCustom ? `${boxWidthPx}px` : undefined,
                            minWidth: `${boxWidthPx}px`,
                            minHeight: `${boxHeightPx}px`,
                            backgroundColor:
                              (isSelected || isEdited) && showMask
                                ? block.bgColor
                                : 'transparent',
                          }}
                          className={`absolute box-border rounded-[3px] transition-shadow focus:outline-none ${
                            isSelected
                              ? 'z-20 cursor-text ring-2 ring-[#6366F1] shadow-md'
                              : isEdited
                                ? 'z-10 cursor-move ring-1 ring-emerald-500/80'
                                : showBoxes
                                  ? 'z-10 cursor-text border border-dashed border-[#6366F1]/55 hover:border-[#6366F1] hover:bg-[#6366F1]/12'
                                  : 'z-10 cursor-text hover:border hover:border-[#6366F1]'
                          }`}
                        >
                          {/* Top Floating Move / Delete Bar when Selected */}
                          {isSelected && (
                            <div className="absolute -top-6 left-0 z-30 flex items-center gap-1 rounded-t-md bg-[#6366F1] px-1.5 py-0.5 text-[10px] font-medium text-white shadow-sm">
                              <button
                                type="button"
                                aria-label="Drag to reposition text"
                                title="Drag to move text on page"
                                onPointerDown={(e) => handleStartDrag(e, block, 'move')}
                                className="inline-flex cursor-grab items-center gap-1 active:cursor-grabbing"
                              >
                                <GripHorizontal className="h-3 w-3" aria-hidden="true" />
                                <span>Move</span>
                              </button>
                              {block.isCustom && (
                                <button
                                  type="button"
                                  aria-label="Delete text block"
                                  title="Delete text block"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteOrResetBlock(block);
                                  }}
                                  className="ml-1 rounded p-0.5 text-white/90 hover:bg-red-500 hover:text-white"
                                >
                                  <X className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          )}

                          {isSelected ? (
                            block.isCustom ? (
                              <textarea
                                autoFocus
                                rows={lineCount}
                                dir={dir}
                                value={block.text}
                                onChange={(e) =>
                                  updateBlock(block, { text: e.target.value })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setSelectedId(null);
                                  }
                                }}
                                style={{
                                  fontFamily: cssFontFamily(block.fontFamily),
                                  fontSize: `${block.fontSize * pageMeta.scale}px`,
                                  fontWeight: block.isBold ? 700 : 400,
                                  fontStyle: block.isItalic ? 'italic' : 'normal',
                                  textDecoration: block.isUnderline ? 'underline' : 'none',
                                  textAlign: align,
                                  letterSpacing: `${letterSpacingPx}px`,
                                  lineHeight: lineHeightRatio,
                                  color: block.textColor,
                                }}
                                className="m-0 block h-full w-full resize-none overflow-hidden border-0 bg-transparent px-0.5 py-0 focus:outline-none"
                              />
                            ) : (
                              <input
                                type="text"
                                autoFocus
                                dir={dir}
                                value={block.text}
                                onChange={(e) =>
                                  updateBlock(block, { text: e.target.value })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape' || e.key === 'Enter') {
                                    setSelectedId(null);
                                  }
                                }}
                                style={{
                                  fontFamily: cssFontFamily(block.fontFamily),
                                  fontSize: `${block.fontSize * pageMeta.scale}px`,
                                  fontWeight: block.isBold ? 700 : 400,
                                  fontStyle: block.isItalic ? 'italic' : 'normal',
                                  textDecoration: block.isUnderline ? 'underline' : 'none',
                                  textAlign: align,
                                  letterSpacing: `${letterSpacingPx}px`,
                                  lineHeight: lineHeightRatio,
                                  color: block.textColor,
                                  width: `${Math.max(
                                    boxWidthPx,
                                    (block.text.length + 2) *
                                      block.fontSize *
                                      pageMeta.scale *
                                      0.62
                                  )}px`,
                                }}
                                className="m-0 block h-full border-0 bg-transparent px-0.5 py-0 focus:outline-none"
                              />
                            )
                          ) : isEdited ? (
                            <div
                              dir={dir}
                              onPointerDown={(e) => {
                                if (e.button === 0) {
                                  handleStartDrag(e, block, 'move');
                                }
                              }}
                              style={{
                                fontFamily: cssFontFamily(block.fontFamily),
                                fontSize: `${block.fontSize * pageMeta.scale}px`,
                                fontWeight: block.isBold ? 700 : 400,
                                fontStyle: block.isItalic ? 'italic' : 'normal',
                                textDecoration: block.isUnderline ? 'underline' : 'none',
                                textAlign: align,
                                letterSpacing: `${letterSpacingPx}px`,
                                lineHeight: lineHeightRatio,
                                color: block.textColor,
                              }}
                              className="block whitespace-pre-wrap px-0.5"
                            >
                              {block.text}
                            </div>
                          ) : null}

                          {/* Bottom-Right Resize Handle for Custom Cover Mask / Text Box */}
                          {isSelected && block.isCustom && (
                            <button
                              type="button"
                              aria-label="Resize text box"
                              title="Drag corner to resize box"
                              onPointerDown={(e) => handleStartDrag(e, block, 'resize')}
                              className="absolute -bottom-1.5 -right-1.5 z-30 h-3.5 w-3.5 cursor-nwse-resize rounded-xs border border-white bg-[#6366F1]"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Right-Hand Format Inspector (Fixed Panel on Desktop) */}
              <aside className="hidden w-72 shrink-0 border-l border-[#2D2D34] bg-[#18181B] lg:block xl:w-80">
                {renderFormatInspector()}
              </aside>

              {/* Mobile / Tablet Slide-Over Format Inspector Drawer */}
              {mobileInspectorOpen && (
                <div className="fixed inset-0 z-40 flex justify-end bg-black/55 lg:hidden">
                  <div
                    className="flex-1"
                    onClick={() => setMobileInspectorOpen(false)}
                  />
                  <aside className="h-full w-80 max-w-[88vw] border-l border-[#2D2D34] bg-[#18181B] shadow-2xl">
                    {renderFormatInspector()}
                  </aside>
                </div>
              )}
            </div>

            {/* Bottom Page Navigation & Zoom Bar */}
            <footer className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-[#2D2D34] bg-[#18181B] px-3 sm:px-5">
              {/* Left: Outlines Toggle */}
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#D4D4D4]">
                <input
                  type="checkbox"
                  checked={showBoxes}
                  onChange={(e) => setShowBoxes(e.target.checked)}
                  className="accent-[#6366F1]"
                />
                <span className="hidden sm:inline">Text Outlines</span>
                <span className="sm:hidden">Outlines</span>
              </label>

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
                  title="Reset zoom to 125%"
                  onClick={() => setZoom(1.25)}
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
