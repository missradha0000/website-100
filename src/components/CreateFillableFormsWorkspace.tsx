import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Copy,
  Download,
  FolderOpen,
  Layers,
  Loader2,
  MousePointerClick,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type PdfCreateFormFieldItem,
  type StampPreviewSession,
  type WatermarkCanvasMeta,
  createFillablePdfForm,
  downloadBytes,
  formatFileSize,
  openStampPreviewSession,
  renderStampSessionPage,
} from '../lib/pdfEngine';
import { releaseCanvas } from '../lib/perfUtils';

interface LoadedPdfDoc {
  id: string;
  file: File;
  baseName: string;
}

interface ExportNotice {
  filename: string;
  byteLength: number;
  createdCount: number;
  totalPages: number;
  bytes: Uint8Array;
}

type FieldToolMode = 'select' | 'text' | 'checkbox' | 'dropdown' | 'radio';

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

function defaultBoxDimensions(kind: PdfCreateFormFieldItem['kind']): {
  normW: number;
  normH: number;
} {
  switch (kind) {
    case 'checkbox':
      return { normW: 0.036, normH: 0.026 };
    case 'radio':
      return { normW: 0.28, normH: 0.038 };
    case 'dropdown':
      return { normW: 0.3, normH: 0.038 };
    default:
      return { normW: 0.32, normH: 0.038 };
  }
}

function fieldKindLabel(kind: PdfCreateFormFieldItem['kind']): string {
  switch (kind) {
    case 'checkbox':
      return 'Checkbox';
    case 'dropdown':
      return 'Dropdown';
    case 'radio':
      return 'Radio';
    default:
      return 'Text Field';
  }
}

export function CreateFillableFormsWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Immediate full-screen workspace state
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lazy active-page preview session
  const [previewSession, setPreviewSession] =
    useState<StampPreviewSession | null>(null);
  const previewSessionRef = useRef<StampPreviewSession | null>(null);
  const activeRenderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageMeta, setPageMeta] = useState<WatermarkCanvasMeta | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Form builder state
  const [toolMode, setToolMode] = useState<FieldToolMode>('select');
  const [placedFields, setPlacedFields] = useState<PdfCreateFormFieldItem[]>(
    []
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  const fieldCounterRef = useRef(0);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const clearWorkspaceData = useCallback(() => {
    try {
      activeRenderTaskRef.current?.cancel();
    } catch {
      // ignore
    }
    activeRenderTaskRef.current = null;
    if (previewSessionRef.current) {
      void previewSessionRef.current.destroy();
      previewSessionRef.current = null;
    }
    setPreviewSession(null);
    if (canvasRef.current) {
      canvasRef.current.style.width = '';
      canvasRef.current.style.height = '';
    }
    releaseCanvas(canvasRef.current);
    setPageMeta(null);
    setCurrentPage(0);
    setToolMode('select');
    setPlacedFields([]);
    setSelectedFieldId(null);
    fieldCounterRef.current = 0;
    setMobileInspectorOpen(false);
    setExportNotice(null);
  }, []);

  useEffect(() => {
    if (!isEditing || !loadedPdf) return;
    const prevOverflow = document.body.style.overflow;
    const canvas = canvasRef.current;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
      activeRenderTaskRef.current = null;
      if (previewSessionRef.current) {
        void previewSessionRef.current.destroy();
        previewSessionRef.current = null;
      }
      releaseCanvas(canvas);
    };
  }, [isEditing, loadedPdf]);

  // Render active page on demand via pdfjs-dist Web Worker
  useEffect(() => {
    if (!isEditing || !previewSession) return;
    let cancelled = false;
    setLoadingPage(true);

    try {
      activeRenderTaskRef.current?.cancel();
    } catch {
      // ignore
    }
    activeRenderTaskRef.current = null;

    const timer = window.setTimeout(async () => {
      const targetCanvas = canvasRef.current;
      if (!targetCanvas || cancelled) return;

      try {
        const meta = await renderStampSessionPage(
          previewSession,
          currentPage,
          targetCanvas,
          zoom,
          {
            shouldCancel: () => cancelled,
            onRenderTask: (task) => {
              activeRenderTaskRef.current = task;
            },
          }
        );
        if (!cancelled) {
          setPageMeta(meta);
          setErrorMessage(null);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '';
        if (!cancelled && errMsg !== 'PAGE_RENDER_CANCELLED') {
          setErrorMessage(
            errMsg || 'Could not render this PDF page for preview.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingPage(false);
        }
      }
    }, 16);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      try {
        activeRenderTaskRef.current?.cancel();
      } catch {
        // ignore
      }
    };
  }, [isEditing, previewSession, currentPage, zoom]);

  const handleLoadPdf = useCallback(
    async (fileList: FileList | File[] | null) => {
      const files = fileList ? Array.from(fileList) : [];
      if (files.length === 0) return;

      const file = files[0];
      const looksPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (!looksPdf) {
        setErrorMessage(
          `"${file.name}" is not a PDF file. Please choose a valid .pdf document.`
        );
        return;
      }

      try {
        const headerBytes = new Uint8Array(
          await file.slice(0, 8).arrayBuffer()
        );
        const headerStr = String.fromCharCode(...headerBytes);
        if (!headerStr.includes('%PDF-')) {
          setErrorMessage(
            `"${file.name}" does not have a valid PDF file header.`
          );
          return;
        }
      } catch {
        setErrorMessage(`Could not read "${file.name}".`);
        return;
      }

      const id = `${file.name}-${file.size}-${Date.now()}`;
      clearWorkspaceData();
      setErrorMessage(null);
      setLoadedPdf({
        id,
        file,
        baseName: getBaseName(file.name),
      });
      // Immediately switch into the full-screen Form Builder workspace
      setIsEditing(true);
      setReadingFile(true);

      try {
        const session = await openStampPreviewSession(file);
        previewSessionRef.current = session;
        setPreviewSession(session);
        setTotalPages(session.totalPages);
        setCurrentPage(0);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not open this PDF document.'
        );
      } finally {
        setReadingFile(false);
      }
    },
    [clearWorkspaceData]
  );

  const handleExitEditor = () => {
    clearWorkspaceData();
    setIsEditing(false);
    setLoadedPdf(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const buildNextUniqueName = useCallback(
    (kind: PdfCreateFormFieldItem['kind']): string => {
      const prefix =
        kind === 'checkbox'
          ? 'checkbox'
          : kind === 'dropdown'
            ? 'dropdown'
            : kind === 'radio'
              ? 'radio_group'
              : 'text_field';
      const existing = new Set(placedFields.map((f) => f.fieldName));
      let idx = placedFields.filter((f) => f.kind === kind).length + 1;
      while (existing.has(`${prefix}_${idx}`)) {
        idx++;
      }
      return `${prefix}_${idx}`;
    },
    [placedFields]
  );

  const addFieldAt = useCallback(
    (
      kind: PdfCreateFormFieldItem['kind'],
      centerNormX?: number,
      centerNormY?: number
    ) => {
      const { normW, normH } = defaultBoxDimensions(kind);
      const countOnPage = placedFields.filter(
        (f) => f.pageIndex === currentPage
      ).length;
      const defaultCenterX = centerNormX ?? 0.34 + normW / 2;
      const defaultCenterY =
        centerNormY ?? Math.min(0.84, 0.2 + (countOnPage % 8) * 0.065);

      const normX = Math.max(
        0.02,
        Math.min(0.98 - normW, defaultCenterX - normW / 2)
      );
      const normY = Math.max(
        0.02,
        Math.min(0.98 - normH, defaultCenterY - normH / 2)
      );

      const id = `new-field-${++fieldCounterRef.current}-${Date.now()}`;
      const newField: PdfCreateFormFieldItem = {
        id,
        kind,
        pageIndex: currentPage,
        normX,
        normY,
        normW,
        normH,
        fieldName: buildNextUniqueName(kind),
        defaultValue: '',
        checked: false,
        multiline: false,
        required: false,
        options:
          kind === 'dropdown'
            ? ['Option 1', 'Option 2', 'Option 3']
            : kind === 'radio'
              ? ['Yes', 'No']
              : [],
      };

      setPlacedFields((prev) => [...prev, newField]);
      setSelectedFieldId(id);
      setToolMode('select');
      setExportNotice(null);
    },
    [buildNextUniqueName, currentPage, placedFields]
  );

  const selectedField = useMemo(
    () => placedFields.find((f) => f.id === selectedFieldId) ?? null,
    [placedFields, selectedFieldId]
  );

  const updateField = (
    id: string,
    patch: Partial<PdfCreateFormFieldItem>
  ) => {
    setPlacedFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...patch } : f))
    );
    setExportNotice(null);
  };

  const duplicateField = (field: PdfCreateFormFieldItem) => {
    const id = `new-field-${++fieldCounterRef.current}-${Date.now()}`;
    const copy: PdfCreateFormFieldItem = {
      ...field,
      id,
      fieldName: buildNextUniqueName(field.kind),
      normY: Math.min(0.95 - field.normH, field.normY + field.normH + 0.02),
    };
    setPlacedFields((prev) => [...prev, copy]);
    setSelectedFieldId(id);
    setExportNotice(null);
  };

  const deleteField = (id: string) => {
    setPlacedFields((prev) => prev.filter((f) => f.id !== id));
    if (selectedFieldId === id) {
      setSelectedFieldId(null);
    }
    setExportNotice(null);
  };

  const handleCanvasClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (toolMode === 'select') {
      setSelectedFieldId(null);
      return;
    }
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    addFieldAt(toolMode, nx, ny);
  };

  const handleFieldDragStart = (
    e: ReactPointerEvent<HTMLDivElement>,
    field: PdfCreateFormFieldItem
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedFieldId(field.id);
    setDraggingId(field.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = field.normX;
    const origY = field.normY;
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) {
      setDraggingId(null);
      return;
    }

    const onMove = (moveEvt: PointerEvent) => {
      const dx = (moveEvt.clientX - startX) / canvasRect.width;
      const dy = (moveEvt.clientY - startY) / canvasRect.height;
      updateField(field.id, {
        normX: Math.max(0.01, Math.min(0.99 - field.normW, origX + dx)),
        normY: Math.max(0.01, Math.min(0.99 - field.normH, origY + dy)),
      });
    };

    const onUp = () => {
      setDraggingId(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleFieldResizeStart = (
    e: ReactPointerEvent<HTMLButtonElement>,
    field: PdfCreateFormFieldItem
  ) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedFieldId(field.id);
    setResizingId(field.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origW = field.normW;
    const origH = field.normH;
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) {
      setResizingId(null);
      return;
    }

    const onMove = (moveEvt: PointerEvent) => {
      const dx = (moveEvt.clientX - startX) / canvasRect.width;
      const dy = (moveEvt.clientY - startY) / canvasRect.height;
      updateField(field.id, {
        normW: Math.max(0.024, Math.min(0.99 - field.normX, origW + dx)),
        normH: Math.max(0.02, Math.min(0.99 - field.normY, origH + dy)),
      });
    };

    const onUp = () => {
      setResizingId(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const currentPageFields = useMemo(
    () => placedFields.filter((f) => f.pageIndex === currentPage),
    [placedFields, currentPage]
  );

  const duplicateNameWarning = useMemo(() => {
    if (!selectedField || selectedField.kind === 'radio') return false;
    return placedFields.some(
      (f) =>
        f.id !== selectedField.id &&
        f.fieldName.trim().toLowerCase() ===
          selectedField.fieldName.trim().toLowerCase()
    );
  }, [placedFields, selectedField]);

  const handleExportPdf = async () => {
    if (!loadedPdf || exporting || placedFields.length === 0) return;
    setExporting(true);
    setErrorMessage(null);

    try {
      const res = await createFillablePdfForm(loadedPdf.file, placedFields);
      const outName = `${loadedPdf.baseName}-fillable.pdf`;
      downloadBytes(res.bytes, outName, 'application/pdf');
      setExportNotice({
        filename: outName,
        byteLength: res.bytes.byteLength,
        createdCount: res.createdCount,
        totalPages: res.totalPages,
        bytes: res.bytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export the fillable PDF form.'
      );
    } finally {
      setExporting(false);
    }
  };

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".pdf,application/pdf"
      onChange={(e) => {
        void handleLoadPdf(e.target.files);
        e.target.value = '';
      }}
      className="hidden"
    />
  );

  const inspectorBody = (
    <div className="flex h-full flex-col overflow-y-auto p-4 text-zinc-200 space-y-5">
      {/* Field Palette */}
      <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Add AcroForm Field
          </span>
          <span className="text-[11px] text-zinc-500">
            Page {currentPage + 1}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => addFieldAt('text')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-indigo-500/60 hover:bg-zinc-800"
          >
            <Type className="h-3.5 w-3.5 text-indigo-400" />
            Text Field
          </button>
          <button
            type="button"
            onClick={() => addFieldAt('checkbox')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-emerald-500/60 hover:bg-zinc-800"
          >
            <CheckSquare className="h-3.5 w-3.5 text-emerald-400" />
            Checkbox
          </button>
          <button
            type="button"
            onClick={() => addFieldAt('dropdown')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-amber-500/60 hover:bg-zinc-800"
          >
            <ChevronDown className="h-3.5 w-3.5 text-amber-400" />
            Dropdown
          </button>
          <button
            type="button"
            onClick={() => addFieldAt('radio')}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-sky-500/60 hover:bg-zinc-800"
          >
            <CircleDot className="h-3.5 w-3.5 text-sky-400" />
            Radio Button
          </button>
        </div>

        <p className="text-[11px] leading-relaxed text-zinc-400">
          Click a field type above to drop it onto Page {currentPage + 1}, or
          pick a tool from the top bar and click directly where you want it on
          the page.
        </p>
      </div>

      {/* Selected Field Properties */}
      {selectedField ? (
        <div className="space-y-3.5 rounded-xl border border-indigo-500/35 bg-zinc-950/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-300">
              {fieldKindLabel(selectedField.kind)} Properties
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Duplicate field"
                onClick={() => duplicateField(selectedField)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Delete field"
                onClick={() => deleteField(selectedField.id)}
                className="rounded p-1 text-red-400 hover:bg-red-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Field Name */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              {selectedField.kind === 'radio'
                ? 'Radio Group Name'
                : 'Unique Field Name'}
            </label>
            <input
              type="text"
              value={selectedField.fieldName}
              onChange={(e) =>
                updateField(selectedField.id, { fieldName: e.target.value })
              }
              placeholder="e.g. full_name"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
            {duplicateNameWarning && (
              <p className="mt-1 text-[10px] text-amber-300">
                Duplicate name detected — export will auto-suffix for uniqueness.
              </p>
            )}
            {selectedField.kind === 'radio' && (
              <p className="mt-1 text-[10px] text-zinc-500">
                Share the same group name across multiple radio buttons to link
                choices together.
              </p>
            )}
          </div>

          {/* Kind-specific defaults & options */}
          {selectedField.kind === 'text' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Default Text Value
                </label>
                <input
                  type="text"
                  value={selectedField.defaultValue}
                  onChange={(e) =>
                    updateField(selectedField.id, {
                      defaultValue: e.target.value,
                    })
                  }
                  placeholder="Optional pre-filled value"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-xs text-zinc-200">
                <span>Multi-line text area</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedField.multiline)}
                  onChange={(e) =>
                    updateField(selectedField.id, {
                      multiline: e.target.checked,
                      normH: e.target.checked
                        ? Math.max(selectedField.normH, 0.08)
                        : selectedField.normH,
                    })
                  }
                  className="h-4 w-4 rounded accent-indigo-600"
                />
              </label>
            </>
          )}

          {selectedField.kind === 'checkbox' && (
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-xs text-zinc-200">
              <span>Checked by default</span>
              <input
                type="checkbox"
                checked={selectedField.checked}
                onChange={(e) =>
                  updateField(selectedField.id, { checked: e.target.checked })
                }
                className="h-4 w-4 rounded accent-indigo-600"
              />
            </label>
          )}

          {(selectedField.kind === 'dropdown' ||
            selectedField.kind === 'radio') && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Options (comma-separated)
                </label>
                <input
                  type="text"
                  value={selectedField.options.join(', ')}
                  onChange={(e) => {
                    const parsed = e.target.value
                      .split(',')
                      .map((part) => part.trimStart());
                    updateField(selectedField.id, { options: parsed });
                  }}
                  placeholder="Option 1, Option 2, Option 3"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Default Selection
                </label>
                <select
                  value={selectedField.defaultValue}
                  onChange={(e) =>
                    updateField(selectedField.id, {
                      defaultValue: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">— None —</option>
                  {selectedField.options
                    .map((o) => o.trim())
                    .filter(Boolean)
                    .map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                </select>
              </div>
            </>
          )}

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-xs text-zinc-200">
            <span>Mark as Required</span>
            <input
              type="checkbox"
              checked={Boolean(selectedField.required)}
              onChange={(e) =>
                updateField(selectedField.id, { required: e.target.checked })
              }
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>

          {/* Position & Size Controls (%) */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label className="mb-1 block text-[10px] text-zinc-400">
                X Position (%)
              </label>
              <input
                type="number"
                min={1}
                max={95}
                value={Math.round(selectedField.normX * 100)}
                onChange={(e) => {
                  const v = Math.max(
                    0.01,
                    Math.min(0.99 - selectedField.normW, Number(e.target.value) / 100)
                  );
                  updateField(selectedField.id, { normX: v });
                }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-zinc-400">
                Y Position (%)
              </label>
              <input
                type="number"
                min={1}
                max={95}
                value={Math.round(selectedField.normY * 100)}
                onChange={(e) => {
                  const v = Math.max(
                    0.01,
                    Math.min(0.99 - selectedField.normH, Number(e.target.value) / 100)
                  );
                  updateField(selectedField.id, { normY: v });
                }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-zinc-400">
                Width (%)
              </label>
              <input
                type="number"
                min={2}
                max={95}
                value={Math.round(selectedField.normW * 100)}
                onChange={(e) => {
                  const v = Math.max(
                    0.024,
                    Math.min(0.99 - selectedField.normX, Number(e.target.value) / 100)
                  );
                  updateField(selectedField.id, { normW: v });
                }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-zinc-400">
                Height (%)
              </label>
              <input
                type="number"
                min={2}
                max={80}
                value={Math.round(selectedField.normH * 100)}
                onChange={(e) => {
                  const v = Math.max(
                    0.02,
                    Math.min(0.99 - selectedField.normY, Number(e.target.value) / 100)
                  );
                  updateField(selectedField.id, { normH: v });
                }}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 p-3.5 text-center text-xs text-zinc-400">
          Select any placed field on the canvas (or from the list below) to
          customize its name, options, default value, and dimensions.
        </div>
      )}

      {/* List of Added Fields Across Pages */}
      <div className="space-y-2.5 border-t border-zinc-800/80 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Added Fields ({placedFields.length})
          </span>
          {placedFields.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPlacedFields([]);
                setSelectedFieldId(null);
              }}
              className="text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              Clear all
            </button>
          )}
        </div>

        {placedFields.length === 0 ? (
          <p className="py-2 text-xs text-zinc-500">
            No fields added yet. Pick Text Field, Checkbox, Dropdown, or Radio
            Button above to get started.
          </p>
        ) : (
          <div className="space-y-1.5">
            {placedFields.map((field) => {
              const active = selectedFieldId === field.id;
              return (
                <div
                  key={field.id}
                  onClick={() => {
                    setSelectedFieldId(field.id);
                    if (field.pageIndex !== currentPage) {
                      setCurrentPage(field.pageIndex);
                    }
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition ${
                    active
                      ? 'border-indigo-500/70 bg-indigo-500/10'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                        {fieldKindLabel(field.kind)}
                      </span>
                      <span className="truncate font-mono text-xs text-zinc-100">
                        {field.fieldName}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                      P.{field.pageIndex + 1}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteField(field.id);
                      }}
                      className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const editorPortal =
    isEditing && loadedPdf && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-50 flex flex-col bg-[#121215] text-zinc-100">
            {/* Top Bar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-[#18181B] px-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={handleExitEditor}
                  title="Back to PDF picker"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 transition hover:bg-zinc-800 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 hover:text-white"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
                  <span className="hidden sm:inline">Open</span>
                </button>

                <div className="min-w-0 pl-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-white">
                      {loadedPdf.file.name}
                    </span>
                    <span className="hidden rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 md:inline-block">
                      {totalPages} {totalPages === 1 ? 'page' : 'pages'} ·{' '}
                      {formatFileSize(loadedPdf.file.size)}
                    </span>
                    <span className="hidden rounded border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 xl:inline-block">
                      {placedFields.length} form{' '}
                      {placedFields.length === 1 ? 'field' : 'fields'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {exportNotice && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadBytes(
                        exportNotice.bytes,
                        exportNotice.filename,
                        'application/pdf'
                      )
                    }
                    className="hidden items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 lg:inline-flex"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Saved ({formatFileSize(exportNotice.byteLength)})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800 lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                  Fields
                </button>

                <button
                  type="button"
                  disabled={
                    exporting || readingFile || placedFields.length === 0
                  }
                  onClick={handleExportPdf}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Building PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Fillable PDF</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {errorMessage && (
              <div className="flex items-center justify-between gap-3 border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {errorMessage}
                </span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="text-red-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Main Split Workspace */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Left / Center Live PDF Stage */}
              <div className="relative flex min-w-0 flex-1 flex-col bg-[#0f0f12]">
                {/* Quick Click-to-Place Field Mode Bar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#151519] px-3 py-2 sm:px-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setToolMode('select')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        toolMode === 'select'
                          ? 'border-indigo-500 bg-indigo-600/20 text-indigo-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <MousePointerClick className="h-3.5 w-3.5" />
                      Select / Move
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('text')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        toolMode === 'text'
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <Type className="h-3.5 w-3.5" />
                      + Text Field
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('checkbox')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        toolMode === 'checkbox'
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      + Checkbox
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('dropdown')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        toolMode === 'dropdown'
                          ? 'border-amber-500 bg-amber-600 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                      + Dropdown
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('radio')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        toolMode === 'radio'
                          ? 'border-sky-500 bg-sky-600 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <CircleDot className="h-3.5 w-3.5" />
                      + Radio
                    </button>
                  </div>

                  {toolMode !== 'select' && (
                    <span className="text-[11px] font-medium text-indigo-300">
                      Click anywhere on the page to place a{' '}
                      {fieldKindLabel(toolMode)}
                    </span>
                  )}
                </div>

                {/* Scrollable Canvas Stage */}
                <div className="relative flex flex-1 items-start justify-center overflow-auto p-4 sm:p-8">
                  <div
                    onClick={handleCanvasClick}
                    className={`relative inline-block shadow-2xl ring-1 ring-white/10 ${
                      toolMode !== 'select'
                        ? 'cursor-crosshair'
                        : 'cursor-default'
                    }`}
                  >
                    <canvas ref={canvasRef} className="block" />

                    {(readingFile || loadingPage) && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-zinc-950/35 backdrop-blur-[1px]">
                        <div className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/95 px-3 py-1.5 text-xs text-zinc-200 shadow-lg">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                          <span>Rendering page...</span>
                        </div>
                      </div>
                    )}

                    {/* Placed AcroForm Field Interactive Boxes */}
                    {pageMeta &&
                      currentPageFields.map((field) => {
                        const isSelected = selectedFieldId === field.id;
                        const activeDrag =
                          draggingId === field.id || resizingId === field.id;
                        const radioOpts = field.options
                          .map((o) => o.trim())
                          .filter(Boolean);

                        return (
                          <div
                            key={field.id}
                            onPointerDown={(e) =>
                              handleFieldDragStart(e, field)
                            }
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              left: `${field.normX * 100}%`,
                              top: `${field.normY * 100}%`,
                              width: `${field.normW * 100}%`,
                              height: `${field.normH * 100}%`,
                            }}
                            className={`group absolute z-20 flex items-center select-none transition-shadow ${
                              activeDrag ? 'cursor-grabbing' : 'cursor-grab'
                            } ${
                              isSelected
                                ? 'rounded border-2 border-indigo-600 bg-indigo-500/20 ring-2 ring-indigo-500/35 shadow-sm'
                                : 'rounded border border-indigo-500/75 bg-indigo-500/12 hover:bg-indigo-500/20'
                            }`}
                          >
                            {/* Floating Label Badge */}
                            <span
                              className={`pointer-events-none absolute -top-5 left-0 max-w-full truncate rounded px-1.5 py-0.5 text-[10px] font-semibold shadow-xs ${
                                isSelected
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-zinc-900/85 text-zinc-200 opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {field.fieldName}
                            </span>

                            {field.kind === 'checkbox' && (
                              <div className="flex h-full w-full items-center justify-center bg-white/85 text-indigo-700">
                                {field.checked && (
                                  <Check
                                    className="h-[78%] w-[78%]"
                                    strokeWidth={3}
                                  />
                                )}
                              </div>
                            )}

                            {field.kind === 'text' && (
                              <div className="flex h-full w-full items-center overflow-hidden bg-white/75 px-1.5 text-[11px] text-zinc-800">
                                <span className="truncate">
                                  {field.defaultValue || (
                                    <span className="text-zinc-400">
                                      {field.multiline
                                        ? 'Multi-line text'
                                        : 'Text input'}
                                    </span>
                                  )}
                                </span>
                              </div>
                            )}

                            {field.kind === 'dropdown' && (
                              <div className="flex h-full w-full items-center justify-between overflow-hidden bg-white/80 px-1.5 text-[11px] text-zinc-800">
                                <span className="truncate">
                                  {field.defaultValue ||
                                    radioOpts[0] ||
                                    'Select...'}
                                </span>
                                <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" />
                              </div>
                            )}

                            {field.kind === 'radio' && (
                              <div className="flex h-full w-full items-center justify-around overflow-hidden bg-white/70 px-1 text-[10px] text-zinc-900">
                                {(radioOpts.length > 0
                                  ? radioOpts
                                  : ['Option 1']
                                ).map((opt) => {
                                  const checked = field.defaultValue === opt;
                                  return (
                                    <span
                                      key={opt}
                                      className="inline-flex items-center gap-1 truncate"
                                    >
                                      <span className="flex h-3 w-3 shrink-0 items-center justify-center rounded-full border border-zinc-600 bg-white">
                                        {checked && (
                                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
                                        )}
                                      </span>
                                      {radioOpts.length > 1 && (
                                        <span className="truncate">{opt}</span>
                                      )}
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            {/* Corner Resize Handle */}
                            {isSelected && (
                              <button
                                type="button"
                                title="Drag to resize field"
                                onPointerDown={(e) =>
                                  handleFieldResizeStart(e, field)
                                }
                                className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-indigo-600 shadow"
                              />
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* Bottom Navigation & Zoom Strip */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-[#18181B] px-3 py-2 sm:px-5">
                  <div className="hidden items-center gap-2 text-xs text-zinc-400 sm:flex">
                    <Layers className="h-3.5 w-3.5 text-zinc-500" />
                    <span>
                      {currentPageFields.length} on page · {placedFields.length}{' '}
                      total fields
                    </span>
                  </div>

                  {/* Page Pagination */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 0}
                      onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-[78px] text-center text-xs font-medium text-zinc-200">
                      {currentPage + 1} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages - 1}
                      onClick={() =>
                        setCurrentPage((p) => Math.min(totalPages - 1, p + 1))
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Zoom Controls */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((z) =>
                          Math.max(0.6, Number((z - 0.15).toFixed(2)))
                        )
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[48px] text-center text-xs font-mono text-zinc-200">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setZoom((z) =>
                          Math.min(2.2, Number((z + 0.15).toFixed(2)))
                        )
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom(1.15)}
                      className="hidden h-8 items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 sm:inline-flex"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop Right-Hand Inspector Sidebar */}
              <aside className="hidden w-80 shrink-0 border-l border-zinc-800 bg-[#18181B] lg:block xl:w-96">
                {inspectorBody}
              </aside>
            </div>

            {/* Mobile Inspector Slide-over Drawer */}
            {mobileInspectorOpen && (
              <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs lg:hidden">
                <div className="flex h-full w-full max-w-sm flex-col border-l border-zinc-800 bg-[#18181B]">
                  <div className="flex h-13 shrink-0 items-center justify-between border-b border-zinc-800 px-4">
                    <span className="text-sm font-semibold text-white">
                      Form Builder Inspector
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileInspectorOpen(false)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {inspectorBody}
                  </div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="w-full space-y-4">
      {hiddenFileInput}
      {editorPortal}

      {/* Initial PDF Picker Screen (immediately enters full-screen workspace upon file selection) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingUpload(true);
        }}
        onDragLeave={() => setIsDraggingUpload(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingUpload(false);
          void handleLoadPdf(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`flex min-h-[340px] w-full shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors sm:min-h-[390px] ${
          isDraggingUpload
            ? 'border-indigo-500 bg-indigo-500/10'
            : 'border-zinc-700/80 bg-[#18181B] hover:border-indigo-500/60 hover:bg-zinc-900/90'
        }`}
      >
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 text-indigo-400 shadow-inner">
          <Upload className="h-6 w-6" />
        </div>

        <h3 className="text-lg font-semibold text-white sm:text-xl">
          Select PDF to Turn Into a Fillable Form
        </h3>
        <p className="mt-2 max-w-md text-sm text-zinc-400">
          Drop any PDF here to open the full-screen AcroForm builder. Add real
          interactive text inputs, checkboxes, dropdown menus, and radio
          buttons directly in your browser.
        </p>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
        >
          <FolderOpen className="h-4 w-4" />
          Choose PDF File
        </button>

        <p className="mt-4 text-xs text-zinc-500">
          100% client-side execution — your PDF never leaves your device.
        </p>
      </div>

      {errorMessage && !isEditing && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
