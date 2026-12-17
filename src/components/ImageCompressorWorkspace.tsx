import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import {
  type CompressedImageResult,
  type ImageOutputMime,
  compressImageFile,
  downloadCompressedBlob,
  getExtensionForMime,
  getLabelForMime,
  inferDefaultOutputMime,
  inspectLocalImageFile,
  zipCompressedImages,
} from '../lib/imageCompressorEngine';
import { formatFileSize } from '../lib/pdfEngine';
import {
  processInBatches,
  revokeObjectUrlSafe,
  yieldToMainFrame,
} from '../lib/perfUtils';

interface ImageQueueItem {
  id: string;
  file: File;
  baseName: string;
  originalWidth: number;
  originalHeight: number;
  previewUrl: string;
  compressed?: {
    result: CompressedImageResult;
    previewUrl: string;
    outputFilename: string;
  };
  error?: string;
}

type SizeUnit = 'KB' | 'MB';

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.[^.]+$/, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'image';
}

function suggestTargetSize(bytes: number): { value: string; unit: SizeUnit } {
  const kb = Math.round(bytes / 1024);
  if (kb >= 2048) {
    const halfMb = Math.max(0.25, Number((kb / 1024 / 2).toFixed(1)));
    return { value: String(halfMb), unit: 'MB' };
  }
  const targetKb = Math.max(20, Math.round(kb * 0.5));
  return { value: String(targetKb), unit: 'KB' };
}

export function ImageCompressorWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<ImageQueueItem[]>([]);
  const itemsRef = useRef<ImageQueueItem[]>([]);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Simple direct compression controls
  const [targetValue, setTargetValue] = useState<string>('150');
  const [targetUnit, setTargetUnit] = useState<SizeUnit>('KB');
  const [outputMime, setOutputMime] = useState<ImageOutputMime>('image/jpeg');

  // Compression run state
  const [compressing, setCompressing] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const runGenRef = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const revokeItemUrls = useCallback((list: ImageQueueItem[]) => {
    for (const item of list) {
      revokeObjectUrlSafe(item.previewUrl);
      if (item.compressed) {
        revokeObjectUrlSafe(item.compressed.previewUrl);
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      runGenRef.current += 1;
      revokeItemUrls(itemsRef.current);
    };
  }, [revokeItemUrls]);

  const handleIncomingFiles = useCallback(
    async (fileList: FileList | File[] | null) => {
      const incoming = fileList ? Array.from(fileList) : [];
      if (incoming.length === 0) return;

      const validFiles = incoming.filter(
        (file) =>
          file.type.startsWith('image/') ||
          /\.(jpe?g|png|webp|gif|bmp|avif|ico|svg)$/i.test(file.name)
      );

      if (validFiles.length === 0) {
        setErrorMessage(
          'Please select supported image files (JPG, PNG, WebP, GIF, or BMP).'
        );
        return;
      }

      setErrorMessage(null);
      setStatusNotice(null);
      setLoadingSource(true);

      const loaded: ImageQueueItem[] = [];
      let firstError: string | null = null;

      await processInBatches(
        validFiles,
        async (file, idx) => {
          try {
            const meta = await inspectLocalImageFile(file);
            loaded.push({
              id: `${file.name}-${file.size}-${Date.now()}-${idx}`,
              file,
              baseName: getBaseName(file.name),
              originalWidth: meta.width,
              originalHeight: meta.height,
              previewUrl: meta.previewUrl,
            });
          } catch (err) {
            if (!firstError) {
              firstError =
                err instanceof Error
                  ? err.message
                  : `Could not open "${file.name}".`;
            }
          }
        },
        { batchSize: 4 }
      );

      setLoadingSource(false);

      if (loaded.length === 0) {
        setErrorMessage(firstError || 'Could not decode selected image(s).');
        return;
      }

      if (firstError) {
        setErrorMessage(firstError);
      }

      setItems((prev) => {
        const wasEmpty = prev.length === 0;
        const next = [...prev, ...loaded];
        if (wasEmpty && next.length > 0) {
          const maxBytes = Math.max(...next.map((i) => i.file.size));
          const suggested = suggestTargetSize(maxBytes);
          setTargetValue(suggested.value);
          setTargetUnit(suggested.unit);
          setOutputMime(inferDefaultOutputMime(next[0].file.type));
        }
        return next;
      });
    },
    []
  );

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) revokeItemUrls([target]);
      const next = prev.filter((i) => i.id !== id);
      if (next.length === 0) {
        setStatusNotice(null);
      }
      return next;
    });
  };

  const handleStartOver = () => {
    runGenRef.current += 1;
    revokeItemUrls(itemsRef.current);
    setItems([]);
    setCompressing(false);
    setProgressLabel(null);
    setStatusNotice(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const parsedTargetKb = useMemo(() => {
    const numeric = Number(targetValue);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    const kb = targetUnit === 'MB' ? numeric * 1024 : numeric;
    return Math.max(5, kb);
  }, [targetValue, targetUnit]);

  const totalOriginalBytes = useMemo(
    () => items.reduce((sum, i) => sum + i.file.size, 0),
    [items]
  );

  const totalCompressedInfo = useMemo(() => {
    const compressedItems = items.filter((i) => i.compressed);
    if (compressedItems.length === 0) return null;
    const orig = compressedItems.reduce((s, i) => s + i.file.size, 0);
    const comp = compressedItems.reduce(
      (s, i) => s + (i.compressed?.result.byteLength ?? 0),
      0
    );
    const saved = orig - comp;
    const pct = orig > 0 ? Math.round((Math.abs(saved) / orig) * 100) : 0;
    return {
      count: compressedItems.length,
      orig,
      comp,
      saved,
      pct,
      isLarger: comp >= orig,
    };
  }, [items]);

  const handleCompressAndDownload = async () => {
    if (items.length === 0 || compressing || loadingSource) return;
    if (!parsedTargetKb) {
      setErrorMessage('Please enter a valid target size greater than 0.');
      return;
    }

    const myGen = ++runGenRef.current;
    setErrorMessage(null);
    setStatusNotice(null);
    setCompressing(true);

    const updatedItems = [...items];
    const exportEntries: { filename: string; blob: Blob }[] = [];

    try {
      for (let i = 0; i < updatedItems.length; i++) {
        if (runGenRef.current !== myGen) return;
        const item = updatedItems[i];
        setProgressLabel(
          updatedItems.length > 1
            ? `Compressing ${i + 1} of ${updatedItems.length}…`
            : 'Compressing…'
        );

        try {
          const res = await compressImageFile(
            item.file,
            {
              outputMime,
              quality: outputMime === 'image/png' ? 1 : 0.88,
              maxDimension: null,
              targetMaxKb: parsedTargetKb,
            },
            () => runGenRef.current !== myGen
          );

          if (runGenRef.current !== myGen) return;

          if (item.compressed) {
            revokeObjectUrlSafe(item.compressed.previewUrl);
          }

          const previewUrl = URL.createObjectURL(res.blob);
          const ext = getExtensionForMime(res.actualMime);
          const outputFilename = `${item.baseName}-compressed.${ext}`;

          updatedItems[i] = {
            ...item,
            compressed: {
              result: res,
              previewUrl,
              outputFilename,
            },
            error: undefined,
          };
          exportEntries.push({ filename: outputFilename, blob: res.blob });
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg === 'COMPRESS_CANCELLED') return;
          updatedItems[i] = {
            ...item,
            error: msg || 'Compression failed.',
          };
        }

        setItems([...updatedItems]);
        await yieldToMainFrame();
      }

      if (runGenRef.current !== myGen) return;

      if (exportEntries.length === 1) {
        downloadCompressedBlob(exportEntries[0].blob, exportEntries[0].filename);
        setStatusNotice(
          `Downloaded ${exportEntries[0].filename} (${formatFileSize(exportEntries[0].blob.size)})`
        );
      } else if (exportEntries.length > 1) {
        setProgressLabel('Bundling ZIP archive…');
        const zipBlob = await zipCompressedImages(exportEntries);
        if (runGenRef.current !== myGen) return;
        downloadCompressedBlob(zipBlob, 'compressed-images.zip');
        setStatusNotice(
          `Downloaded compressed-images.zip (${exportEntries.length} images)`
        );
      }
    } finally {
      if (runGenRef.current === myGen) {
        setCompressing(false);
        setProgressLabel(null);
      }
    }
  };

  const handleDownloadReady = async () => {
    const ready = items
      .filter((i) => i.compressed)
      .map((i) => ({
        filename: i.compressed!.outputFilename,
        blob: i.compressed!.result.blob,
      }));
    if (ready.length === 0) return;
    if (ready.length === 1) {
      downloadCompressedBlob(ready[0].blob, ready[0].filename);
      return;
    }
    const zipBlob = await zipCompressedImages(ready);
    downloadCompressedBlob(zipBlob, 'compressed-images.zip');
  };

  return (
    <div className="w-full space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/*"
        onChange={(e) => {
          void handleIncomingFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* 1. Upload Drop-Zone (Shown BEFORE images are selected; HIDDEN immediately once selected) */}
      {items.length === 0 && (
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes('Files')) {
              setIsDraggingUpload(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingUpload(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingUpload(false);
            if (e.dataTransfer.files?.length) {
              void handleIncomingFiles(Array.from(e.dataTransfer.files));
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`group flex min-h-[340px] w-full shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6366F1] sm:min-h-[390px] ${
            isDraggingUpload
              ? 'border-[#6366F1] bg-[#6366F1]/12'
              : 'border-[#4D4D4D] bg-[#222222] hover:border-[#A5B4FC] hover:bg-[#262626]'
          }`}
        >
          {loadingSource ? (
            <Loader2
              className="mb-4 h-7 w-7 animate-spin text-[#A5B4FC]"
              aria-hidden="true"
            />
          ) : (
            <Upload
              className="mb-4 h-7 w-7 text-[#A3A3A3] transition-colors group-hover:text-[#A5B4FC]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}

          <p className="text-sm text-[#B3B3B3] sm:text-base">
            <span className="font-semibold text-white">
              Click to select images
            </span>{' '}
            or drag and drop
          </p>
          <p className="mt-2.5 text-xs text-[#888888]">
            JPG, PNG, WebP, GIF, or BMP — 100% local in your browser
          </p>
        </div>
      )}

      {/* Clear Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle
              className="h-4 w-4 shrink-0 text-red-400"
              aria-hidden="true"
            />
            {errorMessage}
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErrorMessage(null)}
            className="shrink-0 cursor-pointer rounded p-1 text-red-300 hover:bg-red-500/20 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 2. Selected Image Cards + Direct Target Size Controls (Replaces Upload Box In-Place) */}
      {items.length > 0 && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes('Files')) {
              setIsDraggingUpload(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingUpload(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingUpload(false);
            if (e.dataTransfer.files?.length) {
              void handleIncomingFiles(Array.from(e.dataTransfer.files));
            }
          }}
          className={`space-y-5 rounded-xl transition-colors ${
            isDraggingUpload ? 'ring-2 ring-[#6366F1]/70 ring-offset-4 ring-offset-[#2A2A2A]' : ''
          }`}
        >
          {/* Compact Top Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#A3A3A3]">
              <span className="font-mono tabular-nums text-white">
                {items.length}
              </span>
              <span>{items.length === 1 ? 'image' : 'images'} ready</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-white">
                {formatFileSize(totalOriginalBytes)}
              </span>
              <span>original total</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loadingSource || compressing}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#6366F1] hover:text-white disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add More
              </button>
              <button
                type="button"
                onClick={handleStartOver}
                disabled={compressing}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-red-500/50 hover:text-red-300 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Start Over
              </button>
            </div>
          </div>

          {/* Selected Image Preview Cards */}
          <div
            className={
              items.length === 1
                ? 'mx-auto max-w-md'
                : 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            }
          >
            {items.map((item) => {
              const comp = item.compressed;
              const savedPct = comp
                ? Math.round(
                    ((item.file.size - comp.result.byteLength) /
                      Math.max(1, item.file.size)) *
                      100
                  )
                : null;
              const isLarger = comp
                ? comp.result.byteLength >= item.file.size
                : false;

              return (
                <div
                  key={item.id}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-[#3D3D3D] bg-[#222222]"
                >
                  <button
                    type="button"
                    aria-label={`Remove ${item.file.name}`}
                    title={`Remove ${item.file.name}`}
                    onClick={() => handleRemoveItem(item.id)}
                    className="absolute right-2 top-2 z-10 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#18181B]/90 text-[#A3A3A3] transition-colors hover:border-red-500/50 hover:text-red-300"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div
                    className={`flex items-center justify-center bg-[#18181B] p-3 ${
                      items.length === 1 ? 'h-56 sm:h-64' : 'h-36'
                    }`}
                  >
                    <img
                      src={comp?.previewUrl ?? item.previewUrl}
                      alt={item.file.name}
                      className="max-h-full w-auto max-w-full rounded object-contain"
                    />
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-2 border-t border-[#3D3D3D] p-3 text-xs">
                    <div className="min-w-0">
                      <p
                        title={item.file.name}
                        className="truncate font-semibold text-white"
                      >
                        {item.file.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#A3A3A3]">
                        {formatFileSize(item.file.size)} · {item.originalWidth}×
                        {item.originalHeight}
                      </p>
                    </div>

                    {item.error && (
                      <p className="text-[11px] text-red-300">{item.error}</p>
                    )}

                    {comp && (
                      <div className="flex items-center justify-between gap-2 border-t border-[#3D3D3D]/70 pt-2">
                        <div className="min-w-0">
                          <span
                            className={`font-mono text-[11px] font-semibold ${
                              isLarger ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {formatFileSize(comp.result.byteLength)}
                            {savedPct !== null && savedPct > 0
                              ? ` (-${savedPct}%)`
                              : ''}
                          </span>
                          <p className="text-[10px] text-[#888888]">
                            {getLabelForMime(comp.result.actualMime)} ·{' '}
                            {comp.result.width}×{comp.result.height}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            downloadCompressedBlob(
                              comp.result.blob,
                              comp.outputFilename
                            )
                          }
                          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[#3D3D3D] bg-[#2A2A2A] px-2 text-[11px] font-medium text-white transition-colors hover:border-[#6366F1]"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Target File Size + Unit + Output Format + Compress & Download Controls */}
          <div className="rounded-xl border border-[#3D3D3D] bg-[#222222] p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
              {/* Target Size + KB/MB Unit */}
              <div className="sm:col-span-5">
                <label
                  htmlFor="compress-target-size"
                  className="mb-1.5 block text-xs font-medium text-[#D4D4D4]"
                >
                  Target File Size
                </label>
                <div className="flex h-11 overflow-hidden rounded-lg border border-[#3D3D3D] bg-[#18181B] focus-within:border-[#6366F1]">
                  <input
                    id="compress-target-size"
                    type="number"
                    min={1}
                    step="any"
                    value={targetValue}
                    onChange={(e) => {
                      setTargetValue(e.target.value);
                      setErrorMessage(null);
                    }}
                    placeholder="e.g. 150"
                    className="min-w-0 flex-1 bg-transparent px-3.5 text-sm font-medium text-white placeholder:text-[#737373] focus:outline-none"
                  />
                  <select
                    aria-label="Target size unit"
                    value={targetUnit}
                    onChange={(e) => setTargetUnit(e.target.value as SizeUnit)}
                    className="cursor-pointer border-l border-[#3D3D3D] bg-[#2A2A2A] px-3 text-xs font-semibold text-white focus:outline-none"
                  >
                    <option value="KB">KB</option>
                    <option value="MB">MB</option>
                  </select>
                </div>
              </div>

              {/* Output Format Selector (JPG, PNG, WebP) */}
              <div className="sm:col-span-3">
                <label
                  htmlFor="compress-output-format"
                  className="mb-1.5 block text-xs font-medium text-[#D4D4D4]"
                >
                  Output Format
                </label>
                <select
                  id="compress-output-format"
                  value={outputMime}
                  onChange={(e) =>
                    setOutputMime(e.target.value as ImageOutputMime)
                  }
                  className="h-11 w-full cursor-pointer rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3 text-xs font-semibold text-white focus:border-[#6366F1] focus:outline-none"
                >
                  <option value="image/jpeg">JPG (.jpg)</option>
                  <option value="image/png">PNG (.png)</option>
                  <option value="image/webp">WebP (.webp)</option>
                </select>
              </div>

              {/* Primary Compress & Download Button */}
              <div className="sm:col-span-4">
                <button
                  type="button"
                  disabled={compressing || loadingSource || items.length === 0}
                  onClick={handleCompressAndDownload}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#6366F1] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#5558E6] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {compressing ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>{progressLabel || 'Compressing…'}</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Compress & Download</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {outputMime === 'image/png' && (
              <p className="mt-3 text-[11px] text-[#A3A3A3]">
                Note: PNG is lossless, so hitting smaller KB targets scales image
                dimensions automatically. Need smaller files at larger dimensions?{' '}
                <button
                  type="button"
                  onClick={() => setOutputMime('image/webp')}
                  className="cursor-pointer font-medium text-[#A5B4FC] underline hover:text-white"
                >
                  Switch to WebP
                </button>{' '}
                or{' '}
                <button
                  type="button"
                  onClick={() => setOutputMime('image/jpeg')}
                  className="cursor-pointer font-medium text-[#A5B4FC] underline hover:text-white"
                >
                  Switch to JPG
                </button>
                .
              </p>
            )}

            {/* Result & Download Status Bar */}
            {totalCompressedInfo && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3D3D3D] bg-[#18181B] px-3.5 py-2.5 text-xs">
                <span className="flex items-center gap-2 text-[#D4D4D4]">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    {formatFileSize(totalCompressedInfo.orig)} →{' '}
                    <strong
                      className={
                        totalCompressedInfo.isLarger
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      }
                    >
                      {formatFileSize(totalCompressedInfo.comp)}
                    </strong>
                    {totalCompressedInfo.isLarger
                      ? ' (larger than source — try JPG or WebP for smaller output)'
                      : ` (${totalCompressedInfo.pct}% smaller)`}
                  </span>
                </span>

                <div className="flex items-center gap-3">
                  {statusNotice && (
                    <span className="hidden text-[11px] text-[#888888] md:inline">
                      {statusNotice}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDownloadReady()}
                    className="cursor-pointer font-semibold text-[#A5B4FC] hover:text-white"
                  >
                    {items.length > 1 ? 'Download ZIP' : 'Download Again'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clean Dedicated Ad Slot Spacing Directly Above the 10-Banner Sponsored Strip */}
      <div className="min-h-[96px] w-full" aria-hidden="true" />
    </div>
  );
}
