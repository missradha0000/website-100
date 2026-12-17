import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  Download,
  RotateCw,
  RotateCcw,
  Copy,
  FileText,
  Plus,
  Check,
  Image as ImageIcon,
  PenTool,
  Eraser,
} from 'lucide-react';
import { type CatalogTool } from '../data/toolsCatalog';
import { UploadDropzone } from './UploadDropzone';
import { EditPdfTextWorkspace } from './EditPdfTextWorkspace';
import { QrCodeGeneratorWorkspace } from './QrCodeGeneratorWorkspace';
import { AgeCalculatorWorkspace } from './AgeCalculatorWorkspace';
import { MergePdfWorkspace } from './MergePdfWorkspace';
import {
  type CompressionPreset,
  type DetectedFontFamily,
  type ImagePageSize,
  type PageNumberPosition,
  addHeaderFooterToPdf,
  addPageNumbersToPdf,
  addWatermarkToPdf,
  compressPdfFile,
  createPdfFromTextOrMarkdown,
  downloadBytes,
  downloadDataUrl,
  embedSignatureOnPdf,
  extractSpecificPages,
  formatFileSize,
  getPdfPageCount,
  imagesToPdf,
  mergePdfFiles,
  organizePdfPages,
  parsePageRange,
  renderPdfThumbnails,
  renderPdfToImageList,
  rotatePdfPages,
  splitAllPagesSeparately,
} from '../lib/pdfEngine';

interface ToolWorkspaceProps {
  tool: CatalogTool;
}

interface QueuedPdf {
  id: string;
  file: File;
  pageCount: number;
}

interface ThumbItem {
  id: string;
  sourceIndex: number;
  dataUrl: string;
  rotationDelta: number;
}

const DEFAULT_PLAIN_TEXT = `Tveezal Sutra — Local Document Notes

All formatting and pagination for this PDF happens directly inside your browser. Nothing is transmitted to external servers.

Key Highlights:
1. Instant multi-page text wrapping with crisp margins.
2. Clean sans-serif, serif, and monospace typography options.
3. Works offline with zero signups or file limits.`;

const DEFAULT_MARKDOWN_TEXT = `# Quarterly Privacy Architecture Review

Prepared locally with Tveezal Sutra.

## Executive Summary
Every document processed in Tveezal Sutra remains inside local browser memory from upload through export.

### Core Safeguards
- Zero server uploads or cloud file queues
- Deterministic client-side PDF assembly
- Instant local export in A4 or US Letter

> Privacy is built directly into the runtime, not added as a policy footnote.

---

### Next Steps
- Share this compiled brief with engineering leadership
- Archive the exported PDF in your local repository`;

const LEGACY_WORKSPACE_ID: Record<string, string> = {
  'qr-code-generator': 'qr-generator',
  'organize-pdf-pages': 'organize-pages',
  'delete-pdf-pages': 'delete-pages',
  'extract-pdf-pages': 'extract-pages',
  'add-watermark-pdf': 'add-watermark',
  'add-page-numbers-pdf': 'page-numbers',
  'header-footer-pdf': 'header-footer',
};

export function ToolWorkspace({ tool: rawTool }: ToolWorkspaceProps) {
  const tool: CatalogTool =
    LEGACY_WORKSPACE_ID[rawTool.id] !== undefined
      ? { ...rawTool, id: LEGACY_WORKSPACE_ID[rawTool.id] }
      : rawTool;

  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Merge state
  const [mergeQueue, setMergeQueue] = useState<QueuedPdf[]>([]);

  // Page thumbnails state (Split, Rotate, Delete, Organize, Extract, Watermark preview, Sign)
  const [thumbs, setThumbs] = useState<ThumbItem[]>([]);
  const [loadingThumbs, setLoadingThumbs] = useState(false);

  // Split / Extract / Delete selections
  const [splitMode, setSplitMode] = useState<'range' | 'all'>('range');
  const [rangeInput, setRangeInput] = useState('1-2');
  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());

  // Compress state
  const [compressPreset, setCompressPreset] = useState<CompressionPreset>('balanced');
  const [compressStats, setCompressStats] = useState<{
    original: number;
    compressed: number;
    bytes: Uint8Array;
  } | null>(null);

  // Image to PDF state
  const [imagePreviews, setImagePreviews] = useState<
    { id: string; file: File; url: string }[]
  >([]);
  const [imagePageSize, setImagePageSize] = useState<ImagePageSize>('a4');
  const [imageMargin, setImageMargin] = useState(24);

  // Watermark state
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmSize, setWmSize] = useState(48);
  const [wmOpacity, setWmOpacity] = useState(0.28);
  const [wmAngle, setWmAngle] = useState(42);
  const [wmColor, setWmColor] = useState('#6366F1');

  // Page Numbers state
  const [pnPosition, setPnPosition] = useState<PageNumberPosition>('bottom-center');
  const [pnFormat, setPnFormat] = useState<'number' | 'fraction' | 'full'>('full');
  const [pnStart, setPnStart] = useState(1);
  const [pnSkipFirst, setPnSkipFirst] = useState(false);
  const [pnSize, setPnSize] = useState(11);

  // Header & Footer state
  const [hfHeader, setHfHeader] = useState('Tveezal Sutra Document');
  const [hfFooter, setHfFooter] = useState('Page {page} of {total}');
  const [hfAlign, setHfAlign] = useState<'left' | 'center' | 'right'>('center');
  const [hfSize, setHfSize] = useState(10);

  // Sign PDF state
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const [sigDrawing, setSigDrawing] = useState(false);
  const [sigMode, setSigMode] = useState<'draw' | 'type'>('draw');
  const [typedSig, setTypedSig] = useState('Alex Rivera');
  const [sigColor, setSigColor] = useState('#111827');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [sigPageIndex, setSigPageIndex] = useState(0);
  const [sigPos, setSigPos] = useState({ x: 0.28, y: 0.74 });
  const [sigWidthPct, setSigWidthPct] = useState(0.28);

  // PDF to Images state
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg'>('png');
  const [imgScale, setImgScale] = useState(2);
  const [renderedImages, setRenderedImages] = useState<
    { pageNumber: number; dataUrl: string; filename: string }[]
  >([]);

  // Text / Markdown to PDF state
  const [textContent, setTextContent] = useState(
    tool.id === 'markdown-to-pdf' ? DEFAULT_MARKDOWN_TEXT : DEFAULT_PLAIN_TEXT
  );
  const [textFont, setTextFont] = useState<DetectedFontFamily>('helvetica');
  const [textSize, setTextSize] = useState(11);
  const [textPageSize, setTextPageSize] = useState<'a4' | 'letter'>('a4');

  // Reset all state when switching tools
  useEffect(() => {
    setFiles([]);
    setMergeQueue([]);
    setThumbs([]);
    setError(null);
    setStatusMessage(null);
    setCompressStats(null);
    setRenderedImages([]);
    setSelectedPages(new Set());
    setSigDataUrl(null);
    setSigPageIndex(0);
    setImagePreviews((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
    setTextContent(
      tool.id === 'markdown-to-pdf' ? DEFAULT_MARKDOWN_TEXT : DEFAULT_PLAIN_TEXT
    );
  }, [tool.id]);

  // Cleanup image preview blob URLs on unmount
  useEffect(() => {
    return () => {
      imagePreviews.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [imagePreviews]);

  // Generate typed signature PNG whenever typedSig or sigColor changes in type mode
  useEffect(() => {
    if (tool.id !== 'sign-pdf' || sigMode !== 'type') return;
    if (!typedSig.trim()) {
      setSigDataUrl(null);
      return;
    }
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 140;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = sigColor;
    ctx.font = 'italic 54px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(typedSig.trim(), c.width / 2, c.height / 2);
    setSigDataUrl(c.toDataURL('image/png'));
  }, [tool.id, sigMode, typedSig, sigColor]);

  const loadThumbnailsForPdf = async (pdfFile: File) => {
    setLoadingThumbs(true);
    setError(null);
    try {
      const rendered = await renderPdfThumbnails(
        pdfFile,
        tool.id === 'sign-pdf' || tool.id === 'add-watermark' ? 0.95 : 0.42
      );
      setThumbs(
        rendered.map((r, i) => ({
          id: `pg-${i}-${Date.now()}`,
          sourceIndex: r.pageIndex,
          dataUrl: r.dataUrl,
          rotationDelta: 0,
        }))
      );
      if (tool.id === 'split-pdf') {
        const defaultEnd = Math.min(2, rendered.length);
        setRangeInput(rendered.length > 1 ? `1-${defaultEnd}` : '1');
        setSelectedPages(new Set(Array.from({ length: defaultEnd }, (_, i) => i)));
      } else if (tool.id === 'extract-pages') {
        setSelectedPages(new Set([0]));
      } else {
        setSelectedPages(new Set());
      }
    } catch (err) {
      setError(
        err instanceof Error ? `Failed to read PDF: ${err.message}` : 'Failed to read PDF.'
      );
    } finally {
      setLoadingThumbs(false);
    }
  };

  const handleFilesSelected = async (incoming: File[]) => {
    setError(null);
    setStatusMessage(null);
    setCompressStats(null);
    setRenderedImages([]);

    if (tool.id === 'merge-pdf') {
      try {
        const added: QueuedPdf[] = [];
        for (const f of incoming) {
          const count = await getPdfPageCount(f);
          added.push({
            id: `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file: f,
            pageCount: count,
          });
        }
        setMergeQueue((prev) => [...prev, ...added]);
        setFiles((prev) => [...prev, ...incoming]);
      } catch (err) {
        setError(
          err instanceof Error
            ? `One of the PDF files could not be parsed: ${err.message}`
            : 'Could not read PDF file.'
        );
      }
      return;
    }

    if (tool.id === 'image-to-pdf') {
      const next = incoming.map((f) => ({
        id: `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file: f,
        url: URL.createObjectURL(f),
      }));
      setImagePreviews((prev) => [...prev, ...next]);
      setFiles((prev) => [...prev, ...incoming]);
      return;
    }

    if (tool.isTextInputTool) {
      const f = incoming[0];
      if (f) {
        const content = await f.text();
        setTextContent(content);
        setFiles([f]);
        setStatusMessage(`Loaded text from ${f.name}`);
      }
      return;
    }

    const first = incoming[0];
    if (!first) return;
    setFiles([first]);

    if (
      [
        'split-pdf',
        'rotate-pdf',
        'delete-pages',
        'organize-pages',
        'extract-pages',
        'add-watermark',
        'sign-pdf',
      ].includes(tool.id)
    ) {
      await loadThumbnailsForPdf(first);
    }
  };

  const resetCurrentFile = () => {
    setFiles([]);
    setMergeQueue([]);
    setThumbs([]);
    setCompressStats(null);
    setRenderedImages([]);
    setStatusMessage(null);
    setError(null);
    setImagePreviews((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
  };

  // --- Signature canvas helpers ---
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startSigStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setSigDrawing(true);
  };

  const moveSigStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sigDrawing || !sigCanvasRef.current) return;
    const ctx = sigCanvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endSigStroke = () => {
    if (!sigDrawing || !sigCanvasRef.current) return;
    setSigDrawing(false);
    setSigDataUrl(sigCanvasRef.current.toDataURL('image/png'));
  };

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSigDataUrl(null);
  };

  // --- Dedicated Edit PDF Text View ---
  if (tool.id === 'edit-pdf-text') {
    if (files.length === 0) {
      return (
        <UploadDropzone
          accept={tool.accept ?? '.pdf,application/pdf'}
          acceptLabel={tool.acceptLabel ?? 'PDF file'}
          onFilesSelected={handleFilesSelected}
        />
      );
    }
    return (
      <EditPdfTextWorkspace file={files[0]} onReplaceFile={resetCurrentFile} />
    );
  }

  // --- Dedicated QR Code Generator Studio ---
  if (tool.id === 'qr-generator') {
    return <QrCodeGeneratorWorkspace />;
  }

  // --- Dedicated Age Calculator ---
  if (tool.id === 'age-calculator') {
    return <AgeCalculatorWorkspace />;
  }

  // --- Dedicated Merge PDF Workspace ---
  if (tool.id === 'merge-pdf') {
    return <MergePdfWorkspace />;
  }

  // --- Text / Markdown to PDF ---
  if (tool.isTextInputTool) {
    const isMd = tool.id === 'markdown-to-pdf';
    const handleGenerateTextPdf = async () => {
      if (!textContent.trim()) {
        setError('Please enter some text before exporting.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const bytes = await createPdfFromTextOrMarkdown(textContent, {
          mode: isMd ? 'markdown' : 'plain',
          fontFamily: textFont,
          fontSize: textSize,
          pageSize: textPageSize,
        });
        downloadBytes(bytes, isMd ? 'markdown-document.pdf' : 'text-document.pdf');
        setStatusMessage('PDF created and downloaded locally.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create PDF.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-5">
        <UploadDropzone
          accept={tool.accept ?? '.txt,.md,text/plain'}
          acceptLabel={tool.acceptLabel ?? 'Text or Markdown file'}
          onFilesSelected={handleFilesSelected}
          compact
        />

        <div className="space-y-4 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[#D4D4D4]">
                <span>Font</span>
                <select
                  value={textFont}
                  onChange={(e) => setTextFont(e.target.value as DetectedFontFamily)}
                  className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 text-xs text-white focus:border-[#6366F1] focus:outline-none"
                >
                  <option value="helvetica">Helvetica (Sans)</option>
                  <option value="times">Times (Serif)</option>
                  <option value="courier">Courier (Mono)</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs text-[#D4D4D4]">
                <span>Size</span>
                <select
                  value={textSize}
                  onChange={(e) => setTextSize(Number(e.target.value))}
                  className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 font-mono text-xs text-white focus:border-[#6366F1] focus:outline-none"
                >
                  {[9, 10, 11, 12, 14, 16].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} pt
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs text-[#D4D4D4]">
                <span>Paper</span>
                <select
                  value={textPageSize}
                  onChange={(e) => setTextPageSize(e.target.value as 'a4' | 'letter')}
                  className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 text-xs text-white focus:border-[#6366F1] focus:outline-none"
                >
                  <option value="a4">A4</option>
                  <option value="letter">US Letter</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateTextPdf}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{busy ? 'Generating…' : 'Create & Download PDF'}</span>
            </button>
          </div>

          <textarea
            value={textContent}
            onChange={(e) => setTextContent(e.target.value)}
            rows={12}
            placeholder={
              isMd
                ? '# Heading\nWrite or paste your Markdown here...'
                : 'Type or paste plain text here...'
            }
            className="w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] p-4 font-mono text-sm leading-relaxed text-white placeholder-[#888888] focus:border-[#6366F1] focus:outline-none"
          />

          {error && <p className="text-xs text-red-400">{error}</p>}
          {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
        </div>
      </div>
    );
  }

  // --- Initial Dropzone when no file is uploaded ---
  const hasLoadedInput =
    tool.id === 'merge-pdf'
      ? mergeQueue.length > 0
      : tool.id === 'image-to-pdf'
        ? imagePreviews.length > 0
        : files.length > 0;

  if (!hasLoadedInput) {
    return (
      <UploadDropzone
        accept={tool.accept ?? '.pdf,application/pdf'}
        acceptLabel={tool.acceptLabel ?? 'PDF file'}
        multiple={tool.multiple}
        onFilesSelected={handleFilesSelected}
      />
    );
  }

  const activeFile = files[0];

  // --- Merge PDF Workspace ---
  if (tool.id === 'merge-pdf') {
    const moveItem = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= mergeQueue.length) return;
      setMergeQueue((prev) => {
        const copy = [...prev];
        [copy[idx], copy[target]] = [copy[target], copy[idx]];
        return copy;
      });
    };

    const removeItem = (id: string) => {
      setMergeQueue((prev) => prev.filter((item) => item.id !== id));
    };

    const totalMergedPages = mergeQueue.reduce((acc, q) => acc + q.pageCount, 0);

    const handleMerge = async () => {
      if (mergeQueue.length < 2) {
        setError('Add at least 2 PDF files to merge.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const bytes = await mergePdfFiles(mergeQueue.map((q) => q.file));
        downloadBytes(bytes, 'tveezal-merged.pdf');
        setStatusMessage(
          `Merged ${mergeQueue.length} files (${totalMergedPages} pages) locally.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to merge PDFs.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[#D4D4D4]">
            <span className="font-mono tabular-nums text-white">{mergeQueue.length}</span>{' '}
            files queued ·{' '}
            <span className="font-mono tabular-nums text-white">{totalMergedPages}</span>{' '}
            total pages
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] px-3 py-2 text-xs font-medium text-[#D4D4D4] hover:border-[#5A5A5A] hover:text-white">
              <Plus className="h-3.5 w-3.5 text-[#A5B4FC]" />
              <span>Add More PDFs</span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleFilesSelected(Array.from(e.target.files));
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={resetCurrentFile}
              className="cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] px-3 py-2 text-xs text-[#D4D4D4] hover:text-white"
            >
              Clear All
            </button>
            <button
              type="button"
              disabled={busy || mergeQueue.length < 2}
              onClick={handleMerge}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{busy ? 'Merging…' : 'Merge & Download PDF'}</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#3D3D3D] overflow-hidden rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)]">
          {mergeQueue.map((item, idx) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2A2A2A] font-mono text-xs tabular-nums text-[#D4D4D4]">
                  {idx + 1}
                </span>
                <FileText className="h-4 w-4 shrink-0 text-[#A5B4FC]" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {item.file.name}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-[#A3A3A3]">
                    {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                    {formatFileSize(item.file.size)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={idx === mergeQueue.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Remove file"
                  onClick={() => removeItem(item.id)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] text-[#D4D4D4] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}
        {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
      </div>
    );
  }

  // --- Image to PDF Workspace ---
  if (tool.id === 'image-to-pdf') {
    const moveImg = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= imagePreviews.length) return;
      setImagePreviews((prev) => {
        const copy = [...prev];
        [copy[idx], copy[target]] = [copy[target], copy[idx]];
        return copy;
      });
    };

    const removeImg = (id: string) => {
      setImagePreviews((prev) => {
        const target = prev.find((i) => i.id === id);
        if (target) URL.revokeObjectURL(target.url);
        return prev.filter((i) => i.id !== id);
      });
    };

    const handleConvertImages = async () => {
      if (imagePreviews.length === 0) return;
      setBusy(true);
      setError(null);
      try {
        const bytes = await imagesToPdf(
          imagePreviews.map((p) => p.file),
          imagePageSize,
          imageMargin
        );
        downloadBytes(bytes, 'tveezal-images.pdf');
        setStatusMessage(
          `Converted ${imagePreviews.length} image(s) into a clean PDF.`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Image conversion failed.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-[#D4D4D4]">
              <span>Page Size</span>
              <select
                value={imagePageSize}
                onChange={(e) => setImagePageSize(e.target.value as ImagePageSize)}
                className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 text-xs text-white focus:border-[#6366F1] focus:outline-none"
              >
                <option value="a4">A4 Portrait</option>
                <option value="letter">US Letter</option>
                <option value="fit">Fit to Image</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-[#D4D4D4]">
              <span>Margin</span>
              <select
                value={imageMargin}
                onChange={(e) => setImageMargin(Number(e.target.value))}
                className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 font-mono text-xs text-white focus:border-[#6366F1] focus:outline-none"
              >
                <option value={0}>None (0 pt)</option>
                <option value={24}>Standard (24 pt)</option>
                <option value={48}>Wide (48 pt)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 py-2 text-xs font-medium text-[#D4D4D4] hover:text-white">
              <Plus className="h-3.5 w-3.5 text-[#A5B4FC]" />
              <span>Add Images</span>
              <input
                type="file"
                accept={tool.accept}
                multiple
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleFilesSelected(Array.from(e.target.files));
                    e.target.value = '';
                  }
                }}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={resetCurrentFile}
              className="cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 py-2 text-xs text-[#D4D4D4] hover:text-white"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConvertImages}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{busy ? 'Creating PDF…' : 'Export PDF'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {imagePreviews.map((img, idx) => (
            <div
              key={img.id}
              className="flex flex-col overflow-hidden rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)]"
            >
              <div className="relative aspect-[3/4] bg-[#1D1D1D] p-2">
                <img
                  src={img.url}
                  alt={img.file.name}
                  className="h-full w-full object-contain"
                />
                <span className="absolute left-2 top-2 rounded bg-[#2A2A2A]/90 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#D4D4D4]">
                  #{idx + 1}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1 border-t border-[var(--ts-border)] px-2.5 py-2">
                <span className="truncate text-[11px] text-[#D4D4D4]">
                  {img.file.name}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Move left"
                    disabled={idx === 0}
                    onClick={() => moveImg(idx, -1)}
                    className="rounded p-1 text-[#D4D4D4] hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3 -rotate-90" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move right"
                    disabled={idx === imagePreviews.length - 1}
                    onClick={() => moveImg(idx, 1)}
                    className="rounded p-1 text-[#D4D4D4] hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3 -rotate-90" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => removeImg(img.id)}
                    className="rounded p-1 text-[#D4D4D4] hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}
        {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
      </div>
    );
  }

  // --- Compress PDF Workspace ---
  if (tool.id === 'compress-pdf') {
    const handleCompress = async () => {
      setBusy(true);
      setError(null);
      try {
        const bytes = await compressPdfFile(activeFile, compressPreset);
        setCompressStats({
          original: activeFile.size,
          compressed: bytes.byteLength,
          bytes,
        });
        setStatusMessage('Compression finished locally. Ready to download.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Compression failed.');
      } finally {
        setBusy(false);
      }
    };

    const pctSaved = compressStats
      ? Math.round(
          ((compressStats.original - compressStats.compressed) /
            Math.max(1, compressStats.original)) *
            100
        )
      : 0;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <FileText className="h-5 w-5 shrink-0 text-[#A5B4FC]" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {activeFile.name}
              </p>
              <p className="font-mono text-xs tabular-nums text-[#A3A3A3]">
                Original size: {formatFileSize(activeFile.size)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetCurrentFile}
            className="cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 py-1.5 text-xs text-[#D4D4D4] hover:text-white"
          >
            Change File
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(
            [
              {
                id: 'lossless',
                title: 'Lossless Cleanup',
                desc: 'Keeps crisp vector text while re-packing PDF streams.',
              },
              {
                id: 'balanced',
                title: 'Balanced Compression',
                desc: 'Great clarity with noticeably lighter embedded imagery.',
              },
              {
                id: 'strong',
                title: 'Strong Compression',
                desc: 'Maximum size reduction for quick sharing and email.',
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setCompressPreset(opt.id);
                setCompressStats(null);
              }}
              className={`cursor-pointer rounded-xl border p-4 text-left transition-colors ${
                compressPreset === opt.id
                  ? 'border-[#6366F1] bg-[#6366F1]/15'
                  : 'border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] hover:border-[#5A5A5A]'
              }`}
            >
              <p className="font-display text-sm font-semibold text-white">
                {opt.title}
              </p>
              <p className="mt-1 text-xs text-[#A3A3A3]">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-4">
          {compressStats ? (
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <p className="text-xs text-[#A3A3A3]">Original</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-[#D4D4D4]">
                  {formatFileSize(compressStats.original)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#A3A3A3]">Optimized</p>
                <p className="font-mono text-sm font-semibold tabular-nums text-white">
                  {formatFileSize(compressStats.compressed)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#A3A3A3]">Difference</p>
                <p
                  className={`font-mono text-sm font-semibold tabular-nums ${
                    pctSaved > 0 ? 'text-emerald-400' : 'text-[#D4D4D4]'
                  }`}
                >
                  {pctSaved > 0 ? `-${pctSaved}% saved` : 'Already compact'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#A3A3A3]">
              Select a preset and run compression locally on your device.
            </p>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleCompress}
              className="cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-4 py-2 text-xs font-medium text-white hover:border-[#A5B4FC] disabled:opacity-50"
            >
              {busy ? 'Compressing…' : compressStats ? 'Re-run' : 'Compress PDF'}
            </button>
            {compressStats && (
              <button
                type="button"
                onClick={() => {
                  const base = activeFile.name.replace(/\.pdf$/i, '');
                  downloadBytes(compressStats.bytes, `${base}-compressed.pdf`);
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4F46E5]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            )}
          </div>
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}
        {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
      </div>
    );
  }

  // --- PDF to Images Workspace ---
  if (tool.id === 'pdf-to-images') {
    const handleRenderImages = async () => {
      setBusy(true);
      setError(null);
      try {
        const list = await renderPdfToImageList(activeFile, imgFormat, imgScale);
        setRenderedImages(list);
        setStatusMessage(`Rendered ${list.length} page(s) as ${imgFormat.toUpperCase()}.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to render pages.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="truncate text-sm font-medium text-white max-w-[200px]">
              {activeFile.name}
            </span>
            <select
              aria-label="Output image format"
              value={imgFormat}
              onChange={(e) => setImgFormat(e.target.value as 'png' | 'jpeg')}
              className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 text-xs text-white"
            >
              <option value="png">PNG (Lossless)</option>
              <option value="jpeg">JPG (Compact)</option>
            </select>
            <select
              aria-label="Render scale"
              value={imgScale}
              onChange={(e) => setImgScale(Number(e.target.value))}
              className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 font-mono text-xs text-white"
            >
              <option value={1}>1x (72 DPI)</option>
              <option value={2}>2x (144 DPI)</option>
              <option value={3}>3x (216 DPI)</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetCurrentFile}
              className="cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 py-2 text-xs text-[#D4D4D4] hover:text-white"
            >
              Change File
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRenderImages}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>{busy ? 'Rendering…' : 'Render Pages'}</span>
            </button>
          </div>
        </div>

        {renderedImages.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#D4D4D4]">
                {renderedImages.length} images ready
              </span>
              <button
                type="button"
                onClick={() => {
                  renderedImages.forEach((img, idx) => {
                    window.setTimeout(() => {
                      downloadDataUrl(img.dataUrl, img.filename);
                    }, idx * 180);
                  });
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 py-1.5 text-xs font-medium text-white hover:border-[#A5B4FC]"
              >
                <Download className="h-3.5 w-3.5 text-[#A5B4FC]" />
                <span>Download All</span>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {renderedImages.map((img) => (
                <div
                  key={img.pageNumber}
                  className="overflow-hidden rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)]"
                >
                  <div className="aspect-[3/4] bg-[#1D1D1D] p-3">
                    <img
                      src={img.dataUrl}
                      alt={`Page ${img.pageNumber}`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--ts-border)] px-3 py-2.5">
                    <span className="font-mono text-xs tabular-nums text-[#D4D4D4]">
                      Page {img.pageNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadDataUrl(img.dataUrl, img.filename)}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#A5B4FC] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-xs text-red-400">{error}</p>}
        {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
      </div>
    );
  }

  // --- Watermark Workspace ---
  if (tool.id === 'add-watermark') {
    const handleApplyWatermark = async () => {
      if (!wmText.trim()) {
        setError('Enter watermark text first.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const bytes = await addWatermarkToPdf(activeFile, {
          text: wmText.trim(),
          fontSize: wmSize,
          opacity: wmOpacity,
          angle: wmAngle,
          colorHex: wmColor,
        });
        const base = activeFile.name.replace(/\.pdf$/i, '');
        downloadBytes(bytes, `${base}-watermarked.pdf`);
        setStatusMessage('Watermark applied to all pages.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Watermark failed.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="truncate text-sm font-medium text-white">
              {activeFile.name}
            </span>
            <button
              type="button"
              onClick={resetCurrentFile}
              className="cursor-pointer text-xs text-[#A3A3A3] hover:text-white"
            >
              Change
            </button>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#D4D4D4]">Watermark Text</span>
            <input
              type="text"
              value={wmText}
              onChange={(e) => setWmText(e.target.value)}
              className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 text-sm text-white focus:border-[#6366F1] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">
                Font Size ({wmSize}pt)
              </span>
              <input
                type="range"
                min={18}
                max={96}
                value={wmSize}
                onChange={(e) => setWmSize(Number(e.target.value))}
                className="w-full accent-[#6366F1]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">
                Opacity ({Math.round(wmOpacity * 100)}%)
              </span>
              <input
                type="range"
                min={0.08}
                max={0.85}
                step={0.02}
                value={wmOpacity}
                onChange={(e) => setWmOpacity(Number(e.target.value))}
                className="w-full accent-[#6366F1]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">Angle ({wmAngle}°)</span>
              <input
                type="range"
                min={-75}
                max={75}
                value={wmAngle}
                onChange={(e) => setWmAngle(Number(e.target.value))}
                className="w-full accent-[#6366F1]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">Color</span>
              <div className="flex h-9 items-center gap-2 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5">
                <input
                  type="color"
                  value={wmColor}
                  onChange={(e) => setWmColor(e.target.value)}
                  className="h-5 w-5 cursor-pointer border-0 bg-transparent"
                />
                <span className="font-mono text-xs text-[#D4D4D4]">{wmColor}</span>
              </div>
            </label>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleApplyWatermark}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>{busy ? 'Applying…' : 'Apply Watermark & Download'}</span>
          </button>

          {error && <p className="text-xs text-red-400">{error}</p>}
          {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
        </div>

        <div className="flex items-center justify-center rounded-xl border border-[var(--ts-border)] bg-[#1D1D1D] p-5 lg:col-span-7">
          {thumbs[0] ? (
            <div className="relative inline-block max-h-[420px] overflow-hidden rounded shadow-xl ring-1 ring-white/10">
              <img
                src={thumbs[0].dataUrl}
                alt="Watermark preview"
                className="block max-h-[420px] w-auto"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                <span
                  style={{
                    color: wmColor,
                    opacity: wmOpacity,
                    fontSize: `${Math.max(14, wmSize * 0.55)}px`,
                    transform: `rotate(${-wmAngle}deg)`,
                  }}
                  className="whitespace-nowrap font-display font-extrabold tracking-wide select-none"
                >
                  {wmText || 'WATERMARK'}
                </span>
              </div>
            </div>
          ) : (
            <span className="text-xs text-[#A3A3A3]">
              {loadingThumbs ? 'Loading preview…' : 'Preview ready'}
            </span>
          )}
        </div>
      </div>
    );
  }

  // --- Page Numbers Workspace ---
  if (tool.id === 'page-numbers') {
    const handleApplyNumbers = async () => {
      setBusy(true);
      setError(null);
      try {
        const bytes = await addPageNumbersToPdf(activeFile, {
          position: pnPosition,
          format: pnFormat,
          startNumber: pnStart,
          skipFirst: pnSkipFirst,
          fontSize: pnSize,
        });
        const base = activeFile.name.replace(/\.pdf$/i, '');
        downloadBytes(bytes, `${base}-numbered.pdf`);
        setStatusMessage('Page numbers embedded cleanly.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to add page numbers.');
      } finally {
        setBusy(false);
      }
    };

    const positions: { id: PageNumberPosition; label: string }[] = [
      { id: 'top-left', label: 'Top Left' },
      { id: 'top-center', label: 'Top Center' },
      { id: 'top-right', label: 'Top Right' },
      { id: 'bottom-left', label: 'Bottom Left' },
      { id: 'bottom-center', label: 'Bottom Center' },
      { id: 'bottom-right', label: 'Bottom Right' },
    ];

    return (
      <div className="space-y-4 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-white">{activeFile.name}</p>
          <button
            type="button"
            onClick={resetCurrentFile}
            className="cursor-pointer text-xs text-[#A3A3A3] hover:text-white"
          >
            Change File
          </button>
        </div>

        <div>
          <span className="mb-2 block text-xs text-[#D4D4D4]">Position</span>
          <div className="grid grid-cols-3 gap-2">
            {positions.map((pos) => (
              <button
                key={pos.id}
                type="button"
                onClick={() => setPnPosition(pos.id)}
                className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  pnPosition === pos.id
                    ? 'border-[#6366F1] bg-[#6366F1]/20 text-white'
                    : 'border-[var(--ts-border)] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white'
                }`}
              >
                {pos.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D4D4D4]">Number Format</span>
            <select
              value={pnFormat}
              onChange={(e) =>
                setPnFormat(e.target.value as 'number' | 'fraction' | 'full')
              }
              className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 text-xs text-white"
            >
              <option value="number">1, 2, 3</option>
              <option value="fraction">1 / 10</option>
              <option value="full">Page 1 of 10</option>
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#D4D4D4]">Start Number</span>
            <input
              type="number"
              min={1}
              value={pnStart}
              onChange={(e) => setPnStart(Math.max(1, Number(e.target.value)))}
              className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 font-mono text-xs text-white"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#D4D4D4]">Font Size (pt)</span>
            <input
              type="number"
              min={8}
              max={24}
              value={pnSize}
              onChange={(e) => setPnSize(Math.max(8, Number(e.target.value)))}
              className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 font-mono text-xs text-white"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#D4D4D4]">
            <input
              type="checkbox"
              checked={pnSkipFirst}
              onChange={(e) => setPnSkipFirst(e.target.checked)}
              className="accent-[#6366F1]"
            />
            <span>Skip numbering on cover (first) page</span>
          </label>

          <button
            type="button"
            disabled={busy}
            onClick={handleApplyNumbers}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{busy ? 'Adding…' : 'Add Page Numbers & Download'}</span>
          </button>
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}
        {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
      </div>
    );
  }

  // --- Header & Footer Workspace ---
  if (tool.id === 'header-footer') {
    const handleApplyHF = async () => {
      setBusy(true);
      setError(null);
      try {
        const bytes = await addHeaderFooterToPdf(activeFile, {
          headerText: hfHeader,
          footerText: hfFooter,
          align: hfAlign,
          fontSize: hfSize,
        });
        const base = activeFile.name.replace(/\.pdf$/i, '');
        downloadBytes(bytes, `${base}-header-footer.pdf`);
        setStatusMessage('Header & footer stamped onto every page.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to apply header/footer.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-4 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-white">{activeFile.name}</span>
          <button
            type="button"
            onClick={resetCurrentFile}
            className="cursor-pointer text-xs text-[#A3A3A3] hover:text-white"
          >
            Change File
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D4D4D4]">Header Text (optional)</span>
            <input
              type="text"
              value={hfHeader}
              onChange={(e) => setHfHeader(e.target.value)}
              placeholder="e.g., Confidential Report"
              className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 text-sm text-white focus:border-[#6366F1] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs text-[#D4D4D4]">
              Footer Text (supports {'{page}'} & {'{total}'})
            </span>
            <input
              type="text"
              value={hfFooter}
              onChange={(e) => setHfFooter(e.target.value)}
              placeholder="e.g., Page {page} of {total}"
              className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 text-sm text-white focus:border-[#6366F1] focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <select
              aria-label="Alignment"
              value={hfAlign}
              onChange={(e) =>
                setHfAlign(e.target.value as 'left' | 'center' | 'right')
              }
              className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 text-xs text-white"
            >
              <option value="left">Align Left</option>
              <option value="center">Align Center</option>
              <option value="right">Align Right</option>
            </select>
            <select
              aria-label="Font size"
              value={hfSize}
              onChange={(e) => setHfSize(Number(e.target.value))}
              className="h-9 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 font-mono text-xs text-white"
            >
              {[8, 9, 10, 11, 12, 14].map((s) => (
                <option key={s} value={s}>
                  {s} pt
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleApplyHF}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{busy ? 'Applying…' : 'Save PDF'}</span>
          </button>
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}
        {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
      </div>
    );
  }

  // --- Sign PDF Workspace ---
  if (tool.id === 'sign-pdf') {
    const handleExportSigned = async () => {
      if (!sigDataUrl) {
        setError('Please draw or type your signature first.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const bytes = await embedSignatureOnPdf(activeFile, sigDataUrl, {
          pageIndex: sigPageIndex,
          normX: sigPos.x,
          normY: sigPos.y,
          normWidth: sigWidthPct,
        });
        const base = activeFile.name.replace(/\.pdf$/i, '');
        downloadBytes(bytes, `${base}-signed.pdf`);
        setStatusMessage('Signature embedded cleanly into your PDF.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to sign PDF.');
      } finally {
        setBusy(false);
      }
    };

    const currentThumb = thumbs[sigPageIndex];

    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="truncate text-sm font-medium text-white">
              {activeFile.name}
            </span>
            <button
              type="button"
              onClick={resetCurrentFile}
              className="cursor-pointer text-xs text-[#A3A3A3] hover:text-white"
            >
              Change
            </button>
          </div>

          <div className="flex gap-1 rounded-lg bg-[#2A2A2A] p-1 border border-[var(--ts-border)]">
            <button
              type="button"
              onClick={() => setSigMode('draw')}
              className={`flex-1 cursor-pointer rounded-md py-1.5 text-xs font-medium transition-colors ${
                sigMode === 'draw'
                  ? 'bg-[#2A2A2A] text-white'
                  : 'text-[#A3A3A3] hover:text-white'
              }`}
            >
              Draw Signature
            </button>
            <button
              type="button"
              onClick={() => setSigMode('type')}
              className={`flex-1 cursor-pointer rounded-md py-1.5 text-xs font-medium transition-colors ${
                sigMode === 'type'
                  ? 'bg-[#2A2A2A] text-white'
                  : 'text-[#A3A3A3] hover:text-white'
              }`}
            >
              Type Signature
            </button>
          </div>

          {sigMode === 'draw' ? (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-lg border border-[#4D4D4D] bg-white">
                <canvas
                  ref={sigCanvasRef}
                  width={440}
                  height={150}
                  onPointerDown={startSigStroke}
                  onPointerMove={moveSigStroke}
                  onPointerUp={endSigStroke}
                  onPointerCancel={endSigStroke}
                  className="h-[130px] w-full cursor-crosshair touch-none"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#A3A3A3]">
                  Draw with mouse or touch
                </span>
                <button
                  type="button"
                  onClick={clearSigCanvas}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs text-[#D4D4D4] hover:text-white"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          ) : (
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">Signature Text</span>
              <input
                type="text"
                value={typedSig}
                onChange={(e) => setTypedSig(e.target.value)}
                className="h-10 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 text-sm text-white focus:border-[#6366F1] focus:outline-none"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">Ink Color</span>
              <div className="flex h-9 items-center gap-2 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5">
                <input
                  type="color"
                  value={sigColor}
                  onChange={(e) => setSigColor(e.target.value)}
                  className="h-5 w-5 cursor-pointer border-0 bg-transparent"
                />
                <span className="font-mono text-xs text-[#D4D4D4]">{sigColor}</span>
              </div>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">
                Size ({Math.round(sigWidthPct * 100)}%)
              </span>
              <input
                type="range"
                min={0.14}
                max={0.5}
                step={0.02}
                value={sigWidthPct}
                onChange={(e) => setSigWidthPct(Number(e.target.value))}
                className="w-full accent-[#6366F1]"
              />
            </label>
          </div>

          {thumbs.length > 1 && (
            <label className="block space-y-1.5">
              <span className="text-xs text-[#D4D4D4]">Target Page</span>
              <select
                value={sigPageIndex}
                onChange={(e) => setSigPageIndex(Number(e.target.value))}
                className="h-9 w-full rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 text-xs text-white"
              >
                {thumbs.map((_, idx) => (
                  <option key={idx} value={idx}>
                    Page {idx + 1}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            disabled={busy || !sigDataUrl}
            onClick={handleExportSigned}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
          >
            <PenTool className="h-4 w-4" />
            <span>{busy ? 'Signing…' : 'Embed Signature & Download'}</span>
          </button>

          {error && <p className="text-xs text-red-400">{error}</p>}
          {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--ts-border)] bg-[#1D1D1D] p-5 lg:col-span-7">
          <p className="mb-3 text-xs text-[#A3A3A3]">
            Click anywhere on the page preview to position your signature.
          </p>
          {currentThumb ? (
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
                const ny = Math.max(0.06, Math.min(0.94, (e.clientY - rect.top) / rect.height));
                setSigPos({ x: nx, y: ny });
              }}
              className="relative inline-block max-h-[460px] cursor-crosshair overflow-hidden rounded shadow-xl ring-1 ring-white/10"
            >
              <img
                src={currentThumb.dataUrl}
                alt={`Page ${sigPageIndex + 1} preview`}
                className="block max-h-[460px] w-auto select-none"
                draggable={false}
              />
              {sigDataUrl && (
                <img
                  src={sigDataUrl}
                  alt="Signature overlay"
                  style={{
                    left: `${sigPos.x * 100}%`,
                    top: `${sigPos.y * 100}%`,
                    width: `${sigWidthPct * 100}%`,
                  }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded border border-dashed border-[#6366F1] bg-white/40 p-0.5"
                />
              )}
            </div>
          ) : (
            <span className="text-xs text-[#A3A3A3]">
              {loadingThumbs ? 'Rendering page…' : 'Ready'}
            </span>
          )}
        </div>
      </div>
    );
  }

  // --- Visual Thumbnail Grid Tools: Split, Rotate, Delete, Organize, Extract ---
  const togglePageSelection = (pageIdx: number) => {
    setSelectedPages((prev) => {
      const next = new Set(prev);
      if (next.has(pageIdx)) next.delete(pageIdx);
      else next.add(pageIdx);
      if (tool.id === 'split-pdf') {
        const sorted = Array.from(next)
          .sort((a, b) => a - b)
          .map((p) => p + 1);
        setRangeInput(sorted.join(', '));
      }
      return next;
    });
  };

  const handleRangeChange = (val: string) => {
    setRangeInput(val);
    const parsed = parsePageRange(val, thumbs.length);
    setSelectedPages(new Set(parsed));
  };

  const rotateAll = (delta: number) => {
    setThumbs((prev) =>
      prev.map((t) => ({ ...t, rotationDelta: (t.rotationDelta + delta + 360) % 360 }))
    );
  };

  const rotateSingle = (id: string, delta: number) => {
    setThumbs((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, rotationDelta: (t.rotationDelta + delta + 360) % 360 }
          : t
      )
    );
  };

  const moveThumb = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= thumbs.length) return;
    setThumbs((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const duplicateThumb = (idx: number) => {
    setThumbs((prev) => {
      const item = prev[idx];
      if (!item) return prev;
      const clone: ThumbItem = {
        ...item,
        id: `dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      const copy = [...prev];
      copy.splice(idx + 1, 0, clone);
      return copy;
    });
  };

  const removeThumb = (id: string) => {
    if (thumbs.length <= 1) {
      setError('At least one page must remain in the document.');
      return;
    }
    setThumbs((prev) => prev.filter((t) => t.id !== id));
  };

  const handleExportPageTool = async () => {
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    const base = activeFile.name.replace(/\.pdf$/i, '');

    try {
      if (tool.id === 'split-pdf') {
        if (splitMode === 'all') {
          const parts = await splitAllPagesSeparately(activeFile);
          parts.forEach((p, idx) => {
            window.setTimeout(() => downloadBytes(p.bytes, p.filename), idx * 180);
          });
          setStatusMessage(`Exported ${parts.length} individual single-page PDFs.`);
        } else {
          const indices = parsePageRange(rangeInput, thumbs.length);
          if (indices.length === 0) {
            setError('Enter a valid page range (e.g., 1-2) or click page thumbnails.');
            setBusy(false);
            return;
          }
          const bytes = await extractSpecificPages(activeFile, indices);
          downloadBytes(bytes, `${base}-split.pdf`);
          setStatusMessage(`Extracted ${indices.length} page(s) into a new PDF.`);
        }
      } else if (tool.id === 'rotate-pdf') {
        const map: Record<number, number> = {};
        thumbs.forEach((t) => {
          map[t.sourceIndex] = t.rotationDelta;
        });
        const bytes = await rotatePdfPages(activeFile, map);
        downloadBytes(bytes, `${base}-rotated.pdf`);
        setStatusMessage('Saved rotated PDF locally.');
      } else if (tool.id === 'delete-pages') {
        const keepIndices = thumbs
          .map((t) => t.sourceIndex)
          .filter((idx) => !selectedPages.has(idx));
        if (keepIndices.length === 0) {
          setError('Keep at least one page in the document.');
          setBusy(false);
          return;
        }
        const bytes = await extractSpecificPages(activeFile, keepIndices);
        downloadBytes(bytes, `${base}-trimmed.pdf`);
        setStatusMessage(
          `Removed ${selectedPages.size} page(s). Exported ${keepIndices.length} remaining page(s).`
        );
      } else if (tool.id === 'extract-pages') {
        const picked = Array.from(selectedPages).sort((a, b) => a - b);
        if (picked.length === 0) {
          setError('Select at least one page to extract.');
          setBusy(false);
          return;
        }
        const bytes = await extractSpecificPages(activeFile, picked);
        downloadBytes(bytes, `${base}-extracted.pdf`);
        setStatusMessage(`Extracted ${picked.length} page(s) into a new PDF.`);
      } else if (tool.id === 'organize-pages') {
        const bytes = await organizePdfPages(
          activeFile,
          thumbs.map((t) => ({
            sourceIndex: t.sourceIndex,
            rotationDelta: t.rotationDelta,
          }))
        );
        downloadBytes(bytes, `${base}-organized.pdf`);
        setStatusMessage(`Saved organized PDF (${thumbs.length} pages).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF processing failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-[#A5B4FC]" />
            <span className="max-w-[200px] truncate text-sm font-medium text-white">
              {activeFile.name}
            </span>
            <span className="font-mono text-xs tabular-nums text-[#A3A3A3]">
              ({thumbs.length} {thumbs.length === 1 ? 'page' : 'pages'})
            </span>
          </div>

          {tool.id === 'split-pdf' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] p-0.5">
                <button
                  type="button"
                  onClick={() => setSplitMode('range')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium ${
                    splitMode === 'range'
                      ? 'bg-[#2A2A2A] text-white'
                      : 'text-[#A3A3A3] hover:text-white'
                  }`}
                >
                  Page Range
                </button>
                <button
                  type="button"
                  onClick={() => setSplitMode('all')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium ${
                    splitMode === 'all'
                      ? 'bg-[#2A2A2A] text-white'
                      : 'text-[#A3A3A3] hover:text-white'
                  }`}
                >
                  Split Every Page
                </button>
              </div>
              {splitMode === 'range' && (
                <input
                  type="text"
                  value={rangeInput}
                  onChange={(e) => handleRangeChange(e.target.value)}
                  placeholder="e.g., 1-2, 4"
                  aria-label="Page range"
                  className="h-8 w-36 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 font-mono text-xs text-white focus:border-[#6366F1] focus:outline-none"
                />
              )}
            </div>
          )}

          {tool.id === 'rotate-pdf' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => rotateAll(-90)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 py-1.5 text-xs text-[#D4D4D4] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>All Left</span>
              </button>
              <button
                type="button"
                onClick={() => rotateAll(90)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 py-1.5 text-xs text-[#D4D4D4] hover:text-white"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>All Right</span>
              </button>
            </div>
          )}

          {tool.id === 'extract-pages' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedPages(new Set(thumbs.map((t) => t.sourceIndex)))}
                className="cursor-pointer rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 py-1 text-xs text-[#D4D4D4] hover:text-white"
              >
                All
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedPages(
                    new Set(thumbs.filter((_, i) => i % 2 === 0).map((t) => t.sourceIndex))
                  )
                }
                className="cursor-pointer rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 py-1 text-xs text-[#D4D4D4] hover:text-white"
              >
                Odd
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelectedPages(
                    new Set(thumbs.filter((_, i) => i % 2 === 1).map((t) => t.sourceIndex))
                  )
                }
                className="cursor-pointer rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 py-1 text-xs text-[#D4D4D4] hover:text-white"
              >
                Even
              </button>
              <button
                type="button"
                onClick={() => setSelectedPages(new Set())}
                className="cursor-pointer rounded-md border border-[var(--ts-border)] bg-[#2A2A2A] px-2.5 py-1 text-xs text-[#D4D4D4] hover:text-white"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetCurrentFile}
            className="cursor-pointer rounded-lg border border-[var(--ts-border)] bg-[#2A2A2A] px-3 py-2 text-xs text-[#D4D4D4] hover:text-white"
          >
            Change File
          </button>
          <button
            type="button"
            disabled={busy || loadingThumbs}
            onClick={handleExportPageTool}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4F46E5] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{busy ? 'Processing…' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Thumbnail Grid */}
      {loadingThumbs ? (
        <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] text-sm text-[#D4D4D4]">
          Rendering PDF page previews locally…
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {thumbs.map((item, idx) => {
            const isSelectable =
              tool.id === 'split-pdf' ||
              tool.id === 'delete-pages' ||
              tool.id === 'extract-pages';
            const isSelected = selectedPages.has(item.sourceIndex);
            const isMarkedDelete = tool.id === 'delete-pages' && isSelected;

            return (
              <div
                key={item.id}
                onClick={() => {
                  if (isSelectable && !(tool.id === 'split-pdf' && splitMode === 'all')) {
                    togglePageSelection(item.sourceIndex);
                  }
                }}
                className={`group flex flex-col overflow-hidden rounded-xl border bg-[var(--ts-bg-surface-alt)] transition-colors ${
                  isSelectable ? 'cursor-pointer' : ''
                } ${
                  isMarkedDelete
                    ? 'border-red-500/70 bg-red-500/5'
                    : isSelected
                      ? 'border-[#6366F1] bg-[#6366F1]/15'
                      : 'border-[var(--ts-border)] hover:border-[#5A5A5A]'
                }`}
              >
                <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden bg-[#1D1D1D] p-3">
                  <img
                    src={item.dataUrl}
                    alt={`Page ${idx + 1}`}
                    style={{
                      transform: `rotate(${item.rotationDelta}deg)`,
                    }}
                    className={`max-h-full max-w-full object-contain shadow transition-transform duration-200 ${
                      isMarkedDelete ? 'opacity-40' : ''
                    }`}
                  />

                  <span className="absolute left-2 top-2 rounded bg-[#2A2A2A]/90 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#D4D4D4]">
                    Page {idx + 1}
                  </span>

                  {isSelected && (
                    <span
                      className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-white ${
                        isMarkedDelete ? 'bg-red-500' : 'bg-[#6366F1]'
                      }`}
                    >
                      {isMarkedDelete ? (
                        <Trash2 className="h-3.5 w-3.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </span>
                  )}
                </div>

                {(tool.id === 'rotate-pdf' || tool.id === 'organize-pages') && (
                  <div className="flex items-center justify-between gap-1 border-t border-[var(--ts-border)] px-2 py-2">
                    <span className="font-mono text-[11px] tabular-nums text-[#A3A3A3]">
                      {item.rotationDelta}°
                    </span>
                    <div className="flex items-center gap-1">
                      {tool.id === 'organize-pages' && (
                        <>
                          <button
                            type="button"
                            aria-label="Move page earlier"
                            disabled={idx === 0}
                            onClick={() => moveThumb(idx, -1)}
                            className="rounded p-1 text-[#D4D4D4] hover:bg-[#2A2A2A] hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5 -rotate-90" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move page later"
                            disabled={idx === thumbs.length - 1}
                            onClick={() => moveThumb(idx, 1)}
                            className="rounded p-1 text-[#D4D4D4] hover:bg-[#2A2A2A] hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5 -rotate-90" />
                          </button>
                          <button
                            type="button"
                            aria-label="Duplicate page"
                            onClick={() => duplicateThumb(idx)}
                            className="rounded p-1 text-[#D4D4D4] hover:bg-[#2A2A2A] hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        aria-label="Rotate page left"
                        onClick={() => rotateSingle(item.id, -90)}
                        className="rounded p-1 text-[#D4D4D4] hover:bg-[#2A2A2A] hover:text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Rotate page right"
                        onClick={() => rotateSingle(item.id, 90)}
                        className="rounded p-1 text-[#D4D4D4] hover:bg-[#2A2A2A] hover:text-white"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      {tool.id === 'organize-pages' && (
                        <button
                          type="button"
                          aria-label="Delete page"
                          onClick={() => removeThumb(item.id)}
                          className="rounded p-1 text-[#D4D4D4] hover:bg-[#2A2A2A] hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
      {statusMessage && <p className="text-xs text-emerald-400">{statusMessage}</p>}
    </div>
  );
}
