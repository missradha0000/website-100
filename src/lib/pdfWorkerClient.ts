import type {
  PdfWorkerRequest,
  PdfWorkerResponse,
} from '../workers/pdfOperations.worker';

/**
 * Lazy Web Worker client for heavy client-side PDF & ZIP operations.
 * - Spawns worker strictly on demand (zero startup cost on lightweight tools).
 * - Uses Transferable ArrayBuffers for zero-copy messaging.
 * - Auto-terminates after 30s of inactivity to immediately reclaim mobile/browser RAM.
 * - Signals unavailable cleanly so callers can fall back to main-thread execution.
 */

interface PendingTask {
  resolve: (value: PdfWorkerResponse) => void;
  reject: (reason?: unknown) => void;
}

const IDLE_TERMINATE_MS = 30_000;

let workerInstance: Worker | null = null;
let workerUnavailable = false;
let requestCounter = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
const pendingTasks = new Map<number, PendingTask>();

function clearIdleTimer() {
  if (idleTimer !== null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function scheduleIdleTerminate() {
  clearIdleTimer();
  if (pendingTasks.size > 0 || !workerInstance) return;
  idleTimer = setTimeout(() => {
    if (pendingTasks.size === 0 && workerInstance) {
      workerInstance.terminate();
      workerInstance = null;
    }
    idleTimer = null;
  }, IDLE_TERMINATE_MS);
}

function rejectAllPending(err: Error) {
  for (const [, task] of pendingTasks.entries()) {
    task.reject(err);
  }
  pendingTasks.clear();
}

function getOrCreateWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') {
    return null;
  }
  if (workerInstance) return workerInstance;

  try {
    const worker = new Worker(
      new URL('../workers/pdfOperations.worker.ts', import.meta.url),
      { type: 'module' }
    );

    worker.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
      const response = event.data;
      const task = pendingTasks.get(response.id);
      if (!task) return;
      pendingTasks.delete(response.id);
      task.resolve(response);
      scheduleIdleTerminate();
    };

    worker.onerror = () => {
      workerUnavailable = true;
      worker.terminate();
      workerInstance = null;
      rejectAllPending(new Error('PDF_WORKER_FALLBACK'));
    };

    workerInstance = worker;
    return worker;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

export function isPdfWorkerAvailable(): boolean {
  return !workerUnavailable && typeof Worker !== 'undefined';
}

export function terminatePdfWorker(): void {
  clearIdleTimer();
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  rejectAllPending(new Error('PDF worker terminated.'));
}

export async function dispatchPdfWorkerTask(
  requestFactory: (id: number) => {
    message: PdfWorkerRequest;
    transfer?: Transferable[];
  }
): Promise<Extract<PdfWorkerResponse, { ok: true }> | null> {
  const worker = getOrCreateWorker();
  if (!worker) return null;

  clearIdleTimer();
  const id = ++requestCounter;
  const { message, transfer } = requestFactory(id);

  try {
    const response = await new Promise<PdfWorkerResponse>((resolve, reject) => {
      pendingTasks.set(id, { resolve, reject });
      try {
        if (transfer && transfer.length > 0) {
          worker.postMessage(message, transfer);
        } else {
          worker.postMessage(message);
        }
      } catch (postErr) {
        pendingTasks.delete(id);
        reject(postErr);
      }
    });

    if (!response.ok) {
      throw new Error(response.error);
    }
    return response;
  } catch (err) {
    if (err instanceof Error && err.message === 'PDF_WORKER_FALLBACK') {
      return null;
    }
    throw err;
  } finally {
    scheduleIdleTerminate();
  }
}
