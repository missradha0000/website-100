import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Move,
  PenTool,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type WatermarkCanvasMeta,
  downloadBytes,
  formatFileSize,
  renderWatermarkPreviewPage,
  signPdfDocument,
} from '../lib/pdfEngine';
import { releaseCanvas, revokeObjectUrlSafe } from '../lib/perfUtils';

interface LoadedPdfDoc {
  id: string;
  file: File;
  baseName: string;
}

interface SignatureAsset {
  bytes: Uint8Array;
  mime: 'image/png' | 'image/jpeg';
  previewUrl: string;
  width: number;
  height: number;
}

interface ExportNotice {
  filename: string;
  byteLength: number;
  signedPages: number;
  totalPages: number;
  bytes: Uint8Array;
}

type SignatureTab = 'draw' | 'type' | 'upload';
type SignatureFontId = 'script' | 'elegance' | 'serif' | 'sans';

interface StrokePoint {
  x: number;
  y: number;
}

interface DrawnStroke {
  points: StrokePoint[];
  color: string;
  width: number;
}

const INK_COLORS: { hex: string; label: string }[] = [
  { hex: '#111827', label: 'Ink Black' },
  { hex: '#1e3a8a', label: 'Navy Blue' },
  { hex: '#4f46e5', label: 'Royal Indigo' },
  { hex: '#dc2626', label: 'Crimson' },
];

const STROKE_WIDTHS: { value: number; label: string }[] = [
  { value: 2.2, label: 'Fine' },
  { value: 3.6, label: 'Medium' },
  { value: 5.4, label: 'Bold' },
];

const TYPED_FONT_STYLES: {
  id: SignatureFontId;
  label: string;
  cssFamily: string;
  italic: boolean;
  weight: number;
}[] = [
  {
    id: 'script',
    label: 'Signature Script',
    cssFamily: '"Brush Script MT", "Segoe Script", "Apple Chancery", cursive',
    italic: false,
    weight: 500,
  },
  {
    id: 'elegance',
    label: 'Fine Cursive',
    cssFamily: '"Snell Roundhand", "Lucida Handwriting", "Bradley Hand", cursive',
    italic: true,
    weight: 500,
  },
  {
    id: 'serif',
    label: 'Editorial Italic',
    cssFamily: 'Georgia, "Times New Roman", Times, serif',
    italic: true,
    weight: 600,
  },
  {
    id: 'sans',
    label: 'Clean Print',
    cssFamily: '"Plus Jakarta Sans", "DM Sans", Helvetica, Arial, sans-serif',
    italic: false,
    weight: 600,
  },
];

function getBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, '').trim();
  const safe = stripped.replace(/[\\/:*?"<>|]+/g, '-');
  return safe || 'document';
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not encode signature canvas.'));
        return;
      }
      blob
        .arrayBuffer()
        .then((buf) => resolve(new Uint8Array(buf)))
        .catch(reject);
    }, 'image/png');
  });
}

async function trimCanvasToSignatureAsset(
  sourceCanvas: HTMLCanvasElement,
  paddingPx = 14
): Promise<SignatureAsset | null> {
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  if (sw <= 0 || sh <= 0) return null;

  const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;

  const { data } = sctx.getImageData(0, 0, sw, sh);
  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < sh; y++) {
    const rowOffset = y * sw * 4;
    for (let x = 0; x < sw; x++) {
      const alpha = data[rowOffset + x * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  const cropX = Math.max(0, minX - paddingPx);
  const cropY = Math.max(0, minY - paddingPx);
  const cropW = Math.min(sw - cropX, maxX - minX + 1 + paddingPx * 2);
  const cropH = Math.min(sh - cropY, maxY - minY + 1 + paddingPx * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(1, cropW);
  outCanvas.height = Math.max(1, cropH);

  try {
    const octx = outCanvas.getContext('2d');
    if (!octx) return null;
    octx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    const bytes = await canvasToPngBytes(outCanvas);
    const previewUrl = URL.createObjectURL(
      new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'image/png' })
    );
    return {
      bytes,
      mime: 'image/png',
      previewUrl,
      width: cropW,
      height: cropH,
    };
  } finally {
    releaseCanvas(outCanvas);
  }
}

async function renderTypedSignatureToAsset(
  text: string,
  fontId: SignatureFontId,
  color: string
): Promise<SignatureAsset | null> {
  const clean = text.trim();
  if (!clean) return null;

  const fontDef =
    TYPED_FONT_STYLES.find((f) => f.id === fontId) ?? TYPED_FONT_STYLES[0];
  const offscreen = document.createElement('canvas');
  offscreen.width = 1100;
  offscreen.height = 320;

  try {
    const ctx = offscreen.getContext('2d');
    if (!ctx) return null;

    let fontSize = 112;
    const buildFontStr = (size: number) =>
      `${fontDef.italic ? 'italic ' : ''}${fontDef.weight} ${size}px ${fontDef.cssFamily}`;

    ctx.font = buildFontStr(fontSize);
    const maxTextWidth = offscreen.width - 80;
    const measured = ctx.measureText(clean).width;
    if (measured > maxTextWidth && measured > 0) {
      fontSize = Math.max(28, Math.floor((fontSize * maxTextWidth) / measured));
      ctx.font = buildFontStr(fontSize);
    }

    ctx.clearRect(0, 0, offscreen.width, offscreen.height);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean, offscreen.width / 2, offscreen.height / 2);

    return await trimCanvasToSignatureAsset(offscreen, 18);
  } finally {
    releaseCanvas(offscreen);
  }
}

async function loadUploadedSignatureAsset(
  file: File,
  stripWhiteBg: boolean
): Promise<SignatureAsset> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg =
    file.type === 'image/jpeg' || /\.(jpe?g)$/i.test(file.name);

  const objectUrl = URL.createObjectURL(file);
  const offscreen = document.createElement('canvas');

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode "${file.name}".`));
      el.src = objectUrl;
    });

    const natW = Math.max(1, img.naturalWidth);
    const natH = Math.max(1, img.naturalHeight);

    if (!stripWhiteBg) {
      const previewUrl = URL.createObjectURL(file);
      return {
        bytes: rawBytes,
        mime: isJpeg ? 'image/jpeg' : 'image/png',
        previewUrl,
        width: natW,
        height: natH,
      };
    }

    // Scale oversized camera photos down cleanly for crisp PDF embedding without memory bloat
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    offscreen.width = targetW;
    offscreen.height = targetH;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      const previewUrl = URL.createObjectURL(file);
      return {
        bytes: rawBytes,
        mime: isJpeg ? 'image/jpeg' : 'image/png',
        previewUrl,
        width: natW,
        height: natH,
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    const px = imageData.data;

    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const a = px[i + 3];
      if (a === 0) continue;
      const lum = (r + g + b) / 3;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum > 234 && chroma < 24) {
        px[i + 3] = 0;
      } else if (lum > 205 && chroma < 26) {
        const factor = (234 - lum) / 29;
        px[i + 3] = Math.round(a * Math.max(0, Math.min(1, factor)));
      }
    }
    ctx.putImageData(imageData, 0, 0);

    const trimmed = await trimCanvasToSignatureAsset(offscreen, 10);
    if (trimmed) {
      return trimmed;
    }

    const fallbackBytes = await canvasToPngBytes(offscreen);
    const fallbackUrl = URL.createObjectURL(
      new Blob([fallbackBytes.slice().buffer as ArrayBuffer], { type: 'image/png' })
    );
    return {
      bytes: fallbackBytes,
      mime: 'image/png',
      previewUrl: fallbackUrl,
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
    releaseCanvas(offscreen);
  }
}

export function SignPdfWorkspace() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sigUploadInputRef = useRef<HTMLInputElement>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);

  // Full-screen editor transition state (mounts immediately upon PDF selection)
  const [loadedPdf, setLoadedPdf] = useState<LoadedPdfDoc | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active PDF page preview state (lazy / on-demand active page only)
  const [currentPage, setCurrentPage] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [loadingPage, setLoadingPage] = useState(false);
  const [pageMeta, setPageMeta] = useState<WatermarkCanvasMeta | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Signature creation mode & settings
  const [activeTab, setActiveTab] = useState<SignatureTab>('draw');
  const [inkColor, setInkColor] = useState('#111827');
  const [strokeWidth, setStrokeWidth] = useState(3.6);

  // Draw pad state
  const strokesRef = useRef<DrawnStroke[]>([]);
  const activeStrokeRef = useRef<DrawnStroke | null>(null);
  const [hasDrawnStrokes, setHasDrawnStrokes] = useState(false);

  // Typed signature state
  const [typedText, setTypedText] = useState('');
  const [typedFont, setTypedFont] = useState<SignatureFontId>('script');

  // Uploaded image signature state
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);

  // Compiled transparent assets per tab (blob URLs tracked in refs for deterministic revocation)
  const [drawAsset, setDrawAsset] = useState<SignatureAsset | null>(null);
  const [typedAsset, setTypedAsset] = useState<SignatureAsset | null>(null);
  const [uploadAsset, setUploadAsset] = useState<SignatureAsset | null>(null);
  const assetUrlsRef = useRef<{ draw: string | null; type: string | null; upload: string | null }>({
    draw: null,
    type: null,
    upload: null,
  });

  // Placement & style state (normalized center on visual page)
  const [sigNormX, setSigNormX] = useState(0.5);
  const [sigNormY, setSigNormY] = useState(0.76);
  const [sigNormWidth, setSigNormWidth] = useState(0.24);
  const [opacityPercent, setOpacityPercent] = useState(100);
  const [applyScope, setApplyScope] = useState<'current' | 'all'>('current');
  const [isDraggingSig, setIsDraggingSig] = useState(false);

  // Export state
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<ExportNotice | null>(null);

  const activeSignature = useMemo(() => {
    if (activeTab === 'draw') return drawAsset;
    if (activeTab === 'type') return typedAsset;
    return uploadAsset;
  }, [activeTab, drawAsset, typedAsset, uploadAsset]);

  const setManagedAsset = useCallback(
    (kind: SignatureTab, next: SignatureAsset | null) => {
      const prevUrl = assetUrlsRef.current[kind === 'type' ? 'type' : kind];
      if (prevUrl && prevUrl !== next?.previewUrl) {
        revokeObjectUrlSafe(prevUrl);
      }
      assetUrlsRef.current[kind === 'type' ? 'type' : kind] =
        next?.previewUrl ?? null;
      if (kind === 'draw') setDrawAsset(next);
      else if (kind === 'type') setTypedAsset(next);
      else setUploadAsset(next);
    },
    []
  );

  const clearAllSignatureAssets = useCallback(() => {
    revokeObjectUrlSafe(assetUrlsRef.current.draw);
    revokeObjectUrlSafe(assetUrlsRef.current.type);
    revokeObjectUrlSafe(assetUrlsRef.current.upload);
    assetUrlsRef.current = { draw: null, type: null, upload: null };
    setDrawAsset(null);
    setTypedAsset(null);
    setUploadAsset(null);
  }, []);

  const redrawPadCanvas = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || 290));
    const cssH = Math.max(120, Math.round(rect.height || 140));
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const allStrokes = activeStrokeRef.current
      ? [...strokesRef.current, activeStrokeRef.current]
      : strokesRef.current;

    for (const stroke of allStrokes) {
      if (stroke.points.length === 0) continue;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.points.length === 1) {
        const pt = stroke.points[0];
        ctx.beginPath();
        ctx.arc(pt.x * cssW, pt.y * cssH, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      const first = stroke.points[0];
      ctx.moveTo(first.x * cssW, first.y * cssH);
      for (let i = 1; i < stroke.points.length - 1; i++) {
        const p1 = stroke.points[i];
        const p2 = stroke.points[i + 1];
        const midX = ((p1.x + p2.x) / 2) * cssW;
        const midY = ((p1.y + p2.y) / 2) * cssH;
        ctx.quadraticCurveTo(p1.x * cssW, p1.y * cssH, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x * cssW, last.y * cssH);
      ctx.stroke();
    }
  }, []);

  const syncDrawAssetFromPad = useCallback(async () => {
    const canvas = drawCanvasRef.current;
    if (!canvas || strokesRef.current.length === 0) {
      setManagedAsset('draw', null);
      return;
    }
    const asset = await trimCanvasToSignatureAsset(canvas, 14);
    setManagedAsset('draw', asset);
  }, [setManagedAsset]);

  // Repaint draw canvas whenever Draw tab becomes visible
  useEffect(() => {
    if (!isEditing || activeTab !== 'draw') return;
    const raf = requestAnimationFrame(() => {
      redrawPadCanvas();
    });
    return () => cancelAnimationFrame(raf);
  }, [isEditing, activeTab, mobileInspectorOpen, redrawPadCanvas]);

  // Re-render typed signature image cleanly when text/font/color change
  useEffect(() => {
    if (!isEditing) return;
    let cancelled = false;
    const clean = typedText.trim();
    if (!clean) {
      setManagedAsset('type', null);
      return;
    }

    renderTypedSignatureToAsset(clean, typedFont, inkColor)
      .then((asset) => {
        if (cancelled) {
          if (asset) revokeObjectUrlSafe(asset.previewUrl);
          return;
        }
        setManagedAsset('type', asset);
      })
      .catch(() => {
        if (!cancelled) setManagedAsset('type', null);
      });

    return () => {
      cancelled = true;
    };
  }, [isEditing, typedText, typedFont, inkColor, setManagedAsset]);

  // Re-process uploaded signature if white-background removal toggle changes
  useEffect(() => {
    if (!uploadedFile) {
      setManagedAsset('upload', null);
      return;
    }
    let cancelled = false;
    loadUploadedSignatureAsset(uploadedFile, removeWhiteBg)
      .then((asset) => {
        if (cancelled) {
          revokeObjectUrlSafe(asset.previewUrl);
          return;
        }
        setManagedAsset('upload', asset);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not read the uploaded signature image.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [uploadedFile, removeWhiteBg, setManagedAsset]);

  // Lock body scroll & ensure canvas/image buffers release on close or unmount
  useEffect(() => {
    if (!isEditing || !loadedPdf) return;
    const prevOverflow = document.body.style.overflow;
    const pdfCanvas = pdfCanvasRef.current;
    const drawCanvas = drawCanvasRef.current;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      releaseCanvas(pdfCanvas);
      releaseCanvas(drawCanvas);
    };
  }, [isEditing, loadedPdf]);

  useEffect(() => {
    return () => {
      revokeObjectUrlSafe(assetUrlsRef.current.draw);
      revokeObjectUrlSafe(assetUrlsRef.current.type);
      revokeObjectUrlSafe(assetUrlsRef.current.upload);
      assetUrlsRef.current = { draw: null, type: null, upload: null };
    };
  }, []);

  const clearWorkspaceData = useCallback(() => {
    releaseCanvas(pdfCanvasRef.current);
    setPageMeta(null);
    setCurrentPage(0);
    setMobileInspectorOpen(false);
    setExportNotice(null);
  }, []);

  // Immediately replace upload picker with full-screen editor upon valid PDF selection
  const handleIncomingPdf = useCallback(
    async (incoming: File[]) => {
      const first = incoming[0];
      if (!first) return;

      const looksLikePdf =
        first.type === 'application/pdf' || /\.pdf$/i.test(first.name);
      if (!looksLikePdf || first.size <= 0) {
        setErrorMessage(
          `"${first.name}" is not a PDF file. Please select a valid .pdf document.`
        );
        return;
      }

      setReadingFile(true);
      setErrorMessage(null);

      try {
        const headerText = await first.slice(0, 1024).text();
        if (!headerText.includes('%PDF-')) {
          setErrorMessage(
            `"${first.name}" does not appear to be a valid PDF document.`
          );
          return;
        }

        clearWorkspaceData();
        setTotalPages(1);
        setLoadedPdf({
          id: `${first.name}-${first.size}-${Date.now()}`,
          file: first,
          baseName: getBaseName(first.name),
        });
        setIsEditing(true);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `"${first.name}" could not be opened. Please try another PDF file.`
        );
      } finally {
        setReadingFile(false);
      }
    },
    [clearWorkspaceData]
  );

  const handleExitEditor = useCallback(() => {
    clearWorkspaceData();
    clearAllSignatureAssets();
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setHasDrawnStrokes(false);
    setUploadedFile(null);
    setIsEditing(false);
    setLoadedPdf(null);
    setTotalPages(1);
    setErrorMessage(null);
  }, [clearWorkspaceData, clearAllSignatureAssets]);

  // Lazy / On-Demand rendering: renders ONLY the active page when opened, paged, or zoomed
  useEffect(() => {
    if (!isEditing || !loadedPdf || !pdfCanvasRef.current) return;
    let cancelled = false;
    setLoadingPage(true);
    setErrorMessage(null);

    renderWatermarkPreviewPage(
      loadedPdf.file,
      currentPage,
      pdfCanvasRef.current,
      zoom,
      { shouldCancel: () => cancelled }
    )
      .then((meta) => {
        if (cancelled) return;
        setTotalPages(meta.totalPages);
        setPageMeta(meta);
        setLoadingPage(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof Error && err.message === 'PAGE_RENDER_CANCELLED') {
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? `Failed to render page ${currentPage + 1}: ${err.message}`
            : `Failed to render page ${currentPage + 1}.`
        );
        setLoadingPage(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEditing, loadedPdf, currentPage, zoom]);

  // Drawing pad pointer handlers
  const getPadPoint = (e: ReactPointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = drawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePadPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getPadPoint(e);
    activeStrokeRef.current = {
      points: [pt],
      color: inkColor,
      width: strokeWidth,
    };
    setHasDrawnStrokes(true);
    redrawPadCanvas();
  };

  const handlePadPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const pt = getPadPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    if (dist > 0.0025) {
      pts.push(pt);
      redrawPadCanvas();
    }
  };

  const finishActiveStroke = () => {
    if (!activeStrokeRef.current) return;
    strokesRef.current.push(activeStrokeRef.current);
    activeStrokeRef.current = null;
    redrawPadCanvas();
    void syncDrawAssetFromPad();
  };

  const handleClearDrawPad = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setHasDrawnStrokes(false);
    releaseCanvas(drawCanvasRef.current);
    redrawPadCanvas();
    setManagedAsset('draw', null);
  };

  const handleUploadSignatureSelect = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const valid =
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      /\.(png|jpe?g)$/i.test(file.name);
    if (!valid || file.size <= 0) {
      setErrorMessage(
        `"${file.name}" is not supported. Upload a valid PNG or JPG signature image.`
      );
      return;
    }
    setErrorMessage(null);
    setUploadedFile(file);
    setActiveTab('upload');
  };

  // Drag signature directly on PDF page canvas
  const handleSignaturePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!stageBoxRef.current || !pageMeta) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startNormX = sigNormX;
    const startNormY = sigNormY;
    const boxW = Math.max(1, pageMeta.viewportWidth);
    const boxH = Math.max(1, pageMeta.viewportHeight);
    setIsDraggingSig(true);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / boxW;
      const dy = (ev.clientY - startClientY) / boxH;
      setSigNormX(Math.max(0.05, Math.min(0.95, +(startNormX + dx).toFixed(4))));
      setSigNormY(Math.max(0.05, Math.min(0.95, +(startNormY + dy).toFixed(4))));
    };

    const onUp = () => {
      setIsDraggingSig(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag corner resize handle on signature overlay
  const handleSignatureResizeDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!pageMeta) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startWidth = sigNormWidth;
    const boxW = Math.max(1, pageMeta.viewportWidth);

    const onMove = (ev: PointerEvent) => {
      const deltaFrac = ((ev.clientX - startClientX) * 2) / boxW;
      setSigNormWidth(
        Math.max(0.08, Math.min(0.65, +(startWidth + deltaFrac).toFixed(3)))
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const goToPage = (targetPage: number) => {
    if (!loadedPdf) return;
    const clamped = Math.max(0, Math.min(totalPages - 1, targetPage));
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
  };

  const handleExportSignedPdf = async () => {
    if (!loadedPdf || !activeSignature || exporting) return;
    setExporting(true);
    setErrorMessage(null);
    setExportNotice(null);

    try {
      const result = await signPdfDocument(loadedPdf.file, {
        signatureBytes: activeSignature.bytes,
        signatureMime: activeSignature.mime,
        normX: sigNormX,
        normY: sigNormY,
        normWidth: sigNormWidth,
        opacity: opacityPercent / 100,
        targetPageIndices: applyScope === 'current' ? [currentPage] : undefined,
      });

      const outFilename = `${loadedPdf.baseName}-signed.pdf`;
      downloadBytes(result.bytes, outFilename, 'application/pdf');
      setExportNotice({
        filename: outFilename,
        byteLength: result.bytes.byteLength,
        signedPages: result.signedPages,
        totalPages: result.totalPages,
        bytes: result.bytes,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Failed to export signed PDF. Please try again.'
      );
    } finally {
      setExporting(false);
    }
  };

  const validationIssue = useMemo(() => {
    if (!activeSignature) {
      if (activeTab === 'draw') return 'Draw your signature in the right panel to place it on the page.';
      if (activeTab === 'type') return 'Type your name in the right panel to generate a signature.';
      return 'Upload a PNG or JPG signature image in the right panel.';
    }
    return null;
  }, [activeSignature, activeTab]);

  // Shared Right-Hand Signature Panel (desktop fixed sidebar + mobile drawer)
  const renderSignatureInspector = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[#2D2D34] px-4 py-3">
        <div className="flex items-center gap-2">
          <PenTool className="h-4 w-4 text-[#A5B4FC]" aria-hidden="true" />
          <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-white">
            Signature Studio
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close signature panel"
          onClick={() => setMobileInspectorOpen(false)}
          className="cursor-pointer rounded p-1 text-[#A3A3A3] hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
        {/* Creation Mode Tabs: Draw | Type | Upload */}
        <div>
          <span className="mb-2 block text-[11px] font-medium text-[#A3A3A3]">
            Create Signature
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#3D3D3D] bg-[#222226] p-1">
            {(
              [
                { id: 'draw', label: 'Draw', icon: PenTool },
                { id: 'type', label: 'Type', icon: Type },
                { id: 'upload', label: 'Upload', icon: ImageIcon },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeTab === id
                    ? 'bg-[#6366F1] text-white'
                    : 'text-[#B3B3B3] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tab 1: Smooth Draw Pad */}
        {activeTab === 'draw' && (
          <div className="space-y-3 border-t border-[#2D2D34] pt-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#A3A3A3]">
                Draw with mouse, trackpad, or touch
              </span>
              <button
                type="button"
                onClick={handleClearDrawPad}
                disabled={!hasDrawnStrokes}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] text-[#D4D4D4] transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Eraser className="h-3 w-3" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-[#3D3D3D] bg-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 bottom-8 border-b border-dashed border-slate-300"
              />
              {!hasDrawnStrokes && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-400"
                >
                  Sign here
                </span>
              )}
              <canvas
                ref={drawCanvasRef}
                onPointerDown={handlePadPointerDown}
                onPointerMove={handlePadPointerMove}
                onPointerUp={finishActiveStroke}
                onPointerCancel={finishActiveStroke}
                className="block h-36 w-full cursor-crosshair touch-none"
              />
            </div>

            {/* Pen Stroke Thickness */}
            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                Stroke Width
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {STROKE_WIDTHS.map((sw) => (
                  <button
                    key={sw.label}
                    type="button"
                    onClick={() => setStrokeWidth(sw.value)}
                    className={`h-8 cursor-pointer rounded-md border text-[11px] font-medium transition-colors ${
                      strokeWidth === sw.value
                        ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                        : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
                    }`}
                  >
                    {sw.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Typed Signature */}
        {activeTab === 'type' && (
          <div className="space-y-3.5 border-t border-[#2D2D34] pt-4">
            <div>
              <label
                htmlFor="sig-type-input"
                className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]"
              >
                Your Full Name or Initials
              </label>
              <input
                id="sig-type-input"
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder="e.g. Jordan Rivera"
                className="h-9 w-full rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs text-white placeholder-[#666666] focus:border-[#6366F1] focus:outline-none"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
                Signature Font Style
              </span>
              <div className="grid grid-cols-1 gap-1.5">
                {TYPED_FONT_STYLES.map((style) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setTypedFont(style.id)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                      typedFont === style.id
                        ? 'border-[#6366F1] bg-[#6366F1]/15 text-white'
                        : 'border-[#3D3D3D] bg-[#222226] text-[#D4D4D4] hover:border-[#525252]'
                    }`}
                  >
                    <span
                      data-no-translate="true"
                      className="truncate pr-2 text-lg leading-none"
                      style={{
                        fontFamily: style.cssFamily,
                        fontStyle: style.italic ? 'italic' : 'normal',
                        fontWeight: style.weight,
                      }}
                    >
                      {typedText.trim() || 'Signature'}
                    </span>
                    <span className="shrink-0 text-[10px] text-[#8E8E98]">
                      {style.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Upload PNG/JPG Signature */}
        {activeTab === 'upload' && (
          <div className="space-y-3 border-t border-[#2D2D34] pt-4">
            <input
              ref={sigUploadInputRef}
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (list.length > 0) handleUploadSignatureSelect(list);
              }}
              className="hidden"
            />

            {uploadAsset && uploadedFile ? (
              <div className="rounded-lg border border-[#3D3D3D] bg-[#222226] p-3">
                <div className="flex items-center justify-center rounded-md border border-[#35353C] bg-white p-3">
                  <img
                    src={uploadAsset.previewUrl}
                    alt="Uploaded signature preview"
                    className="max-h-20 max-w-full object-contain"
                  />
                </div>
                <p
                  data-no-translate="true"
                  className="mt-2 truncate text-[11px] font-medium text-[#E5E5E5]"
                >
                  {uploadedFile.name}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => sigUploadInputRef.current?.click()}
                    className="flex-1 cursor-pointer rounded-md border border-[#3D3D3D] bg-[#18181B] px-2.5 py-1.5 text-[11px] font-medium text-[#E5E5E5] hover:border-[#6366F1]"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadedFile(null)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#3D3D3D] bg-[#18181B] px-2.5 py-1.5 text-[11px] text-red-300 hover:border-red-500/50"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => sigUploadInputRef.current?.click()}
                className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#40404A] bg-[#222226] px-4 py-7 text-center transition-colors hover:border-[#6366F1]"
              >
                <Upload className="mb-2 h-5 w-5 text-[#A5B4FC]" aria-hidden="true" />
                <span className="text-xs font-semibold text-white">
                  Upload PNG or JPG signature
                </span>
                <span className="mt-1 text-[11px] text-[#8E8E98]">
                  Transparent PNG or clean photo on white paper
                </span>
              </button>
            )}

            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 py-2">
              <span className="text-[11px] text-[#D4D4D4]">
                Remove white paper background
              </span>
              <input
                type="checkbox"
                checked={removeWhiteBg}
                onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                className="h-4 w-4 accent-[#6366F1]"
              />
            </label>
          </div>
        )}

        {/* Shared Ink Color (for Draw & Type) */}
        {(activeTab === 'draw' || activeTab === 'type') && (
          <div>
            <span className="mb-1.5 block text-[11px] font-medium text-[#A3A3A3]">
              Ink Color
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {INK_COLORS.map((c) => {
                const selected = inkColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    aria-label={c.label}
                    onClick={() => setInkColor(c.hex)}
                    className={`flex h-9 cursor-pointer items-center justify-center rounded-lg border transition-all ${
                      selected
                        ? 'border-white ring-1 ring-[#6366F1]'
                        : 'border-[#3D3D3D] bg-[#222226] hover:border-[#525252]'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-white/25"
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Placement, Size & Opacity */}
        <div className="space-y-4 border-t border-[#2D2D34] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#A3A3A3]">
              Placement on Page
            </span>
            <div className="flex items-center gap-1">
              {[
                { label: 'Left', x: 0.24, y: 0.8 },
                { label: 'Center', x: 0.5, y: 0.76 },
                { label: 'Right', x: 0.76, y: 0.8 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSigNormX(preset.x);
                    setSigNormY(preset.y);
                  }}
                  className="cursor-pointer rounded border border-[#3D3D3D] bg-[#222226] px-2 py-0.5 text-[10px] text-[#D4D4D4] hover:border-[#6366F1] hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="sig-width-slider"
                className="text-[11px] font-medium text-[#A3A3A3]"
              >
                Signature Width
              </label>
              <span className="font-mono text-[11px] tabular-nums text-white">
                {Math.round(sigNormWidth * 100)}%
              </span>
            </div>
            <input
              id="sig-width-slider"
              type="range"
              min={10}
              max={60}
              value={Math.round(sigNormWidth * 100)}
              onChange={(e) => setSigNormWidth(Number(e.target.value) / 100)}
              className="w-full accent-[#6366F1]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="sig-opacity-slider"
                className="text-[11px] font-medium text-[#A3A3A3]"
              >
                Opacity
              </label>
              <span className="font-mono text-[11px] tabular-nums text-white">
                {opacityPercent}%
              </span>
            </div>
            <input
              id="sig-opacity-slider"
              type="range"
              min={40}
              max={100}
              value={opacityPercent}
              onChange={(e) => setOpacityPercent(Number(e.target.value))}
              className="w-full accent-[#6366F1]"
            />
          </div>

          {/* Scope: Current Page vs All Pages */}
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#A3A3A3]">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Apply Signature To</span>
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setApplyScope('current')}
                className={`h-9 cursor-pointer rounded-lg border px-2 text-xs font-medium transition-colors ${
                  applyScope === 'current'
                    ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                    : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
                }`}
              >
                Page {currentPage + 1} Only
              </button>
              <button
                type="button"
                onClick={() => setApplyScope('all')}
                className={`h-9 cursor-pointer rounded-lg border px-2 text-xs font-medium transition-colors ${
                  applyScope === 'all'
                    ? 'border-[#6366F1] bg-[#6366F1]/18 text-white'
                    : 'border-[#3D3D3D] bg-[#222226] text-[#B3B3B3] hover:text-white'
                }`}
              >
                All {totalPages} {totalPages === 1 ? 'Page' : 'Pages'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (list.length > 0) void handleIncomingPdf(list);
        }}
        className="hidden"
      />

      {/* 1. CLEAN INITIAL PDF PICKER (Immediately hidden once PDF is chosen) */}
      {(!isEditing || !loadedPdf) && (
        <div className="mx-auto w-full max-w-3xl space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingUpload(true);
            }}
            onDragLeave={() => setIsDraggingUpload(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingUpload(false);
              const dropped = Array.from(e.dataTransfer.files);
              if (dropped.length > 0) void handleIncomingPdf(dropped);
            }}
            onClick={() => !readingFile && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !readingFile) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            aria-label="Choose a PDF file to sign"
            className={`group flex min-h-[340px] w-full shrink-0 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors sm:min-h-[390px] sm:px-10 ${
              isDraggingUpload
                ? 'border-[#6366F1] bg-[#6366F1]/10'
                : 'border-[#3D3D3D] bg-[#262626] hover:border-[#6366F1]/80 hover:bg-[#2A2A2D]'
            }`}
          >
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#3D3D3D] bg-[#1E1E22] text-[#A5B4FC] transition-transform duration-200 group-hover:scale-105">
              {readingFile ? (
                <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
              ) : (
                <PenTool className="h-7 w-7" aria-hidden="true" />
              )}
            </div>

            <h2 className="font-display text-lg font-bold text-white sm:text-xl">
              {readingFile
                ? 'Opening Sign PDF editor…'
                : 'Drop your PDF file here to sign'}
            </h2>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[#A3A3A3] sm:text-sm">
              Draw, type, or upload your signature, drag it directly onto any page,
              and download a clean signed PDF inside your browser.
            </p>

            <button
              type="button"
              disabled={readingFile}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="mt-6 inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#6366F1] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Select PDF File</span>
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setErrorMessage(null)}
                className="cursor-pointer rounded p-1 text-red-300 hover:bg-red-500/20 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 2. DEDICATED FULL-SCREEN SIGN PDF EDITOR WORKSPACE */}
      {isEditing &&
        loadedPdf &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="application"
            aria-label={`Full-screen PDF signer for ${loadedPdf.file.name}`}
            className="fixed inset-0 z-[9990] flex flex-col bg-[#121215] text-white"
          >
            {/* Top Editor Bar */}
            <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#2D2D34] bg-[#18181B] px-3 sm:px-4">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExitEditor}
                  aria-label="Back to upload screen"
                  title="Exit PDF signer"
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#222226] text-[#E5E5E5] transition-colors hover:border-[#6366F1] hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <div className="min-w-0 flex-1">
                  <p
                    data-no-translate="true"
                    title={loadedPdf.file.name}
                    className="truncate text-sm font-semibold text-white"
                  >
                    {loadedPdf.file.name}
                  </p>
                  <p className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#8E8E98]">
                    <span data-no-translate="true">
                      {totalPages} {totalPages === 1 ? 'page' : 'pages'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span data-no-translate="true">
                      {formatFileSize(loadedPdf.file.size)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#525252] hover:text-white"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen((v) => !v)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3D3D3D] bg-[#222226] px-3 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#6366F1] lg:hidden"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#A5B4FC]" aria-hidden="true" />
                  <span>Sign</span>
                </button>

                <button
                  type="button"
                  disabled={exporting || readingFile || !activeSignature}
                  onClick={() => void handleExportSignedPdf()}
                  title={validationIssue ?? 'Apply signature and download PDF'}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#6366F1] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:cursor-not-allowed disabled:opacity-45 sm:px-4"
                >
                  {exporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Signing…</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download Signed PDF</span>
                    </>
                  )}
                </button>
              </div>
            </header>

            {/* Feedback / Guidance Strip */}
            {(errorMessage || exportNotice || !activeSignature) && (
              <div className="shrink-0 border-b border-[#2D2D34] bg-[#18181B] px-4 py-2">
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-3 text-xs text-red-300"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                      <span>{errorMessage}</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Dismiss error"
                      onClick={() => setErrorMessage(null)}
                      className="cursor-pointer rounded p-1 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {!errorMessage && !activeSignature && validationIssue && (
                  <div className="flex items-center gap-2 text-xs text-[#A5B4FC]">
                    <PenTool className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{validationIssue}</span>
                  </div>
                )}

                {!errorMessage && activeSignature && exportNotice && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span>
                        Signed{' '}
                        <span data-no-translate="true" className="font-semibold text-white">
                          {exportNotice.filename}
                        </span>{' '}
                        ({exportNotice.signedPages}/{exportNotice.totalPages}{' '}
                        {exportNotice.totalPages === 1 ? 'page' : 'pages'} ·{' '}
                        {formatFileSize(exportNotice.byteLength)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          downloadBytes(
                            exportNotice.bytes,
                            exportNotice.filename,
                            'application/pdf'
                          )
                        }
                        className="cursor-pointer rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                      >
                        Download Again
                      </button>
                      <button
                        type="button"
                        aria-label="Dismiss export notice"
                        onClick={() => setExportNotice(null)}
                        className="cursor-pointer rounded p-1 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Main Split Editor Stage */}
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
              {/* Left/Center Scrollable PDF Page Stage */}
              <div className="relative flex min-w-0 flex-1 items-start justify-center overflow-auto bg-[#121215] p-4 sm:p-8">
                <div
                  ref={stageBoxRef}
                  className="relative inline-block shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
                  style={{
                    width: pageMeta ? `${pageMeta.viewportWidth}px` : undefined,
                    height: pageMeta ? `${pageMeta.viewportHeight}px` : undefined,
                  }}
                >
                  <canvas ref={pdfCanvasRef} className="block bg-white" />

                  {/* Live Draggable & Resizable Signature Overlay */}
                  {!loadingPage && pageMeta && activeSignature && (
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label="Draggable signature placement. Use mouse, touch, or arrow keys to move."
                      onPointerDown={handleSignaturePointerDown}
                      onKeyDown={(e) => {
                        const step = e.shiftKey ? 0.04 : 0.01;
                        if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          setSigNormX((x) => Math.max(0.05, +(x - step).toFixed(4)));
                        } else if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          setSigNormX((x) => Math.min(0.95, +(x + step).toFixed(4)));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setSigNormY((y) => Math.max(0.05, +(y - step).toFixed(4)));
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setSigNormY((y) => Math.min(0.95, +(y + step).toFixed(4)));
                        }
                      }}
                      style={{
                        position: 'absolute',
                        left: `${sigNormX * 100}%`,
                        top: `${sigNormY * 100}%`,
                        width: `${sigNormWidth * 100}%`,
                        transform: 'translate(-50%, -50%)',
                        opacity: opacityPercent / 100,
                      }}
                      className={`group touch-none select-none rounded border transition-shadow focus:outline-none ${
                        isDraggingSig
                          ? 'cursor-grabbing border-[#6366F1] bg-[#6366F1]/10 ring-2 ring-[#6366F1]/50'
                          : 'cursor-grab border-dashed border-[#6366F1]/75 bg-[#6366F1]/5 hover:border-[#6366F1] hover:bg-[#6366F1]/10'
                      }`}
                    >
                      <img
                        src={activeSignature.previewUrl}
                        alt="Placed signature preview"
                        draggable={false}
                        className="pointer-events-none block h-auto w-full select-none p-0.5"
                      />

                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-5 left-1/2 hidden -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded bg-[#18181B]/95 px-1.5 py-0.5 text-[10px] font-medium text-[#E5E5E5] shadow group-hover:inline-flex"
                      >
                        <Move className="h-2.5 w-2.5 text-[#A5B4FC]" />
                        <span>Drag to place</span>
                      </span>

                      <button
                        type="button"
                        aria-label="Resize signature"
                        title="Drag to resize signature"
                        onPointerDown={handleSignatureResizeDown}
                        className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#6366F1] shadow opacity-85 transition-opacity group-hover:opacity-100"
                      />
                    </div>
                  )}

                  {loadingPage && (
                    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#18181B]/75 backdrop-blur-[1px]">
                      <span className="inline-flex items-center gap-2 rounded-lg border border-[#3D3D3D] bg-[#222226] px-4 py-2 text-xs font-medium text-[#E5E5E5]">
                        <Loader2
                          className="h-4 w-4 animate-spin text-[#A5B4FC]"
                          aria-hidden="true"
                        />
                        <span>Rendering page {currentPage + 1}…</span>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right-Hand Signature Panel (Desktop Fixed) */}
              <aside className="hidden w-80 shrink-0 border-l border-[#2D2D34] bg-[#18181B] lg:block xl:w-[340px]">
                {renderSignatureInspector()}
              </aside>

              {/* Mobile / Tablet Slide-Over Signature Drawer */}
              {mobileInspectorOpen && (
                <div className="fixed inset-0 z-40 flex justify-end bg-black/55 lg:hidden">
                  <div
                    className="flex-1"
                    onClick={() => setMobileInspectorOpen(false)}
                  />
                  <aside className="h-full w-80 max-w-[88vw] border-l border-[#2D2D34] bg-[#18181B] shadow-2xl">
                    {renderSignatureInspector()}
                  </aside>
                </div>
              )}
            </div>

            {/* Bottom Page Navigation & Zoom Bar */}
            <footer className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-[#2D2D34] bg-[#18181B] px-3 sm:px-5">
              {/* Left: Target Scope & Coordinates */}
              <div className="min-w-0 truncate font-mono text-[11px] tabular-nums text-[#A3A3A3]">
                {activeSignature ? (
                  <span>
                    {applyScope === 'all'
                      ? `All ${totalPages} pages`
                      : `Page ${currentPage + 1} only`}{' '}
                    · {Math.round(sigNormX * 100)}%, {Math.round(sigNormY * 100)}%
                  </span>
                ) : (
                  <span>Create signature to place on page</span>
                )}
              </div>

              {/* Center: < current / total > */}
              <div className="flex items-center rounded-lg border border-[#3D3D3D] bg-[#222226]">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage <= 0}
                  onClick={() => goToPage(currentPage - 1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>

                <div className="flex items-center gap-1 border-x border-[#3D3D3D] px-2.5 font-mono text-xs tabular-nums">
                  {totalPages <= 300 ? (
                    <select
                      aria-label="Current page"
                      value={currentPage}
                      onChange={(e) => goToPage(Number(e.target.value))}
                      className="cursor-pointer bg-transparent text-white focus:outline-none"
                    >
                      {Array.from({ length: totalPages }, (_, idx) => (
                        <option
                          key={idx}
                          value={idx}
                          className="bg-[#18181B] text-white"
                        >
                          {idx + 1} / {totalPages}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={totalPages}
                        aria-label="Current page number"
                        value={currentPage + 1}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            goToPage(val - 1);
                          }
                        }}
                        className="w-12 bg-transparent text-center text-white focus:outline-none"
                      />
                      <span data-no-translate="true" className="text-[#8E8E98]">
                        / {totalPages}
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Next page"
                  disabled={currentPage >= totalPages - 1}
                  onClick={() => goToPage(currentPage + 1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Right: Zoom Controls */}
              <div className="flex items-center rounded-lg border border-[#3D3D3D] bg-[#222226]">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() =>
                    setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))
                  }
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Reset zoom to 115%"
                  onClick={() => setZoom(1.15)}
                  className="cursor-pointer px-2 font-mono text-xs tabular-nums text-[#E5E5E5] hover:text-white"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() =>
                    setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))
                  }
                  className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#D4D4D4] hover:text-white"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </footer>
          </div>,
          document.body
        )}
    </>
  );
}
