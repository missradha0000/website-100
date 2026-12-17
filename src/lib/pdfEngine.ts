import {
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';
import { zip as fflateZip } from 'fflate';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  canvasToBlobUrl,
  downloadBytesAndCleanup,
  releaseCanvas,
  yieldToMainFrame,
} from './perfUtils';
import { dispatchPdfWorkerTask } from './pdfWorkerClient';
import type {
  WorkerCreateFormFieldItem,
  WorkerFlatAnnotationItem,
  WorkerFormFieldDescriptor,
  WorkerFormFieldKind,
  WorkerFormFieldValueInput,
  WorkerFormWidgetRect,
  WorkerPdfMetadataInput,
  WorkerPdfMetadataSnapshot,
  WorkerRemoveMetadataOptions,
} from '../workers/pdfOperations.worker';

export type PdfFormFieldKind = WorkerFormFieldKind;
export type PdfFormWidgetRect = WorkerFormWidgetRect;
export type PdfFormFieldDescriptor = WorkerFormFieldDescriptor;
export type PdfFormFieldValueInput = WorkerFormFieldValueInput;
export type PdfFlatAnnotationItem = WorkerFlatAnnotationItem;
export type PdfCreateFormFieldItem = WorkerCreateFormFieldItem;
export type PdfMetadataSnapshot = WorkerPdfMetadataSnapshot;
export type PdfMetadataInput = WorkerPdfMetadataInput;
export type RemovePdfMetadataOptions = WorkerRemoveMetadataOptions;

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type DetectedFontFamily = 'helvetica' | 'times' | 'courier';

export interface EditableTextBlock {
  id: string;
  pageIndex: number; // 0-based
  originalText: string;
  text: string;
  /** PDF coordinate space (points, origin bottom-left) */
  pdfX: number;
  pdfY: number;
  pdfWidth: number;
  pdfHeight: number;
  /** Original PDF coordinates preserved so masking covers old text if moved */
  origPdfX?: number;
  origPdfY?: number;
  origPdfWidth?: number;
  origPdfHeight?: number;
  /** Detected typography */
  fontFamily: DetectedFontFamily;
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  isUnderline?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  lineHeight?: number;
  direction?: 'ltr' | 'rtl';
  /** Hex RGB colors */
  textColor: string;
  bgColor: string;
  /** Controls whether a background cover box is drawn behind the text */
  hasBgMask?: boolean;
  isCustom?: boolean;
}

export interface RenderedPageMeta {
  pageIndex: number;
  totalPages: number;
  pdfWidth: number;
  pdfHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  scale: number;
  textBlocks: EditableTextBlock[];
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadBytes(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/pdf'
): void {
  downloadBytesAndCleanup(bytes, filename, mimeType);
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function getPdfPageCount(file: File): Promise<number> {
  const buf = await file.arrayBuffer();
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  return doc.getPageCount();
}

export interface InspectedPdfInfo {
  pageCount: number;
}

/**
 * Strictly validates a PDF file off the main thread via Web Worker (with graceful main-thread fallback).
 * Surfaces clear, actionable messages for password-encrypted or corrupted PDFs.
 */
export async function inspectPdfFile(file: File): Promise<InspectedPdfInfo> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes) and cannot be processed.`);
  }

  const buf = await file.arrayBuffer();

  // Attempt background Web Worker inspection first (transfers ArrayBuffer with zero copy)
  const workerCopy = buf.slice(0);
  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'inspectPdf',
      fileName: file.name,
      fileSize: file.size,
      buffer: workerCopy,
    },
    transfer: [workerCopy],
  }));

  if (workerRes && workerRes.type === 'inspectPdf') {
    return { pageCount: workerRes.pageCount };
  }

  // Graceful main-thread fallback if Web Workers are unavailable
  const headerBytes = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength));
  let headerAscii = '';
  for (let i = 0; i < headerBytes.length; i++) {
    headerAscii += String.fromCharCode(headerBytes[i]);
  }
  if (!headerAscii.includes('%PDF-')) {
    throw new Error(`"${file.name}" is not a valid PDF document.`);
  }

  try {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: false });
    const pageCount = doc.getPageCount();
    if (pageCount < 1) {
      throw new Error(`"${file.name}" contains no readable pages.`);
    }
    return { pageCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${file.name}" is password-protected or encrypted. Unlock it first before processing.`
      );
    }
    if (msg.startsWith(`"${file.name}"`)) {
      throw err;
    }
    throw new Error(
      `"${file.name}" appears to be corrupted or uses an unsupported PDF structure.`
    );
  }
}

export async function renderPdfThumbnails(
  file: File,
  scale = 0.45,
  options?: {
    batchSize?: number;
    targetWidthPx?: number;
    pageIndices?: number[];
    /** When true (default), emits compact blob: Object URLs instead of large base64 strings. */
    useBlobUrl?: boolean;
    onBatchRendered?: (
      batch: { pageIndex: number; dataUrl: string; width: number; height: number }[]
    ) => void;
    shouldCancel?: () => boolean;
  }
): Promise<{ pageIndex: number; dataUrl: string; width: number; height: number }[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const results: { pageIndex: number; dataUrl: string; width: number; height: number }[] = [];
  const batchSize = options?.batchSize ?? 6;
  const useBlobUrl = options?.useBlobUrl ?? true;
  let pendingBatch: { pageIndex: number; dataUrl: string; width: number; height: number }[] = [];

  try {
    const pdf = await loadingTask.promise;
    const indicesToRender =
      options?.pageIndices && options.pageIndices.length > 0
        ? options.pageIndices.filter((idx) => idx >= 0 && idx < pdf.numPages)
        : Array.from({ length: pdf.numPages }, (_, idx) => idx);

    for (const pageIdx of indicesToRender) {
      if (options?.shouldCancel?.()) break;
      const page = await pdf.getPage(pageIdx + 1);
      const canvas = document.createElement('canvas');
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const effectiveScale = options?.targetWidthPx
          ? Math.min(1.25, Math.max(0.55, options.targetWidthPx / Math.max(baseViewport.width, 1)))
          : scale;
        const viewport = page.getViewport({ scale: effectiveScale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        }
        const renderedUrl = useBlobUrl
          ? await canvasToBlobUrl(canvas, 'image/jpeg', 0.88)
          : canvas.toDataURL('image/png');
        const entry = {
          pageIndex: pageIdx,
          dataUrl: renderedUrl,
          width: viewport.width,
          height: viewport.height,
        };
        results.push(entry);
        pendingBatch.push(entry);
      } finally {
        // Release GPU/RAM canvas backing buffer and pdf.js page resources immediately
        releaseCanvas(canvas);
        try {
          page.cleanup();
        } catch {
          // ignore
        }
      }

      if (pendingBatch.length >= batchSize && options?.onBatchRendered) {
        options.onBatchRendered(pendingBatch);
        pendingBatch = [];
        await yieldToMainFrame();
      }
    }

    if (pendingBatch.length > 0 && options?.onBatchRendered && !options?.shouldCancel?.()) {
      options.onBatchRendered(pendingBatch);
      await yieldToMainFrame();
    }
  } finally {
    await loadingTask.destroy();
  }

  return results;
}

export async function renderSinglePdfPage(
  file: File,
  pageIndex: number,
  scale = 1.85,
  targetWidthPx = 1550,
  useBlobUrl = true
): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const canvas = document.createElement('canvas');
  try {
    const pdf = await loadingTask.promise;
    const clampedPageNum = Math.min(Math.max(1, pageIndex + 1), pdf.numPages);
    const page = await pdf.getPage(clampedPageNum);
    try {
      const baseViewport = page.getViewport({ scale: 1 });
      const adaptiveScale = Math.min(
        2.5,
        Math.max(scale, targetWidthPx / Math.max(baseViewport.width, 1))
      );
      const viewport = page.getViewport({ scale: adaptiveScale });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      }
      return useBlobUrl
        ? await canvasToBlobUrl(canvas, 'image/jpeg', 0.92)
        : canvas.toDataURL('image/png');
    } finally {
      try {
        page.cleanup();
      } catch {
        // ignore
      }
    }
  } finally {
    releaseCanvas(canvas);
    await loadingTask.destroy();
  }
}

export interface RenderedPagePreviewMeta {
  url: string;
  pdfWidth: number;
  pdfHeight: number;
}

export async function renderSinglePdfPageWithMeta(
  file: File,
  pageIndex: number,
  scale = 1.5,
  targetWidthPx = 960
): Promise<RenderedPagePreviewMeta> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const canvas = document.createElement('canvas');
  try {
    const pdf = await loadingTask.promise;
    const clampedPageNum = Math.min(Math.max(1, pageIndex + 1), pdf.numPages);
    const page = await pdf.getPage(clampedPageNum);
    try {
      const baseViewport = page.getViewport({ scale: 1 });
      const adaptiveScale = Math.min(
        2.2,
        Math.max(scale, targetWidthPx / Math.max(baseViewport.width, 1))
      );
      const viewport = page.getViewport({ scale: adaptiveScale });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      }
      const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.9);
      return {
        url,
        pdfWidth: baseViewport.width,
        pdfHeight: baseViewport.height,
      };
    } finally {
      try {
        page.cleanup();
      } catch {
        // ignore
      }
    }
  } finally {
    releaseCanvas(canvas);
    await loadingTask.destroy();
  }
}

export interface WatermarkCanvasMeta {
  pageIndex: number;
  totalPages: number;
  pdfWidth: number;
  pdfHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  scale: number;
}

/**
 * Renders ONLY the requested active page onto a visible <canvas> via pdfjs-dist Web Worker
 * with cancellation checks and automatic cleanup for zero-lag multi-hundred-page previews.
 */
export async function renderWatermarkPreviewPage(
  source: File | Uint8Array,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale = 1.25,
  options?: { shouldCancel?: () => boolean }
): Promise<WatermarkCanvasMeta> {
  const dataCopy =
    source instanceof File
      ? new Uint8Array(await source.arrayBuffer())
      : new Uint8Array(source);

  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  let page: pdfjsLib.PDFPageProxy | null = null;

  try {
    let pdf: pdfjsLib.PDFDocumentProxy;
    try {
      pdf = await loadingTask.promise;
    } catch (loadErr) {
      const errName =
        loadErr && typeof loadErr === 'object' && 'name' in loadErr
          ? String((loadErr as { name?: unknown }).name)
          : '';
      const errMsg = loadErr instanceof Error ? loadErr.message : '';
      if (
        errName === 'PasswordException' ||
        /password/i.test(errMsg) ||
        /encrypted/i.test(errMsg)
      ) {
        throw new Error(
          'This PDF is locked with a password. Unlock it first before adding a watermark.'
        );
      }
      throw new Error(
        'This file could not be opened as a valid PDF document.'
      );
    }

    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    const totalPages = pdf.numPages;
    const clampedPageNum = Math.min(Math.max(1, pageIndex + 1), totalPages);
    page = await pdf.getPage(clampedPageNum);
    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    const baseViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });

    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas 2D context.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    return {
      pageIndex: clampedPageNum - 1,
      totalPages,
      pdfWidth: baseViewport.width,
      pdfHeight: baseViewport.height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      scale,
    };
  } finally {
    if (page) {
      try {
        page.cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore destroy errors
    }
  }
}

export interface StampPreviewSession {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  totalPages: number;
  destroy: () => Promise<void>;
}

/**
 * Opens a cached pdfjs-dist Web Worker document session with local standard fonts & CMaps
 * so standard-font and Unicode PDFs render visibly on the Add Stamps canvas.
 */
export async function openStampPreviewSession(
  file: File
): Promise<StampPreviewSession> {
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }

  const dataCopy = new Uint8Array(await file.arrayBuffer());
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  const standardFontDataUrl = origin
    ? `${origin}/pdfjs/standard_fonts/`
    : '/pdfjs/standard_fonts/';
  const cMapUrl = origin ? `${origin}/pdfjs/cmaps/` : '/pdfjs/cmaps/';

  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    standardFontDataUrl,
    cMapUrl,
    cMapPacked: true,
    useSystemFonts: true,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    return {
      pdfDoc,
      totalPages: pdfDoc.numPages,
      destroy: async () => {
        try {
          await loadingTask.destroy();
        } catch {
          // ignore destroy errors
        }
      },
    };
  } catch (loadErr) {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore destroy errors
    }
    const errName =
      loadErr && typeof loadErr === 'object' && 'name' in loadErr
        ? String((loadErr as { name?: unknown }).name)
        : '';
    const errMsg = loadErr instanceof Error ? loadErr.message : '';
    if (
      errName === 'PasswordException' ||
      /password/i.test(errMsg) ||
      /encrypted/i.test(errMsg)
    ) {
      throw new Error(
        'This PDF is locked with a password. Unlock it first before adding stamps.'
      );
    }
    throw new Error(
      errMsg
        ? `Could not open PDF preview: ${errMsg}`
        : 'This file could not be opened as a valid PDF document.'
    );
  }
}

/**
 * Renders ONLY the active page onto the visible <canvas> via pdfjs-dist with explicit
 * cancellation support, HiDPI scaling, and page.cleanup() buffer release.
 */
export async function renderStampSessionPage(
  session: StampPreviewSession,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale = 1.15,
  options?: {
    shouldCancel?: () => boolean;
    onRenderTask?: (task: pdfjsLib.RenderTask | null) => void;
  }
): Promise<WatermarkCanvasMeta> {
  const clampedPageNum = Math.min(
    Math.max(1, pageIndex + 1),
    session.totalPages
  );
  const page = await session.pdfDoc.getPage(clampedPageNum);

  try {
    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    const baseViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });
    const dpr =
      typeof window !== 'undefined'
        ? Math.min(2, Math.max(1, window.devicePixelRatio || 1))
        : 1;

    const cssWidth = Math.max(1, Math.floor(viewport.width));
    const cssHeight = Math.max(1, Math.floor(viewport.height));
    canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
    canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    const ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas 2D context.');
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const renderTask = page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      background: '#ffffff',
    });
    options?.onRenderTask?.(renderTask);

    try {
      await renderTask.promise;
    } catch (renderErr) {
      const rName =
        renderErr && typeof renderErr === 'object' && 'name' in renderErr
          ? String((renderErr as { name?: unknown }).name)
          : '';
      if (rName === 'RenderingCancelledException' || options?.shouldCancel?.()) {
        throw new Error('PAGE_RENDER_CANCELLED');
      }
      throw renderErr;
    } finally {
      options?.onRenderTask?.(null);
    }

    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    return {
      pageIndex: clampedPageNum - 1,
      totalPages: session.totalPages,
      pdfWidth: baseViewport.width,
      pdfHeight: baseViewport.height,
      viewportWidth: cssWidth,
      viewportHeight: cssHeight,
      scale,
    };
  } finally {
    try {
      page.cleanup();
    } catch {
      // ignore cleanup errors
    }
  }
}

function classifyFont(fontName: string, styleFamily?: string): {
  family: DetectedFontFamily;
  isBold: boolean;
  isItalic: boolean;
} {
  const combined = `${fontName} ${styleFamily ?? ''}`.toLowerCase();
  const isBold = /bold|black|heavy|semibold|demi|700|800/.test(combined);
  const isItalic = /italic|oblique/.test(combined);
  let family: DetectedFontFamily = 'helvetica';
  if (/courier|mono|consolas|menlo|code|typewriter/.test(combined)) {
    family = 'courier';
  } else if (/times|serif|georgia|garamond|cambria|palatino|minion/.test(combined) && !/sans/.test(combined)) {
    family = 'times';
  }
  return { family, isBold, isItalic };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgbFraction(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function sampleRegionColors(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  leftPx: number,
  topPx: number,
  widthPx: number,
  heightPx: number
): { bgColor: string; textColor: string } {
  const sx = Math.max(0, Math.floor(leftPx - 2));
  const sy = Math.max(0, Math.floor(topPx - 2));
  const sw = Math.min(canvasWidth - sx, Math.max(4, Math.ceil(widthPx + 4)));
  const sh = Math.min(canvasHeight - sy, Math.max(4, Math.ceil(heightPx + 4)));

  if (sw <= 0 || sh <= 0) {
    return { bgColor: '#ffffff', textColor: '#18181b' };
  }

  try {
    const img = ctx.getImageData(sx, sy, sw, sh).data;
    // Sample edge pixels for background color
    const borderSamples: [number, number, number][] = [];
    for (let x = 0; x < sw; x += Math.max(1, Math.floor(sw / 12))) {
      const topIdx = x * 4;
      const botIdx = ((sh - 1) * sw + x) * 4;
      borderSamples.push([img[topIdx], img[topIdx + 1], img[topIdx + 2]]);
      borderSamples.push([img[botIdx], img[botIdx + 1], img[botIdx + 2]]);
    }

    let bgR = 255;
    let bgG = 255;
    let bgB = 255;
    if (borderSamples.length > 0) {
      bgR = borderSamples.reduce((acc, c) => acc + c[0], 0) / borderSamples.length;
      bgG = borderSamples.reduce((acc, c) => acc + c[1], 0) / borderSamples.length;
      bgB = borderSamples.reduce((acc, c) => acc + c[2], 0) / borderSamples.length;
    }

    // Find pixel with greatest contrast against background for estimated text color
    let bestDist = -1;
    let fgR = 24;
    let fgG = 24;
    let fgB = 27;
    const step = Math.max(1, Math.floor((sw * sh) / 300));
    for (let i = 0; i < sw * sh; i += step) {
      const idx = i * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
      if (dist > bestDist) {
        bestDist = dist;
        fgR = r;
        fgG = g;
        fgB = b;
      }
    }

    if (bestDist < 45) {
      const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
      if (bgLum < 128) {
        fgR = 255;
        fgG = 255;
        fgB = 255;
      } else {
        fgR = 24;
        fgG = 24;
        fgB = 27;
      }
    }

    return {
      bgColor: rgbToHex(bgR, bgG, bgB),
      textColor: rgbToHex(fgR, fgG, fgB),
    };
  } catch {
    return { bgColor: '#ffffff', textColor: '#18181b' };
  }
}

export async function renderPageAndExtractText(
  source: File | Uint8Array,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale = 1.4,
  options?: { shouldCancel?: () => boolean }
): Promise<RenderedPageMeta> {
  const dataCopy =
    source instanceof File
      ? new Uint8Array(await source.arrayBuffer())
      : new Uint8Array(source);

  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  let page: pdfjsLib.PDFPageProxy | null = null;

  try {
    let pdf: pdfjsLib.PDFDocumentProxy;
    try {
      pdf = await loadingTask.promise;
    } catch (loadErr) {
      const errName =
        loadErr && typeof loadErr === 'object' && 'name' in loadErr
          ? String((loadErr as { name?: unknown }).name)
          : '';
      const errMsg = loadErr instanceof Error ? loadErr.message : '';
      if (
        errName === 'PasswordException' ||
        /password/i.test(errMsg) ||
        /encrypted/i.test(errMsg)
      ) {
        throw new Error(
          'This PDF is locked with a password. Unlock it first before editing text.'
        );
      }
      throw new Error(
        'This file could not be opened as a valid PDF document.'
      );
    }

    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    const totalPages = pdf.numPages;
    const clampedPageNum = Math.min(Math.max(1, pageIndex + 1), totalPages);
    page = await pdf.getPage(clampedPageNum);
    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    const baseViewport = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });

    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Could not initialize canvas 2D context.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }

    const textContent = await page.getTextContent();
    if (options?.shouldCancel?.()) {
      throw new Error('PAGE_RENDER_CANCELLED');
    }
    const styles = textContent.styles as Record<string, { fontFamily?: string } | undefined>;

    const resolvedFontMetaCache = new Map<
      string,
      { family: DetectedFontFamily; isBold: boolean; isItalic: boolean }
    >();

    const getResolvedFontMeta = (fontKey: string) => {
      const cached = resolvedFontMetaCache.get(fontKey);
      if (cached) return cached;

      const styleMeta = styles[fontKey];
      let realFontName = fontKey;
      try {
        if (fontKey && page && page.commonObjs.has(fontKey)) {
          const fontObj = page.commonObjs.get(fontKey) as
            | { name?: string }
            | undefined;
          if (fontObj?.name) {
            realFontName = `${fontKey} ${fontObj.name}`;
          }
        }
      } catch {
        // Ignore if font descriptor is unavailable on commonObjs
      }

      const classified = classifyFont(realFontName, styleMeta?.fontFamily);
      resolvedFontMetaCache.set(fontKey, classified);
      return classified;
    };

    interface RawRun {
      str: string;
      x: number;
      y: number;
      width: number;
      fontSize: number;
      fontFamily: DetectedFontFamily;
      isBold: boolean;
      isItalic: boolean;
    }

    const runs: RawRun[] = [];
    for (let i = 0; i < textContent.items.length; i++) {
      const item = textContent.items[i];
      if (!('str' in item) || !item.str || !item.str.trim()) continue;
      const t = item.transform;
      const fontSize = Math.max(6, Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 12);
      const x = t[4];
      const y = t[5];
      const width = Math.max(item.width || item.str.length * fontSize * 0.52, fontSize * 0.6);
      const { family, isBold, isItalic } = getResolvedFontMeta(item.fontName || '');
      runs.push({
        str: item.str,
        x,
        y,
        width,
        fontSize,
        fontFamily: family,
        isBold,
        isItalic,
      });
      if ((i + 1) % 250 === 0) {
        await yieldToMainFrame();
        if (options?.shouldCancel?.()) {
          throw new Error('PAGE_RENDER_CANCELLED');
        }
      }
    }

    // Group adjacent horizontal runs on the same line into clean editable blocks
    runs.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
      return a.x - b.x;
    });

    const grouped: RawRun[][] = [];
    for (const run of runs) {
      const lastGroup = grouped[grouped.length - 1];
      if (lastGroup) {
        const prev = lastGroup[lastGroup.length - 1];
        const sameLine = Math.abs(prev.y - run.y) <= Math.max(3, prev.fontSize * 0.35);
        const sameStyle =
          prev.fontFamily === run.fontFamily &&
          prev.isBold === run.isBold &&
          Math.abs(prev.fontSize - run.fontSize) <= 1.5;
        const gap = run.x - (prev.x + prev.width);
        if (sameLine && sameStyle && gap >= -4 && gap <= prev.fontSize * 1.6) {
          lastGroup.push(run);
          continue;
        }
      }
      grouped.push([run]);
    }

    const textBlocks: EditableTextBlock[] = [];
    for (let idx = 0; idx < grouped.length; idx++) {
      if (options?.shouldCancel?.()) {
        throw new Error('PAGE_RENDER_CANCELLED');
      }

      const group = grouped[idx];
      const first = group[0];
      const last = group[group.length - 1];
      let text = '';
      group.forEach((r, rIdx) => {
        if (rIdx > 0) {
          const prev = group[rIdx - 1];
          const gap = r.x - (prev.x + prev.width);
          if (gap > r.fontSize * 0.18 && !text.endsWith(' ') && !r.str.startsWith(' ')) {
            text += ' ';
          }
        }
        text += r.str;
      });

      const pdfX = first.x;
      const pdfY = first.y;
      const pdfWidth = Math.max(last.x + last.width - first.x, first.fontSize);
      const pdfHeight = first.fontSize * 1.25;

      // Map PDF box to canvas pixel coordinates for color sampling
      const leftPx = pdfX * scale;
      const topPx = (baseViewport.height - pdfY - first.fontSize) * scale;
      const widthPx = pdfWidth * scale;
      const heightPx = pdfHeight * scale;
      const { bgColor, textColor } = sampleRegionColors(
        ctx,
        canvas.width,
        canvas.height,
        leftPx,
        topPx,
        widthPx,
        heightPx
      );

      textBlocks.push({
        id: `p${pageIndex}-b${idx}`,
        pageIndex,
        originalText: text,
        text,
        pdfX,
        pdfY,
        pdfWidth,
        pdfHeight,
        origPdfX: pdfX,
        origPdfY: pdfY,
        origPdfWidth: pdfWidth,
        origPdfHeight: pdfHeight,
        fontFamily: first.fontFamily,
        fontSize: Math.round(first.fontSize * 10) / 10,
        isBold: first.isBold,
        isItalic: first.isItalic,
        textColor,
        bgColor,
        hasBgMask: true,
      });

      if ((idx + 1) % 35 === 0) {
        await yieldToMainFrame();
      }
    }

    return {
      pageIndex,
      totalPages,
      pdfWidth: baseViewport.width,
      pdfHeight: baseViewport.height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      scale,
      textBlocks,
    };
  } finally {
    if (page) {
      try {
        page.cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore destroy errors
    }
  }
}

function resolveStandardFont(
  family: DetectedFontFamily,
  isBold: boolean,
  isItalic: boolean
): StandardFonts {
  if (family === 'times') {
    if (isBold && isItalic) return StandardFonts.TimesRomanBoldItalic;
    if (isBold) return StandardFonts.TimesRomanBold;
    if (isItalic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === 'courier') {
    if (isBold && isItalic) return StandardFonts.CourierBoldOblique;
    if (isBold) return StandardFonts.CourierBold;
    if (isItalic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (isBold && isItalic) return StandardFonts.HelveticaBoldOblique;
  if (isBold) return StandardFonts.HelveticaBold;
  if (isItalic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

function sanitizeLineForWinAnsiFallback(
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  line: string
): string {
  try {
    font.encodeText(line);
    return line;
  } catch {
    let safe = '';
    for (const ch of line) {
      try {
        font.encodeText(ch);
        safe += ch;
      } catch {
        safe += ' ';
      }
    }
    return safe;
  }
}

export async function exportEditedPdf(
  source: File | Uint8Array,
  modifiedBlocks: EditableTextBlock[]
): Promise<Uint8Array> {
  const fileName = source instanceof File ? source.name : 'document.pdf';
  const rawBuffer =
    source instanceof File
      ? await source.arrayBuffer()
      : source.slice().buffer;

  // Attempt background Web Worker export via Transferable ArrayBuffer
  const workerBuffer = rawBuffer.slice(0);
  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'editPdfText',
      fileName,
      buffer: workerBuffer,
      blocks: modifiedBlocks.map((b) => ({
        pageIndex: b.pageIndex,
        text: b.text,
        pdfX: b.pdfX,
        pdfY: b.pdfY,
        pdfWidth: b.pdfWidth,
        pdfHeight: b.pdfHeight,
        origPdfX: b.origPdfX,
        origPdfY: b.origPdfY,
        origPdfWidth: b.origPdfWidth,
        origPdfHeight: b.origPdfHeight,
        fontFamily: b.fontFamily,
        fontSize: b.fontSize,
        isBold: b.isBold,
        isItalic: b.isItalic,
        isUnderline: b.isUnderline,
        textAlign: b.textAlign,
        letterSpacing: b.letterSpacing,
        lineHeight: b.lineHeight,
        direction: b.direction,
        textColor: b.textColor,
        bgColor: b.bgColor,
        hasBgMask: b.hasBgMask,
        isCustom: b.isCustom,
      })),
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'editPdfText') {
    return new Uint8Array(workerRes.buffer);
  }

  // Graceful main-thread fallback with periodic UI yielding
  const doc = await PDFDocument.load(rawBuffer, { ignoreEncryption: true });
  const pages = doc.getPages();
  const fontCache = new Map<StandardFonts, Awaited<ReturnType<PDFDocument['embedFont']>>>();

  const getFont = async (sf: StandardFonts) => {
    const existing = fontCache.get(sf);
    if (existing) return existing;
    const embedded = await doc.embedFont(sf);
    fontCache.set(sf, embedded);
    return embedded;
  };

  for (let i = 0; i < modifiedBlocks.length; i++) {
    const block = modifiedBlocks[i];
    const page = pages[block.pageIndex];
    if (!page) continue;

    const size = Math.max(6, Math.min(96, block.fontSize || 12));

    if (!block.isCustom && block.hasBgMask !== false) {
      const bg = hexToRgbFraction(block.bgColor || '#ffffff');
      const coverX = block.origPdfX ?? block.pdfX;
      const coverY = block.origPdfY ?? block.pdfY;
      const coverW = block.origPdfWidth ?? block.pdfWidth;
      const coverH = block.origPdfHeight ?? size * 1.38;
      page.drawRectangle({
        x: Math.max(0, coverX - 2),
        y: Math.max(0, coverY - size * 0.28),
        width: Math.max(12, coverW + 6),
        height: Math.max(coverH, size * 1.38),
        color: rgb(bg.r, bg.g, bg.b),
      });
    }

    if (block.isCustom && block.hasBgMask) {
      const bg = hexToRgbFraction(block.bgColor || '#ffffff');
      const boxWidth = Math.max(24, block.pdfWidth);
      const boxHeight = Math.max(size * 1.32, block.pdfHeight);
      const boxTopPdf = block.pdfY + size * 0.96;
      const boxBottomPdf = Math.max(0, boxTopPdf - boxHeight);
      page.drawRectangle({
        x: Math.max(0, block.pdfX - 2),
        y: boxBottomPdf,
        width: boxWidth + 4,
        height: boxHeight,
        color: rgb(bg.r, bg.g, bg.b),
      });
    }

    if (block.text.trim().length > 0) {
      const sf = resolveStandardFont(block.fontFamily, block.isBold, block.isItalic);
      const font = await getFont(sf);
      const fg = hexToRgbFraction(block.textColor || '#18181b');
      const color = rgb(fg.r, fg.g, fg.b);
      const lines = block.text.replace(/\r\n/g, '\n').split('\n');
      const lineStep = size * (block.lineHeight ?? 1.2);
      const tracking = block.letterSpacing ?? 0;
      const boxWidth = Math.max(24, block.pdfWidth);
      const effectiveAlign =
        block.textAlign ?? (block.direction === 'rtl' ? 'right' : 'left');

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const safeText = sanitizeLineForWinAnsiFallback(font, lines[lineIdx]);
        if (!safeText.length) continue;

        let lineWidth = 0;
        if (Math.abs(tracking) < 0.05) {
          lineWidth = font.widthOfTextAtSize(safeText, size);
        } else {
          for (let c = 0; c < safeText.length; c++) {
            lineWidth += font.widthOfTextAtSize(safeText[c], size);
            if (c < safeText.length - 1) lineWidth += tracking;
          }
        }

        let startX = block.pdfX;
        if (effectiveAlign === 'center') {
          startX = block.pdfX + Math.max(0, (boxWidth - lineWidth) / 2);
        } else if (effectiveAlign === 'right') {
          startX = block.pdfX + Math.max(0, boxWidth - lineWidth);
        }

        const lineY = block.pdfY - lineIdx * lineStep;

        if (Math.abs(tracking) < 0.05) {
          page.drawText(safeText, {
            x: startX,
            y: lineY,
            size,
            font,
            color,
          });
        } else {
          let cursorX = startX;
          for (let c = 0; c < safeText.length; c++) {
            const ch = safeText[c];
            page.drawText(ch, {
              x: cursorX,
              y: lineY,
              size,
              font,
              color,
            });
            cursorX += font.widthOfTextAtSize(ch, size) + tracking;
          }
        }

        if (block.isUnderline && lineWidth > 0) {
          page.drawLine({
            start: { x: startX, y: lineY - size * 0.14 },
            end: { x: startX + lineWidth, y: lineY - size * 0.14 },
            thickness: Math.max(0.6, size * 0.07),
            color,
          });
        }
      }
    }

    if ((i + 1) % 10 === 0) {
      await yieldToMainFrame();
    }
  }

  doc.setProducer('Tveezal Sutra');
  return doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });
}

export async function mergePdfFiles(files: File[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const buf = await file.arrayBuffer();
    const src = await PDFDocument.load(buf, { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copiedPages = await merged.copyPages(src, indices);
    copiedPages.forEach((p) => merged.addPage(p));
  }
  return merged.save();
}

export interface ParsedPageRangeResult {
  indices: number[];
  error: string | null;
}

/**
 * Parses an optional page-range expression like "1-3, 5" or "4, 2-1" into
 * 0-based page indices while preserving the user's chosen order.
 * Empty input includes every page in sequential order.
 */
export function parseOrderedPageRange(
  input: string,
  totalPages: number
): ParsedPageRangeResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      indices: Array.from({ length: totalPages }, (_, i) => i),
      error: null,
    };
  }

  const tokens = trimmed
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      indices: Array.from({ length: totalPages }, (_, i) => i),
      error: null,
    };
  }

  const indices: number[] = [];

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const pageNum = parseInt(token, 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          indices: [],
          error: `Page ${pageNum} is out of range (1–${totalPages}).`,
        };
      }
      indices.push(pageNum - 1);
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const startNum = parseInt(rangeMatch[1], 10);
      const endNum = parseInt(rangeMatch[2], 10);
      if (
        startNum < 1 ||
        startNum > totalPages ||
        endNum < 1 ||
        endNum > totalPages
      ) {
        return {
          indices: [],
          error: `Range "${token}" is out of range (1–${totalPages}).`,
        };
      }
      if (startNum <= endNum) {
        for (let p = startNum; p <= endNum; p++) {
          indices.push(p - 1);
        }
      } else {
        for (let p = startNum; p >= endNum; p--) {
          indices.push(p - 1);
        }
      }
      continue;
    }

    return {
      indices: [],
      error: `Invalid page syntax "${token}". Use formats like 1-3, 5.`,
    };
  }

  if (indices.length === 0) {
    return { indices: [], error: 'No pages selected.' };
  }

  return { indices, error: null };
}

export interface MergePageStep {
  fileId: string;
  file: File;
  pageIndex: number;
  rotationDelta?: number;
}

export interface AdvancedMergeOptions {
  /** Apply clean sequential decimal page labels (1, 2, 3...) to the merged catalog */
  sequentialPageLabels: boolean;
  /** Consolidate source document copies, strip redundant metadata, and compress object streams */
  optimizeOutput: boolean;
}

export interface AdvancedMergeResult {
  bytes: Uint8Array;
  totalPages: number;
  byteLength: number;
}

/**
 * Merges ordered page steps from one or more PDF files cleanly off the main thread in a Web Worker
 * (with automatic main-thread fallback). Loads each unique source file once and releases buffers promptly.
 */
export async function mergePdfDocumentsAdvanced(
  steps: MergePageStep[],
  options: AdvancedMergeOptions
): Promise<AdvancedMergeResult> {
  if (steps.length === 0) {
    throw new Error('Select at least one PDF page to merge.');
  }

  // Deduplicate source files so each PDF is read once into memory
  const uniqueFiles = new Map<string, File>();
  for (const step of steps) {
    if (!uniqueFiles.has(step.fileId)) {
      uniqueFiles.set(step.fileId, step.file);
    }
  }

  const sources: { fileId: string; fileName: string; buffer: ArrayBuffer }[] = [];
  const transferables: Transferable[] = [];
  for (const [fileId, file] of uniqueFiles.entries()) {
    const buffer = await file.arrayBuffer();
    sources.push({ fileId, fileName: file.name, buffer });
    transferables.push(buffer);
  }

  const workerSteps = steps.map((s) => ({
    fileId: s.fileId,
    pageIndex: s.pageIndex,
    rotationDelta: s.rotationDelta,
  }));

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'mergePdf',
      sources,
      steps: workerSteps,
      options,
    },
    transfer: transferables,
  }));

  if (workerRes && workerRes.type === 'mergePdf') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      totalPages: workerRes.totalPages,
      byteLength: workerRes.byteLength,
    };
  }

  // Graceful main-thread fallback if Web Workers are unavailable
  const merged = await PDFDocument.create();
  const loadedDocs = new Map<string, PDFDocument>();

  const getLoadedDoc = async (fileId: string, file: File): Promise<PDFDocument> => {
    const cached = loadedDocs.get(fileId);
    if (cached) return cached;
    const buf = await file.arrayBuffer();
    try {
      const doc = await PDFDocument.load(buf, { ignoreEncryption: false });
      loadedDocs.set(fileId, doc);
      return doc;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/encrypt/i.test(msg) || /password/i.test(msg)) {
        throw new Error(
          `"${file.name}" is password-protected or encrypted and cannot be merged.`
        );
      }
      throw new Error(
        `"${file.name}" could not be read. It may be corrupted or unsupported.`
      );
    }
  };

  let i = 0;
  let batchCounter = 0;
  while (i < steps.length) {
    const startStep = steps[i];
    const batch: MergePageStep[] = [startStep];
    let j = i + 1;
    while (j < steps.length && steps[j].fileId === startStep.fileId && batch.length < 16) {
      batch.push(steps[j]);
      j++;
    }

    const srcDoc = await getLoadedDoc(startStep.fileId, startStep.file);
    const maxPages = srcDoc.getPageCount();
    const batchIndices = batch.map((item) => {
      if (item.pageIndex < 0 || item.pageIndex >= maxPages) {
        throw new Error(
          `Page ${item.pageIndex + 1} does not exist in "${item.file.name}" (${maxPages} pages).`
        );
      }
      return item.pageIndex;
    });

    const copiedPages = await merged.copyPages(srcDoc, batchIndices);
    copiedPages.forEach((copiedPage, idx) => {
      const rot = batch[idx].rotationDelta ?? 0;
      if (rot !== 0) {
        const current = copiedPage.getRotation().angle;
        copiedPage.setRotation(degrees((current + rot + 360) % 360));
      }
      merged.addPage(copiedPage);
    });

    batchCounter++;
    if (batchCounter % 2 === 0) {
      await yieldToMainFrame();
    }
    i = j;
  }

  loadedDocs.clear();

  if (options.sequentialPageLabels) {
    try {
      const labelEntry = merged.context.obj({
        S: PDFName.of('D'),
        St: PDFNumber.of(1),
      });
      const numsArray = merged.context.obj([PDFNumber.of(0), labelEntry]);
      const pageLabelsDict = merged.context.obj({ Nums: numsArray });
      merged.catalog.set(PDFName.of('PageLabels'), pageLabelsDict);
    } catch {
      // Non-fatal if catalog page labels cannot be written
    }
  }

  if (options.optimizeOutput) {
    merged.setTitle('');
    merged.setAuthor('');
    merged.setSubject('');
    merged.setKeywords([]);
    merged.setCreator('Tveezal Sutra');
    merged.setProducer('Tveezal Sutra');
  } else {
    merged.setProducer('Tveezal Sutra');
  }

  const bytes = await merged.save({
    useObjectStreams: options.optimizeOutput,
    addDefaultPage: false,
    objectsPerTick: 100,
  });

  return {
    bytes,
    totalPages: merged.getPageCount(),
    byteLength: bytes.byteLength,
  };
}

export interface SplitRangeGroup {
  label: string;
  indices: number[];
}

export interface ParsedSplitRangesResult {
  groups: SplitRangeGroup[];
  flatIndices: number[];
  error: string | null;
}

/**
 * Parses comma-separated page ranges such as "1-3, 5, 7-9" into both grouped
 * ranges (for splitting each range into its own PDF) and a flat ordered index
 * list (for extracting into a single PDF), with clear validation errors.
 */
export function parseSplitRangeGroups(
  input: string,
  totalPages: number
): ParsedSplitRangesResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      groups: [],
      flatIndices: [],
      error: 'Enter at least one page or page range (e.g., 1-3, 5, 7-9).',
    };
  }

  const rawTokens = trimmed.split(',');
  const groups: SplitRangeGroup[] = [];
  const flatIndices: number[] = [];

  for (const raw of rawTokens) {
    const token = raw.trim();
    if (!token) {
      return {
        groups: [],
        flatIndices: [],
        error: 'Remove extra or trailing commas in your page range.',
      };
    }

    if (/^\d+$/.test(token)) {
      const pageNum = parseInt(token, 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          groups: [],
          flatIndices: [],
          error: `Page ${pageNum} is out of range (this PDF has ${totalPages} ${
            totalPages === 1 ? 'page' : 'pages'
          }).`,
        };
      }
      groups.push({ label: `page-${pageNum}`, indices: [pageNum - 1] });
      flatIndices.push(pageNum - 1);
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const startNum = parseInt(rangeMatch[1], 10);
      const endNum = parseInt(rangeMatch[2], 10);
      if (
        startNum < 1 ||
        startNum > totalPages ||
        endNum < 1 ||
        endNum > totalPages
      ) {
        return {
          groups: [],
          flatIndices: [],
          error: `Range "${token}" is out of range (valid pages: 1–${totalPages}).`,
        };
      }

      const indices: number[] = [];
      if (startNum <= endNum) {
        for (let p = startNum; p <= endNum; p++) {
          indices.push(p - 1);
        }
      } else {
        for (let p = startNum; p >= endNum; p--) {
          indices.push(p - 1);
        }
      }

      const label =
        startNum === endNum
          ? `page-${startNum}`
          : `pages-${startNum}-${endNum}`;
      groups.push({ label, indices });
      flatIndices.push(...indices);
      continue;
    }

    return {
      groups: [],
      flatIndices: [],
      error: `Invalid syntax "${token}". Use page numbers and ranges like 1-3, 5, 7-9.`,
    };
  }

  if (flatIndices.length === 0) {
    return {
      groups: [],
      flatIndices: [],
      error: 'Select at least one valid page to split.',
    };
  }

  return { groups, flatIndices, error: null };
}

/**
 * Formats a sorted set of 0-based page indices into a compact human-readable range string
 * such as "1-3, 5, 7-9".
 */
export function formatPageIndicesToRange(indices: number[]): string {
  const sorted = Array.from(new Set(indices)).sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const parts: string[] = [];
  let runStart = sorted[0];
  let runPrev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === runPrev + 1) {
      runPrev = curr;
    } else {
      parts.push(
        runStart === runPrev ? `${runStart + 1}` : `${runStart + 1}-${runPrev + 1}`
      );
      runStart = curr;
      runPrev = curr;
    }
  }
  parts.push(
    runStart === runPrev ? `${runStart + 1}` : `${runStart + 1}-${runPrev + 1}`
  );
  return parts.join(', ');
}

export interface SplitPdfOutputItem {
  filename: string;
  bytes: Uint8Array;
  pageCount: number;
  rangeLabel: string;
}

/**
 * Splits a single PDF into one or more output PDFs off the main thread in a Web Worker
 * (with automatic main-thread yielding fallback).
 */
export async function splitPdfByGroups(
  file: File,
  groups: { filename: string; rangeLabel: string; pageIndices: number[] }[]
): Promise<SplitPdfOutputItem[]> {
  if (groups.length === 0) {
    throw new Error('No output page groups were specified.');
  }

  const buf = await file.arrayBuffer();
  const workerCopy = buf.slice(0);
  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'splitPdf',
      fileName: file.name,
      buffer: workerCopy,
      groups,
    },
    transfer: [workerCopy],
  }));

  if (workerRes && workerRes.type === 'splitPdf') {
    return workerRes.items.map((item) => ({
      filename: item.filename,
      rangeLabel: item.rangeLabel,
      pageCount: item.pageCount,
      bytes: new Uint8Array(item.buffer),
    }));
  }

  // Graceful main-thread fallback if Web Workers are unavailable
  let srcDoc: PDFDocument;
  try {
    srcDoc = await PDFDocument.load(buf, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${file.name}" is password-protected or encrypted. Unlock it before splitting.`
      );
    }
    throw new Error(
      `"${file.name}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const maxPages = srcDoc.getPageCount();
  const outputs: SplitPdfOutputItem[] = [];

  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    for (const pIdx of group.pageIndices) {
      if (pIdx < 0 || pIdx >= maxPages) {
        throw new Error(
          `Page ${pIdx + 1} is out of range for "${file.name}" (${maxPages} pages).`
        );
      }
    }

    const out = await PDFDocument.create();
    const copied = await out.copyPages(srcDoc, group.pageIndices);
    copied.forEach((p) => out.addPage(p));
    out.setProducer('Tveezal Sutra');

    const bytes = await out.save({
      useObjectStreams: true,
      addDefaultPage: false,
      objectsPerTick: 100,
    });

    outputs.push({
      filename: group.filename,
      bytes,
      pageCount: copied.length,
      rangeLabel: group.rangeLabel,
    });

    if ((gIdx + 1) % 5 === 0) {
      await yieldToMainFrame();
    }
  }

  return outputs;
}

/**
 * Bundles multiple split PDF files into a clean .zip archive off the main thread in a Web Worker
 * using MIT-licensed fflate (level 0 STORE for instant packaging), with main-thread fallback.
 */
export async function createZipFromFiles(
  files: { filename: string; bytes: Uint8Array }[]
): Promise<Uint8Array> {
  // Clone each buffer before transfer so callers retain their individual file downloads intact
  const workerFiles = files.map((item) => ({
    filename: item.filename,
    buffer: item.bytes.slice().buffer as ArrayBuffer,
  }));
  const transferables = workerFiles.map((f) => f.buffer);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'zipFiles',
      files: workerFiles,
    },
    transfer: transferables,
  }));

  if (workerRes && workerRes.type === 'zipFiles') {
    return new Uint8Array(workerRes.buffer);
  }

  // Graceful main-thread fallback
  return new Promise((resolve, reject) => {
    const archiveEntries: Record<string, Uint8Array> = {};
    const usedNames = new Map<string, number>();

    for (const item of files) {
      let safeName = item.filename;
      const count = usedNames.get(safeName) ?? 0;
      if (count > 0) {
        const dotIdx = safeName.lastIndexOf('.');
        safeName =
          dotIdx > 0
            ? `${safeName.slice(0, dotIdx)}-${count + 1}${safeName.slice(dotIdx)}`
            : `${safeName}-${count + 1}`;
      }
      usedNames.set(item.filename, count + 1);
      archiveEntries[safeName] = item.bytes;
    }

    fflateZip(archiveEntries, { level: 0 }, (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(data);
    });
  });
}

export function parsePageRange(input: string, totalPages: number): number[] {
  const result = new Set<number>();
  const parts = input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((n) => parseInt(n.trim(), 10));
      if (!Number.isNaN(startRaw) && !Number.isNaN(endRaw)) {
        const start = Math.max(1, Math.min(startRaw, endRaw));
        const end = Math.min(totalPages, Math.max(startRaw, endRaw));
        for (let p = start; p <= end; p++) {
          result.add(p - 1);
        }
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= totalPages) {
        result.add(num - 1);
      }
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

export async function extractSpecificPages(
  file: File,
  pageIndices: number[]
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pageIndices);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

export async function splitAllPagesSeparately(
  file: File
): Promise<{ filename: string; bytes: Uint8Array }[]> {
  const buf = await file.arrayBuffer();
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const baseName = file.name.replace(/\.pdf$/i, '');
  const outputs: { filename: string; bytes: Uint8Array }[] = [];

  for (let i = 0; i < src.getPageCount(); i++) {
    const out = await PDFDocument.create();
    const [copied] = await out.copyPages(src, [i]);
    out.addPage(copied);
    outputs.push({
      filename: `${baseName}-page-${i + 1}.pdf`,
      bytes: await out.save(),
    });
  }
  return outputs;
}

export async function rotatePdfPages(
  file: File,
  rotationsByPage: Record<number, number>
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const pages = doc.getPages();

  pages.forEach((page, idx) => {
    const delta = rotationsByPage[idx] ?? 0;
    if (delta !== 0) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + delta + 360) % 360));
    }
  });

  return doc.save();
}

export interface OrganizePageInstruction {
  sourceIndex: number;
  rotationDelta: number;
}

export async function organizePdfPages(
  file: File,
  instructions: OrganizePageInstruction[]
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const out = await PDFDocument.create();

  for (const item of instructions) {
    const [copied] = await out.copyPages(src, [item.sourceIndex]);
    if (item.rotationDelta !== 0) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + item.rotationDelta + 360) % 360));
    }
    out.addPage(copied);
  }
  return out.save();
}

export type CompressionPreset = 'lossless' | 'balanced' | 'strong';

export async function compressPdfFile(
  file: File,
  preset: CompressionPreset
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();

  if (preset === 'lossless') {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer('Tveezal Sutra');
    doc.setCreator('Tveezal Sutra');
    return doc.save({ useObjectStreams: true, addDefaultPage: false });
  }

  // Visual raster compression via pdfjs-dist + JPEG re-embedding
  const scale = preset === 'balanced' ? 1.25 : 0.92;
  const quality = preset === 'balanced' ? 0.68 : 0.45;
  const data = new Uint8Array(buf);
  const loadingTask = pdfjsLib.getDocument({ data });
  try {
    const pdf = await loadingTask.promise;
    const out = await PDFDocument.create();

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const canvas = document.createElement('canvas');
      try {
        const baseVp = page.getViewport({ scale: 1 });
        const renderVp = page.getViewport({ scale });

        canvas.width = Math.max(1, Math.floor(renderVp.width));
        canvas.height = Math.max(1, Math.floor(renderVp.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: ctx, viewport: renderVp }).promise;
        }

        const jpegBlob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', quality)
        );
        const jpegBytes = jpegBlob
          ? await jpegBlob.arrayBuffer()
          : await fetch(canvas.toDataURL('image/jpeg', quality)).then((r) => r.arrayBuffer());
        const embeddedImg = await out.embedJpg(jpegBytes);
        const newPage = out.addPage([baseVp.width, baseVp.height]);
        newPage.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width: baseVp.width,
          height: baseVp.height,
        });
      } finally {
        releaseCanvas(canvas);
        try {
          page.cleanup();
        } catch {
          // ignore
        }
      }

      if (i % 4 === 0) {
        await yieldToMainFrame();
      }
    }

    return out.save({ useObjectStreams: true });
  } finally {
    await loadingTask.destroy();
  }
}

export type ImagePageSize = 'fit' | 'a4' | 'letter';

async function imageFileToEmbeddable(file: File): Promise<{
  bytes: ArrayBuffer;
  type: 'jpg' | 'png';
}> {
  if (file.type === 'image/jpeg' || file.type === 'image/jpg') {
    return { bytes: await file.arrayBuffer(), type: 'jpg' };
  }
  if (file.type === 'image/png') {
    return { bytes: await file.arrayBuffer(), type: 'png' };
  }
  // Convert WebP or other browser-supported formats to PNG via canvas
  const bitmapUrl = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    const bytes = pngBlob
      ? await pngBlob.arrayBuffer()
      : await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
    return { bytes, type: 'png' };
  } finally {
    releaseCanvas(canvas);
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function imagesToPdf(
  files: File[],
  pageSize: ImagePageSize,
  marginPt: number
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();

  for (const file of files) {
    const { bytes, type } = await imageFileToEmbeddable(file);
    const img = type === 'jpg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);

    if (pageSize === 'fit') {
      const page = doc.addPage([img.width + marginPt * 2, img.height + marginPt * 2]);
      page.drawImage(img, {
        x: marginPt,
        y: marginPt,
        width: img.width,
        height: img.height,
      });
    } else {
      const [pw, ph] = pageSize === 'a4' ? [595.28, 841.89] : [612, 792];
      const page = doc.addPage([pw, ph]);
      const availW = pw - marginPt * 2;
      const availH = ph - marginPt * 2;
      const scale = Math.min(availW / img.width, availH / img.height, 1);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      page.drawImage(img, {
        x: (pw - drawW) / 2,
        y: (ph - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  return doc.save();
}

export async function addWatermarkToPdf(
  file: File,
  options: {
    text: string;
    fontSize: number;
    opacity: number;
    angle: number;
    colorHex: string;
  }
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const color = hexToRgbFraction(options.colorHex);

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(options.text, options.fontSize);
    page.drawText(options.text, {
      x: width / 2 - textWidth / 2.2,
      y: height / 2 - options.fontSize / 2,
      size: options.fontSize,
      font,
      color: rgb(color.r, color.g, color.b),
      opacity: options.opacity,
      rotate: degrees(options.angle),
    });
  }

  return doc.save();
}

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-center'
  | 'top-right'
  | 'top-left';

export async function addPageNumbersToPdf(
  file: File,
  options: {
    position: PageNumberPosition;
    format: 'number' | 'fraction' | 'full';
    startNumber: number;
    skipFirst: boolean;
    fontSize: number;
  }
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    if (options.skipFirst && idx === 0) return;
    const { width, height } = page.getSize();
    const currentNum = idx + options.startNumber;
    const label =
      options.format === 'number'
        ? `${currentNum}`
        : options.format === 'fraction'
          ? `${currentNum} / ${total + options.startNumber - 1}`
          : `Page ${currentNum} of ${total + options.startNumber - 1}`;

    const tw = font.widthOfTextAtSize(label, options.fontSize);
    const marginX = 36;
    const marginY = 26;

    const x = options.position.endsWith('left')
      ? marginX
      : options.position.endsWith('right')
        ? width - tw - marginX
        : (width - tw) / 2;

    const y = options.position.startsWith('top') ? height - marginY - options.fontSize : marginY;

    page.drawText(label, {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(0.25, 0.25, 0.3),
    });
  });

  return doc.save();
}

export interface CustomPageNumbersOptions {
  position: PageNumberPosition;
  formatTemplate: string;
  startAt: number;
  skipFirstPage: boolean;
  targetPageIndices?: number[];
  fontFamily: DetectedFontFamily;
  isBold?: boolean;
  fontSize: number;
  marginOffset: number;
  textColor: string;
}

export interface ApplyPageNumbersResult {
  bytes: Uint8Array;
  numberedPages: number;
  totalPages: number;
}

/**
 * Stamps customizable sequential page numbers via background Web Worker (with batched main-thread fallback)
 * using proper per-page width/height/crop-box coordinates and zero server uploads.
 */
export async function applyCustomPageNumbersToPdf(
  file: File,
  options: CustomPageNumbersOptions
): Promise<ApplyPageNumbersResult> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'addPageNumbers',
      fileName: file.name,
      buffer: workerBuffer,
      options: {
        position: options.position,
        formatTemplate: options.formatTemplate,
        startAt: options.startAt,
        skipFirstPage: options.skipFirstPage,
        targetPageIndices: options.targetPageIndices,
        fontFamily: options.fontFamily,
        isBold: options.isBold,
        fontSize: options.fontSize,
        marginOffset: options.marginOffset,
        textColor: options.textColor,
      },
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'addPageNumbers') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      numberedPages: workerRes.numberedPages,
      totalPages: workerRes.totalPages,
    };
  }

  // Graceful main-thread fallback with requestAnimationFrame yielding
  const doc = await PDFDocument.load(rawBuffer, { ignoreEncryption: false });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  let targetIndices: number[];
  if (options.targetPageIndices && options.targetPageIndices.length > 0) {
    const seen = new Set<number>();
    targetIndices = [];
    for (const idx of options.targetPageIndices) {
      if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
        seen.add(idx);
        targetIndices.push(idx);
      }
    }
    targetIndices.sort((a, b) => a - b);
  } else {
    targetIndices = Array.from({ length: totalPages }, (_, i) => i);
  }

  if (options.skipFirstPage) {
    targetIndices = targetIndices.filter((idx) => idx !== 0);
  }

  if (targetIndices.length === 0) {
    throw new Error(
      'No pages remain to number. Adjust your page range or uncheck Skip First Page.'
    );
  }

  const sf = resolveStandardFont(options.fontFamily, Boolean(options.isBold), false);
  const font = await doc.embedFont(sf);
  const fontSize = Math.max(6, Math.min(72, options.fontSize || 12));
  const fg = hexToRgbFraction(options.textColor || '#18181b');
  const color = rgb(fg.r, fg.g, fg.b);
  const startAt = Number.isFinite(options.startAt) ? Math.floor(options.startAt) : 1;
  const totalDisplayed = startAt + targetIndices.length - 1;
  const template = options.formatTemplate.trim() || '{n}';

  for (let stepIdx = 0; stepIdx < targetIndices.length; stepIdx++) {
    const page = pages[targetIndices[stepIdx]];
    if (!page) continue;

    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    const boxX = crop?.x ?? 0;
    const boxY = crop?.y ?? 0;
    const boxW = crop?.width || width;
    const boxH = crop?.height || height;

    const currentNum = startAt + stepIdx;
    const rawLabel = template
      .replace(/\{n\}/gi, String(currentNum))
      .replace(/\{total\}/gi, String(totalDisplayed));
    const label = sanitizeLineForWinAnsiFallback(font, rawLabel);

    if (label.length > 0) {
      const tw = font.widthOfTextAtSize(label, fontSize);
      const safeMargin = Math.max(
        4,
        Math.min(options.marginOffset || 28, Math.min(boxW, boxH) * 0.38)
      );

      const x = options.position.endsWith('left')
        ? boxX + safeMargin
        : options.position.endsWith('right')
          ? boxX + Math.max(4, boxW - tw - safeMargin)
          : boxX + Math.max(4, (boxW - tw) / 2);

      const y = options.position.startsWith('top')
        ? boxY + Math.max(4, boxH - safeMargin - fontSize * 0.85)
        : boxY + Math.min(boxH - fontSize - 4, safeMargin);

      page.drawText(label, {
        x,
        y,
        size: fontSize,
        font,
        color,
      });
    }

    if ((stepIdx + 1) % 16 === 0) {
      await yieldToMainFrame();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const bytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });

  return {
    bytes,
    numberedPages: targetIndices.length,
    totalPages,
  };
}

export type WatermarkPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'tiled';

export type WatermarkLayer = 'over' | 'behind';

export interface ApplyWatermarkFullOptions {
  mode: 'text' | 'image';
  text: string;
  fontFamily: DetectedFontFamily;
  isBold?: boolean;
  fontSize: number;
  textColor: string;
  imageFile?: File | null;
  imageScale: number;
  opacity: number;
  rotation: number;
  position: WatermarkPosition;
  layer: WatermarkLayer;
  targetPageIndices?: number[];
}

export interface ApplyWatermarkResult {
  bytes: Uint8Array;
  stampedPages: number;
  totalPages: number;
}

function getWatermarkAnchors(position: WatermarkPosition): { nx: number; ny: number }[] {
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

export async function applyWatermarkFullPdf(
  file: File,
  options: ApplyWatermarkFullOptions
): Promise<ApplyWatermarkResult> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  let rawImageBuffer: ArrayBuffer | undefined;
  let imageMime: 'image/png' | 'image/jpeg' | undefined;
  if (options.mode === 'image') {
    if (!options.imageFile) {
      throw new Error('Select a PNG or JPG image to apply as a watermark.');
    }
    rawImageBuffer = await options.imageFile.arrayBuffer();
    imageMime =
      options.imageFile.type === 'image/jpeg' ||
      /\.jpe?g$/i.test(options.imageFile.name)
        ? 'image/jpeg'
        : 'image/png';
  }

  const workerImageCopy = rawImageBuffer ? rawImageBuffer.slice(0) : undefined;
  const transferables: Transferable[] = [workerBuffer];
  if (workerImageCopy) {
    transferables.push(workerImageCopy);
  }

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'addWatermark',
      fileName: file.name,
      buffer: workerBuffer,
      options: {
        mode: options.mode,
        text: options.text,
        fontFamily: options.fontFamily,
        isBold: options.isBold,
        fontSize: options.fontSize,
        textColor: options.textColor,
        imageBuffer: workerImageCopy,
        imageMime,
        imageScale: options.imageScale,
        opacity: options.opacity,
        rotation: options.rotation,
        position: options.position,
        layer: options.layer,
        targetPageIndices: options.targetPageIndices,
      },
    },
    transfer: transferables,
  }));

  if (workerRes && workerRes.type === 'addWatermark') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      stampedPages: workerRes.stampedPages,
      totalPages: workerRes.totalPages,
    };
  }

  // Graceful main-thread fallback with requestAnimationFrame yielding
  const freshBytes = new Uint8Array(rawBuffer);
  const doc = await PDFDocument.load(freshBytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  let targetIndices: number[];
  if (options.targetPageIndices && options.targetPageIndices.length > 0) {
    const seen = new Set<number>();
    targetIndices = [];
    for (const idx of options.targetPageIndices) {
      if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
        seen.add(idx);
        targetIndices.push(idx);
      }
    }
    targetIndices.sort((a, b) => a - b);
  } else {
    targetIndices = Array.from({ length: totalPages }, (_, i) => i);
  }

  if (targetIndices.length === 0) {
    throw new Error('No valid pages selected for watermarking.');
  }

  const baseOpacity = Math.max(0.05, Math.min(1, options.opacity ?? 0.3));
  const opacity =
    options.layer === 'behind'
      ? Math.max(0.08, +(baseOpacity * 0.65).toFixed(3))
      : baseOpacity;
  const visualPdfAngle = -(options.rotation ?? -45);
  const anchors = getWatermarkAnchors(options.position);

  let embeddedFont: Awaited<ReturnType<PDFDocument['embedFont']>> | null = null;
  let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  let safeLabel = '';

  if (options.mode === 'image' && rawImageBuffer) {
    const imgBytes = new Uint8Array(rawImageBuffer);
    try {
      embeddedImg =
        imageMime === 'image/jpeg'
          ? await doc.embedJpg(imgBytes)
          : await doc.embedPng(imgBytes);
    } catch {
      embeddedImg =
        imageMime === 'image/jpeg'
          ? await doc.embedPng(imgBytes)
          : await doc.embedJpg(imgBytes);
    }
  } else {
    const sf = resolveStandardFont(options.fontFamily, Boolean(options.isBold), false);
    embeddedFont = await doc.embedFont(sf);
    safeLabel = sanitizeLineForWinAnsiFallback(
      embeddedFont,
      options.text.trim() || 'CONFIDENTIAL'
    );
  }

  const fg = hexToRgbFraction(options.textColor || '#dc2626');
  const textColorRgb = rgb(fg.r, fg.g, fg.b);
  const fontSize = Math.max(8, Math.min(180, options.fontSize || 56));
  const imageScale = Math.max(0.08, Math.min(1, options.imageScale || 0.35));

  for (let i = 0; i < targetIndices.length; i++) {
    const page = pages[targetIndices[i]];
    if (!page) continue;

    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    const boxX = crop?.x ?? 0;
    const boxY = crop?.y ?? 0;
    const boxW = crop?.width || width;
    const boxH = crop?.height || height;

    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;
    const visualPageWidth =
      pageRot === 90 || pageRot === 270 ? boxH : boxW;
    const drawAngleDeg = visualPdfAngle + pageRot;
    const rad = (drawAngleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    for (const anchor of anchors) {
      let ux = anchor.nx;
      let vy = anchor.ny;
      if (pageRot === 90) {
        ux = 1 - anchor.ny;
        vy = anchor.nx;
      } else if (pageRot === 180) {
        ux = 1 - anchor.nx;
        vy = 1 - anchor.ny;
      } else if (pageRot === 270) {
        ux = anchor.ny;
        vy = 1 - anchor.nx;
      }

      const cx = boxX + boxW * ux;
      const cy = boxY + boxH * vy;

      if (options.mode === 'image' && embeddedImg) {
        const aspect = embeddedImg.height / Math.max(1, embeddedImg.width);
        const factor = options.position === 'tiled' ? 0.55 : 1;
        const drawW = visualPageWidth * imageScale * factor;
        const drawH = drawW * aspect;
        const dx = (drawW / 2) * cosA - (drawH / 2) * sinA;
        const dy = (drawW / 2) * sinA + (drawH / 2) * cosA;

        page.drawImage(embeddedImg, {
          x: cx - dx,
          y: cy - dy,
          width: drawW,
          height: drawH,
          opacity,
          rotate: degrees(drawAngleDeg),
        });
      } else if (embeddedFont && safeLabel) {
        const effectiveSize =
          options.position === 'tiled' ? Math.max(10, fontSize * 0.58) : fontSize;
        const tw = embeddedFont.widthOfTextAtSize(safeLabel, effectiveSize);
        const th = effectiveSize * 0.72;
        const dx = (tw / 2) * cosA - (th / 2) * sinA;
        const dy = (tw / 2) * sinA + (th / 2) * cosA;

        page.drawText(safeLabel, {
          x: cx - dx,
          y: cy - dy,
          size: effectiveSize,
          font: embeddedFont,
          color: textColorRgb,
          opacity,
          rotate: degrees(drawAngleDeg),
        });
      }
    }

    if ((i + 1) % 12 === 0) {
      await yieldToMainFrame();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const bytes = await doc.save();

  return {
    bytes,
    stampedPages: targetIndices.length,
    totalPages,
  };
}

export interface SignPdfOptions {
  signatureBytes: Uint8Array;
  signatureMime: 'image/png' | 'image/jpeg';
  normX: number;
  normY: number;
  normWidth: number;
  opacity: number;
  targetPageIndices?: number[];
}

export interface SignPdfResult {
  bytes: Uint8Array;
  signedPages: number;
  totalPages: number;
}

export async function signPdfDocument(
  file: File,
  options: SignPdfOptions
): Promise<SignPdfResult> {
  if (!options.signatureBytes || options.signatureBytes.byteLength === 0) {
    throw new Error('Create or upload a signature before exporting.');
  }

  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);
  const sigExact =
    options.signatureBytes.byteOffset === 0 &&
    options.signatureBytes.byteLength === options.signatureBytes.buffer.byteLength
      ? options.signatureBytes.buffer.slice(0)
      : options.signatureBytes.slice().buffer;
  const workerSigCopy = sigExact.slice(0) as ArrayBuffer;

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'signPdf',
      fileName: file.name,
      buffer: workerBuffer,
      options: {
        signatureBuffer: workerSigCopy,
        signatureMime: options.signatureMime,
        normX: options.normX,
        normY: options.normY,
        normWidth: options.normWidth,
        opacity: options.opacity,
        targetPageIndices: options.targetPageIndices,
      },
    },
    transfer: [workerBuffer, workerSigCopy],
  }));

  if (workerRes && workerRes.type === 'signPdf') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      signedPages: workerRes.signedPages,
      totalPages: workerRes.totalPages,
    };
  }

  // Graceful main-thread fallback with requestAnimationFrame yielding
  const freshBytes = new Uint8Array(rawBuffer);
  const doc = await PDFDocument.load(freshBytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  let targetIndices: number[];
  if (options.targetPageIndices && options.targetPageIndices.length > 0) {
    const seen = new Set<number>();
    targetIndices = [];
    for (const idx of options.targetPageIndices) {
      if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
        seen.add(idx);
        targetIndices.push(idx);
      }
    }
    targetIndices.sort((a, b) => a - b);
  } else {
    targetIndices = Array.from({ length: totalPages }, (_, i) => i);
  }

  if (targetIndices.length === 0) {
    throw new Error('No valid pages selected for signing.');
  }

  const sigBytesCopy = new Uint8Array(sigExact);
  let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>>;
  try {
    embeddedImg =
      options.signatureMime === 'image/jpeg'
        ? await doc.embedJpg(sigBytesCopy)
        : await doc.embedPng(sigBytesCopy);
  } catch {
    embeddedImg =
      options.signatureMime === 'image/jpeg'
        ? await doc.embedPng(sigBytesCopy)
        : await doc.embedJpg(sigBytesCopy);
  }

  const nx = Math.max(0.02, Math.min(0.98, options.normX ?? 0.5));
  const vy = 1 - Math.max(0.02, Math.min(0.98, options.normY ?? 0.78));
  const normWidth = Math.max(0.05, Math.min(0.85, options.normWidth ?? 0.24));
  const opacity = Math.max(0.1, Math.min(1, options.opacity ?? 1));
  const imgAspect = embeddedImg.height / Math.max(1, embeddedImg.width);

  for (let i = 0; i < targetIndices.length; i++) {
    const page = pages[targetIndices[i]];
    if (!page) continue;

    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    const boxX = crop?.x ?? 0;
    const boxY = crop?.y ?? 0;
    const boxW = crop?.width || width;
    const boxH = crop?.height || height;

    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;
    const visualPageWidth = pageRot === 90 || pageRot === 270 ? boxH : boxW;

    let ux = nx;
    let vyM = vy;
    if (pageRot === 90) {
      ux = 1 - vy;
      vyM = nx;
    } else if (pageRot === 180) {
      ux = 1 - nx;
      vyM = 1 - vy;
    } else if (pageRot === 270) {
      ux = vy;
      vyM = 1 - nx;
    }

    const cx = boxX + boxW * ux;
    const cy = boxY + boxH * vyM;

    const drawW = visualPageWidth * normWidth;
    const drawH = drawW * imgAspect;
    const rad = (pageRot * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const dx = (drawW / 2) * cosA - (drawH / 2) * sinA;
    const dy = (drawW / 2) * sinA + (drawH / 2) * cosA;

    page.drawImage(embeddedImg, {
      x: cx - dx,
      y: cy - dy,
      width: drawW,
      height: drawH,
      opacity,
      rotate: degrees(pageRot),
    });

    if ((i + 1) % 12 === 0) {
      await yieldToMainFrame();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const bytes = await doc.save();

  return {
    bytes,
    signedPages: targetIndices.length,
    totalPages,
  };
}

export type StampStyle = 'double-border' | 'single-border' | 'solid-badge';

export interface AddStampsOptions {
  mode: 'text' | 'image';
  text: string;
  stampStyle: StampStyle;
  color: string;
  fontFamily: DetectedFontFamily;
  imageFile?: File | null;
  normX: number;
  normY: number;
  normWidth: number;
  rotation: number;
  opacity: number;
  targetPageIndices?: number[];
}

export interface AddStampsResult {
  bytes: Uint8Array;
  stampedPages: number;
  totalPages: number;
}

export async function applyStampFullPdf(
  file: File,
  options: AddStampsOptions
): Promise<AddStampsResult> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  let rawImageBuffer: ArrayBuffer | undefined;
  let imageMime: 'image/png' | 'image/jpeg' = 'image/png';
  if (options.mode === 'image') {
    if (!options.imageFile) {
      throw new Error('Select a PNG or JPG image stamp before exporting.');
    }
    imageMime =
      options.imageFile.type === 'image/jpeg' ||
      /\.jpe?g$/i.test(options.imageFile.name)
        ? 'image/jpeg'
        : 'image/png';
    rawImageBuffer = await options.imageFile.arrayBuffer();
  }

  const workerImageCopy = rawImageBuffer ? rawImageBuffer.slice(0) : undefined;
  const transferables: Transferable[] = [workerBuffer];
  if (workerImageCopy) {
    transferables.push(workerImageCopy);
  }

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'addStamps',
      fileName: file.name,
      buffer: workerBuffer,
      options: {
        mode: options.mode,
        text: options.text,
        stampStyle: options.stampStyle,
        color: options.color,
        fontFamily: options.fontFamily,
        imageBuffer: workerImageCopy,
        imageMime,
        normX: options.normX,
        normY: options.normY,
        normWidth: options.normWidth,
        rotation: options.rotation,
        opacity: options.opacity,
        targetPageIndices: options.targetPageIndices,
      },
    },
    transfer: transferables,
  }));

  if (workerRes && workerRes.type === 'addStamps') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      stampedPages: workerRes.stampedPages,
      totalPages: workerRes.totalPages,
    };
  }

  // Graceful main-thread fallback with requestAnimationFrame yielding
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  let targetIndices: number[];
  if (options.targetPageIndices && options.targetPageIndices.length > 0) {
    const seen = new Set<number>();
    targetIndices = [];
    for (const idx of options.targetPageIndices) {
      if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
        seen.add(idx);
        targetIndices.push(idx);
      }
    }
    targetIndices.sort((a, b) => a - b);
  } else {
    targetIndices = Array.from({ length: totalPages }, (_, i) => i);
  }

  if (targetIndices.length === 0) {
    throw new Error('No valid pages selected for stamping.');
  }

  let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  let embeddedFont: Awaited<ReturnType<PDFDocument['embedFont']>> | null = null;
  let safeLabel = '';

  if (options.mode === 'image' && rawImageBuffer) {
    const imgBytes = new Uint8Array(rawImageBuffer);
    try {
      embeddedImg =
        imageMime === 'image/jpeg'
          ? await doc.embedJpg(imgBytes)
          : await doc.embedPng(imgBytes);
    } catch {
      embeddedImg =
        imageMime === 'image/jpeg'
          ? await doc.embedPng(imgBytes)
          : await doc.embedJpg(imgBytes);
    }
  } else {
    const sf = resolveStandardFont(options.fontFamily || 'helvetica', true, false);
    embeddedFont = await doc.embedFont(sf);
    safeLabel = sanitizeLineForWinAnsiFallback(
      embeddedFont,
      options.text.trim() || 'APPROVED'
    );
  }

  const fg = hexToRgbFraction(options.color || '#16a34a');
  const stampRgb = rgb(fg.r, fg.g, fg.b);
  const nx = Math.max(0.04, Math.min(0.96, options.normX ?? 0.5));
  const vy = 1 - Math.max(0.04, Math.min(0.96, options.normY ?? 0.25));
  const normWidth = Math.max(0.1, Math.min(0.65, options.normWidth ?? 0.24));
  const opacity = Math.max(0.15, Math.min(1, options.opacity ?? 0.9));
  const visualPdfAngle = -(options.rotation ?? -14);

  for (let i = 0; i < targetIndices.length; i++) {
    const page = pages[targetIndices[i]];
    if (!page) continue;

    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    const boxX = crop?.x ?? 0;
    const boxY = crop?.y ?? 0;
    const boxW = crop?.width || width;
    const boxH = crop?.height || height;

    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;
    const visualPageWidth = pageRot === 90 || pageRot === 270 ? boxH : boxW;

    let ux = nx;
    let vyM = vy;
    if (pageRot === 90) {
      ux = 1 - vy;
      vyM = nx;
    } else if (pageRot === 180) {
      ux = 1 - nx;
      vyM = 1 - vy;
    } else if (pageRot === 270) {
      ux = vy;
      vyM = 1 - nx;
    }

    const cx = boxX + boxW * ux;
    const cy = boxY + boxH * vyM;
    const drawAngleDeg = visualPdfAngle + pageRot;
    const rad = (drawAngleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    if (options.mode === 'image' && embeddedImg) {
      const drawW = visualPageWidth * normWidth;
      const drawH = drawW * (embeddedImg.height / Math.max(1, embeddedImg.width));
      const dx = (drawW / 2) * cosA - (drawH / 2) * sinA;
      const dy = (drawW / 2) * sinA + (drawH / 2) * cosA;

      page.drawImage(embeddedImg, {
        x: cx - dx,
        y: cy - dy,
        width: drawW,
        height: drawH,
        opacity,
        rotate: degrees(drawAngleDeg),
      });
    } else if (embeddedFont && safeLabel) {
      const targetBoxW = visualPageWidth * normWidth;
      const unitW = Math.max(0.1, embeddedFont.widthOfTextAtSize(safeLabel, 1));
      const fontSize = Math.min(
        targetBoxW * 0.25,
        Math.max(7, (targetBoxW * 0.78) / unitW)
      );
      const tw = embeddedFont.widthOfTextAtSize(safeLabel, fontSize);
      const stampW = Math.max(targetBoxW, tw + fontSize * 1.15);
      const stampH = fontSize * 1.95;

      const drawCenteredRect = (
        rw: number,
        rh: number,
        opts: {
          fillOpacity?: number;
          borderWidth?: number;
          borderOpacity?: number;
        }
      ) => {
        const rx = cx - ((rw / 2) * cosA - (rh / 2) * sinA);
        const ry = cy - ((rw / 2) * sinA + (rh / 2) * cosA);
        page.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          color: opts.fillOpacity ? stampRgb : undefined,
          opacity: opts.fillOpacity,
          borderColor: opts.borderWidth ? stampRgb : undefined,
          borderWidth: opts.borderWidth,
          borderOpacity: opts.borderOpacity,
          rotate: degrees(drawAngleDeg),
        });
      };

      if (options.stampStyle === 'solid-badge') {
        drawCenteredRect(stampW, stampH, { fillOpacity: opacity * 0.92 });
      } else if (options.stampStyle === 'single-border') {
        drawCenteredRect(stampW, stampH, {
          fillOpacity: opacity * 0.08,
          borderWidth: Math.max(1.5, fontSize * 0.11),
          borderOpacity: opacity,
        });
      } else {
        drawCenteredRect(stampW, stampH, {
          fillOpacity: opacity * 0.08,
          borderWidth: Math.max(1.8, fontSize * 0.12),
          borderOpacity: opacity,
        });
        const inset = Math.max(4, fontSize * 0.34);
        if (stampW > inset + 6 && stampH > inset + 6) {
          drawCenteredRect(stampW - inset, stampH - inset, {
            borderWidth: Math.max(0.85, fontSize * 0.055),
            borderOpacity: opacity,
          });
        }
      }

      const th = fontSize * 0.72;
      const dx = (tw / 2) * cosA - (th / 2) * sinA;
      const dy = (tw / 2) * sinA + (th / 2) * cosA;
      page.drawText(safeLabel, {
        x: cx - dx,
        y: cy - dy,
        size: fontSize,
        font: embeddedFont,
        color: options.stampStyle === 'solid-badge' ? rgb(1, 1, 1) : stampRgb,
        opacity,
        rotate: degrees(drawAngleDeg),
      });
    }

    if ((i + 1) % 12 === 0) {
      await yieldToMainFrame();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const bytes = await doc.save();

  return {
    bytes,
    stampedPages: targetIndices.length,
    totalPages,
  };
}

export async function addHeaderFooterToPdf(
  file: File,
  options: {
    headerText: string;
    footerText: string;
    align: 'left' | 'center' | 'right';
    fontSize: number;
  }
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;

  const computeX = (width: number, textWidth: number) => {
    if (options.align === 'left') return 38;
    if (options.align === 'right') return width - textWidth - 38;
    return (width - textWidth) / 2;
  };

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();
    const resolveVars = (raw: string) =>
      raw.replace(/\{page\}/gi, String(idx + 1)).replace(/\{total\}/gi, String(total));

    if (options.headerText.trim()) {
      const txt = resolveVars(options.headerText.trim());
      const tw = font.widthOfTextAtSize(txt, options.fontSize);
      page.drawText(txt, {
        x: computeX(width, tw),
        y: height - 28 - options.fontSize,
        size: options.fontSize,
        font,
        color: rgb(0.32, 0.32, 0.38),
      });
    }

    if (options.footerText.trim()) {
      const txt = resolveVars(options.footerText.trim());
      const tw = font.widthOfTextAtSize(txt, options.fontSize);
      page.drawText(txt, {
        x: computeX(width, tw),
        y: 24,
        size: options.fontSize,
        font,
        color: rgb(0.32, 0.32, 0.38),
      });
    }
  });

  return doc.save();
}

export async function embedSignatureOnPdf(
  file: File,
  signaturePngDataUrl: string,
  placement: {
    pageIndex: number;
    /** Normalized 0..1 from left/top of page */
    normX: number;
    normY: number;
    normWidth: number;
  }
): Promise<Uint8Array> {
  const buf = await file.arrayBuffer();
  const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const pngBytes = await fetch(signaturePngDataUrl).then((r) => r.arrayBuffer());
  const sigImg = await doc.embedPng(pngBytes);
  const page = doc.getPages()[placement.pageIndex];
  if (!page) throw new Error('Invalid target page selected.');

  const { width, height } = page.getSize();
  const drawW = width * placement.normWidth;
  const drawH = (sigImg.height / sigImg.width) * drawW;
  const x = Math.max(0, Math.min(width - drawW, placement.normX * width - drawW / 2));
  const yFromTop = placement.normY * height;
  const y = Math.max(0, Math.min(height - drawH, height - yFromTop - drawH / 2));

  page.drawImage(sigImg, { x, y, width: drawW, height: drawH });
  return doc.save();
}

export async function renderPdfToImageList(
  file: File,
  format: 'png' | 'jpeg',
  scale: number
): Promise<{ pageNumber: number; dataUrl: string; filename: string }[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  try {
    const pdf = await loadingTask.promise;
    const baseName = file.name.replace(/\.pdf$/i, '');
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const ext = format === 'png' ? 'png' : 'jpg';
    const list: { pageNumber: number; dataUrl: string; filename: string }[] = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const canvas = document.createElement('canvas');
      try {
        const viewport = page.getViewport({ scale });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (format === 'jpeg') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        }
        list.push({
          pageNumber: i,
          dataUrl: await canvasToBlobUrl(canvas, mime, 0.92),
          filename: `${baseName}-page-${i}.${ext}`,
        });
      } finally {
        releaseCanvas(canvas);
        try {
          page.cleanup();
        } catch {
          // ignore
        }
      }

      if (i % 5 === 0) {
        await yieldToMainFrame();
      }
    }

    return list;
  } finally {
    await loadingTask.destroy();
  }
}

export async function createPdfFromTextOrMarkdown(
  content: string,
  options: {
    mode: 'plain' | 'markdown';
    fontFamily: DetectedFontFamily;
    fontSize: number;
    pageSize: 'a4' | 'letter';
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regularFont = await doc.embedFont(resolveStandardFont(options.fontFamily, false, false));
  const boldFont = await doc.embedFont(resolveStandardFont(options.fontFamily, true, false));
  const italicFont = await doc.embedFont(resolveStandardFont(options.fontFamily, false, true));

  const [pw, ph] = options.pageSize === 'a4' ? [595.28, 841.89] : [612, 792];
  const marginX = 52;
  const marginY = 56;
  const maxWidth = pw - marginX * 2;

  let page = doc.addPage([pw, ph]);
  let cursorY = ph - marginY;

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < marginY) {
      page = doc.addPage([pw, ph]);
      cursorY = ph - marginY;
    }
  };

  const wrapAndDraw = (
    text: string,
    font: typeof regularFont,
    size: number,
    colorRgb: { r: number; g: number; b: number },
    indentX = 0,
    extraAfter = 4
  ) => {
    const words = text.split(/\s+/);
    let line = '';
    const lineHeight = size * 1.48;
    const avail = maxWidth - indentX;

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) > avail && line) {
        ensureSpace(lineHeight);
        page.drawText(line, {
          x: marginX + indentX,
          y: cursorY - size,
          size,
          font,
          color: rgb(colorRgb.r, colorRgb.g, colorRgb.b),
        });
        cursorY -= lineHeight;
        line = word;
      } else {
        line = candidate;
      }
    }

    if (line) {
      ensureSpace(lineHeight);
      page.drawText(line, {
        x: marginX + indentX,
        y: cursorY - size,
        size,
        font,
        color: rgb(colorRgb.r, colorRgb.g, colorRgb.b),
      });
      cursorY -= lineHeight;
    }
    cursorY -= extraAfter;
  };

  const lines = content.replace(/\r\n/g, '\n').split('\n');

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      cursorY -= options.fontSize * 0.75;
      continue;
    }

    if (options.mode === 'markdown') {
      if (trimmed === '---' || trimmed === '***') {
        ensureSpace(16);
        page.drawLine({
          start: { x: marginX, y: cursorY - 6 },
          end: { x: pw - marginX, y: cursorY - 6 },
          thickness: 0.75,
          color: rgb(0.76, 0.76, 0.8),
        });
        cursorY -= 18;
        continue;
      }
      if (trimmed.startsWith('### ')) {
        cursorY -= 4;
        wrapAndDraw(trimmed.slice(4), boldFont, options.fontSize + 2, { r: 0.14, g: 0.14, b: 0.18 }, 0, 5);
        continue;
      }
      if (trimmed.startsWith('## ')) {
        cursorY -= 6;
        wrapAndDraw(trimmed.slice(3), boldFont, options.fontSize + 5, { r: 0.1, g: 0.1, b: 0.14 }, 0, 6);
        continue;
      }
      if (trimmed.startsWith('# ')) {
        cursorY -= 8;
        wrapAndDraw(trimmed.slice(2), boldFont, options.fontSize + 9, { r: 0.08, g: 0.08, b: 0.12 }, 0, 8);
        continue;
      }
      if (trimmed.startsWith('> ')) {
        wrapAndDraw(trimmed.slice(2), italicFont, options.fontSize, { r: 0.3, g: 0.3, b: 0.38 }, 16, 5);
        continue;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        wrapAndDraw(`•  ${trimmed.replace(/^[-*]\s+/, '')}`, regularFont, options.fontSize, { r: 0.15, g: 0.15, b: 0.18 }, 12, 3);
        continue;
      }
    }

    wrapAndDraw(rawLine, regularFont, options.fontSize, { r: 0.15, g: 0.15, b: 0.18 }, 0, 3);
  }

  return doc.save();
}

function mapPdfFormRectToVisualNorm(
  rect: { x: number; y: number; width: number; height: number },
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  pageRot: number
): { normX: number; normY: number; normW: number; normH: number } {
  const safeW = Math.max(1, boxW);
  const safeH = Math.max(1, boxH);
  const u0 = (rect.x - boxX) / safeW;
  const u1 = (rect.x + rect.width - boxX) / safeW;
  const v0 = (rect.y - boxY) / safeH;
  const v1 = (rect.y + rect.height - boxY) / safeH;

  const projectPoint = (u: number, v: number): [number, number] => {
    if (pageRot === 90) return [v, u];
    if (pageRot === 180) return [1 - u, v];
    if (pageRot === 270) return [1 - v, 1 - u];
    return [u, 1 - v];
  };

  const [x0, y0] = projectPoint(u0, v0);
  const [x1, y1] = projectPoint(u1, v1);

  const minX = Math.max(0, Math.min(0.99, Math.min(x0, x1)));
  const maxX = Math.max(0.01, Math.min(1, Math.max(x0, x1)));
  const minY = Math.max(0, Math.min(0.99, Math.min(y0, y1)));
  const maxY = Math.max(0.01, Math.min(1, Math.max(y0, y1)));

  return {
    normX: minX,
    normY: minY,
    normW: Math.max(0.015, maxX - minX),
    normH: Math.max(0.015, maxY - minY),
  };
}

/**
 * Inspects a PDF for interactive AcroForm fields (text, checkbox, dropdown, list, radio)
 * and extracts visual normalized page coordinates. Runs inside the Web Worker with yielded fallback.
 */
export async function inspectPdfFormFields(file: File): Promise<{
  totalPages: number;
  hasXfa: boolean;
  fields: PdfFormFieldDescriptor[];
}> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'inspectPdfForm',
      fileName: file.name,
      buffer: workerBuffer,
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'inspectPdfForm') {
    return {
      totalPages: workerRes.totalPages,
      hasXfa: workerRes.hasXfa,
      fields: workerRes.fields,
    };
  }

  // Graceful yielded main-thread fallback
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  const pageRefToIndex = new Map<string, number>();
  const annotDictToPageIndex = new Map<unknown, number>();
  const pageMetrics = pages.map((page, idx) => {
    pageRefToIndex.set(page.ref.toString(), idx);
    try {
      const annots = page.node.Annots();
      if (annots) {
        const arr = annots.asArray();
        for (const item of arr) {
          const obj = doc.context.lookup(item);
          if (obj) {
            annotDictToPageIndex.set(obj, idx);
          }
        }
      }
    } catch {
      // ignore malformed annotations
    }
    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    return {
      boxX: crop?.x ?? 0,
      boxY: crop?.y ?? 0,
      boxW: crop?.width || width,
      boxH: crop?.height || height,
      pageRot: ((page.getRotation().angle % 360) + 360) % 360,
    };
  });

  const form = doc.getForm();
  let hasXfa = false;
  try {
    hasXfa = form.hasXFA();
  } catch {
    hasXfa = false;
  }

  const rawFields = form.getFields();
  const fields: PdfFormFieldDescriptor[] = [];

  for (let i = 0; i < rawFields.length; i++) {
    const field = rawFields[i];
    let kind: PdfFormFieldKind | null = null;
    let multiline = false;
    let options: string[] = [];
    let value = '';
    let checked = false;

    if (field instanceof PDFTextField) {
      kind = 'text';
      try {
        multiline = field.isMultiline();
      } catch {
        multiline = false;
      }
      try {
        value = field.getText() ?? '';
      } catch {
        value = '';
      }
    } else if (field instanceof PDFCheckBox) {
      kind = 'checkbox';
      try {
        checked = field.isChecked();
      } catch {
        checked = false;
      }
      value = checked ? 'true' : '';
    } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
      kind = 'dropdown';
      try {
        options = field.getOptions();
      } catch {
        options = [];
      }
      try {
        value = field.getSelected()[0] ?? '';
      } catch {
        value = '';
      }
    } else if (field instanceof PDFRadioGroup) {
      kind = 'radio';
      try {
        options = field.getOptions();
      } catch {
        options = [];
      }
      try {
        value = field.getSelected() ?? '';
      } catch {
        value = '';
      }
    }

    if (!kind) continue;

    let readOnly = false;
    let required = false;
    try {
      readOnly = field.isReadOnly();
      required = field.isRequired();
    } catch {
      // ignore flag errors
    }

    const widgets: PdfFormWidgetRect[] = [];
    try {
      const acroWidgets = field.acroField.getWidgets();
      for (let wIdx = 0; wIdx < acroWidgets.length; wIdx++) {
        const w = acroWidgets[wIdx];
        let pIdx: number | undefined;
        try {
          const pRef = w.P();
          if (pRef) pIdx = pageRefToIndex.get(pRef.toString());
        } catch {
          pIdx = undefined;
        }
        if (pIdx === undefined) {
          pIdx = annotDictToPageIndex.get(w.dict);
        }
        if (pIdx === undefined || pIdx < 0 || pIdx >= totalPages) continue;

        const metrics = pageMetrics[pIdx];
        const rect = w.getRectangle();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const mapped = mapPdfFormRectToVisualNorm(
          rect,
          metrics.boxX,
          metrics.boxY,
          metrics.boxW,
          metrics.boxH,
          metrics.pageRot
        );

        let optionValue: string | undefined;
        if (kind === 'radio') {
          try {
            const onVal = w.getOnValue();
            if (onVal) {
              optionValue = onVal.decodeText();
            } else if (options[wIdx]) {
              optionValue = options[wIdx];
            }
          } catch {
            optionValue = options[wIdx];
          }
        }

        widgets.push({
          pageIndex: pIdx,
          normX: mapped.normX,
          normY: mapped.normY,
          normW: mapped.normW,
          normH: mapped.normH,
          optionValue,
        });
      }
    } catch {
      // ignore widget extraction issues
    }

    const name = field.getName();
    fields.push({
      id: `field-${i}-${name}`,
      name,
      kind,
      multiline,
      readOnly,
      required,
      options,
      value,
      checked,
      pageIndex: widgets.length > 0 ? widgets[0].pageIndex : 0,
      widgets,
    });

    if ((i + 1) % 25 === 0) {
      await yieldToMainFrame();
    }
  }

  return { totalPages, hasXfa, fields };
}

/**
 * Populates interactive AcroForm fields, draws any free-text/checkmark marks onto flat
 * or fillable pages, optionally flattens AcroForm fields into permanent static content,
 * and returns downloadable PDF bytes.
 */
export async function exportFilledPdfForm(
  file: File,
  options: {
    fieldValues: Record<string, PdfFormFieldValueInput>;
    flatItems: PdfFlatAnnotationItem[];
    flatten: boolean;
  }
): Promise<{
  bytes: Uint8Array;
  filledFieldsCount: number;
  flatItemsCount: number;
  totalPages: number;
}> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'fillPdfForm',
      fileName: file.name,
      buffer: workerBuffer,
      options,
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'fillPdfForm') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      filledFieldsCount: workerRes.filledFieldsCount,
      flatItemsCount: workerRes.flatItemsCount,
      totalPages: workerRes.totalPages,
    };
  }

  // Graceful yielded main-thread fallback
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  const helveticaFallback = await doc.embedFont(StandardFonts.Helvetica);
  let filledFieldsCount = 0;

  if (Object.keys(options.fieldValues || {}).length > 0 || options.flatten) {
    const form = doc.getForm();
    try {
      if (form.hasXFA()) {
        form.deleteXFA();
      }
    } catch {
      // ignore
    }

    const fields = form.getFields();
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i];
      const name = field.getName();
      if (!Object.prototype.hasOwnProperty.call(options.fieldValues, name)) {
        continue;
      }
      const entry = options.fieldValues[name];
      if (!entry) continue;

      try {
        if (field instanceof PDFTextField) {
          const nextText = sanitizeLineForWinAnsiFallback(
            helveticaFallback,
            String(entry.value ?? '').replace(/\r\n/g, '\n')
          );
          field.setText(nextText);
          try {
            field.updateAppearances(helveticaFallback);
          } catch {
            // fallback
          }
          if (nextText.length > 0) filledFieldsCount++;
        } else if (field instanceof PDFCheckBox) {
          if (entry.checked) {
            field.check();
            filledFieldsCount++;
          } else {
            field.uncheck();
          }
        } else if (field instanceof PDFDropdown) {
          const sel = String(entry.value ?? '');
          if (!sel) {
            field.clear();
          } else {
            const opts = field.getOptions();
            if (opts.includes(sel)) field.select(sel);
            else field.select(sel, false);
            filledFieldsCount++;
          }
        } else if (field instanceof PDFOptionList || field instanceof PDFRadioGroup) {
          const sel = String(entry.value ?? '');
          if (!sel) field.clear();
          else {
            field.select(sel);
            filledFieldsCount++;
          }
        }
      } catch {
        // Skip unsupported external widgets gracefully
      }

      if ((i + 1) % 25 === 0) {
        await yieldToMainFrame();
      }
    }

    if (options.flatten && fields.length > 0) {
      try {
        form.updateFieldAppearances(helveticaFallback);
      } catch {
        // ignore
      }
      try {
        form.flatten({ updateFieldAppearances: false });
      } catch {
        try {
          form.flatten();
        } catch {
          // ignore
        }
      }
    }
  }

  const fontCache = new Map<
    string,
    Awaited<ReturnType<PDFDocument['embedFont']>>
  >();
  const getEmbeddedFont = async (
    family: DetectedFontFamily,
    isBold: boolean
  ) => {
    const key = `${family}-${isBold ? 'b' : 'r'}`;
    const existing = fontCache.get(key);
    if (existing) return existing;
    const sf = resolveStandardFont(family, isBold, false);
    const embedded = await doc.embedFont(sf);
    fontCache.set(key, embedded);
    return embedded;
  };

  let flatItemsCount = 0;
  const flatItems = options.flatItems || [];
  for (let i = 0; i < flatItems.length; i++) {
    const item = flatItems[i];
    const page = pages[item.pageIndex];
    if (!page) continue;

    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    const boxX = crop?.x ?? 0;
    const boxY = crop?.y ?? 0;
    const boxW = crop?.width || width;
    const boxH = crop?.height || height;
    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;

    const nx = Math.max(0.02, Math.min(0.98, item.normX));
    const vy = 1 - Math.max(0.02, Math.min(0.98, item.normY));

    let ux = nx;
    let vyM = vy;
    if (pageRot === 90) {
      ux = 1 - vy;
      vyM = nx;
    } else if (pageRot === 180) {
      ux = 1 - nx;
      vyM = 1 - vy;
    } else if (pageRot === 270) {
      ux = vy;
      vyM = 1 - nx;
    }

    const cx = boxX + boxW * ux;
    const cy = boxY + boxH * vyM;
    const fg = hexToRgbFraction(item.color || '#18181b');
    const drawRgb = rgb(fg.r, fg.g, fg.b);
    const rad = (pageRot * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    if (item.kind === 'check') {
      const s = Math.max(8, Math.min(48, item.fontSize || 16));
      const toPagePt = (lx: number, ly: number) => ({
        x: cx + (lx * cosA - ly * sinA),
        y: cy + (lx * sinA + ly * cosA),
      });
      const p1 = toPagePt(-0.36 * s, 0.02 * s);
      const p2 = toPagePt(-0.08 * s, -0.3 * s);
      const p3 = toPagePt(0.4 * s, 0.34 * s);
      const strokeW = Math.max(1.4, s * 0.14);

      page.drawLine({ start: p1, end: p2, thickness: strokeW, color: drawRgb });
      page.drawLine({ start: p2, end: p3, thickness: strokeW, color: drawRgb });
      flatItemsCount++;
    } else {
      const rawText = String(item.text ?? '');
      if (!rawText.trim()) continue;
      const font = await getEmbeddedFont(
        item.fontFamily || 'helvetica',
        Boolean(item.isBold)
      );
      const fontSize = Math.max(7, Math.min(48, item.fontSize || 12));
      const lines = rawText.replace(/\r\n/g, '\n').split('\n');
      const lineHeight = fontSize * 1.25;
      const totalH = lines.length * lineHeight;

      for (let lIdx = 0; lIdx < lines.length; lIdx++) {
        const lineText = sanitizeLineForWinAnsiFallback(font, lines[lIdx]);
        if (!lineText) continue;
        const tw = font.widthOfTextAtSize(lineText, fontSize);
        const anchorShiftX = item.align === 'left' ? 0 : tw / 2;
        const localYOffset = totalH / 2 - (lIdx + 0.78) * lineHeight;
        const dx = anchorShiftX * cosA + localYOffset * sinA;
        const dy = anchorShiftX * sinA - localYOffset * cosA;
        page.drawText(lineText, {
          x: cx - dx,
          y: cy - dy,
          size: fontSize,
          font,
          color: drawRgb,
          rotate: degrees(pageRot),
        });
      }
      flatItemsCount++;
    }

    if ((i + 1) % 20 === 0) {
      await yieldToMainFrame();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const bytes = await doc.save();

  return {
    bytes,
    filledFieldsCount,
    flatItemsCount,
    totalPages,
  };
}

export interface DetectedFlatFormPrompt {
  id: string;
  label: string;
  pageIndex: number;
  targetNormX: number;
  targetNormY: number;
  suggestedWidthNorm: number;
  fontSize: number;
  kindHint: 'blank-line' | 'label-colon' | 'question';
}

function cleanDetectedPromptLabel(raw: string): string {
  return raw
    .replace(/[_\.\-:]{2,}$/g, '')
    .replace(/[:\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Scans PDF pages lazily via the already-open pdfjs-dist Web Worker session in small
 * yielded batches to auto-detect questions, colon labels, and blank underscore/dot lines
 * on flat or semi-interactive PDF forms. Always calls page.cleanup() per page.
 */
export async function scanPdfFormTextPrompts(
  session: StampPreviewSession,
  options?: {
    acroWidgetRects?: PdfFormWidgetRect[];
    shouldCancel?: () => boolean;
    onBatchProgress?: (
      prompts: DetectedFlatFormPrompt[],
      scannedPages: number,
      totalPagesToScan: number
    ) => void;
    maxPages?: number;
  }
): Promise<DetectedFlatFormPrompt[]> {
  const maxPages = Math.min(session.totalPages, options?.maxPages ?? 40);
  const acroWidgetsByPage = new Map<number, PdfFormWidgetRect[]>();
  for (const w of options?.acroWidgetRects ?? []) {
    const arr = acroWidgetsByPage.get(w.pageIndex) ?? [];
    arr.push(w);
    acroWidgetsByPage.set(w.pageIndex, arr);
  }

  const results: DetectedFlatFormPrompt[] = [];
  const MAX_PROMPTS = 120;

  interface SpanRun {
    str: string;
    vx0: number;
    vx1: number;
    vy: number;
    fontSize: number;
  }

  interface RowChunk {
    text: string;
    vx0: number;
    vx1: number;
    vy: number;
    fontSize: number;
  }

  interface VisualRow {
    vy: number;
    fontSize: number;
    chunks: RowChunk[];
  }

  for (let pIdx = 0; pIdx < maxPages; pIdx++) {
    if (options?.shouldCancel?.() || results.length >= MAX_PROMPTS) {
      break;
    }

    const page = await session.pdfDoc.getPage(pIdx + 1);
    try {
      if (options?.shouldCancel?.()) break;
      const vp = page.getViewport({ scale: 1 });
      const pw = Math.max(1, vp.width);
      const ph = Math.max(1, vp.height);
      const textContent = await page.getTextContent();

      const runs: SpanRun[] = [];
      for (const rawItem of textContent.items) {
        if (!('str' in rawItem) || !('transform' in rawItem)) continue;
        const str = rawItem.str;
        if (!str || !str.trim()) continue;
        const tr = rawItem.transform;
        const pdfX = tr[4];
        const pdfY = tr[5];
        const rawW = typeof rawItem.width === 'number' ? rawItem.width : 0;
        const fontSize = Math.max(
          8,
          Math.min(24, Math.hypot(tr[0], tr[1]) || 11)
        );

        const [px0, py0] = vp.convertToViewportPoint(pdfX, pdfY);
        const [px1] = vp.convertToViewportPoint(pdfX + rawW, pdfY);
        const vx0 = Math.min(px0, px1);
        const vx1 = Math.max(px0, px1, vx0 + 2);
        if (!Number.isFinite(vx0) || !Number.isFinite(py0)) continue;

        runs.push({
          str,
          vx0,
          vx1,
          vy: py0,
          fontSize,
        });
      }

      // Group text spans into horizontal visual rows
      runs.sort((a, b) => a.vy - b.vy || a.vx0 - b.vx0);
      const rows: VisualRow[] = [];
      for (const run of runs) {
        const lastRow = rows[rows.length - 1];
        const rowTol = Math.max(4.5, (lastRow?.fontSize ?? run.fontSize) * 0.45);
        if (lastRow && Math.abs(run.vy - lastRow.vy) <= rowTol) {
          lastRow.chunks.push({
            text: run.str,
            vx0: run.vx0,
            vx1: run.vx1,
            vy: run.vy,
            fontSize: run.fontSize,
          });
        } else {
          rows.push({
            vy: run.vy,
            fontSize: run.fontSize,
            chunks: [
              {
                text: run.str,
                vx0: run.vx0,
                vx1: run.vx1,
                vy: run.vy,
                fontSize: run.fontSize,
              },
            ],
          });
        }
      }

      // Merge tightly adjacent runs into logical chunks per row
      for (const row of rows) {
        row.chunks.sort((a, b) => a.vx0 - b.vx0);
        const merged: RowChunk[] = [];
        for (const chunk of row.chunks) {
          const prev = merged[merged.length - 1];
          const gap = prev ? chunk.vx0 - prev.vx1 : Infinity;
          const joinLimit = Math.max(8, chunk.fontSize * 0.72);
          if (prev && gap <= joinLimit) {
            const needsSpace =
              gap > chunk.fontSize * 0.16 &&
              !prev.text.endsWith(' ') &&
              !chunk.text.startsWith(' ');
            prev.text = `${prev.text}${needsSpace ? ' ' : ''}${chunk.text}`;
            prev.vx1 = Math.max(prev.vx1, chunk.vx1);
            prev.fontSize = (prev.fontSize + chunk.fontSize) / 2;
          } else {
            merged.push({ ...chunk });
          }
        }
        row.chunks = merged;
      }

      const pageWidgets = acroWidgetsByPage.get(pIdx) ?? [];
      const pageCandidates: DetectedFlatFormPrompt[] = [];

      const overlapsExistingWidget = (nx: number, ny: number): boolean =>
        pageWidgets.some(
          (w) =>
            nx >= w.normX - 0.025 &&
            nx <= w.normX + w.normW + 0.025 &&
            ny >= w.normY - 0.025 &&
            ny <= w.normY + w.normH + 0.025
        );

      const hasNearbyCandidate = (nx: number, ny: number): boolean =>
        pageCandidates.some(
          (c) =>
            Math.abs(c.targetNormX - nx) < 0.05 &&
            Math.abs(c.targetNormY - ny) < 0.022
        );

      const pushCandidate = (
        label: string,
        vx: number,
        vyCenter: number,
        widthPts: number,
        fs: number,
        kindHint: DetectedFlatFormPrompt['kindHint']
      ) => {
        if (results.length + pageCandidates.length >= MAX_PROMPTS) return;
        const clean = cleanDetectedPromptLabel(label);
        if (clean.length < 2 || !/[a-zA-Z\u00C0-\u024F]/.test(clean)) return;
        const truncated =
          clean.length > 64 ? `${clean.slice(0, 61).trim()}...` : clean;
        const nx = Math.max(0.03, Math.min(0.88, vx / pw));
        const ny = Math.max(0.03, Math.min(0.96, vyCenter / ph));
        if (overlapsExistingWidget(nx, ny) || hasNearbyCandidate(nx, ny)) return;

        pageCandidates.push({
          id: `flat-q-p${pIdx}-${pageCandidates.length}`,
          label: truncated,
          pageIndex: pIdx,
          targetNormX: nx,
          targetNormY: ny,
          suggestedWidthNorm: Math.max(0.14, Math.min(0.65, widthPts / pw)),
          fontSize: Math.max(9, Math.min(14, Math.round(fs * 0.92))),
          kindHint,
        });
      };

      const isBlankOnly = (text: string): boolean =>
        /^[_\.\-\s]{3,}$/.test(text.trim()) && /[_\.\-]{3,}/.test(text);

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];
        const nextRow = rows[rIdx + 1];
        const prevRow = rIdx > 0 ? rows[rIdx - 1] : null;
        const verticalClearanceBelow = nextRow
          ? nextRow.vy - row.vy
          : ph - row.vy;

        for (let cIdx = 0; cIdx < row.chunks.length; cIdx++) {
          const chunk = row.chunks[cIdx];
          const text = chunk.text.trim();
          const fs = chunk.fontSize;
          const nextChunk = row.chunks[cIdx + 1];
          const prevChunk = cIdx > 0 ? row.chunks[cIdx - 1] : null;

          // Pattern 1: Inline or segmented blank runs (____, ......, ----) inside a chunk
          const blankRegex = /(_{3,}|\.{4,}|-{4,})/g;
          if (blankRegex.test(text) && !isBlankOnly(text)) {
            blankRegex.lastIndex = 0;
            let lastEnd = 0;
            let match: RegExpExecArray | null;
            const totalChars = Math.max(1, text.length);
            const spanW = chunk.vx1 - chunk.vx0;
            while ((match = blankRegex.exec(text)) !== null) {
              const beforeSegment = text.slice(lastEnd, match.index).trim();
              const blankStartRatio = match.index / totalChars;
              const blankWidthRatio = match[0].length / totalChars;
              let labelCandidate = cleanDetectedPromptLabel(beforeSegment);
              if (!labelCandidate && prevChunk) {
                labelCandidate = cleanDetectedPromptLabel(prevChunk.text);
              }
              if (labelCandidate) {
                const startX = chunk.vx0 + spanW * blankStartRatio + 2;
                const widthPts = Math.max(70, spanW * blankWidthRatio);
                pushCandidate(
                  labelCandidate,
                  startX,
                  row.vy - fs * 0.34,
                  widthPts,
                  fs,
                  'blank-line'
                );
              }
              lastEnd = match.index + match[0].length;
            }
            continue;
          }

          // Pattern 2: Standalone blank run chunk ("_______") paired with label to its left or row above
          if (isBlankOnly(text)) {
            let labelCandidate = prevChunk
              ? cleanDetectedPromptLabel(prevChunk.text)
              : '';
            if (!labelCandidate && prevRow && row.vy - prevRow.vy <= fs * 2.2) {
              const alignedAbove = prevRow.chunks.find(
                (pc) =>
                  !isBlankOnly(pc.text) &&
                  pc.vx1 >= chunk.vx0 - 24 &&
                  pc.vx0 <= chunk.vx1 + 24
              );
              if (alignedAbove) {
                labelCandidate = cleanDetectedPromptLabel(alignedAbove.text);
              }
            }
            if (labelCandidate) {
              pushCandidate(
                labelCandidate,
                chunk.vx0 + 2,
                row.vy - fs * 0.34,
                Math.max(70, chunk.vx1 - chunk.vx0),
                fs,
                'blank-line'
              );
            }
            continue;
          }

          // Pattern 3: Short/medium label ending with colon ("Full Name:") with empty space to right or below
          if (
            text.endsWith(':') &&
            text.length >= 3 &&
            text.length <= 54 &&
            !/^https?:$/i.test(text)
          ) {
            const spaceToRight = nextChunk
              ? nextChunk.vx0 - chunk.vx1
              : pw * 0.92 - chunk.vx1;
            const hasInlineValue = nextChunk && nextChunk.vx0 - chunk.vx1 < 42;
            if (!hasInlineValue) {
              if (spaceToRight >= 56 && chunk.vx1 < pw * 0.8) {
                pushCandidate(
                  text,
                  chunk.vx1 + Math.max(8, fs * 0.65),
                  row.vy - fs * 0.32,
                  Math.min(220, spaceToRight - 10),
                  fs,
                  'label-colon'
                );
              } else if (verticalClearanceBelow >= fs * 1.75) {
                pushCandidate(
                  text,
                  chunk.vx0 + 4,
                  row.vy + fs * 1.15,
                  Math.max(120, pw * 0.5),
                  fs,
                  'label-colon'
                );
              }
              continue;
            }
          }

          // Pattern 4: Question line ("...?"), or numbered prompt ("1. Reason for visit") with answer space below
          const isQuestionOrNumberedPrompt =
            row.chunks.length === 1 &&
            text.length >= 6 &&
            text.length <= 120 &&
            (text.endsWith('?') ||
              (/^\d{1,2}[.)]\s+[A-Za-z]/.test(text) &&
                !text.includes('   '))) &&
            verticalClearanceBelow >= fs * 1.85 &&
            row.vy < ph * 0.91;

          if (isQuestionOrNumberedPrompt) {
            pushCandidate(
              text,
              chunk.vx0 + 6,
              row.vy + fs * 1.2,
              Math.max(160, pw * 0.6),
              fs,
              'question'
            );
          }
        }
      }

      results.push(...pageCandidates);
    } finally {
      try {
        page.cleanup();
      } catch {
        // ignore cleanup errors
      }
    }

    if (
      (pIdx + 1) % 2 === 0 ||
      pIdx === maxPages - 1 ||
      results.length >= MAX_PROMPTS
    ) {
      options?.onBatchProgress?.([...results], pIdx + 1, maxPages);
      await yieldToMainFrame();
    }
  }

  return results;
}

function mapVisualNormRectToPdfRectEngine(
  normX: number,
  normY: number,
  normW: number,
  normH: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  pageRot: number
): { x: number; y: number; width: number; height: number } {
  const vx0 = Math.max(0.005, Math.min(0.985, normX));
  const vy0 = Math.max(0.005, Math.min(0.985, normY));
  const vx1 = Math.max(vx0 + 0.01, Math.min(0.995, normX + normW));
  const vy1 = Math.max(vy0 + 0.01, Math.min(0.995, normY + normH));

  const unprojectPoint = (visX: number, visY: number): [number, number] => {
    if (pageRot === 90) return [visY, visX];
    if (pageRot === 180) return [1 - visX, visY];
    if (pageRot === 270) return [1 - visY, 1 - visX];
    return [visX, 1 - visY];
  };

  const [ua, va] = unprojectPoint(vx0, vy0);
  const [ub, vb] = unprojectPoint(vx1, vy1);

  const uMin = Math.min(ua, ub);
  const uMax = Math.max(ua, ub);
  const vMin = Math.min(va, vb);
  const vMax = Math.max(va, vb);

  return {
    x: boxX + boxW * uMin,
    y: boxY + boxH * vMin,
    width: Math.max(10, boxW * (uMax - uMin)),
    height: Math.max(10, boxH * (vMax - vMin)),
  };
}

/**
 * Embeds real interactive AcroForm fields (text fields, checkboxes, dropdowns, and radio groups)
 * onto the selected PDF using pdf-lib inside a background Web Worker (with yielded fallback).
 */
export async function createFillablePdfForm(
  file: File,
  fieldsToCreate: PdfCreateFormFieldItem[]
): Promise<{
  bytes: Uint8Array;
  createdCount: number;
  totalPages: number;
}> {
  if (!fieldsToCreate || fieldsToCreate.length === 0) {
    throw new Error('Add at least one form field before exporting.');
  }

  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'createFillablePdfForm',
      fileName: file.name,
      buffer: workerBuffer,
      fields: fieldsToCreate,
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'createFillablePdfForm') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      createdCount: workerRes.createdCount,
      totalPages: workerRes.totalPages,
    };
  }

  // Graceful yielded main-thread fallback
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  const form = doc.getForm();
  try {
    if (form.hasXFA()) {
      form.deleteXFA();
    }
  } catch {
    // ignore
  }

  const helveticaFont = await doc.embedFont(StandardFonts.Helvetica);
  const usedNames = new Set<string>();
  try {
    for (const existing of form.getFields()) {
      usedNames.add(existing.getName());
    }
  } catch {
    // ignore
  }

  const allocateUniqueName = (raw: string, fallbackPrefix: string): string => {
    const base =
      raw
        .trim()
        .replace(/[^\w.\- ]+/g, '_')
        .replace(/\s+/g, '_') || fallbackPrefix;
    let candidate = base;
    let suffix = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix++;
    }
    usedNames.add(candidate);
    return candidate;
  };

  const createdRadios = new Map<
    string,
    { group: PDFRadioGroup; pendingSelection?: string }
  >();
  let createdCount = 0;

  for (let i = 0; i < fieldsToCreate.length; i++) {
    const item = fieldsToCreate[i];
    const page = pages[item.pageIndex];
    if (!page) continue;

    const { width, height } = page.getSize();
    const crop = page.getCropBox();
    const boxX = crop?.x ?? 0;
    const boxY = crop?.y ?? 0;
    const boxW = crop?.width || width;
    const boxH = crop?.height || height;
    const pageRot = ((page.getRotation().angle % 360) + 360) % 360;

    const rect = mapVisualNormRectToPdfRectEngine(
      item.normX,
      item.normY,
      item.normW,
      item.normH,
      boxX,
      boxY,
      boxW,
      boxH,
      pageRot
    );

    if (item.kind === 'text') {
      const name = allocateUniqueName(item.fieldName, `text_field_${i + 1}`);
      const tf = form.createTextField(name);
      if (item.multiline) tf.enableMultiline();
      if (item.required) tf.enableRequired();
      if (item.defaultValue) {
        tf.setText(sanitizeLineForWinAnsiFallback(helveticaFont, item.defaultValue));
      }
      tf.addToPage(page, {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        borderWidth: 1,
        borderColor: rgb(0.32, 0.36, 0.48),
        backgroundColor: rgb(0.97, 0.98, 1),
        textColor: rgb(0.09, 0.09, 0.12),
        font: helveticaFont,
      });
      createdCount++;
    } else if (item.kind === 'checkbox') {
      const name = allocateUniqueName(item.fieldName, `checkbox_${i + 1}`);
      const cb = form.createCheckBox(name);
      if (item.required) cb.enableRequired();
      const boxSize = Math.max(10, Math.min(rect.width, rect.height));
      const cx = rect.x + (rect.width - boxSize) / 2;
      const cy = rect.y + (rect.height - boxSize) / 2;
      cb.addToPage(page, {
        x: cx,
        y: cy,
        width: boxSize,
        height: boxSize,
        borderWidth: 1.2,
        borderColor: rgb(0.28, 0.32, 0.42),
        backgroundColor: rgb(1, 1, 1),
        textColor: rgb(0.09, 0.09, 0.12),
      });
      if (item.checked) cb.check();
      createdCount++;
    } else if (item.kind === 'dropdown') {
      const name = allocateUniqueName(item.fieldName, `dropdown_${i + 1}`);
      const dd = form.createDropdown(name);
      if (item.required) dd.enableRequired();
      const opts = (item.options || [])
        .map((o) => sanitizeLineForWinAnsiFallback(helveticaFont, o.trim()))
        .filter(Boolean);
      const finalOpts = opts.length > 0 ? opts : ['Option 1', 'Option 2'];
      dd.addOptions(finalOpts);
      const def = sanitizeLineForWinAnsiFallback(
        helveticaFont,
        (item.defaultValue || '').trim()
      );
      if (def && finalOpts.includes(def)) dd.select(def);
      dd.addToPage(page, {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        borderWidth: 1,
        borderColor: rgb(0.32, 0.36, 0.48),
        backgroundColor: rgb(0.97, 0.98, 1),
        textColor: rgb(0.09, 0.09, 0.12),
        font: helveticaFont,
      });
      createdCount++;
    } else if (item.kind === 'radio') {
      const rawGroup =
        item.fieldName
          .trim()
          .replace(/[^\w.\- ]+/g, '_')
          .replace(/\s+/g, '_') || `radio_group_${i + 1}`;
      let entry = createdRadios.get(rawGroup);
      if (!entry) {
        const uniqueGroupName = allocateUniqueName(
          rawGroup,
          `radio_group_${i + 1}`
        );
        const rg = form.createRadioGroup(uniqueGroupName);
        if (item.required) rg.enableRequired();
        entry = { group: rg };
        createdRadios.set(rawGroup, entry);
      }

      const opts = (item.options || [])
        .map((o) => sanitizeLineForWinAnsiFallback(helveticaFont, o.trim()))
        .filter(Boolean);
      const finalOpts = opts.length > 0 ? opts : [`Option_${i + 1}`];
      const def = sanitizeLineForWinAnsiFallback(
        helveticaFont,
        (item.defaultValue || '').trim()
      );
      if (def && finalOpts.includes(def)) entry.pendingSelection = def;

      if (finalOpts.length === 1) {
        const btnSize = Math.max(10, Math.min(rect.width, rect.height));
        const rx = rect.x + (rect.width - btnSize) / 2;
        const ry = rect.y + (rect.height - btnSize) / 2;
        entry.group.addOptionToPage(finalOpts[0], page, {
          x: rx,
          y: ry,
          width: btnSize,
          height: btnSize,
          borderWidth: 1.2,
          borderColor: rgb(0.28, 0.32, 0.42),
          backgroundColor: rgb(1, 1, 1),
          textColor: rgb(0.09, 0.09, 0.12),
        });
      } else {
        const slotW = rect.width / finalOpts.length;
        const btnSize = Math.max(
          10,
          Math.min(rect.height * 0.82, slotW * 0.35, 18)
        );
        const fontSize = Math.max(8, Math.min(12, btnSize * 0.72));
        for (let oIdx = 0; oIdx < finalOpts.length; oIdx++) {
          const optLabel = finalOpts[oIdx];
          const slotX = rect.x + oIdx * slotW;
          const ry = rect.y + (rect.height - btnSize) / 2;
          entry.group.addOptionToPage(optLabel, page, {
            x: slotX + 2,
            y: ry,
            width: btnSize,
            height: btnSize,
            borderWidth: 1.2,
            borderColor: rgb(0.28, 0.32, 0.42),
            backgroundColor: rgb(1, 1, 1),
            textColor: rgb(0.09, 0.09, 0.12),
          });
          page.drawText(optLabel, {
            x: slotX + btnSize + 5,
            y: rect.y + (rect.height - fontSize * 0.72) / 2,
            size: fontSize,
            font: helveticaFont,
            color: rgb(0.12, 0.12, 0.16),
          });
        }
      }
      createdCount++;
    }

    if ((i + 1) % 12 === 0) {
      await yieldToMainFrame();
    }
  }

  for (const entry of createdRadios.values()) {
    if (entry.pendingSelection) {
      try {
        entry.group.select(entry.pendingSelection);
      } catch {
        // ignore
      }
    }
  }

  try {
    form.updateFieldAppearances(helveticaFont);
  } catch {
    // ignore
  }

  doc.setProducer('Tveezal Sutra');
  const bytes = await doc.save();

  return {
    bytes,
    createdCount,
    totalPages,
  };
}

function safeIsoDateEngine(d: Date | undefined): string | null {
  if (!d || !(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/**
 * Reads existing PDF document metadata (Title, Author, Subject, Keywords, Creator, Producer,
 * CreationDate, ModificationDate) without altering source values, inside a background Web Worker.
 */
export async function inspectPdfMetadata(
  file: File
): Promise<PdfMetadataSnapshot> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'inspectPdfMetadata',
      fileName: file.name,
      buffer: workerBuffer,
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'inspectPdfMetadata') {
    return workerRes.metadata;
  }

  // Graceful yielded main-thread fallback
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  await yieldToMainFrame();

  return {
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '',
    producer: doc.getProducer() ?? '',
    creationDateIso: safeIsoDateEngine(doc.getCreationDate()),
    modificationDateIso: safeIsoDateEngine(doc.getModificationDate()),
    totalPages: doc.getPageCount(),
    hasXmpMetadata: doc.catalog.has(PDFName.of('Metadata')),
  };
}

/**
 * Updates PDF metadata properties (Title, Author, Subject, Keywords, Creator, Producer)
 * on a fresh byte copy via pdf-lib without overwriting user Creator/Producer values.
 */
export async function updatePdfMetadata(
  file: File,
  metadata: PdfMetadataInput
): Promise<{
  bytes: Uint8Array;
  totalPages: number;
  modificationDateIso: string;
}> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'updatePdfMetadata',
      fileName: file.name,
      buffer: workerBuffer,
      metadata,
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'updatePdfMetadata') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      totalPages: workerRes.totalPages,
      modificationDateIso: workerRes.modificationDateIso,
    };
  }

  // Graceful yielded main-thread fallback
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const totalPages = doc.getPageCount();
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  doc.setTitle(metadata.title ?? '');
  doc.setAuthor(metadata.author ?? '');
  doc.setSubject(metadata.subject ?? '');
  const trimmedKeywords = (metadata.keywords ?? '').trim();
  doc.setKeywords(trimmedKeywords ? [trimmedKeywords] : []);
  doc.setCreator(metadata.creator ?? '');
  doc.setProducer(metadata.producer ?? '');

  const now = new Date();
  doc.setModificationDate(now);
  await yieldToMainFrame();

  const bytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });

  return {
    bytes,
    totalPages,
    modificationDateIso: now.toISOString(),
  };
}

/**
 * Strips all or selected metadata properties (Title, Author, Subject, Keywords, Creator,
 * Producer, Dates, and catalog XMP metadata stream) on a fresh Uint8Array copy via pdf-lib.
 */
export async function removePdfMetadata(
  file: File,
  options: RemovePdfMetadataOptions
): Promise<{
  bytes: Uint8Array;
  totalPages: number;
  strippedFields: string[];
}> {
  const rawBuffer = await file.arrayBuffer();
  const workerBuffer = rawBuffer.slice(0);

  const workerRes = await dispatchPdfWorkerTask((id) => ({
    message: {
      id,
      type: 'removePdfMetadata',
      fileName: file.name,
      buffer: workerBuffer,
      options,
    },
    transfer: [workerBuffer],
  }));

  if (workerRes && workerRes.type === 'removePdfMetadata') {
    return {
      bytes: new Uint8Array(workerRes.buffer),
      totalPages: workerRes.totalPages,
      strippedFields: workerRes.strippedFields,
    };
  }

  // Graceful yielded main-thread fallback
  const doc = await PDFDocument.load(new Uint8Array(rawBuffer), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  const totalPages = doc.getPageCount();
  if (totalPages < 1) {
    throw new Error(`"${file.name}" contains no readable pages.`);
  }

  const stripAll = Boolean(options.stripAll);
  const strippedFields: string[] = [];
  const infoLookup = doc.context.lookup(doc.context.trailerInfo.Info);
  const infoDict = infoLookup instanceof PDFDict ? infoLookup : null;

  if (stripAll || options.title) {
    doc.setTitle('');
    infoDict?.delete(PDFName.of('Title'));
    strippedFields.push('Title');
  }
  if (stripAll || options.author) {
    doc.setAuthor('');
    infoDict?.delete(PDFName.of('Author'));
    strippedFields.push('Author');
  }
  if (stripAll || options.subject) {
    doc.setSubject('');
    infoDict?.delete(PDFName.of('Subject'));
    strippedFields.push('Subject');
  }
  if (stripAll || options.keywords) {
    doc.setKeywords([]);
    infoDict?.delete(PDFName.of('Keywords'));
    strippedFields.push('Keywords');
  }
  if (stripAll || options.creator) {
    doc.setCreator('');
    infoDict?.delete(PDFName.of('Creator'));
    strippedFields.push('Creator');
  }
  if (stripAll || options.producer) {
    doc.setProducer('');
    infoDict?.delete(PDFName.of('Producer'));
    strippedFields.push('Producer');
  }
  if (stripAll || options.dates) {
    infoDict?.delete(PDFName.of('CreationDate'));
    infoDict?.delete(PDFName.of('ModDate'));
    strippedFields.push('Dates');
  }

  if (stripAll) {
    if (doc.catalog.has(PDFName.of('Metadata'))) {
      doc.catalog.delete(PDFName.of('Metadata'));
      strippedFields.push('XMP Metadata');
    }
    const afterInfo = doc.context.lookup(doc.context.trailerInfo.Info);
    if (afterInfo instanceof PDFDict && afterInfo.keys().length === 0) {
      delete doc.context.trailerInfo.Info;
    }
  }

  await yieldToMainFrame();

  const bytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });

  return {
    bytes,
    totalPages,
    strippedFields,
  };
}
