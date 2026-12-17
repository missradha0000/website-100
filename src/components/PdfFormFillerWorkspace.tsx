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
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  Lock,
  MousePointerClick,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type DetectedFlatFormPrompt,
  type DetectedFontFamily,
  type PdfFlatAnnotationItem,
  type PdfFormFieldDescriptor,
  type PdfFormFieldValueInput,
  type StampPreviewSession,
  type WatermarkCanvasMeta,
  downloadBytes,
  exportFilledPdfForm,
  formatFileSize,
  inspectPdfFormFields,
  openStampPreviewSession,
  renderStampSessionPage,
  scanPdfFormTextPrompts,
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
  filledFieldsCount: number;
  flatItemsCount: number;
  totalPages: number;
  bytes: Uint8Array;
}

const MARK_COLORS: { hex: string; label: string }[] = [
  { hex: '#18181b', label: 'Ink Black' },
  { hex: '#1d4ed8', label: 'Blue Pen' },
  { hex: '#dc2626', label: 'Crimson' },
  { hex: '#15803d', label: 'Forest Green' },
  { hex: '#4f46e5', label: 'Indigo' },
];

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

function cssFontFamily(family: DetectedFontFamily): string {
  switch (family) {
    case 'times':
      return 'Georgia, "Times New Roman", Times, serif';
    case 'courier':
      return '"JetBrains Mono", "Courier New", Courier, monospace';
    default:
      return 'Helvetica, Arial, "DM Sans", sans-serif';
  }
}

function prettyFieldLabel(name: string): string {
  const leaf = name.split('.').pop() || name;
  return leaf.replace(/\[\d+\]$/g, '').replace(/[_-]+/g, ' ').trim() || name;
}

export function PdfFormFillerWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldInputRefs = useRef<Map<string, HTMLElement>>(new Map());

  // Full-screen editor state (immediately replaces picker on valid PDF selection)
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lazy single-page preview state
  const [previewSession, setPreviewSession] =
    useState<StampPreviewSession | null>(null);
  const previewSessionRef = useRef<StampPreviewSession | null>(null);
  const activeRenderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageMeta, setPageMeta] = useState<WatermarkCanvasMeta | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // AcroForm detected fields & live values
  const [fields, setFields] = useState<PdfFormFieldDescriptor[]>([]);
  const [hasXfa, setHasXfa] = useState(false);
  const [fieldValues, setFieldValues] = useState<
    Record<string, PdfFormFieldValueInput>
  >({});
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [fieldSearch, setFieldSearch] = useState('');
  const [flattenOnExport, setFlattenOnExport] = useState(false);

  // Flat-PDF / custom Free-Text & Checkmark marks + Auto-detected prompts
  const [flatItems, setFlatItems] = useState<PdfFlatAnnotationItem[]>([]);
  const [selectedFlatId, setSelectedFlatId] = useState<string | null>(null);
  const [detectedPrompts, setDetectedPrompts] = useState<
    DetectedFlatFormPrompt[]
  >([]);
  const [scanningPrompts, setScanningPrompts] = useState(false);
  const [focusedPromptId, setFocusedPromptId] = useState<string | null>(null);
  const scanGenerationRef = useRef(0);
  const [canvasToolMode, setCanvasToolMode] = useState<
    'select' | 'place-text' | 'place-check'
  >('select');
  const [defaultFontSize, setDefaultFontSize] = useState(13);
  const [defaultColor, setDefaultColor] = useState('#18181b');
  const [defaultFontFamily, setDefaultFontFamily] =
    useState<DetectedFontFamily>('helvetica');
  const [draggingFlatId, setDraggingFlatId] = useState<string | null>(null);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const clearWorkspaceData = useCallback(() => {
    scanGenerationRef.current += 1;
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
    setFields([]);
    setHasXfa(false);
    setFieldValues({});
    setSelectedFieldId(null);
    setFieldSearch('');
    setFlatItems([]);
    setSelectedFlatId(null);
    setDetectedPrompts([]);
    setScanningPrompts(false);
    setFocusedPromptId(null);
    setCanvasToolMode('select');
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

  // Render active PDF page on demand whenever page or zoom changes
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
      // Immediately enter full-screen workspace (no stuck upload box)
      setIsEditing(true);
      setReadingFile(true);

      const scanGen = ++scanGenerationRef.current;

      try {
        const [session, inspection] = await Promise.all([
          openStampPreviewSession(file),
          inspectPdfFormFields(file),
        ]);

        if (scanGenerationRef.current !== scanGen) {
          void session.destroy();
          return;
        }

        previewSessionRef.current = session;
        setPreviewSession(session);
        setTotalPages(Math.max(session.totalPages, inspection.totalPages));
        setCurrentPage(0);
        setHasXfa(inspection.hasXfa);
        setFields(inspection.fields);

        const initialValues: Record<string, PdfFormFieldValueInput> = {};
        for (const f of inspection.fields) {
          initialValues[f.name] = {
            value: f.value,
            checked: f.checked,
          };
        }
        setFieldValues(initialValues);
        setSelectedFieldId(inspection.fields[0]?.id ?? null);

        // Non-blocking batched scan of page text items via pdfjs-dist Web Worker
        const acroWidgetRects = inspection.fields.flatMap((f) => f.widgets);
        setScanningPrompts(true);
        void scanPdfFormTextPrompts(session, {
          acroWidgetRects,
          shouldCancel: () => scanGenerationRef.current !== scanGen,
          onBatchProgress: (prompts) => {
            if (scanGenerationRef.current === scanGen) {
              setDetectedPrompts(prompts);
            }
          },
        })
          .then((finalPrompts) => {
            if (scanGenerationRef.current === scanGen) {
              setDetectedPrompts(finalPrompts);
            }
          })
          .catch(() => {
            // Keep interactive AcroForm & Add Text tools working if text scan hits malformed font
          })
          .finally(() => {
            if (scanGenerationRef.current === scanGen) {
              setScanningPrompts(false);
            }
          });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not open this PDF form document.'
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

  // Field update helpers
  const updateFieldText = (fieldName: string, nextValue: string) => {
    setFieldValues((prev) => ({
      ...prev,
      [fieldName]: { ...prev[fieldName], value: nextValue },
    }));
  };

  const updateFieldCheckbox = (fieldName: string, checked: boolean) => {
    setFieldValues((prev) => ({
      ...prev,
      [fieldName]: {
        ...prev[fieldName],
        checked,
        value: checked ? 'true' : '',
      },
    }));
  };

  const focusFieldFromCanvas = (field: PdfFormFieldDescriptor) => {
    setSelectedFieldId(field.id);
    setSelectedFlatId(null);
    const el = fieldInputRefs.current.get(field.id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const jumpToFieldPage = (field: PdfFormFieldDescriptor) => {
    setSelectedFieldId(field.id);
    setSelectedFlatId(null);
    if (field.pageIndex !== currentPage) {
      setCurrentPage(field.pageIndex);
    }
  };

  // Custom Text & Checkmark placement helpers
  const addFlatMark = useCallback(
    (kind: 'text' | 'check', normX = 0.5, normY = 0.5) => {
      const id = `mark-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const item: PdfFlatAnnotationItem = {
        id,
        kind,
        pageIndex: currentPage,
        normX: Math.max(0.06, Math.min(0.94, normX)),
        normY: Math.max(0.06, Math.min(0.94, normY)),
        text: kind === 'check' ? '✓' : 'Type text here',
        fontSize: kind === 'check' ? 18 : defaultFontSize,
        color: defaultColor,
        fontFamily: defaultFontFamily,
        isBold: false,
      };
      setFlatItems((prev) => [...prev, item]);
      setSelectedFlatId(id);
      setSelectedFieldId(null);
      setCanvasToolMode('select');
    },
    [currentPage, defaultColor, defaultFontFamily, defaultFontSize]
  );

  const selectedFlatItem = useMemo(
    () => flatItems.find((item) => item.id === selectedFlatId) ?? null,
    [flatItems, selectedFlatId]
  );

  const updateFlatItem = (
    id: string,
    patch: Partial<PdfFlatAnnotationItem>
  ) => {
    setFlatItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const deleteFlatItem = (id: string) => {
    setFlatItems((prev) => prev.filter((item) => item.id !== id));
    if (selectedFlatId === id) {
      setSelectedFlatId(null);
    }
  };

  const updateDetectedPromptValue = useCallback(
    (prompt: DetectedFlatFormPrompt, nextText: string) => {
      setFocusedPromptId(prompt.id);
      setSelectedFieldId(null);
      if (prompt.pageIndex !== currentPage) {
        setCurrentPage(prompt.pageIndex);
      }

      setFlatItems((prev) => {
        const exists = prev.some((item) => item.id === prompt.id);
        if (!nextText) {
          if (!exists) return prev;
          return prev.filter((item) => item.id !== prompt.id);
        }

        if (exists) {
          return prev.map((item) =>
            item.id === prompt.id ? { ...item, text: nextText } : item
          );
        }

        const created: PdfFlatAnnotationItem = {
          id: prompt.id,
          kind: 'text',
          pageIndex: prompt.pageIndex,
          normX: prompt.targetNormX,
          normY: prompt.targetNormY,
          text: nextText,
          fontSize: prompt.fontSize || defaultFontSize,
          color: defaultColor,
          fontFamily: defaultFontFamily,
          isBold: false,
          align: 'left',
        };
        return [...prev, created];
      });

      if (nextText) {
        setSelectedFlatId(prompt.id);
      } else if (selectedFlatId === prompt.id) {
        setSelectedFlatId(null);
      }
    },
    [
      currentPage,
      defaultColor,
      defaultFontFamily,
      defaultFontSize,
      selectedFlatId,
    ]
  );

  const handleCanvasBackgroundClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (canvasToolMode === 'select') {
      setSelectedFlatId(null);
      return;
    }
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    addFlatMark(canvasToolMode === 'place-check' ? 'check' : 'text', nx, ny);
  };

  const handleFlatPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    item: PdfFlatAnnotationItem
  ) => {
    e.stopPropagation();
    const targetTag = (e.target as HTMLElement)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'BUTTON') {
      setSelectedFlatId(item.id);
      return;
    }

    e.preventDefault();
    setSelectedFlatId(item.id);
    setSelectedFieldId(null);
    setDraggingFlatId(item.id);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.normX;
    const origY = item.normY;
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) {
      setDraggingFlatId(null);
      return;
    }

    const onMove = (moveEvt: PointerEvent) => {
      const dx = (moveEvt.clientX - startX) / canvasRect.width;
      const dy = (moveEvt.clientY - startY) / canvasRect.height;
      updateFlatItem(item.id, {
        normX: Math.max(0.03, Math.min(0.97, origX + dx)),
        normY: Math.max(0.03, Math.min(0.97, origY + dy)),
      });
    };

    const onUp = () => {
      setDraggingFlatId(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Page widgets for current page
  const currentPageWidgets = useMemo(() => {
    const items: {
      field: PdfFormFieldDescriptor;
      widgetIndex: number;
      normX: number;
      normY: number;
      normW: number;
      normH: number;
      optionValue?: string;
    }[] = [];

    for (const field of fields) {
      for (let wIdx = 0; wIdx < field.widgets.length; wIdx++) {
        const w = field.widgets[wIdx];
        if (w.pageIndex === currentPage) {
          items.push({
            field,
            widgetIndex: wIdx,
            normX: w.normX,
            normY: w.normY,
            normW: w.normW,
            normH: w.normH,
            optionValue: w.optionValue,
          });
        }
      }
    }
    return items;
  }, [fields, currentPage]);

  const currentPageFlatItems = useMemo(
    () => flatItems.filter((item) => item.pageIndex === currentPage),
    [flatItems, currentPage]
  );

  const flatItemById = useMemo(() => {
    const map = new Map<string, PdfFlatAnnotationItem>();
    for (const item of flatItems) {
      map.set(item.id, item);
    }
    return map;
  }, [flatItems]);

  const filteredFields = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    if (!q) return fields;
    return fields.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        prettyFieldLabel(f.name).toLowerCase().includes(q)
    );
  }, [fields, fieldSearch]);

  const filteredDetectedPrompts = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    if (!q) return detectedPrompts;
    return detectedPrompts.filter((p) => p.label.toLowerCase().includes(q));
  }, [detectedPrompts, fieldSearch]);

  const filledSummaryCount = useMemo(() => {
    let count = 0;
    for (const f of fields) {
      const entry = fieldValues[f.name];
      if (!entry) continue;
      if (f.kind === 'checkbox') {
        if (entry.checked) count++;
      } else if (entry.value && entry.value.trim().length > 0) {
        count++;
      }
    }
    return count;
  }, [fields, fieldValues]);

  const handleExportPdf = async () => {
    if (!loadedPdf || exporting) return;
    setExporting(true);
    setErrorMessage(null);

    try {
      const res = await exportFilledPdfForm(loadedPdf.file, {
        fieldValues,
        flatItems,
        flatten: flattenOnExport,
      });

      const outName = `${loadedPdf.baseName}-filled.pdf`;
      downloadBytes(res.bytes, outName, 'application/pdf');
      setExportNotice({
        filename: outName,
        byteLength: res.bytes.byteLength,
        filledFieldsCount: res.filledFieldsCount,
        flatItemsCount: res.flatItemsCount,
        totalPages: res.totalPages,
        bytes: res.bytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export the filled PDF document.'
      );
    } finally {
      setExporting(false);
    }
  };

  // Hidden shared PDF input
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

  // Reusable Inspector Content (desktop right sidebar & mobile slide-over drawer)
  const inspectorBody = (
    <div className="flex h-full flex-col overflow-y-auto p-4 text-zinc-200 space-y-5">
      {/* Flatten toggle card */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Lock className="h-3.5 w-3.5 text-indigo-400" />
              Flatten form fields
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
              {flattenOnExport
                ? 'Fields will be burned into static non-editable PDF content on export.'
                : 'Keep interactive form fields editable in other PDF viewers after download.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={flattenOnExport}
            onClick={() => setFlattenOnExport((v) => !v)}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              flattenOnExport ? 'bg-indigo-600' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                flattenOnExport ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Quick Add Text / Checkmarks (ideal for flat & fillable PDFs) */}
      <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Add Text / Checkmark
          </span>
          <span className="text-[11px] text-zinc-500">
            Page {currentPage + 1}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => addFlatMark('text', 0.5, 0.35)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-indigo-500/60 hover:bg-zinc-800"
          >
            <Type className="h-3.5 w-3.5 text-indigo-400" />
            + Add Text
          </button>
          <button
            type="button"
            onClick={() => addFlatMark('check', 0.5, 0.45)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-emerald-500/60 hover:bg-zinc-800"
          >
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            + Checkmark
          </button>
        </div>

        <p className="text-[11px] text-zinc-400">
          Tip: Drag any added item directly on the PDF page, or use the top
          canvas mode bar to click anywhere on the page to place text or
          checkmarks.
        </p>

        {selectedFlatItem && (
          <div className="mt-2 space-y-3 rounded-lg border border-indigo-500/35 bg-zinc-900/90 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-300">
                {selectedFlatItem.kind === 'check'
                  ? 'Selected Checkmark'
                  : 'Selected Text Box'}
              </span>
              <button
                type="button"
                onClick={() => deleteFlatItem(selectedFlatItem.id)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-red-400 hover:bg-red-500/10"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
            </div>

            {selectedFlatItem.kind === 'text' && (
              <>
                <textarea
                  rows={2}
                  value={selectedFlatItem.text}
                  onChange={(e) =>
                    updateFlatItem(selectedFlatItem.id, {
                      text: e.target.value,
                    })
                  }
                  placeholder="Enter text to place on page..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={selectedFlatItem.fontFamily}
                    onChange={(e) => {
                      const fam = e.target.value as DetectedFontFamily;
                      updateFlatItem(selectedFlatItem.id, { fontFamily: fam });
                      setDefaultFontFamily(fam);
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="helvetica">Sans (Helvetica)</option>
                    <option value="times">Serif (Times)</option>
                    <option value="courier">Mono (Courier)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      updateFlatItem(selectedFlatItem.id, {
                        isBold: !selectedFlatItem.isBold,
                      })
                    }
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                      selectedFlatItem.isBold
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    Bold Text
                  </button>
                </div>
              </>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                <span>
                  {selectedFlatItem.kind === 'check' ? 'Mark Size' : 'Font Size'}
                </span>
                <span className="font-mono text-zinc-200">
                  {selectedFlatItem.fontSize}pt
                </span>
              </div>
              <input
                type="range"
                min={8}
                max={32}
                step={1}
                value={selectedFlatItem.fontSize}
                onChange={(e) => {
                  const sz = Number(e.target.value);
                  updateFlatItem(selectedFlatItem.id, { fontSize: sz });
                  if (selectedFlatItem.kind === 'text') setDefaultFontSize(sz);
                }}
                className="w-full accent-indigo-500"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">Ink Color</span>
              <div className="flex items-center gap-1.5">
                {MARK_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    onClick={() => {
                      updateFlatItem(selectedFlatItem.id, { color: c.hex });
                      setDefaultColor(c.hex);
                    }}
                    className={`h-5 w-5 rounded-full border transition ${
                      selectedFlatItem.color === c.hex
                        ? 'scale-110 border-white ring-2 ring-indigo-500/60'
                        : 'border-zinc-600'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Detected Interactive AcroForm Fields */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Interactive Form Fields ({fields.length})
          </span>
          {fields.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const cleared: Record<string, PdfFormFieldValueInput> = {};
                for (const f of fields) {
                  cleared[f.name] = { value: '', checked: false };
                }
                setFieldValues(cleared);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
              Clear all
            </button>
          )}
        </div>

        {hasXfa && fields.length > 0 && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
            This form uses XFA metadata alongside standard AcroForm fields.
            Values are exported cleanly as universal standard PDF fields.
          </div>
        )}

        {fields.length > 4 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={fieldSearch}
              onChange={(e) => setFieldSearch(e.target.value)}
              placeholder="Search form fields..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        )}

        {readingFile ? (
          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Scanning PDF for fillable form fields...
          </div>
        ) : fields.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 p-4 text-center">
            <FileText className="mx-auto mb-2 h-6 w-6 text-zinc-500" />
            <p className="text-xs font-medium text-zinc-200">
              No embedded AcroForm fields detected
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
              This looks like a flat PDF form. Use{' '}
              <span className="font-semibold text-indigo-300">+ Add Text</span>{' '}
              or{' '}
              <span className="font-semibold text-emerald-300">+ Checkmark</span>{' '}
              above to fill out fields anywhere on the page.
            </p>
          </div>
        ) : filteredFields.length === 0 ? (
          <p className="py-4 text-center text-xs text-zinc-500">
            No form fields match &ldquo;{fieldSearch}&rdquo;.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredFields.map((field) => {
              const current = fieldValues[field.name] ?? {
                value: field.value,
                checked: field.checked,
              };
              const isSelected = selectedFieldId === field.id;
              const displayLabel = prettyFieldLabel(field.name);

              return (
                <div
                  key={field.id}
                  onClick={() => jumpToFieldPage(field)}
                  className={`rounded-xl border p-3 transition ${
                    isSelected
                      ? 'border-indigo-500/70 bg-indigo-500/10'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      className="truncate text-xs font-medium text-zinc-100"
                      title={field.name}
                    >
                      {displayLabel}
                      {field.required && (
                        <span className="ml-1 text-red-400">*</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        jumpToFieldPage(field);
                      }}
                      className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 hover:bg-zinc-700"
                    >
                      P.{field.pageIndex + 1}
                    </button>
                  </div>

                  {field.kind === 'text' && field.multiline && (
                    <textarea
                      ref={(el) => {
                        if (el) fieldInputRefs.current.set(field.id, el);
                      }}
                      rows={3}
                      disabled={field.readOnly}
                      value={current.value ?? ''}
                      onFocus={() => jumpToFieldPage(field)}
                      onChange={(e) =>
                        updateFieldText(field.name, e.target.value)
                      }
                      placeholder={
                        field.readOnly ? 'Read-only field' : `Enter ${displayLabel}`
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                    />
                  )}

                  {field.kind === 'text' && !field.multiline && (
                    <input
                      ref={(el) => {
                        if (el) fieldInputRefs.current.set(field.id, el);
                      }}
                      type="text"
                      disabled={field.readOnly}
                      value={current.value ?? ''}
                      onFocus={() => jumpToFieldPage(field)}
                      onChange={(e) =>
                        updateFieldText(field.name, e.target.value)
                      }
                      placeholder={
                        field.readOnly ? 'Read-only field' : `Enter ${displayLabel}`
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                    />
                  )}

                  {field.kind === 'checkbox' && (
                    <label
                      ref={(el) => {
                        if (el) fieldInputRefs.current.set(field.id, el);
                      }}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200"
                    >
                      <span>{current.checked ? 'Checked' : 'Unchecked'}</span>
                      <input
                        type="checkbox"
                        disabled={field.readOnly}
                        checked={Boolean(current.checked)}
                        onChange={(e) =>
                          updateFieldCheckbox(field.name, e.target.checked)
                        }
                        className="h-4 w-4 rounded border-zinc-600 accent-indigo-600"
                      />
                    </label>
                  )}

                  {field.kind === 'dropdown' && (
                    <select
                      ref={(el) => {
                        if (el) fieldInputRefs.current.set(field.id, el);
                      }}
                      disabled={field.readOnly}
                      value={current.value ?? ''}
                      onFocus={() => jumpToFieldPage(field)}
                      onChange={(e) =>
                        updateFieldText(field.name, e.target.value)
                      }
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                    >
                      <option value="">— Select option —</option>
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}

                  {field.kind === 'radio' && (
                    <div
                      ref={(el) => {
                        if (el) fieldInputRefs.current.set(field.id, el);
                      }}
                      className="flex flex-wrap gap-1.5"
                    >
                      {field.options.map((opt) => {
                        const active = current.value === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={field.readOnly}
                            onClick={(e) => {
                              e.stopPropagation();
                              jumpToFieldPage(field);
                              updateFieldText(field.name, active ? '' : opt);
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                              active
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Auto-Detected Questions & Fillable Lines (Flat PDF + Text Scan) */}
      <div className="space-y-3 border-t border-zinc-800/80 pt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Detected Questions / Lines ({detectedPrompts.length})
          </span>
          {scanningPrompts && (
            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-300">
              <Loader2 className="h-3 w-3 animate-spin" />
              Scanning...
            </span>
          )}
        </div>

        {fields.length <= 4 && detectedPrompts.length > 4 && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={fieldSearch}
              onChange={(e) => setFieldSearch(e.target.value)}
              placeholder="Filter detected questions..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        )}

        {scanningPrompts && detectedPrompts.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Detecting questions &amp; fillable lines...
          </div>
        ) : detectedPrompts.length === 0 ? (
          <p className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 px-3 py-2.5 text-[11px] leading-relaxed text-zinc-500">
            No extra flat question prompts or underscore lines detected. You can
            always place text or checkmarks anywhere with{' '}
            <span className="text-zinc-300">+ Add Text</span> above.
          </p>
        ) : filteredDetectedPrompts.length === 0 ? (
          <p className="py-2 text-center text-xs text-zinc-500">
            No detected lines match &ldquo;{fieldSearch}&rdquo;.
          </p>
        ) : (
          <div className="space-y-2.5">
            {filteredDetectedPrompts.map((prompt) => {
              const placed = flatItemById.get(prompt.id);
              const val = placed?.text ?? '';
              const isActive =
                focusedPromptId === prompt.id || selectedFlatId === prompt.id;

              return (
                <div
                  key={prompt.id}
                  onClick={() => {
                    setFocusedPromptId(prompt.id);
                    if (placed) setSelectedFlatId(prompt.id);
                    setSelectedFieldId(null);
                    if (prompt.pageIndex !== currentPage) {
                      setCurrentPage(prompt.pageIndex);
                    }
                  }}
                  className={`rounded-xl border p-3 transition ${
                    isActive
                      ? 'border-indigo-500/70 bg-indigo-500/10'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <span
                      className="line-clamp-2 text-xs font-medium text-zinc-100"
                      title={prompt.label}
                    >
                      {prompt.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFocusedPromptId(prompt.id);
                        if (prompt.pageIndex !== currentPage) {
                          setCurrentPage(prompt.pageIndex);
                        }
                      }}
                      className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 hover:bg-zinc-700"
                    >
                      P.{prompt.pageIndex + 1}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={val}
                    onFocus={() => {
                      setFocusedPromptId(prompt.id);
                      if (placed) setSelectedFlatId(prompt.id);
                      setSelectedFieldId(null);
                      if (prompt.pageIndex !== currentPage) {
                        setCurrentPage(prompt.pageIndex);
                      }
                    }}
                    onChange={(e) =>
                      updateDetectedPromptValue(prompt, e.target.value)
                    }
                    placeholder="Type answer to place on PDF..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  // Full-Screen Workspace rendered in Portal when a PDF is loaded
  const editorPortal =
    isEditing && loadedPdf && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-50 flex flex-col bg-[#121215] text-zinc-100">
            {/* Top Toolbar */}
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
                    {!readingFile && (
                      <span className="hidden rounded border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 xl:inline-block">
                        {fields.length > 0
                          ? `${fields.length} fillable ${fields.length === 1 ? 'field' : 'fields'}`
                          : 'Flat PDF · Add Text/Check'}
                      </span>
                    )}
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
                  disabled={exporting || readingFile}
                  onClick={handleExportPdf}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving PDF...</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Filled PDF</span>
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
              {/* Left / Center Canvas Area */}
              <div className="relative flex min-w-0 flex-1 flex-col bg-[#0f0f12]">
                {/* Canvas Floating Mode Strip */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#151519] px-3 py-2 sm:px-4">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCanvasToolMode('select')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        canvasToolMode === 'select'
                          ? 'border-indigo-500 bg-indigo-600/20 text-indigo-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <MousePointerClick className="h-3.5 w-3.5" />
                      Select / Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasToolMode('place-text')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        canvasToolMode === 'place-text'
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Click to Add Text
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanvasToolMode('place-check')}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        canvasToolMode === 'place-check'
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Click to Check ✓
                    </button>
                  </div>

                  {canvasToolMode !== 'select' && (
                    <span className="text-[11px] font-medium text-indigo-300">
                      Click anywhere on the PDF page to place{' '}
                      {canvasToolMode === 'place-check'
                        ? 'a checkmark'
                        : 'a text box'}
                    </span>
                  )}
                </div>

                {/* Scrollable PDF Preview Viewport */}
                <div className="relative flex flex-1 items-start justify-center overflow-auto p-4 sm:p-8">
                  <div
                    onClick={handleCanvasBackgroundClick}
                    className={`relative inline-block shadow-2xl ring-1 ring-white/10 ${
                      canvasToolMode !== 'select'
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

                    {/* Interactive AcroForm Widget Overlays */}
                    {pageMeta &&
                      currentPageWidgets.map((w) => {
                        const valEntry = fieldValues[w.field.name] ?? {
                          value: w.field.value,
                          checked: w.field.checked,
                        };
                        const isSelected = selectedFieldId === w.field.id;

                        return (
                          <div
                            key={`${w.field.id}-w-${w.widgetIndex}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (canvasToolMode !== 'select') {
                                handleCanvasBackgroundClick(e);
                                return;
                              }
                              focusFieldFromCanvas(w.field);
                            }}
                            style={{
                              left: `${w.normX * 100}%`,
                              top: `${w.normY * 100}%`,
                              width: `${w.normW * 100}%`,
                              height: `${w.normH * 100}%`,
                            }}
                            className={`group absolute z-10 transition-colors ${
                              isSelected
                                ? 'ring-2 ring-indigo-500 bg-indigo-500/10'
                                : 'ring-1 ring-indigo-400/40 bg-indigo-500/5 hover:bg-indigo-500/15 hover:ring-indigo-400'
                            }`}
                          >
                            {w.field.kind === 'checkbox' && (
                              <button
                                type="button"
                                title={prettyFieldLabel(w.field.name)}
                                disabled={w.field.readOnly}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  focusFieldFromCanvas(w.field);
                                  updateFieldCheckbox(
                                    w.field.name,
                                    !valEntry.checked
                                  );
                                }}
                                className="flex h-full w-full items-center justify-center text-zinc-900"
                              >
                                {valEntry.checked && (
                                  <Check
                                    className="h-[80%] w-[80%] text-indigo-700"
                                    strokeWidth={3}
                                  />
                                )}
                              </button>
                            )}

                            {w.field.kind === 'radio' && (
                              <button
                                type="button"
                                title={`${prettyFieldLabel(w.field.name)}: ${w.optionValue || ''}`}
                                disabled={w.field.readOnly}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  focusFieldFromCanvas(w.field);
                                  const opt = w.optionValue ?? '';
                                  if (opt) {
                                    updateFieldText(
                                      w.field.name,
                                      valEntry.value === opt ? '' : opt
                                    );
                                  }
                                }}
                                className="flex h-full w-full items-center justify-center"
                              >
                                {w.optionValue &&
                                  valEntry.value === w.optionValue && (
                                    <span className="h-[55%] w-[55%] rounded-full bg-indigo-700" />
                                  )}
                              </button>
                            )}

                            {w.field.kind === 'text' && w.field.multiline && (
                              <textarea
                                value={valEntry.value ?? ''}
                                disabled={w.field.readOnly}
                                onFocus={() => focusFieldFromCanvas(w.field)}
                                onChange={(e) =>
                                  updateFieldText(w.field.name, e.target.value)
                                }
                                style={{
                                  fontSize: `${Math.max(9, Math.round(11 * zoom))}px`,
                                }}
                                className="h-full w-full resize-none bg-transparent px-1 py-0.5 leading-tight text-zinc-900 focus:bg-white/90 focus:outline-none"
                              />
                            )}

                            {w.field.kind === 'text' && !w.field.multiline && (
                              <input
                                type="text"
                                value={valEntry.value ?? ''}
                                disabled={w.field.readOnly}
                                onFocus={() => focusFieldFromCanvas(w.field)}
                                onChange={(e) =>
                                  updateFieldText(w.field.name, e.target.value)
                                }
                                style={{
                                  fontSize: `${Math.max(9, Math.round(11 * zoom))}px`,
                                }}
                                className="h-full w-full bg-transparent px-1 text-zinc-900 focus:bg-white/90 focus:outline-none"
                              />
                            )}

                            {w.field.kind === 'dropdown' && (
                              <select
                                value={valEntry.value ?? ''}
                                disabled={w.field.readOnly}
                                onFocus={() => focusFieldFromCanvas(w.field)}
                                onChange={(e) =>
                                  updateFieldText(w.field.name, e.target.value)
                                }
                                style={{
                                  fontSize: `${Math.max(9, Math.round(10.5 * zoom))}px`,
                                }}
                                className="h-full w-full bg-white/80 px-1 text-zinc-900 focus:outline-none"
                              >
                                <option value=""> </option>
                                {w.field.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        );
                      })}

                    {/* Active Target Guide Pin when focusing an unfilled detected prompt */}
                    {pageMeta &&
                      focusedPromptId &&
                      !flatItemById.has(focusedPromptId) &&
                      (() => {
                        const fp = detectedPrompts.find(
                          (p) =>
                            p.id === focusedPromptId &&
                            p.pageIndex === currentPage
                        );
                        if (!fp) return null;
                        return (
                          <div
                            style={{
                              left: `${fp.targetNormX * 100}%`,
                              top: `${fp.targetNormY * 100}%`,
                              width: `${fp.suggestedWidthNorm * 100}%`,
                              transform: 'translate(0%, -50%)',
                            }}
                            className="pointer-events-none absolute z-15 rounded border border-dashed border-indigo-500/80 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700"
                          >
                            {fp.label}
                          </div>
                        );
                      })()}

                    {/* Placed Free-Text & Checkmark Overlays */}
                    {pageMeta &&
                      currentPageFlatItems.map((item) => {
                        const isSelected = selectedFlatId === item.id;
                        const pxFontSize =
                          item.fontSize *
                          (pageMeta.viewportWidth /
                            Math.max(1, pageMeta.pdfWidth));
                        const isLeftAnchored = item.align === 'left';

                        return (
                          <div
                            key={item.id}
                            onPointerDown={(e) => handleFlatPointerDown(e, item)}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              left: `${item.normX * 100}%`,
                              top: `${item.normY * 100}%`,
                              transform: isLeftAnchored
                                ? 'translate(0%, -50%)'
                                : 'translate(-50%, -50%)',
                              color: item.color,
                              fontFamily: cssFontFamily(item.fontFamily),
                              fontWeight: item.isBold ? 700 : 400,
                              fontSize: `${pxFontSize}px`,
                            }}
                            className={`absolute z-20 select-none ${
                              draggingFlatId === item.id
                                ? 'cursor-grabbing'
                                : 'cursor-grab'
                            } ${
                              isSelected
                                ? 'rounded border border-indigo-500 bg-white/75 px-1.5 py-0.5 shadow-sm ring-2 ring-indigo-500/30'
                                : 'rounded border border-transparent hover:border-indigo-400/70 hover:bg-white/45 px-1.5 py-0.5'
                            }`}
                          >
                            {item.kind === 'check' ? (
                              <span
                                className="inline-flex items-center justify-center font-bold leading-none"
                                style={{
                                  width: `${pxFontSize * 1.1}px`,
                                  height: `${pxFontSize * 1.1}px`,
                                }}
                              >
                                <Check
                                  style={{
                                    width: `${pxFontSize}px`,
                                    height: `${pxFontSize}px`,
                                  }}
                                  strokeWidth={2.7}
                                />
                              </span>
                            ) : isSelected ? (
                              <input
                                type="text"
                                value={item.text}
                                onChange={(e) =>
                                  updateFlatItem(item.id, {
                                    text: e.target.value,
                                  })
                                }
                                style={{
                                  width: `${Math.max(8, item.text.length + 2)}ch`,
                                  color: item.color,
                                  fontFamily: cssFontFamily(item.fontFamily),
                                  fontWeight: item.isBold ? 700 : 400,
                                  fontSize: `${pxFontSize}px`,
                                }}
                                className={`min-w-[80px] bg-transparent focus:outline-none ${
                                  isLeftAnchored ? 'text-left' : 'text-center'
                                }`}
                              />
                            ) : (
                              <span
                                className={`whitespace-pre leading-snug ${
                                  isLeftAnchored ? 'text-left' : 'text-center'
                                }`}
                              >
                                {item.text || 'Text'}
                              </span>
                            )}

                            {isSelected && (
                              <button
                                type="button"
                                title="Remove mark"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteFlatItem(item.id);
                                }}
                                className="absolute -right-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 text-zinc-200 shadow ring-1 ring-zinc-700 hover:bg-red-600 hover:text-white"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* Bottom Navigation & Zoom Bar */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-800 bg-[#18181B] px-3 py-2 sm:px-5">
                  <div className="hidden items-center gap-2 text-xs text-zinc-400 sm:flex">
                    <Layers className="h-3.5 w-3.5 text-zinc-500" />
                    <span>
                      {filledSummaryCount}/{fields.length} fields ·{' '}
                      {flatItems.length} added marks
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
                      Form Fields & Tools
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

      {/* Initial PDF Picker (immediately replaced by full-screen workspace upon file selection) */}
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
          Select PDF Form to Fill
        </h3>
        <p className="mt-2 max-w-md text-sm text-zinc-400">
          Drop any interactive AcroForm or flat PDF here to launch the
          full-screen form filler. Fill text boxes, checkboxes, dropdowns, and
          checkmarks in your browser.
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
