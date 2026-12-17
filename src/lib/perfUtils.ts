/**
 * Shared client-side performance & memory management utilities for Tveezal Sutra.
 * Enforces smooth UI yielding, small-batch processing, explicit Canvas/Blob cleanup,
 * and bounded LRU preview caches across all browser-only tools.
 */

/**
 * Yields control back to the browser's main thread so paints, scrolling, and clicks
 * stay smooth during multi-step client-side processing.
 * Falls back to setTimeout(0) when the tab is hidden or in non-DOM contexts so work never stalls.
 */
export function yieldToMainFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (
      typeof window !== 'undefined' &&
      typeof document !== 'undefined' &&
      !document.hidden &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export interface BatchProcessOptions<R> {
  batchSize?: number;
  shouldCancel?: () => boolean;
  onBatch?: (batchResults: R[], completedCount: number, totalCount: number) => void;
}

/**
 * Processes large workloads (e.g., 500–700+ pages or files) in small batches,
 * yielding between batches via requestAnimationFrame to prevent main-thread freezes.
 */
export async function processInBatches<T, R>(
  items: readonly T[],
  workerFn: (item: T, index: number) => Promise<R> | R,
  options?: BatchProcessOptions<R>
): Promise<R[]> {
  const batchSize = Math.max(1, options?.batchSize ?? 6);
  const results: R[] = [];
  let pendingBatch: R[] = [];

  for (let i = 0; i < items.length; i++) {
    if (options?.shouldCancel?.()) break;

    const result = await workerFn(items[i], i);
    results.push(result);
    pendingBatch.push(result);

    if (pendingBatch.length >= batchSize) {
      options?.onBatch?.(pendingBatch, i + 1, items.length);
      pendingBatch = [];
      await yieldToMainFrame();
    }
  }

  if (pendingBatch.length > 0 && !options?.shouldCancel?.()) {
    options?.onBatch?.(pendingBatch, results.length, items.length);
    await yieldToMainFrame();
  }

  return results;
}

/**
 * Immediately releases the backing pixel buffer of an HTMLCanvasElement.
 * Crucial on mobile Safari/Chrome where detached canvases can retain tens of MBs of GPU/RAM.
 */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // ignore if context unavailable
  }
}

/**
 * Converts a rendered canvas into a lightweight Blob Object URL instead of a large base64 data URL,
 * dramatically reducing JS heap overhead for multi-hundred-page document grids.
 * Caller is responsible for revoking the returned blob: URL via revokeObjectUrlSafe().
 */
export async function canvasToBlobUrl(
  canvas: HTMLCanvasElement,
  mimeType = 'image/jpeg',
  quality = 0.88
): Promise<string> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), mimeType, quality);
    });
    if (blob) {
      return URL.createObjectURL(blob);
    }
  }
  return canvas.toDataURL(mimeType, quality);
}

/**
 * Safely revokes a blob: object URL (no-op for data: URLs or empty values).
 */
export function revokeObjectUrlSafe(url: string | null | undefined): void {
  if (!url || !url.startsWith('blob:')) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore already-revoked URLs
  }
}

/**
 * Revokes every blob: URL stored in an iterable or record.
 */
export function revokeAllObjectUrls(
  urls: Iterable<string | null | undefined> | Record<string | number, string | null | undefined>
): void {
  if (Symbol.iterator in Object(urls)) {
    for (const url of urls as Iterable<string | null | undefined>) {
      revokeObjectUrlSafe(url);
    }
    return;
  }
  for (const url of Object.values(urls)) {
    revokeObjectUrlSafe(url);
  }
}

/**
 * Triggers a clean client-side file download from a Blob and revokes the temporary Object URL.
 */
export function downloadBlobAndCleanup(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => revokeObjectUrlSafe(url), 1500);
}

/**
 * Triggers a clean client-side file download from raw bytes and releases temporary buffers.
 */
export function downloadBytesAndCleanup(
  bytes: Uint8Array,
  filename: string,
  mimeType = 'application/pdf'
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  downloadBlobAndCleanup(blob, filename);
}

/**
 * Bounded LRU cache for high-resolution Blob Object URLs (e.g., modal page viewers).
 * Automatically revokes the least-recently-used blob: URL when maxEntries is exceeded,
 * preventing memory growth on long browsing sessions or low-RAM mobile devices.
 */
export class LruBlobUrlCache {
  private readonly maxEntries: number;
  private readonly store = new Map<string, string>();

  constructor(maxEntries = 6) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get(key: string): string | undefined {
    const val = this.store.get(key);
    if (val === undefined) return undefined;
    // Refresh recency order
    this.store.delete(key);
    this.store.set(key, val);
    return val;
  }

  has(key: string): boolean {
    return this.store.has(key);
  }

  set(key: string, url: string): string[] {
    const evictedKeys: string[] = [];
    const existing = this.store.get(key);
    if (existing && existing !== url) {
      revokeObjectUrlSafe(existing);
    }
    this.store.delete(key);
    this.store.set(key, url);

    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestUrl = this.store.get(oldestKey);
      this.store.delete(oldestKey);
      revokeObjectUrlSafe(oldestUrl);
      evictedKeys.push(oldestKey);
    }
    return evictedKeys;
  }

  deleteByPrefix(prefix: string): string[] {
    const removed: string[] = [];
    for (const [k, url] of Array.from(this.store.entries())) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
        revokeObjectUrlSafe(url);
        removed.push(k);
      }
    }
    return removed;
  }

  clear(): void {
    for (const url of this.store.values()) {
      revokeObjectUrlSafe(url);
    }
    this.store.clear();
  }

  toRecord(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of this.store.entries()) {
      out[k] = v;
    }
    return out;
  }
}
