/// <reference lib="webworker" />

export type SupportedOutputMime = 'image/jpeg' | 'image/webp' | 'image/png';

export interface CompressImageWorkerOptions {
  outputMime: SupportedOutputMime;
  quality: number; // 0.1 .. 1.0
  maxDimension: number | null; // null = keep original dimensions
  targetMaxKb: number | null; // null = no KB cap
}

export type ImageWorkerRequest = {
  id: number;
  type: 'compressImage';
  buffer: ArrayBuffer;
  sourceMime: string;
  options: CompressImageWorkerOptions;
};

export type ImageWorkerResponse =
  | {
      id: number;
      ok: true;
      type: 'compressImage';
      buffer: ArrayBuffer;
      actualMime: string;
      requestedMime: SupportedOutputMime;
      fallbackApplied: boolean;
      width: number;
      height: number;
      originalWidth: number;
      originalHeight: number;
      finalQuality: number;
      byteLength: number;
      targetReached: boolean;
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

function clampQuality(q: number): number {
  return Math.min(1, Math.max(0.1, Number.isFinite(q) ? q : 0.86));
}

async function encodeBitmapOffscreen(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  mime: SupportedOutputMime,
  quality: number
): Promise<{ blob: Blob; actualMime: string; fallbackApplied: boolean }> {
  const canvas = new OffscreenCanvas(width, height);
  const cctx = canvas.getContext('2d');
  if (!cctx) {
    throw new Error('Could not acquire OffscreenCanvas 2D context.');
  }

  try {
    if (mime === 'image/jpeg') {
      cctx.fillStyle = '#ffffff';
      cctx.fillRect(0, 0, width, height);
    } else {
      cctx.clearRect(0, 0, width, height);
    }
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(bitmap, 0, 0, width, height);

    let blob = await canvas.convertToBlob({
      type: mime,
      quality: mime === 'image/png' ? undefined : quality,
    });
    let actualMime = blob.type || mime;
    let fallbackApplied = false;

    // Encoder MIME check fallback: if WebP isn't supported and browser falls back to PNG,
    // re-encode as JPEG so lossy target-size compression succeeds cleanly.
    if (mime === 'image/webp' && actualMime !== 'image/webp') {
      cctx.fillStyle = '#ffffff';
      cctx.fillRect(0, 0, width, height);
      cctx.drawImage(bitmap, 0, 0, width, height);
      blob = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality,
      });
      actualMime = blob.type || 'image/jpeg';
      fallbackApplied = true;
    }

    return { blob, actualMime, fallbackApplied };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function handleCompressInWorker(
  sourceBuffer: ArrayBuffer,
  sourceMime: string,
  options: CompressImageWorkerOptions
): Promise<Omit<Extract<ImageWorkerResponse, { ok: true }>, 'id' | 'ok' | 'type'>> {
  if (
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  ) {
    throw new Error('OFFSCREEN_UNSUPPORTED');
  }

  const inputBlob = new Blob([sourceBuffer], {
    type: sourceMime || 'image/png',
  });

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(inputBlob, {
      imageOrientation: 'from-image',
    });
  } catch {
    bitmap = await createImageBitmap(inputBlob);
  }

  try {
    const originalWidth = Math.max(1, bitmap.width);
    const originalHeight = Math.max(1, bitmap.height);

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

    await yieldWorkerTick();

    let encoded = await encodeBitmapOffscreen(
      bitmap,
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
            const mid = Number(((low + high) / 2).toFixed(2));
            await yieldWorkerTick();
            const attempt = await encodeBitmapOffscreen(
              bitmap,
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

        // If still larger than targetBytes, scale dimensions proportionally toward target ratio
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
            const nextW = Math.max(16, Math.round(baseW * factor));
            const nextH = Math.max(16, Math.round(baseH * factor));
            await yieldWorkerTick();
            const attempt = await encodeBitmapOffscreen(
              bitmap,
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

    const outBuf = await encoded.blob.arrayBuffer();
    return {
      buffer: outBuf,
      actualMime: encoded.actualMime,
      requestedMime: options.outputMime,
      fallbackApplied: encoded.fallbackApplied,
      width: targetW,
      height: targetH,
      originalWidth,
      originalHeight,
      finalQuality: quality,
      byteLength: outBuf.byteLength,
      targetReached,
    };
  } finally {
    bitmap.close();
  }
}

ctx.onmessage = async (event: MessageEvent<ImageWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'compressImage') {
      const result = await handleCompressInWorker(
        msg.buffer,
        msg.sourceMime,
        msg.options
      );
      const res: ImageWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'compressImage',
        ...result,
      };
      ctx.postMessage(res, [result.buffer]);
      return;
    }
  } catch (err) {
    const res: ImageWorkerResponse = {
      id: msg.id,
      ok: false,
      error:
        err instanceof Error ? err.message : 'Image worker compression failed.',
    };
    ctx.postMessage(res);
  }
};
