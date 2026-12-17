import { PDFDocument, PDFName, PDFNumber, StandardFonts, degrees, rgb } from 'pdf-lib';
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
  /** Detected typography */
  fontFamily: DetectedFontFamily;
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  /** RGB 0-255 */
  textColor: string;
  bgColor: string;
  isCustom?: boolean;
}

export interface RenderedPageMeta {
  pageIndex: number;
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
  pdfBytes: Uint8Array,
  pageIndex: number,
  canvas: HTMLCanvasElement,
  scale = 1.4
): Promise<RenderedPageMeta> {
  const dataCopy = new Uint8Array(pdfBytes.byteLength);
  dataCopy.set(pdfBytes);

  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageIndex + 1);
  const baseViewport = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale });

  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    await loadingTask.destroy();
    throw new Error('Could not initialize canvas 2D context.');
  }

  await page.render({ canvas, canvasContext: ctx, viewport }).promise;

  const textContent = await page.getTextContent();
  const styles = textContent.styles as Record<string, { fontFamily?: string } | undefined>;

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
  for (const item of textContent.items) {
    if (!('str' in item) || !item.str || !item.str.trim()) continue;
    const t = item.transform;
    const fontSize = Math.max(6, Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 12);
    const x = t[4];
    const y = t[5];
    const width = Math.max(item.width || item.str.length * fontSize * 0.52, fontSize * 0.6);
    const styleMeta = styles[item.fontName];
    const { family, isBold, isItalic } = classifyFont(item.fontName || '', styleMeta?.fontFamily);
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

  const textBlocks: EditableTextBlock[] = grouped.map((group, idx) => {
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

    return {
      id: `p${pageIndex}-b${idx}`,
      pageIndex,
      originalText: text,
      text,
      pdfX,
      pdfY,
      pdfWidth,
      pdfHeight,
      fontFamily: first.fontFamily,
      fontSize: Math.round(first.fontSize * 10) / 10,
      isBold: first.isBold,
      isItalic: first.isItalic,
      textColor,
      bgColor,
    };
  });

  await loadingTask.destroy();

  return {
    pageIndex,
    pdfWidth: baseViewport.width,
    pdfHeight: baseViewport.height,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    scale,
    textBlocks,
  };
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

export async function exportEditedPdf(
  originalBytes: Uint8Array,
  modifiedBlocks: EditableTextBlock[]
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const fontCache = new Map<StandardFonts, Awaited<ReturnType<PDFDocument['embedFont']>>>();

  const getFont = async (sf: StandardFonts) => {
    const existing = fontCache.get(sf);
    if (existing) return existing;
    const embedded = await doc.embedFont(sf);
    fontCache.set(sf, embedded);
    return embedded;
  };

  for (const block of modifiedBlocks) {
    const page = pages[block.pageIndex];
    if (!page) continue;

    // Cover original text area when modifying existing PDF text
    if (!block.isCustom) {
      const bg = hexToRgbFraction(block.bgColor);
      page.drawRectangle({
        x: Math.max(0, block.pdfX - 2),
        y: Math.max(0, block.pdfY - block.fontSize * 0.28),
        width: block.pdfWidth + 6,
        height: block.fontSize * 1.38,
        color: rgb(bg.r, bg.g, bg.b),
      });
    }

    if (block.text.trim().length > 0) {
      const sf = resolveStandardFont(block.fontFamily, block.isBold, block.isItalic);
      const font = await getFont(sf);
      const fg = hexToRgbFraction(block.textColor);
      page.drawText(block.text, {
        x: block.pdfX,
        y: block.pdfY,
        size: block.fontSize,
        font,
        color: rgb(fg.r, fg.g, fg.b),
      });
    }
  }

  return doc.save();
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
