/// <reference lib="webworker" />
import { PDFDocument, PDFName, PDFNumber, degrees } from 'pdf-lib';
import { zip as fflateZip } from 'fflate';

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
  } catch (err) {
    const response: PdfWorkerResponse = {
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'PDF background processing failed.',
    };
    ctx.postMessage(response);
  }
};
