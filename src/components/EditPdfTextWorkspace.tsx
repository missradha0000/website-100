import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Download,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Plus,
  Bold,
  Italic,
  Trash2,
  FileText,
  Check,
} from 'lucide-react';
import {
  type EditableTextBlock,
  type DetectedFontFamily,
  type RenderedPageMeta,
  renderPageAndExtractText,
  exportEditedPdf,
  getPdfPageCount,
  downloadBytes,
  formatFileSize,
} from '../lib/pdfEngine';

interface EditPdfTextWorkspaceProps {
  file: File;
  onReplaceFile: () => void;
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
  file,
  onReplaceFile,
}: EditPdfTextWorkspaceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.25);
  const [loadingPage, setLoadingPage] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pageMeta, setPageMeta] = useState<RenderedPageMeta | null>(null);
  // Persisted edits keyed by block id across pages
  const [editsById, setEditsById] = useState<Record<string, EditableTextBlock>>({});
  // Custom added blocks keyed by id
  const [customBlocks, setCustomBlocks] = useState<EditableTextBlock[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportedOnce, setExportedOnce] = useState(false);

  // Load initial PDF bytes & page count
  useEffect(() => {
    let active = true;
    setLoadingPage(true);
    setError(null);
    setEditsById({});
    setCustomBlocks([]);
    setSelectedId(null);
    setCurrentPage(0);

    (async () => {
      try {
        const [buf, count] = await Promise.all([
          file.arrayBuffer(),
          getPdfPageCount(file),
        ]);
        if (!active) return;
        setPdfBytes(new Uint8Array(buf));
        setTotalPages(count);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? `Unable to open PDF: ${err.message}`
            : 'Unable to open this PDF file.'
        );
        setLoadingPage(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [file]);

  // Render active page and extract text blocks
  useEffect(() => {
    if (!pdfBytes || !canvasRef.current) return;
    let cancelled = false;
    setLoadingPage(true);
    setError(null);

    (async () => {
      try {
        const meta = await renderPageAndExtractText(
          pdfBytes,
          currentPage,
          canvasRef.current!,
          zoom
        );
        if (cancelled) return;
        setPageMeta(meta);
        setLoadingPage(false);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? `Failed to render page: ${err.message}`
            : 'Failed to render this PDF page.'
        );
        setLoadingPage(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, currentPage, zoom]);

  const currentPageBlocks: EditableTextBlock[] = [
    ...(pageMeta?.textBlocks.map((b) => editsById[b.id] ?? b) ?? []),
    ...customBlocks.filter((b) => b.pageIndex === currentPage),
  ];

  const selectedBlock =
    currentPageBlocks.find((b) => b.id === selectedId) ?? null;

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
      setExportedOnce(false);
    },
    []
  );

  const resetSelectedBlock = () => {
    if (!selectedBlock) return;
    if (selectedBlock.isCustom) {
      setCustomBlocks((prev) => prev.filter((b) => b.id !== selectedBlock.id));
      setSelectedId(null);
    } else {
      setEditsById((prev) => {
        const next = { ...prev };
        delete next[selectedBlock.id];
        return next;
      });
    }
  };

  const handleAddCustomTextBox = () => {
    if (!pageMeta) return;
    const id = `custom-${Date.now()}`;
    const newBlock: EditableTextBlock = {
      id,
      pageIndex: currentPage,
      originalText: '',
      text: 'New text block',
      pdfX: Math.round(pageMeta.pdfWidth * 0.14),
      pdfY: Math.round(pageMeta.pdfHeight * 0.55),
      pdfWidth: 180,
      pdfHeight: 20,
      fontFamily: 'helvetica',
      fontSize: 13,
      isBold: false,
      isItalic: false,
      textColor: '#18181b',
      bgColor: '#ffffff',
      isCustom: true,
    };
    setCustomBlocks((prev) => [...prev, newBlock]);
    setSelectedId(id);
    setExportedOnce(false);
  };

  const modifiedCount =
    Object.values(editsById).filter(
      (b) =>
        b.text !== b.originalText ||
        b.isBold !==
          (pageMeta?.textBlocks.find((o) => o.id === b.id)?.isBold ?? b.isBold) ||
        b.isItalic !==
          (pageMeta?.textBlocks.find((o) => o.id === b.id)?.isItalic ?? b.isItalic) ||
        b.fontSize !==
          (pageMeta?.textBlocks.find((o) => o.id === b.id)?.fontSize ?? b.fontSize) ||
        b.fontFamily !==
          (pageMeta?.textBlocks.find((o) => o.id === b.id)?.fontFamily ??
            b.fontFamily) ||
        b.textColor !==
          (pageMeta?.textBlocks.find((o) => o.id === b.id)?.textColor ??
            b.textColor)
    ).length + customBlocks.length;

  const handleExport = async () => {
    if (!pdfBytes) return;
    setExporting(true);
    setError(null);
    try {
      const allEdits: EditableTextBlock[] = [
        ...Object.values(editsById),
        ...customBlocks,
      ];
      const outBytes = await exportEditedPdf(pdfBytes, allEdits);
      const base = file.name.replace(/\.pdf$/i, '');
      downloadBytes(outBytes, `${base}-edited.pdf`);
      setExportedOnce(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Export failed: ${err.message}`
          : 'Failed to export edited PDF.'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top File & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3D3D3D] bg-[#222222] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#6366F1]/20 text-[#A5B4FC]">
            <FileText className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">{file.name}</p>
            <p className="font-mono text-xs tabular-nums text-[#A3A3A3]">
              {formatFileSize(file.size)} · {totalPages}{' '}
              {totalPages === 1 ? 'page' : 'pages'} ·{' '}
              {modifiedCount > 0
                ? `${modifiedCount} ${modifiedCount === 1 ? 'edit' : 'edits'} ready`
                : 'Click any outlined text to edit'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddCustomTextBox}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 py-2 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#5A5A5A] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5 text-[#A5B4FC]" />
            <span>Add Text Box</span>
          </button>

          <button
            type="button"
            onClick={onReplaceFile}
            className="cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 py-2 text-xs font-medium text-[#D4D4D4] transition-colors hover:text-white"
          >
            Change File
          </button>

          <button
            type="button"
            disabled={exporting || loadingPage}
            onClick={handleExport}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:opacity-50"
          >
            {exportedOnce ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{exporting ? 'Exporting…' : 'Export Edited PDF'}</span>
          </button>
        </div>
      </div>

      {/* Contextual Style & Navigation Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3D3D3D] bg-[#222222] px-4 py-2.5">
        {/* Left: Auto-detected style controls for selected block */}
        <div className="flex flex-wrap items-center gap-2">
          {selectedBlock ? (
            <>
              <span className="text-xs text-[#A3A3A3]">Detected style:</span>
              <select
                aria-label="Font family"
                value={selectedBlock.fontFamily}
                onChange={(e) =>
                  updateBlock(selectedBlock, {
                    fontFamily: e.target.value as DetectedFontFamily,
                  })
                }
                className="h-8 rounded-md border border-[#3D3D3D] bg-[#2A2A2A] px-2 text-xs text-white focus:border-[#6366F1] focus:outline-none"
              >
                <option value="helvetica">Helvetica (Sans)</option>
                <option value="times">Times (Serif)</option>
                <option value="courier">Courier (Mono)</option>
              </select>

              <div className="flex items-center rounded-md border border-[#3D3D3D] bg-[#2A2A2A]">
                <input
                  type="number"
                  min={6}
                  max={72}
                  step={0.5}
                  aria-label="Font size in points"
                  value={selectedBlock.fontSize}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!Number.isNaN(val) && val >= 6 && val <= 72) {
                      updateBlock(selectedBlock, { fontSize: val });
                    }
                  }}
                  className="h-8 w-14 bg-transparent px-2 font-mono text-xs tabular-nums text-white focus:outline-none"
                />
                <span className="pr-2 text-[11px] text-[#A3A3A3]">pt</span>
              </div>

              <button
                type="button"
                aria-label="Toggle bold"
                onClick={() =>
                  updateBlock(selectedBlock, { isBold: !selectedBlock.isBold })
                }
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                  selectedBlock.isBold
                    ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                    : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white'
                }`}
              >
                <Bold className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                aria-label="Toggle italic"
                onClick={() =>
                  updateBlock(selectedBlock, {
                    isItalic: !selectedBlock.isItalic,
                  })
                }
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                  selectedBlock.isItalic
                    ? 'border-[#6366F1] bg-[#6366F1]/25 text-white'
                    : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white'
                }`}
              >
                <Italic className="h-3.5 w-3.5" />
              </button>

              <label
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[#3D3D3D] bg-[#2A2A2A] px-2 text-xs text-[#D4D4D4]"
                title="Text color"
              >
                <input
                  type="color"
                  value={selectedBlock.textColor}
                  onChange={(e) =>
                    updateBlock(selectedBlock, { textColor: e.target.value })
                  }
                  className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="hidden sm:inline font-mono text-[11px]">
                  {selectedBlock.textColor}
                </span>
              </label>

              <button
                type="button"
                onClick={resetSelectedBlock}
                title={selectedBlock.isCustom ? 'Delete text box' : 'Reset block to original'}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-[#3D3D3D] bg-[#2A2A2A] px-2.5 text-xs text-[#D4D4D4] transition-colors hover:border-[#5A5A5A] hover:text-white"
              >
                {selectedBlock.isCustom ? (
                  <>
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    <span>Remove</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <span className="text-xs text-[#A3A3A3]">
              Click any blue-outlined text block on the page below to edit inline with pre-matched font styling.
            </span>
          )}
        </div>

        {/* Right: Outlines toggle, Zoom, Page Switcher */}
        <div className="flex items-center gap-2">
          <label className="mr-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#D4D4D4]">
            <input
              type="checkbox"
              checked={showBoxes}
              onChange={(e) => setShowBoxes(e.target.checked)}
              className="accent-[#6366F1]"
            />
            <span>Outlines</span>
          </label>

          <div className="flex items-center rounded-md border border-[#3D3D3D] bg-[#2A2A2A]">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
              className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-1.5 font-mono text-xs tabular-nums text-[#D4D4D4]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
              className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center rounded-md border border-[#3D3D3D] bg-[#2A2A2A]">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage === 0}
                onClick={() => {
                  setSelectedId(null);
                  setCurrentPage((p) => Math.max(0, p - 1));
                }}
                className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2 font-mono text-xs tabular-nums text-[#D4D4D4]">
                {currentPage + 1} / {totalPages}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= totalPages - 1}
                onClick={() => {
                  setSelectedId(null);
                  setCurrentPage((p) => Math.min(totalPages - 1, p + 1));
                }}
                className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {/* Interactive PDF Canvas Stage */}
      <div
        className="relative overflow-auto rounded-xl border border-[#3D3D3D] bg-[#1D1D1D] p-4 sm:p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedId(null);
        }}
      >
        <div className="mx-auto flex justify-center">
          <div
            className="relative inline-block shadow-2xl ring-1 ring-white/10"
            style={{
              width: pageMeta ? `${pageMeta.viewportWidth}px` : undefined,
              height: pageMeta ? `${pageMeta.viewportHeight}px` : undefined,
            }}
          >
            <canvas ref={canvasRef} className="block bg-white" />

            {loadingPage && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#222222]/85">
                <span className="text-sm text-[#D4D4D4]">
                  Rendering page & detecting text blocks…
                </span>
              </div>
            )}

            {/* Detected & Custom Text Overlays */}
            {!loadingPage &&
              pageMeta &&
              currentPageBlocks.map((block) => {
                const isSelected = block.id === selectedId;
                const isEdited =
                  block.isCustom || block.id in editsById;

                const leftPx = block.pdfX * pageMeta.scale;
                const topPx =
                  (pageMeta.pdfHeight - block.pdfY - block.fontSize * 0.96) *
                  pageMeta.scale;
                const minWidthPx = Math.max(
                  block.pdfWidth * pageMeta.scale + 10,
                  block.fontSize * pageMeta.scale * 2.5
                );
                const heightPx = Math.max(
                  block.fontSize * 1.28 * pageMeta.scale,
                  18
                );

                return (
                  <div
                    key={block.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(block.id);
                    }}
                    style={{
                      left: `${leftPx - 2}px`,
                      top: `${topPx - 2}px`,
                      minWidth: `${minWidthPx}px`,
                      minHeight: `${heightPx}px`,
                      backgroundColor:
                        isSelected || isEdited ? block.bgColor : 'transparent',
                    }}
                    className={`absolute box-border cursor-text rounded-[3px] transition-colors ${
                      isSelected
                        ? 'z-20 ring-2 ring-[#6366F1] shadow-md'
                        : isEdited
                          ? 'z-10 ring-1 ring-emerald-500/80'
                          : showBoxes
                            ? 'z-10 border border-dashed border-[#A5B4FC]/60 hover:border-[#A5B4FC] hover:bg-[#6366F1]/15'
                            : 'z-10 hover:border hover:border-[#A5B4FC]'
                    }`}
                  >
                    {isSelected ? (
                      <input
                        type="text"
                        autoFocus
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
                          color: block.textColor,
                          lineHeight: 1.15,
                          width: `${Math.max(
                            minWidthPx,
                            (block.text.length + 2) *
                              block.fontSize *
                              pageMeta.scale *
                              0.6
                          )}px`,
                        }}
                        className="m-0 block h-full border-0 bg-transparent px-0.5 py-0 focus:outline-none"
                      />
                    ) : isEdited ? (
                      <span
                        style={{
                          fontFamily: cssFontFamily(block.fontFamily),
                          fontSize: `${block.fontSize * pageMeta.scale}px`,
                          fontWeight: block.isBold ? 700 : 400,
                          fontStyle: block.isItalic ? 'italic' : 'normal',
                          color: block.textColor,
                          lineHeight: 1.15,
                        }}
                        className="block whitespace-pre px-0.5"
                      >
                        {block.text}
                      </span>
                    ) : null}
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
