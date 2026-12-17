/// <reference lib="webworker" />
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

export interface WorkerTextEditBlock {
  pageIndex: number;
  text: string;
  pdfX: number;
  pdfY: number;
  pdfWidth: number;
  pdfHeight: number;
  origPdfX?: number;
  origPdfY?: number;
  origPdfWidth?: number;
  origPdfHeight?: number;
  fontFamily: 'helvetica' | 'times' | 'courier';
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  isUnderline?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  lineHeight?: number;
  direction?: 'ltr' | 'rtl';
  textColor: string;
  bgColor: string;
  hasBgMask?: boolean;
  isCustom?: boolean;
}

export type WorkerFormFieldKind = 'text' | 'checkbox' | 'dropdown' | 'radio';

export interface WorkerFormWidgetRect {
  pageIndex: number;
  /** Visual normalized coordinates (0..1) relative to rendered page top-left */
  normX: number;
  normY: number;
  normW: number;
  normH: number;
  optionValue?: string;
}

export interface WorkerFormFieldDescriptor {
  id: string;
  name: string;
  kind: WorkerFormFieldKind;
  multiline: boolean;
  readOnly: boolean;
  required: boolean;
  options: string[];
  value: string;
  checked: boolean;
  pageIndex: number;
  widgets: WorkerFormWidgetRect[];
}

export interface WorkerFormFieldValueInput {
  value?: string;
  checked?: boolean;
}

export interface WorkerFlatAnnotationItem {
  id: string;
  kind: 'text' | 'check';
  pageIndex: number;
  /** Normalized visual center (0..1) relative to rendered page top-left */
  normX: number;
  normY: number;
  text: string;
  fontSize: number;
  color: string;
  fontFamily: 'helvetica' | 'times' | 'courier';
  isBold?: boolean;
  align?: 'left' | 'center';
}

export interface WorkerCreateFormFieldItem {
  id: string;
  kind: 'text' | 'checkbox' | 'dropdown' | 'radio';
  pageIndex: number;
  /** Visual normalized box top-left & dimensions (0..1) relative to rendered page */
  normX: number;
  normY: number;
  normW: number;
  normH: number;
  fieldName: string;
  defaultValue: string;
  checked: boolean;
  multiline?: boolean;
  required?: boolean;
  options: string[];
  fontSize?: number;
}

export interface WorkerPdfMetadataSnapshot {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDateIso: string | null;
  modificationDateIso: string | null;
  totalPages: number;
  hasXmpMetadata?: boolean;
}

export interface WorkerRemoveMetadataOptions {
  stripAll: boolean;
  title: boolean;
  author: boolean;
  subject: boolean;
  keywords: boolean;
  creator: boolean;
  producer: boolean;
  dates: boolean;
}

export interface WorkerPdfMetadataInput {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export type PdfWorkerRequest =
  | {
      id: number;
      type: 'inspectPdf';
      fileName: string;
      fileSize: number;
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      type: 'mergePdf';
      sources: { fileId: string; fileName: string; buffer: ArrayBuffer }[];
      steps: { fileId: string; pageIndex: number; rotationDelta?: number }[];
      options: {
        sequentialPageLabels: boolean;
        optimizeOutput: boolean;
      };
    }
  | {
      id: number;
      type: 'splitPdf';
      fileName: string;
      buffer: ArrayBuffer;
      groups: {
        filename: string;
        rangeLabel: string;
        pageIndices: number[];
      }[];
    }
  | {
      id: number;
      type: 'zipFiles';
      files: { filename: string; buffer: ArrayBuffer }[];
    }
  | {
      id: number;
      type: 'editPdfText';
      fileName: string;
      buffer: ArrayBuffer;
      blocks: WorkerTextEditBlock[];
    }
  | {
      id: number;
      type: 'addPageNumbers';
      fileName: string;
      buffer: ArrayBuffer;
      options: {
        position:
          | 'bottom-left'
          | 'bottom-center'
          | 'bottom-right'
          | 'top-left'
          | 'top-center'
          | 'top-right';
        formatTemplate: string;
        startAt: number;
        skipFirstPage: boolean;
        targetPageIndices?: number[];
        fontFamily: 'helvetica' | 'times' | 'courier';
        isBold?: boolean;
        fontSize: number;
        marginOffset: number;
        textColor: string;
      };
    }
  | {
      id: number;
      type: 'addWatermark';
      fileName: string;
      buffer: ArrayBuffer;
      options: {
        mode: 'text' | 'image';
        text: string;
        fontFamily: 'helvetica' | 'times' | 'courier';
        isBold?: boolean;
        fontSize: number;
        textColor: string;
        imageBuffer?: ArrayBuffer;
        imageMime?: 'image/png' | 'image/jpeg';
        imageScale: number;
        opacity: number;
        rotation: number;
        position:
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
        layer: 'over' | 'behind';
        targetPageIndices?: number[];
      };
    }
  | {
      id: number;
      type: 'signPdf';
      fileName: string;
      buffer: ArrayBuffer;
      options: {
        signatureBuffer: ArrayBuffer;
        signatureMime: 'image/png' | 'image/jpeg';
        normX: number;
        normY: number;
        normWidth: number;
        opacity: number;
        targetPageIndices?: number[];
      };
    }
  | {
      id: number;
      type: 'addStamps';
      fileName: string;
      buffer: ArrayBuffer;
      options: {
        mode: 'text' | 'image';
        text: string;
        stampStyle: 'double-border' | 'single-border' | 'solid-badge';
        color: string;
        fontFamily: 'helvetica' | 'times' | 'courier';
        imageBuffer?: ArrayBuffer;
        imageMime?: 'image/png' | 'image/jpeg';
        normX: number;
        normY: number;
        normWidth: number;
        rotation: number;
        opacity: number;
        targetPageIndices?: number[];
      };
    }
  | {
      id: number;
      type: 'inspectPdfForm';
      fileName: string;
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      type: 'fillPdfForm';
      fileName: string;
      buffer: ArrayBuffer;
      options: {
        fieldValues: Record<string, WorkerFormFieldValueInput>;
        flatItems: WorkerFlatAnnotationItem[];
        flatten: boolean;
      };
    }
  | {
      id: number;
      type: 'createFillablePdfForm';
      fileName: string;
      buffer: ArrayBuffer;
      fields: WorkerCreateFormFieldItem[];
    }
  | {
      id: number;
      type: 'inspectPdfMetadata';
      fileName: string;
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      type: 'updatePdfMetadata';
      fileName: string;
      buffer: ArrayBuffer;
      metadata: WorkerPdfMetadataInput;
    }
  | {
      id: number;
      type: 'removePdfMetadata';
      fileName: string;
      buffer: ArrayBuffer;
      options: WorkerRemoveMetadataOptions;
    };

export type PdfWorkerResponse =
  | {
      id: number;
      ok: true;
      type: 'inspectPdf';
      pageCount: number;
    }
  | {
      id: number;
      ok: true;
      type: 'mergePdf';
      buffer: ArrayBuffer;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'splitPdf';
      items: {
        filename: string;
        rangeLabel: string;
        pageCount: number;
        buffer: ArrayBuffer;
      }[];
    }
  | {
      id: number;
      ok: true;
      type: 'zipFiles';
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      ok: true;
      type: 'editPdfText';
      buffer: ArrayBuffer;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'addPageNumbers';
      buffer: ArrayBuffer;
      numberedPages: number;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'addWatermark';
      buffer: ArrayBuffer;
      stampedPages: number;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'signPdf';
      buffer: ArrayBuffer;
      signedPages: number;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'addStamps';
      buffer: ArrayBuffer;
      stampedPages: number;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'inspectPdfForm';
      totalPages: number;
      hasXfa: boolean;
      fields: WorkerFormFieldDescriptor[];
    }
  | {
      id: number;
      ok: true;
      type: 'fillPdfForm';
      buffer: ArrayBuffer;
      filledFieldsCount: number;
      flatItemsCount: number;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'createFillablePdfForm';
      buffer: ArrayBuffer;
      createdCount: number;
      totalPages: number;
      byteLength: number;
    }
  | {
      id: number;
      ok: true;
      type: 'inspectPdfMetadata';
      metadata: WorkerPdfMetadataSnapshot;
    }
  | {
      id: number;
      ok: true;
      type: 'updatePdfMetadata';
      buffer: ArrayBuffer;
      totalPages: number;
      byteLength: number;
      modificationDateIso: string;
    }
  | {
      id: number;
      ok: true;
      type: 'removePdfMetadata';
      buffer: ArrayBuffer;
      totalPages: number;
      byteLength: number;
      strippedFields: string[];
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function yieldWorkerTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
    return bytes.buffer as ArrayBuffer;
  }
  return bytes.slice().buffer as ArrayBuffer;
}

async function handleInspectPdf(
  fileName: string,
  fileSize: number,
  buffer: ArrayBuffer
): Promise<{ pageCount: number }> {
  if (fileSize === 0 || buffer.byteLength === 0) {
    throw new Error(`"${fileName}" is empty (0 bytes) and cannot be processed.`);
  }

  const headerSlice = new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength));
  let headerAscii = '';
  for (let i = 0; i < headerSlice.length; i++) {
    headerAscii += String.fromCharCode(headerSlice[i]);
  }
  if (!headerAscii.includes('%PDF-')) {
    throw new Error(`"${fileName}" is not a valid PDF document.`);
  }

  try {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: false });
    const pageCount = doc.getPageCount();
    if (pageCount < 1) {
      throw new Error(`"${fileName}" contains no readable pages.`);
    }
    return { pageCount };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected or encrypted. Unlock it first before processing.`
      );
    }
    if (msg.startsWith(`"${fileName}"`)) {
      throw err;
    }
    throw new Error(
      `"${fileName}" appears to be corrupted or uses an unsupported PDF structure.`
    );
  }
}

async function handleMergePdf(
  sources: { fileId: string; fileName: string; buffer: ArrayBuffer }[],
  steps: { fileId: string; pageIndex: number; rotationDelta?: number }[],
  options: { sequentialPageLabels: boolean; optimizeOutput: boolean }
): Promise<{ buffer: ArrayBuffer; totalPages: number; byteLength: number }> {
  if (steps.length === 0) {
    throw new Error('Select at least one PDF page to merge.');
  }

  const sourceMap = new Map(sources.map((s) => [s.fileId, s]));
  const loadedDocs = new Map<string, PDFDocument>();
  const merged = await PDFDocument.create();

  const getLoadedDoc = async (fileId: string): Promise<{ doc: PDFDocument; fileName: string }> => {
    const srcMeta = sourceMap.get(fileId);
    if (!srcMeta) {
      throw new Error('One of the queued PDF files could not be found.');
    }
    const cached = loadedDocs.get(fileId);
    if (cached) return { doc: cached, fileName: srcMeta.fileName };
    try {
      const doc = await PDFDocument.load(srcMeta.buffer, { ignoreEncryption: false });
      loadedDocs.set(fileId, doc);
      return { doc, fileName: srcMeta.fileName };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/encrypt/i.test(msg) || /password/i.test(msg)) {
        throw new Error(
          `"${srcMeta.fileName}" is password-protected or encrypted and cannot be merged.`
        );
      }
      throw new Error(
        `"${srcMeta.fileName}" could not be read. It may be corrupted or unsupported.`
      );
    }
  };

  let i = 0;
  let processedChunks = 0;
  while (i < steps.length) {
    const startStep = steps[i];
    const run: { fileId: string; pageIndex: number; rotationDelta?: number }[] = [startStep];
    let j = i + 1;
    // Cap contiguous copyPages batch to 24 pages so 500-700+ page merges stay responsive and low-peak RAM
    while (j < steps.length && steps[j].fileId === startStep.fileId && run.length < 24) {
      run.push(steps[j]);
      j++;
    }

    const { doc: srcDoc, fileName } = await getLoadedDoc(startStep.fileId);
    const maxPages = srcDoc.getPageCount();
    const indices = run.map((item) => {
      if (item.pageIndex < 0 || item.pageIndex >= maxPages) {
        throw new Error(
          `Page ${item.pageIndex + 1} does not exist in "${fileName}" (${maxPages} pages).`
        );
      }
      return item.pageIndex;
    });

    const copiedPages = await merged.copyPages(srcDoc, indices);
    copiedPages.forEach((copiedPage, idx) => {
      const rot = run[idx].rotationDelta ?? 0;
      if (rot !== 0) {
        const current = copiedPage.getRotation().angle;
        copiedPage.setRotation(degrees((current + rot + 360) % 360));
      }
      merged.addPage(copiedPage);
    });

    processedChunks++;
    if (processedChunks % 4 === 0) {
      await yieldWorkerTick();
    }
    i = j;
  }

  // Release source doc references before final serialization
  loadedDocs.clear();
  sourceMap.clear();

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
      // non-fatal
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

  const outBuf = toExactArrayBuffer(bytes);
  return {
    buffer: outBuf,
    totalPages: merged.getPageCount(),
    byteLength: outBuf.byteLength,
  };
}

async function handleSplitPdf(
  fileName: string,
  buffer: ArrayBuffer,
  groups: { filename: string; rangeLabel: string; pageIndices: number[] }[]
): Promise<{
  items: { filename: string; rangeLabel: string; pageCount: number; buffer: ArrayBuffer }[];
}> {
  if (groups.length === 0) {
    throw new Error('No output page groups were specified.');
  }

  let srcDoc: PDFDocument;
  try {
    srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected or encrypted. Unlock it before splitting.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const maxPages = srcDoc.getPageCount();
  const items: { filename: string; rangeLabel: string; pageCount: number; buffer: ArrayBuffer }[] = [];

  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    for (const pIdx of group.pageIndices) {
      if (pIdx < 0 || pIdx >= maxPages) {
        throw new Error(
          `Page ${pIdx + 1} is out of range for "${fileName}" (${maxPages} pages).`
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

    items.push({
      filename: group.filename,
      rangeLabel: group.rangeLabel,
      pageCount: copied.length,
      buffer: toExactArrayBuffer(bytes),
    });

    if ((gIdx + 1) % 6 === 0) {
      await yieldWorkerTick();
    }
  }

  return { items };
}

function handleZipFiles(
  files: { filename: string; buffer: ArrayBuffer }[]
): Promise<ArrayBuffer> {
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
      archiveEntries[safeName] = new Uint8Array(item.buffer);
    }

    fflateZip(archiveEntries, { level: 0 }, (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(toExactArrayBuffer(data));
    });
  });
}

function hexToRgbFractionWorker(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) {
    return { r: 0.094, g: 0.094, b: 0.106 };
  }
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function resolveStandardFontWorker(
  family: 'helvetica' | 'times' | 'courier',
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

function sanitizeLineForWinAnsi(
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

async function handleEditPdfText(
  fileName: string,
  buffer: ArrayBuffer,
  blocks: WorkerTextEditBlock[]
): Promise<{ buffer: ArrayBuffer; byteLength: number }> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected or encrypted. Unlock it before saving edits.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const pages = doc.getPages();
  const fontCache = new Map<StandardFonts, Awaited<ReturnType<PDFDocument['embedFont']>>>();

  const getFont = async (sf: StandardFonts) => {
    const existing = fontCache.get(sf);
    if (existing) return existing;
    const embedded = await doc.embedFont(sf);
    fontCache.set(sf, embedded);
    return embedded;
  };

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const page = pages[block.pageIndex];
    if (!page) continue;

    const size = Math.max(6, Math.min(96, block.fontSize || 12));

    // Cover original PDF text area (uses original coords in case block was repositioned)
    if (!block.isCustom && block.hasBgMask !== false) {
      const bg = hexToRgbFractionWorker(block.bgColor || '#ffffff');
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

    // Optional background cover mask box for custom overlays/replacements
    if (block.isCustom && block.hasBgMask) {
      const bg = hexToRgbFractionWorker(block.bgColor || '#ffffff');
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
      const sf = resolveStandardFontWorker(block.fontFamily, block.isBold, block.isItalic);
      const font = await getFont(sf);
      const fg = hexToRgbFractionWorker(block.textColor || '#18181b');
      const color = rgb(fg.r, fg.g, fg.b);
      const lines = block.text.replace(/\r\n/g, '\n').split('\n');
      const lineStep = size * (block.lineHeight ?? 1.2);
      const tracking = block.letterSpacing ?? 0;
      const boxWidth = Math.max(24, block.pdfWidth);
      const effectiveAlign =
        block.textAlign ?? (block.direction === 'rtl' ? 'right' : 'left');

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const lineText = sanitizeLineForWinAnsi(font, lines[lineIdx]);
        if (!lineText.length) continue;

        let lineWidth = 0;
        if (Math.abs(tracking) < 0.05) {
          lineWidth = font.widthOfTextAtSize(lineText, size);
        } else {
          for (let c = 0; c < lineText.length; c++) {
            lineWidth += font.widthOfTextAtSize(lineText[c], size);
            if (c < lineText.length - 1) lineWidth += tracking;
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
          page.drawText(lineText, {
            x: startX,
            y: lineY,
            size,
            font,
            color,
          });
        } else {
          let cursorX = startX;
          for (let c = 0; c < lineText.length; c++) {
            const ch = lineText[c];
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

    if ((i + 1) % 12 === 0) {
      await yieldWorkerTick();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });

  const outBuf = toExactArrayBuffer(outBytes);
  return {
    buffer: outBuf,
    byteLength: outBuf.byteLength,
  };
}

async function handleAddPageNumbers(
  fileName: string,
  buffer: ArrayBuffer,
  options: {
    position:
      | 'bottom-left'
      | 'bottom-center'
      | 'bottom-right'
      | 'top-left'
      | 'top-center'
      | 'top-right';
    formatTemplate: string;
    startAt: number;
    skipFirstPage: boolean;
    targetPageIndices?: number[];
    fontFamily: 'helvetica' | 'times' | 'courier';
    isBold?: boolean;
    fontSize: number;
    marginOffset: number;
    textColor: string;
  }
): Promise<{
  buffer: ArrayBuffer;
  numberedPages: number;
  totalPages: number;
  byteLength: number;
}> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected or encrypted. Unlock it first before adding page numbers.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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

  const sf = resolveStandardFontWorker(
    options.fontFamily,
    Boolean(options.isBold),
    false
  );
  const font = await doc.embedFont(sf);
  const fontSize = Math.max(6, Math.min(72, options.fontSize || 12));
  const fg = hexToRgbFractionWorker(options.textColor || '#18181b');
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
    const label = sanitizeLineForWinAnsi(font, rawLabel);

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
      await yieldWorkerTick();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });

  const outBuf = toExactArrayBuffer(outBytes);
  return {
    buffer: outBuf,
    numberedPages: targetIndices.length,
    totalPages,
    byteLength: outBuf.byteLength,
  };
}

function getWatermarkAnchorsWorker(
  position:
    | 'top-left'
    | 'top-center'
    | 'top-right'
    | 'middle-left'
    | 'center'
    | 'middle-right'
    | 'bottom-left'
    | 'bottom-center'
    | 'bottom-right'
    | 'tiled'
): { nx: number; ny: number }[] {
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

async function handleAddWatermark(
  fileName: string,
  buffer: ArrayBuffer,
  options: {
    mode: 'text' | 'image';
    text: string;
    fontFamily: 'helvetica' | 'times' | 'courier';
    isBold?: boolean;
    fontSize: number;
    textColor: string;
    imageBuffer?: ArrayBuffer;
    imageMime?: 'image/png' | 'image/jpeg';
    imageScale: number;
    opacity: number;
    rotation: number;
    position:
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
    layer: 'over' | 'behind';
    targetPageIndices?: number[];
  }
): Promise<{
  buffer: ArrayBuffer;
  stampedPages: number;
  totalPages: number;
  byteLength: number;
}> {
  let doc: PDFDocument;
  try {
    const freshBytes = new Uint8Array(buffer);
    doc = await PDFDocument.load(freshBytes, { ignoreEncryption: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected or encrypted. Unlock it first before adding a watermark.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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
  const anchors = getWatermarkAnchorsWorker(options.position);

  let embeddedFont: Awaited<ReturnType<PDFDocument['embedFont']>> | null = null;
  let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  let safeLabel = '';

  if (options.mode === 'image') {
    if (!options.imageBuffer || options.imageBuffer.byteLength === 0) {
      throw new Error('Select a PNG or JPG image to apply as a watermark.');
    }
    const imgBytes = new Uint8Array(options.imageBuffer);
    try {
      embeddedImg =
        options.imageMime === 'image/jpeg'
          ? await doc.embedJpg(imgBytes)
          : await doc.embedPng(imgBytes);
    } catch {
      try {
        embeddedImg =
          options.imageMime === 'image/jpeg'
            ? await doc.embedPng(imgBytes)
            : await doc.embedJpg(imgBytes);
      } catch {
        throw new Error(
          'Could not decode watermark image. Use a standard PNG or JPEG file.'
        );
      }
    }
  } else {
    const sf = resolveStandardFontWorker(
      options.fontFamily,
      Boolean(options.isBold),
      false
    );
    embeddedFont = await doc.embedFont(sf);
    safeLabel = sanitizeLineForWinAnsi(
      embeddedFont,
      options.text.trim() || 'CONFIDENTIAL'
    );
    if (!safeLabel) {
      throw new Error('Enter watermark text before exporting.');
    }
  }

  const fg = hexToRgbFractionWorker(options.textColor || '#dc2626');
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
      } else if (embeddedFont) {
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
      await yieldWorkerTick();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save();

  const outBuf = toExactArrayBuffer(outBytes);
  return {
    buffer: outBuf,
    stampedPages: targetIndices.length,
    totalPages,
    byteLength: outBuf.byteLength,
  };
}

async function handleSignPdf(
  fileName: string,
  buffer: ArrayBuffer,
  options: Extract<PdfWorkerRequest, { type: 'signPdf' }>['options']
): Promise<{
  buffer: ArrayBuffer;
  signedPages: number;
  totalPages: number;
  byteLength: number;
}> {
  const doc = await PDFDocument.load(new Uint8Array(buffer), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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

  const sigBytes = new Uint8Array(options.signatureBuffer);
  let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>>;
  try {
    embeddedImg =
      options.signatureMime === 'image/jpeg'
        ? await doc.embedJpg(sigBytes)
        : await doc.embedPng(sigBytes);
  } catch {
    embeddedImg =
      options.signatureMime === 'image/jpeg'
        ? await doc.embedPng(sigBytes)
        : await doc.embedJpg(sigBytes);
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
      await yieldWorkerTick();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save();

  const outBuf = toExactArrayBuffer(outBytes);
  return {
    buffer: outBuf,
    signedPages: targetIndices.length,
    totalPages,
    byteLength: outBuf.byteLength,
  };
}

async function handleAddStamps(
  fileName: string,
  buffer: ArrayBuffer,
  options: Extract<PdfWorkerRequest, { type: 'addStamps' }>['options']
): Promise<{
  buffer: ArrayBuffer;
  stampedPages: number;
  totalPages: number;
  byteLength: number;
}> {
  const doc = await PDFDocument.load(new Uint8Array(buffer), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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

  if (options.mode === 'image') {
    if (!options.imageBuffer || options.imageBuffer.byteLength === 0) {
      throw new Error('Select a PNG or JPG image stamp before exporting.');
    }
    const imgBytes = new Uint8Array(options.imageBuffer);
    try {
      embeddedImg =
        options.imageMime === 'image/jpeg'
          ? await doc.embedJpg(imgBytes)
          : await doc.embedPng(imgBytes);
    } catch {
      embeddedImg =
        options.imageMime === 'image/jpeg'
          ? await doc.embedPng(imgBytes)
          : await doc.embedJpg(imgBytes);
    }
  } else {
    const sf = resolveStandardFontWorker(options.fontFamily || 'helvetica', true, false);
    embeddedFont = await doc.embedFont(sf);
    safeLabel = sanitizeLineForWinAnsi(
      embeddedFont,
      options.text.trim() || 'APPROVED'
    );
    if (!safeLabel) {
      throw new Error('Enter stamp text before exporting.');
    }
  }

  const fg = hexToRgbFractionWorker(options.color || '#16a34a');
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
      await yieldWorkerTick();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save();

  const outBuf = toExactArrayBuffer(outBytes);
  return {
    buffer: outBuf,
    stampedPages: targetIndices.length,
    totalPages,
    byteLength: outBuf.byteLength,
  };
}

function mapPdfRectToVisualNorm(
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

async function handleInspectPdfForm(
  fileName: string,
  buffer: ArrayBuffer
): Promise<{
  totalPages: number;
  hasXfa: boolean;
  fields: WorkerFormFieldDescriptor[];
}> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(buffer), {
      ignoreEncryption: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected. Unlock it first before filling form fields.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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
      // ignore malformed annotation arrays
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
  const fields: WorkerFormFieldDescriptor[] = [];

  for (let i = 0; i < rawFields.length; i++) {
    const field = rawFields[i];
    let kind: WorkerFormFieldKind | null = null;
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
    } else if (field instanceof PDFDropdown) {
      kind = 'dropdown';
      try {
        options = field.getOptions();
      } catch {
        options = [];
      }
      try {
        const selected = field.getSelected();
        value = selected[0] ?? '';
      } catch {
        value = '';
      }
    } else if (field instanceof PDFOptionList) {
      kind = 'dropdown';
      try {
        options = field.getOptions();
      } catch {
        options = [];
      }
      try {
        const selected = field.getSelected();
        value = selected[0] ?? '';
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

    if (!kind) {
      continue;
    }

    let readOnly = false;
    let required = false;
    try {
      readOnly = field.isReadOnly();
      required = field.isRequired();
    } catch {
      // ignore flag access errors
    }

    const widgets: WorkerFormWidgetRect[] = [];
    try {
      const acroWidgets = field.acroField.getWidgets();
      for (let wIdx = 0; wIdx < acroWidgets.length; wIdx++) {
        const w = acroWidgets[wIdx];
        let pIdx: number | undefined;
        try {
          const pRef = w.P();
          if (pRef) {
            pIdx = pageRefToIndex.get(pRef.toString());
          }
        } catch {
          pIdx = undefined;
        }
        if (pIdx === undefined) {
          pIdx = annotDictToPageIndex.get(w.dict);
        }
        if (pIdx === undefined || pIdx < 0 || pIdx >= totalPages) {
          continue;
        }

        const metrics = pageMetrics[pIdx];
        const rect = w.getRectangle();
        if (rect.width <= 0 || rect.height <= 0) continue;

        const mapped = mapPdfRectToVisualNorm(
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
      // ignore widget lookup issues
    }

    const primaryPage = widgets.length > 0 ? widgets[0].pageIndex : 0;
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
      pageIndex: primaryPage,
      widgets,
    });

    if ((i + 1) % 25 === 0) {
      await yieldWorkerTick();
    }
  }

  return {
    totalPages,
    hasXfa,
    fields,
  };
}

async function handleFillPdfForm(
  fileName: string,
  buffer: ArrayBuffer,
  options: {
    fieldValues: Record<string, WorkerFormFieldValueInput>;
    flatItems: WorkerFlatAnnotationItem[];
    flatten: boolean;
  }
): Promise<{
  buffer: ArrayBuffer;
  filledFieldsCount: number;
  flatItemsCount: number;
  totalPages: number;
  byteLength: number;
}> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(buffer), {
      ignoreEncryption: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected. Unlock it before exporting.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
  }

  const helveticaFallback = await doc.embedFont(StandardFonts.Helvetica);
  let filledFieldsCount = 0;

  const valueEntries = Object.entries(options.fieldValues || {});
  if (valueEntries.length > 0 || options.flatten) {
    const form = doc.getForm();
    try {
      if (form.hasXFA()) {
        form.deleteXFA();
      }
    } catch {
      // ignore XFA removal errors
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
          const nextText = sanitizeLineForWinAnsi(
            helveticaFallback,
            String(entry.value ?? '').replace(/\r\n/g, '\n')
          );
          field.setText(nextText);
          try {
            field.updateAppearances(helveticaFallback);
          } catch {
            // fallback handled during flatten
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
            if (opts.includes(sel)) {
              field.select(sel);
            } else {
              field.select(sel, false);
            }
            filledFieldsCount++;
          }
        } else if (field instanceof PDFOptionList) {
          const sel = String(entry.value ?? '');
          if (!sel) {
            field.clear();
          } else {
            field.select(sel);
            filledFieldsCount++;
          }
        } else if (field instanceof PDFRadioGroup) {
          const sel = String(entry.value ?? '');
          if (!sel) {
            field.clear();
          } else {
            field.select(sel);
            filledFieldsCount++;
          }
        }
      } catch {
        // Skip malformed external form widget gracefully without aborting other fields
      }

      if ((i + 1) % 25 === 0) {
        await yieldWorkerTick();
      }
    }

    if (options.flatten && fields.length > 0) {
      try {
        form.updateFieldAppearances(helveticaFallback);
      } catch {
        // ignore fonts that cannot auto-regenerate
      }
      try {
        form.flatten({ updateFieldAppearances: false });
      } catch {
        try {
          form.flatten();
        } catch {
          // ignore flatten edge cases
        }
      }
    }
  }

  // Draw custom free-text & checkmark annotations (works on both flat and fillable PDFs)
  const fontCache = new Map<
    string,
    Awaited<ReturnType<PDFDocument['embedFont']>>
  >();
  const getEmbeddedFont = async (
    family: 'helvetica' | 'times' | 'courier',
    isBold: boolean
  ) => {
    const key = `${family}-${isBold ? 'b' : 'r'}`;
    const existing = fontCache.get(key);
    if (existing) return existing;
    const sf = resolveStandardFontWorker(family, isBold, false);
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
    const fg = hexToRgbFractionWorker(item.color || '#18181b');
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

      page.drawLine({
        start: p1,
        end: p2,
        thickness: strokeW,
        color: drawRgb,
      });
      page.drawLine({
        start: p2,
        end: p3,
        thickness: strokeW,
        color: drawRgb,
      });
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
        const lineText = sanitizeLineForWinAnsi(font, lines[lIdx]);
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
      await yieldWorkerTick();
    }
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save();
  const outBuf = toExactArrayBuffer(outBytes);

  return {
    buffer: outBuf,
    filledFieldsCount,
    flatItemsCount,
    totalPages,
    byteLength: outBuf.byteLength,
  };
}

function mapVisualNormRectToPdfRect(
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

async function handleCreateFillablePdfForm(
  fileName: string,
  buffer: ArrayBuffer,
  fieldsToCreate: WorkerCreateFormFieldItem[]
): Promise<{
  buffer: ArrayBuffer;
  createdCount: number;
  totalPages: number;
  byteLength: number;
}> {
  if (!fieldsToCreate || fieldsToCreate.length === 0) {
    throw new Error('Add at least one form field before exporting.');
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(buffer), {
      ignoreEncryption: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected. Unlock it before adding fillable form fields.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
  }

  const form = doc.getForm();
  try {
    if (form.hasXFA()) {
      form.deleteXFA();
    }
  } catch {
    // ignore XFA removal errors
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

    const rect = mapVisualNormRectToPdfRect(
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
      if (item.multiline) {
        tf.enableMultiline();
      }
      if (item.required) {
        tf.enableRequired();
      }
      if (item.defaultValue) {
        tf.setText(sanitizeLineForWinAnsi(helveticaFont, item.defaultValue));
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
      if (item.required) {
        cb.enableRequired();
      }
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
      if (item.checked) {
        cb.check();
      }
      createdCount++;
    } else if (item.kind === 'dropdown') {
      const name = allocateUniqueName(item.fieldName, `dropdown_${i + 1}`);
      const dd = form.createDropdown(name);
      if (item.required) {
        dd.enableRequired();
      }
      const opts = (item.options || [])
        .map((o) => sanitizeLineForWinAnsi(helveticaFont, o.trim()))
        .filter(Boolean);
      const finalOpts = opts.length > 0 ? opts : ['Option 1', 'Option 2'];
      dd.addOptions(finalOpts);
      const def = sanitizeLineForWinAnsi(
        helveticaFont,
        (item.defaultValue || '').trim()
      );
      if (def && finalOpts.includes(def)) {
        dd.select(def);
      }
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
        if (item.required) {
          rg.enableRequired();
        }
        entry = { group: rg };
        createdRadios.set(rawGroup, entry);
      }

      const opts = (item.options || [])
        .map((o) => sanitizeLineForWinAnsi(helveticaFont, o.trim()))
        .filter(Boolean);
      const finalOpts = opts.length > 0 ? opts : [`Option_${i + 1}`];
      const def = sanitizeLineForWinAnsi(
        helveticaFont,
        (item.defaultValue || '').trim()
      );
      if (def && finalOpts.includes(def)) {
        entry.pendingSelection = def;
      }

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
      await yieldWorkerTick();
    }
  }

  for (const entry of createdRadios.values()) {
    if (entry.pendingSelection) {
      try {
        entry.group.select(entry.pendingSelection);
      } catch {
        // ignore invalid default selection
      }
    }
  }

  try {
    form.updateFieldAppearances(helveticaFont);
  } catch {
    // ignore appearance refresh issues on pre-existing non-WinAnsi fields
  }

  doc.setProducer('Tveezal Sutra');
  const outBytes = await doc.save();
  const outBuf = toExactArrayBuffer(outBytes);

  return {
    buffer: outBuf,
    createdCount,
    totalPages,
    byteLength: outBuf.byteLength,
  };
}

function safeIsoDate(d: Date | undefined): string | null {
  if (!d || !(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

async function handleInspectPdfMetadata(
  fileName: string,
  buffer: ArrayBuffer
): Promise<WorkerPdfMetadataSnapshot> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(buffer), {
      ignoreEncryption: true,
      updateMetadata: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected. Unlock it before inspecting metadata.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  await yieldWorkerTick();

  return {
    title: doc.getTitle() ?? '',
    author: doc.getAuthor() ?? '',
    subject: doc.getSubject() ?? '',
    keywords: doc.getKeywords() ?? '',
    creator: doc.getCreator() ?? '',
    producer: doc.getProducer() ?? '',
    creationDateIso: safeIsoDate(doc.getCreationDate()),
    modificationDateIso: safeIsoDate(doc.getModificationDate()),
    totalPages: doc.getPageCount(),
    hasXmpMetadata: doc.catalog.has(PDFName.of('Metadata')),
  };
}

async function handleUpdatePdfMetadata(
  fileName: string,
  buffer: ArrayBuffer,
  metadata: WorkerPdfMetadataInput
): Promise<{
  buffer: ArrayBuffer;
  totalPages: number;
  byteLength: number;
  modificationDateIso: string;
}> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(buffer), {
      ignoreEncryption: true,
      updateMetadata: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected. Unlock it before saving metadata.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const totalPages = doc.getPageCount();
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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

  await yieldWorkerTick();

  const outBytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });
  const outBuf = toExactArrayBuffer(outBytes);

  return {
    buffer: outBuf,
    totalPages,
    byteLength: outBuf.byteLength,
    modificationDateIso: now.toISOString(),
  };
}

async function handleRemovePdfMetadata(
  fileName: string,
  buffer: ArrayBuffer,
  options: WorkerRemoveMetadataOptions
): Promise<{
  buffer: ArrayBuffer;
  totalPages: number;
  byteLength: number;
  strippedFields: string[];
}> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(new Uint8Array(buffer), {
      ignoreEncryption: true,
      updateMetadata: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/encrypt/i.test(msg) || /password/i.test(msg)) {
      throw new Error(
        `"${fileName}" is password-protected. Unlock it before removing metadata.`
      );
    }
    throw new Error(
      `"${fileName}" could not be read. It may be corrupted or unsupported.`
    );
  }

  const totalPages = doc.getPageCount();
  if (totalPages < 1) {
    throw new Error(`"${fileName}" contains no readable pages.`);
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

  await yieldWorkerTick();

  const outBytes = await doc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 100,
  });
  const outBuf = toExactArrayBuffer(outBytes);

  return {
    buffer: outBuf,
    totalPages,
    byteLength: outBuf.byteLength,
    strippedFields,
  };
}

ctx.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'inspectPdf') {
      const result = await handleInspectPdf(msg.fileName, msg.fileSize, msg.buffer);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'inspectPdf',
        pageCount: result.pageCount,
      };
      ctx.postMessage(response);
      return;
    }

    if (msg.type === 'mergePdf') {
      const result = await handleMergePdf(msg.sources, msg.steps, msg.options);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'mergePdf',
        buffer: result.buffer,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'splitPdf') {
      const result = await handleSplitPdf(msg.fileName, msg.buffer, msg.groups);
      const transferables = result.items.map((item) => item.buffer);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'splitPdf',
        items: result.items,
      };
      ctx.postMessage(response, transferables);
      return;
    }

    if (msg.type === 'zipFiles') {
      const zipBuffer = await handleZipFiles(msg.files);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'zipFiles',
        buffer: zipBuffer,
      };
      ctx.postMessage(response, [zipBuffer]);
      return;
    }

    if (msg.type === 'editPdfText') {
      const result = await handleEditPdfText(msg.fileName, msg.buffer, msg.blocks);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'editPdfText',
        buffer: result.buffer,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'addPageNumbers') {
      const result = await handleAddPageNumbers(msg.fileName, msg.buffer, msg.options);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'addPageNumbers',
        buffer: result.buffer,
        numberedPages: result.numberedPages,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'addWatermark') {
      const result = await handleAddWatermark(msg.fileName, msg.buffer, msg.options);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'addWatermark',
        buffer: result.buffer,
        stampedPages: result.stampedPages,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'signPdf') {
      const result = await handleSignPdf(msg.fileName, msg.buffer, msg.options);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'signPdf',
        buffer: result.buffer,
        signedPages: result.signedPages,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'addStamps') {
      const result = await handleAddStamps(msg.fileName, msg.buffer, msg.options);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'addStamps',
        buffer: result.buffer,
        stampedPages: result.stampedPages,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'inspectPdfForm') {
      const result = await handleInspectPdfForm(msg.fileName, msg.buffer);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'inspectPdfForm',
        totalPages: result.totalPages,
        hasXfa: result.hasXfa,
        fields: result.fields,
      };
      ctx.postMessage(response);
      return;
    }

    if (msg.type === 'fillPdfForm') {
      const result = await handleFillPdfForm(msg.fileName, msg.buffer, msg.options);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'fillPdfForm',
        buffer: result.buffer,
        filledFieldsCount: result.filledFieldsCount,
        flatItemsCount: result.flatItemsCount,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'createFillablePdfForm') {
      const result = await handleCreateFillablePdfForm(
        msg.fileName,
        msg.buffer,
        msg.fields
      );
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'createFillablePdfForm',
        buffer: result.buffer,
        createdCount: result.createdCount,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'inspectPdfMetadata') {
      const metadata = await handleInspectPdfMetadata(msg.fileName, msg.buffer);
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'inspectPdfMetadata',
        metadata,
      };
      ctx.postMessage(response);
      return;
    }

    if (msg.type === 'updatePdfMetadata') {
      const result = await handleUpdatePdfMetadata(
        msg.fileName,
        msg.buffer,
        msg.metadata
      );
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'updatePdfMetadata',
        buffer: result.buffer,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
        modificationDateIso: result.modificationDateIso,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }

    if (msg.type === 'removePdfMetadata') {
      const result = await handleRemovePdfMetadata(
        msg.fileName,
        msg.buffer,
        msg.options
      );
      const response: PdfWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'removePdfMetadata',
        buffer: result.buffer,
        totalPages: result.totalPages,
        byteLength: result.byteLength,
        strippedFields: result.strippedFields,
      };
      ctx.postMessage(response, [result.buffer]);
      return;
    }
  } catch (err) {
    const response: PdfWorkerResponse = {
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'PDF background processing failed.',
    };
    ctx.postMessage(response);
  }
};
