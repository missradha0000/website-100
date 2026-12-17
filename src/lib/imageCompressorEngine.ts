import { zip as fflateZip } from 'fflate';
import type {
  CompressImageWorkerOptions,
  ImageWorkerRequest,
  ImageWorkerResponse,
  SupportedOutputMime,
} from '../workers/imageCompressor.worker';
import {
  downloadBlobAndCleanup,
  releaseCanvas,
  revokeObjectUrlSafe,
  yieldToMainFrame,
} from './perfUtils';

export type ImageOutputMime = SupportedOutputMime;
export type CompressImageOptions = CompressImageWorkerOptions;

export interface DecodedImageMeta {
  width: number;
  height: number;
  previewUrl: string;
}

export interface CompressedImageResult {
  blob: Blob;
  actualMime: string;
  requestedMime: ImageOutputMime;
  fallbackApplied: boolean;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  finalQuality: number;
  byteLength: number;
  targetReached: boolean;
}

let workerSingleton: Worker | null = null;
let workerUnavailable = false;
let taskSeq = 0;

interface PendingWorkerTask {
  resolve: (res: ImageWorkerResponse) => void;
  reject: (err: Error) => void;
}

const pendingTasks = new Map<number, PendingWorkerTask>();

function ensureImageWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') {
    return null;
  }
  if (!workerSingleton) {
    try {
      workerSingleton = new Worker(
        new URL('../workers/imageCompressor.worker.ts', import.meta.url),
        { type: 'module' }
      );
      workerSingleton.onmessage = (e: MessageEvent<ImageWorkerResponse>) => {
        const res = e.data;
        const pending = pendingTasks.get(res.id);
        if (!pending) return;
        pendingTasks.delete(res.id);
        if (!res.ok) {
          pending.reject(new Error(res.error));
        } else {
          pending.resolve(res);
        }
      };
      workerSingleton.onerror = () => {
        workerUnavailable = true;
        for (const [id, p] of pendingTasks.entries()) {
          p.reject(new Error('Image Web Worker failed.'));
          pendingTasks.delete(id);
        }
        workerSingleton?.terminate();
        workerSingleton = null;
      };
    } catch {
      workerUnavailable = true;
      return null;
    }
  }
  return workerSingleton;
}

function clampQuality(q: number): number {
  return Math.min(1, Math.max(0.1, Number.isFinite(q) ? q : 0.82));
}

export function getExtensionForMime(mime: string): string {
  switch (mime) {
    case 'image/webp':
      return 'webp';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}

export function getLabelForMime(mime: string): string {
  switch (mime) {
    case 'image/webp':
      return 'WebP';
    case 'image/png':
      return 'PNG';
    case 'image/jpeg':
      return 'JPEG';
    default:
      return mime.replace('image/', '').toUpperCase();
  }
}

export function inferDefaultOutputMime(sourceMime: string): ImageOutputMime {
  if (sourceMime === 'image/webp') return 'image/webp';
  if (sourceMime === 'image/png') return 'image/png';
  return 'image/jpeg';
}

/**
 * Picks the best lossy output format when targeting a specific KB/MB file budget:
 * WebP (preserves alpha and gives high density; worker falls back to JPEG if WebP encoding isn't supported)
 * for PNG/WebP sources, and JPEG for photos/GIF/BMP.
 */
export function inferLossyTargetMime(sourceMime: string): ImageOutputMime {
  if (sourceMime === 'image/png' || sourceMime === 'image/webp') {
    return 'image/webp';
  }
  return 'image/jpeg';
}

/**
 * Inspects an uploaded image file locally without altering original bytes,
 * returning its pixel dimensions and a revocable Blob Object URL for preview.
 */
export async function inspectLocalImageFile(
  file: File
): Promise<DecodedImageMeta> {
  const previewUrl = URL.createObjectURL(file);
  try {
    if (typeof createImageBitmap === 'function') {
      let bitmap: ImageBitmap | null = null;
      try {
        try {
          bitmap = await createImageBitmap(file, {
            imageOrientation: 'from-image',
          });
        } catch {
          bitmap = await createImageBitmap(file);
        }
        return {
          width: Math.max(1, bitmap.width),
          height: Math.max(1, bitmap.height),
          previewUrl,
        };
      } finally {
        bitmap?.close();
      }
    }

    const dims = await new Promise<{ width: number; height: number }>(
      (resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          resolve({
            width: Math.max(1, img.naturalWidth || img.width),
            height: Math.max(1, img.naturalHeight || img.height),
          });
        };
        img.onerror = () =>
          reject(new Error(`"${file.name}" could not be decoded as an image.`));
        img.src = previewUrl;
      }
    );

    return {
      width: dims.width,
      height: dims.height,
      previewUrl,
    };
  } catch (err) {
    revokeObjectUrlSafe(previewUrl);
    throw err;
  }
}

async function encodeCanvasMainThread(
  source: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  mime: ImageOutputMime,
  quality: number
): Promise<{ blob: Blob; actualMime: string; fallbackApplied: boolean }> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    releaseCanvas(canvas);
    throw new Error('Could not initialize 2D canvas context.');
  }

  try {
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height);

    let blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Canvas compression failed.'))),
        mime,
        mime === 'image/png' ? undefined : quality
      );
    });
    let actualMime = blob.type || mime;
    let fallbackApplied = false;

    if (mime === 'image/webp' && actualMime !== 'image/webp') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source, 0, 0, width, height);
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) =>
            b ? resolve(b) : reject(new Error('Fallback JPEG encoding failed.')),
          'image/jpeg',
          quality
        );
      });
      actualMime = blob.type || 'image/jpeg';
      fallbackApplied = true;
    }

    return { blob, actualMime, fallbackApplied };
  } finally {
    releaseCanvas(canvas);
  }
}

async function compressMainThreadFallback(
  file: File,
  options: CompressImageOptions,
  shouldCancel?: () => boolean
): Promise<CompressedImageResult> {
  let bitmap: ImageBitmap | null = null;
  let fallbackUrl: string | null = null;
  let imgEl: HTMLImageElement | null = null;

  try {
    let source: ImageBitmap | HTMLImageElement;
    let originalWidth: number;
    let originalHeight: number;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, {
          imageOrientation: 'from-image',
        });
      } catch {
        bitmap = await createImageBitmap(file);
      }
      source = bitmap;
      originalWidth = Math.max(1, bitmap.width);
      originalHeight = Math.max(1, bitmap.height);
    } else {
      fallbackUrl = URL.createObjectURL(file);
      imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () =>
          reject(new Error(`"${file.name}" could not be decoded.`));
        img.src = fallbackUrl!;
      });
      source = imgEl;
      originalWidth = Math.max(1, imgEl.naturalWidth || imgEl.width);
      originalHeight = Math.max(1, imgEl.naturalHeight || imgEl.height);
    }

    let baseScale = 1;
    if (
      options.maxDimension &&
      options.maxDimension > 0 &&
      Math.max(originalWidth, originalHeight) > options.maxDimension
    ) {
      baseScale = options.maxDimension / Math.max(originalWidth, originalHeight);
    }

    let targetW = Math.max(1, Math.round(originalWidth * baseScale));
    let targetH = Math.max(1, Math.round(originalHeight * baseScale));
    let quality = clampQuality(options.quality);

    await yieldToMainFrame();
    if (shouldCancel?.()) {
      throw new Error('COMPRESS_CANCELLED');
    }

    let encoded = await encodeCanvasMainThread(
      source,
      targetW,
      targetH,
      options.outputMime,
      quality
    );
    let targetReached = true;

    if (options.targetMaxKb && options.targetMaxKb > 0) {
      const targetBytes = options.targetMaxKb * 1024;
      if (encoded.blob.size > targetBytes) {
        targetReached = false;
        let smallestAtFullDim = encoded;

        if (encoded.actualMime !== 'image/png') {
          let low = 0.1;
          let high = quality;
          let bestUnderTarget: typeof encoded | null = null;
          let bestQuality = quality;

          for (let step = 0; step < 7; step++) {
            if (shouldCancel?.()) throw new Error('COMPRESS_CANCELLED');
            const mid = Number(((low + high) / 2).toFixed(2));
            await yieldToMainFrame();
            const attempt = await encodeCanvasMainThread(
              source,
              targetW,
              targetH,
              options.outputMime,
              mid
            );
            if (attempt.blob.size < smallestAtFullDim.blob.size) {
              smallestAtFullDim = attempt;
            }
            if (attempt.blob.size <= targetBytes) {
              bestUnderTarget = attempt;
              bestQuality = mid;
              targetReached = true;
              low = mid;
            } else {
              high = mid;
            }
            if (high - low <= 0.03) break;
          }

          if (bestUnderTarget) {
            encoded = bestUnderTarget;
            quality = bestQuality;
          } else {
            encoded = smallestAtFullDim;
            quality = 0.1;
          }
        }

        if (encoded.blob.size > targetBytes) {
          const ratio = Math.sqrt(targetBytes / Math.max(1, encoded.blob.size));
          const candidateScales = Array.from(
            new Set([
              Math.min(0.9, Math.max(0.15, Number((ratio * 0.94).toFixed(2)))),
              Math.min(0.75, Math.max(0.12, Number((ratio * 0.78).toFixed(2)))),
              0.55,
              0.4,
              0.28,
              0.18,
              0.1,
            ])
          ).sort((a, b) => b - a);

          const baseW = targetW;
          const baseH = targetH;
          const stepQuality =
            encoded.actualMime === 'image/png' ? 1 : 0.72;

          for (const factor of candidateScales) {
            if (shouldCancel?.()) throw new Error('COMPRESS_CANCELLED');
            const nextW = Math.max(16, Math.round(baseW * factor));
            const nextH = Math.max(16, Math.round(baseH * factor));
            await yieldToMainFrame();
            const attempt = await encodeCanvasMainThread(
              source,
              nextW,
              nextH,
              options.outputMime,
              stepQuality
            );
            if (attempt.blob.size < encoded.blob.size || attempt.blob.size <= targetBytes) {
              encoded = attempt;
              targetW = nextW;
              targetH = nextH;
              quality = stepQuality;
            }
            if (attempt.blob.size <= targetBytes) {
              targetReached = true;
              break;
            }
          }
        }
      }
    }

    return {
      blob: encoded.blob,
      actualMime: encoded.actualMime,
      requestedMime: options.outputMime,
      fallbackApplied: encoded.fallbackApplied,
      width: targetW,
      height: targetH,
      originalWidth,
      originalHeight,
      finalQuality: quality,
      byteLength: encoded.blob.size,
      targetReached,
    };
  } finally {
    bitmap?.close();
    if (fallbackUrl) revokeObjectUrlSafe(fallbackUrl);
  }
}

/**
 * Compresses an image file 100% locally, preferring a background Web Worker with
 * OffscreenCanvas and falling back cleanly to yielded main-thread HTML5 Canvas.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions,
  shouldCancel?: () => boolean
): Promise<CompressedImageResult> {
  const canUseOffscreenWorker =
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas.prototype.convertToBlob === 'function';

  if (canUseOffscreenWorker) {
    const worker = ensureImageWorker();
    if (worker) {
      try {
        const buffer = await file.arrayBuffer();
        if (shouldCancel?.()) throw new Error('COMPRESS_CANCELLED');
        const id = ++taskSeq;
        const workerRes = await new Promise<ImageWorkerResponse>(
          (resolve, reject) => {
            pendingTasks.set(id, { resolve, reject });
            const req: ImageWorkerRequest = {
              id,
              type: 'compressImage',
              buffer,
              sourceMime: file.type,
              options,
            };
            worker.postMessage(req, [buffer]);
          }
        );

        if (workerRes.ok && workerRes.type === 'compressImage') {
          const blob = new Blob([workerRes.buffer], {
            type: workerRes.actualMime,
          });
          return {
            blob,
            actualMime: workerRes.actualMime,
            requestedMime: workerRes.requestedMime,
            fallbackApplied: workerRes.fallbackApplied,
            width: workerRes.width,
            height: workerRes.height,
            originalWidth: workerRes.originalWidth,
            originalHeight: workerRes.originalHeight,
            finalQuality: workerRes.finalQuality,
            byteLength: blob.size,
            targetReached: workerRes.targetReached,
          };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'COMPRESS_CANCELLED') throw err;
        // Fall through cleanly to yielded main-thread Canvas
      }
    }
  }

  return compressMainThreadFallback(file, options, shouldCancel);
}

export function downloadCompressedBlob(blob: Blob, filename: string): void {
  downloadBlobAndCleanup(blob, filename);
}

/**
 * Bundles multiple compressed images into a single clean ZIP archive via fflate (MIT)
 * with yielded arrayBuffer reads and memory cleanup.
 */
export async function zipCompressedImages(
  items: { filename: string; blob: Blob }[]
): Promise<Blob> {
  const filesMap: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();

  for (const item of items) {
    let candidate = item.filename;
    if (usedNames.has(candidate)) {
      const dotIdx = candidate.lastIndexOf('.');
      const stem = dotIdx > 0 ? candidate.slice(0, dotIdx) : candidate;
      const ext = dotIdx > 0 ? candidate.slice(dotIdx) : '';
      let counter = 2;
      while (usedNames.has(`${stem}-${counter}${ext}`)) {
        counter += 1;
      }
      candidate = `${stem}-${counter}${ext}`;
    }
    usedNames.add(candidate);
    filesMap[candidate] = new Uint8Array(await item.blob.arrayBuffer());
    await yieldToMainFrame();
  }

  const zipped = await new Promise<Uint8Array>((resolve, reject) => {
    fflateZip(filesMap, { level: 0 }, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });

  const zipCopy = new Uint8Array(zipped.byteLength);
  zipCopy.set(zipped);
  return new Blob([zipCopy], { type: 'application/zip' });
}
