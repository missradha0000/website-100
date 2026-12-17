import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  CornerDotType,
  CornerSquareType,
  DotType,
} from 'qr-code-styling';
import {
  QR_CARD_THEMES,
  clearQrImageCache,
  copyQrCardToClipboard,
  evaluateQrContrast,
  exportQrJpg,
  exportQrPng,
  exportQrSvg,
  getCardDimensions,
  renderQrCardToCanvas,
  type QrGeneratorConfig,
  type QrLogoBadgeShape,
  type QrOuterBgMode,
  type QrOverlayTint,
} from '../lib/qrEngine';
import { releaseCanvas } from '../lib/perfUtils';

type ControlTab = 'style' | 'colors' | 'background' | 'logo';

interface QuickPreset {
  id: string;
  label: string;
  sample: string;
}

const QUICK_PRESETS: QuickPreset[] = [
  { id: 'url', label: 'URL', sample: 'https://tveezalsutra.com' },
  { id: 'text', label: 'Text', sample: 'Hello from Tveezal Sutra!' },
  {
    id: 'upi',
    label: 'UPI',
    sample: 'upi://pay?pa=merchant@upi&pn=Tveezal%20Sutra&am=100&cu=INR',
  },
  {
    id: 'wifi',
    label: 'Wi-Fi',
    sample: 'WIFI:T:WPA;S:MyWiFiNetwork;P:MyStrongPassword;;',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    sample: 'https://wa.me/919876543210?text=Hello',
  },
  {
    id: 'vcard',
    label: 'vCard',
    sample: [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Aarav Sharma',
      'ORG:Tveezal Sutra',
      'TEL;TYPE=CELL:+919876543210',
      'EMAIL:hello@tveezalsutra.com',
      'URL:https://tveezalsutra.com',
      'END:VCARD',
    ].join('\n'),
  },
];

const DOT_STYLES: { id: DotType; label: string }[] = [
  { id: 'extra-rounded', label: 'Connected' },
  { id: 'classy-rounded', label: 'Classy' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'dots', label: 'Dots' },
  { id: 'square', label: 'Square' },
];

const CORNER_SQUARE_STYLES: { id: CornerSquareType; label: string }[] = [
  { id: 'extra-rounded', label: 'Rounded' },
  { id: 'dot', label: 'Circle' },
  { id: 'square', label: 'Square' },
];

const CORNER_DOT_STYLES: { id: CornerDotType; label: string }[] = [
  { id: 'square', label: 'Square' },
  { id: 'dot', label: 'Circle' },
];

const FG_SWATCHES = [
  '#027A2B',
  '#18181B',
  '#0369A1',
  '#4F46E5',
  '#BE185D',
  '#B91C1C',
];

const DEFAULT_CONFIG: QrGeneratorConfig = {
  text: 'https://tveezalsutra.com',
  bottomLabel: '',
  dotType: 'extra-rounded',
  cornerSquareType: 'extra-rounded',
  cornerDotType: 'square',
  fgColor: '#027A2B',
  useFgGradient: false,
  fgGradStart: '#027A2B',
  fgGradEnd: '#0EA5E9',
  customEyeColor: false,
  eyeColor: '#027A2B',
  cardBgColor: '#FFFFFF',
  cardTransparent: false,
  outerBgMode: 'theme',
  outerBgColor: '#639A50',
  outerGradStart: '#639A50',
  outerGradEnd: '#3F7D3B',
  outerGradAngle: 135,
  themeId: 'forest-leaf',
  bgImageDataUrl: null,
  bgImageOverlayOpacity: 0.25,
  bgImageOverlayTint: 'dark',
  bgImageBlur: 0,
  logoDataUrl: null,
  logoSizeRatio: 0.22,
  logoBadgeShape: 'circle',
  logoBadgeColor: '#027A2B',
  eccLevel: 'M',
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function QrCodeGeneratorWorkspace() {
  const [config, setConfig] = useState<QrGeneratorConfig>(DEFAULT_CONFIG);
  const [activeTab, setActiveTab] = useState<ControlTab>('style');
  const [exportSize, setExportSize] = useState<512 | 1024 | 2048>(1024);
  const [isRendering, setIsRendering] = useState(false);
  const [exporting, setExporting] = useState<'png' | 'jpg' | 'svg' | 'copy' | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const renderCounterRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  const contrast = useMemo(() => evaluateQrContrast(config), [config]);
  const exportDims = useMemo(
    () => getCardDimensions(config, exportSize),
    [config, exportSize]
  );

  // Release canvas bitmap memory, cached image elements, and timers on unmount
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      releaseCanvas(canvas);
      clearQrImageCache();
    };
  }, []);

  const updateConfig = <K extends keyof QrGeneratorConfig>(
    key: K,
    value: QrGeneratorConfig[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  // Debounced 150ms live canvas render so typing and styling stay buttery smooth
  useEffect(() => {
    const currentId = ++renderCounterRef.current;
    setIsRendering(true);

    const timer = window.setTimeout(() => {
      const canvas = previewCanvasRef.current;
      if (!canvas) {
        setIsRendering(false);
        return;
      }

      renderQrCardToCanvas(canvas, config, 560)
        .catch(() => {
          // ignore transient errors
        })
        .finally(() => {
          if (renderCounterRef.current === currentId) {
            setIsRendering(false);
          }
        });
    }, 150);

    return () => window.clearTimeout(timer);
  }, [config]);

  const handleSelectTheme = (themeId: string) => {
    const theme = QR_CARD_THEMES.find((t) => t.id === themeId);
    if (!theme) return;
    setConfig((prev) => ({
      ...prev,
      outerBgMode: 'theme',
      themeId: theme.id,
      outerBgColor: theme.outerColors[0],
      cardBgColor: theme.cardBg,
      cardTransparent: false,
      fgColor: theme.qrColor,
      useFgGradient: false,
      customEyeColor: false,
      logoBadgeColor: theme.qrColor,
    }));
  };

  const handleUploadBgImage = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback('Please choose a PNG, JPG, or WebP image.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setConfig((prev) => ({
        ...prev,
        outerBgMode: 'image',
        bgImageDataUrl: dataUrl,
      }));
      setFeedback(null);
    } catch {
      setFeedback('Could not load background photo.');
    }
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback('Please choose a PNG, JPG, or SVG logo.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setConfig((prev) => ({
        ...prev,
        logoDataUrl: dataUrl,
        logoBadgeShape: 'circle',
        eccLevel: 'H',
      }));
      setFeedback(null);
    } catch {
      setFeedback('Could not load logo file.');
    }
  };

  const handleFixContrast = () => {
    setConfig((prev) => ({
      ...prev,
      cardTransparent: false,
      cardBgColor: '#FFFFFF',
      fgColor: '#18181B',
      useFgGradient: false,
      customEyeColor: false,
    }));
  };

  const handleExport = async (format: 'png' | 'jpg' | 'svg' | 'copy') => {
    setExporting(format);
    setFeedback(null);
    try {
      const baseName = `tveezal-qr-${exportSize}px`;
      if (format === 'png') {
        await exportQrPng(config, exportSize, `${baseName}.png`);
        setFeedback(`Downloaded ${exportDims.width}×${exportDims.height} PNG.`);
      } else if (format === 'jpg') {
        await exportQrJpg(config, exportSize, `${baseName}.jpg`);
        setFeedback(`Downloaded ${exportDims.width}×${exportDims.height} JPG.`);
      } else if (format === 'svg') {
        await exportQrSvg(config, exportSize, `${baseName}.svg`);
        setFeedback(`Downloaded vector SVG (${exportDims.width}×${exportDims.height}).`);
      } else if (format === 'copy') {
        const ok = await copyQrCardToClipboard(config, exportSize);
        if (ok) {
          setCopied(true);
          setFeedback('QR card copied to clipboard.');
          if (copyTimerRef.current !== null) {
            window.clearTimeout(copyTimerRef.current);
          }
          copyTimerRef.current = window.setTimeout(() => setCopied(false), 2400);
        } else {
          setFeedback('Clipboard copy is unsupported here—use Download PNG.');
        }
      }
    } catch {
      setFeedback('Export failed. Try Download PNG or JPG.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* ================================================================= */}
      {/* LEFT COLUMN: CLEAN INPUTS & UNCLUTTERED CUSTOMIZATION (7/12)       */}
      {/* ================================================================= */}
      <div className="space-y-5 lg:col-span-7">
        {/* 1. Universal Input + Optional Bottom Label */}
        <div className="space-y-4 rounded-xl border border-[#3D3D3D] bg-[#222222] p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="qr-main-input"
                className="font-display text-sm font-semibold text-white"
              >
                Text, Link, or Anything
              </label>
              {config.text && (
                <button
                  type="button"
                  onClick={() => updateConfig('text', '')}
                  className="cursor-pointer text-xs text-[#A3A3A3] transition-colors hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>

            <textarea
              id="qr-main-input"
              rows={2}
              value={config.text}
              onChange={(e) => updateConfig('text', e.target.value)}
              placeholder="Paste any URL, text, UPI link, Wi-Fi, WhatsApp, or contact string..."
              className="mt-2 w-full rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] p-3 text-sm text-white placeholder-[#888888] transition-colors focus:border-[#6366F1] focus:outline-none"
            />

            {/* Simple Quick-Fill Chips */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateConfig('text', preset.sample)}
                  className="cursor-pointer rounded-md border border-[#3D3D3D] bg-[#2A2A2A] px-2.5 py-1 text-xs font-medium text-[#D4D4D4] transition-colors hover:border-[#6366F1] hover:bg-[#323232] hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Bottom Text / Handle (Empty by Default) */}
          <div className="border-t border-[#343434] pt-4">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="qr-bottom-label"
                className="text-xs font-semibold text-white"
              >
                Bottom Text / Handle (Optional)
              </label>
              {config.bottomLabel && (
                <button
                  type="button"
                  onClick={() => updateConfig('bottomLabel', '')}
                  className="cursor-pointer text-xs text-[#A3A3A3] hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              id="qr-bottom-label"
              type="text"
              maxLength={40}
              value={config.bottomLabel}
              onChange={(e) => updateConfig('bottomLabel', e.target.value)}
              placeholder="e.g. @TVEEZALSUTRA (leave empty to hide)"
              className="mt-2 h-10 w-full rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 text-sm text-white placeholder-[#777777] focus:border-[#6366F1] focus:outline-none"
            />
          </div>
        </div>

        {/* 2. Clean 4-Tab Customization Controls */}
        <div className="rounded-xl border border-[#3D3D3D] bg-[#222222] p-5">
          <div
            role="tablist"
            aria-label="QR Code customization"
            className="grid grid-cols-2 gap-1.5 border-b border-[#343434] pb-4 sm:grid-cols-4"
          >
            {(
              [
                { id: 'style', label: 'QR Style', icon: Sparkles },
                { id: 'colors', label: 'Colors & Card', icon: Palette },
                { id: 'background', label: 'Background', icon: ImageIcon },
                { id: 'logo', label: 'Center Logo', icon: Wand2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#6366F1] bg-[#6366F1] text-white'
                      : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: QR DOT / CONNECTOR STYLE & CORNER EYES */}
          {activeTab === 'style' && (
            <div className="mt-5 space-y-5">
              <div>
                <p className="text-xs font-semibold text-white">Dot &amp; Connector Style</p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {DOT_STYLES.map((style) => {
                    const active = config.dotType === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => updateConfig('dotType', style.id)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#6366F1] bg-[#6366F1] text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                        }`}
                      >
                        {style.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-white">Corner Eye Frame</p>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {CORNER_SQUARE_STYLES.map((cs) => (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => updateConfig('cornerSquareType', cs.id)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                          config.cornerSquareType === cs.id
                            ? 'border-[#6366F1] bg-[#6366F1] text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                        }`}
                      >
                        {cs.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-white">Corner Inner Dot</p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {CORNER_DOT_STYLES.map((cd) => (
                      <button
                        key={cd.id}
                        type="button"
                        onClick={() => updateConfig('cornerDotType', cd.id)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                          config.cornerDotType === cd.id
                            ? 'border-[#6366F1] bg-[#6366F1] text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                        }`}
                      >
                        {cd.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: COLORS & INNER ROUNDED CARD */}
          {activeTab === 'colors' && (
            <div className="mt-5 space-y-5">
              {/* Quick Card Theme Presets */}
              <div>
                <p className="text-xs font-semibold text-white">Quick Card Presets</p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {QR_CARD_THEMES.map((theme) => {
                    const active =
                      config.outerBgMode === 'theme' && config.themeId === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => handleSelectTheme(theme.id)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#6366F1] bg-[#6366F1]/20 text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                        }`}
                      >
                        <span
                          style={{ background: theme.previewCss }}
                          className="h-5 w-5 shrink-0 rounded-md border border-white/20"
                          aria-hidden="true"
                        />
                        <span className="truncate">{theme.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* QR Foreground Color + Optional Gradient */}
              <div className="space-y-3 border-t border-[#343434] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    QR Foreground Color
                  </span>
                  <div className="inline-flex rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] p-0.5">
                    <button
                      type="button"
                      onClick={() => updateConfig('useFgGradient', false)}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium ${
                        !config.useFgGradient
                          ? 'bg-[#6366F1] text-white'
                          : 'text-[#A3A3A3] hover:text-white'
                      }`}
                    >
                      Solid
                    </button>
                    <button
                      type="button"
                      onClick={() => updateConfig('useFgGradient', true)}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium ${
                        config.useFgGradient
                          ? 'bg-[#6366F1] text-white'
                          : 'text-[#A3A3A3] hover:text-white'
                      }`}
                    >
                      Gradient
                    </button>
                  </div>
                </div>

                {!config.useFgGradient ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="color"
                        value={config.fgColor}
                        onChange={(e) => updateConfig('fgColor', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span className="font-mono text-xs uppercase text-[#A3A3A3]">
                        {config.fgColor}
                      </span>
                    </label>
                    <div className="ml-auto flex items-center gap-1.5">
                      {FG_SWATCHES.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          aria-label={`Set QR color ${swatch}`}
                          onClick={() => updateConfig('fgColor', swatch)}
                          style={{ backgroundColor: swatch }}
                          className={`h-6 w-6 cursor-pointer rounded-md border ${
                            config.fgColor.toLowerCase() === swatch.toLowerCase()
                              ? 'border-[#6366F1] ring-2 ring-[#6366F1]/50'
                              : 'border-[#555555]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D4D4D4]">
                      <input
                        type="color"
                        value={config.fgGradStart}
                        onChange={(e) => updateConfig('fgGradStart', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span>Start</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#D4D4D4]">
                      <input
                        type="color"
                        value={config.fgGradEnd}
                        onChange={(e) => updateConfig('fgGradEnd', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span>End</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Inner Rounded Card Color / Transparent Toggle */}
              <div className="space-y-3 border-t border-[#343434] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">Inner Card</span>
                  <div className="inline-flex rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] p-0.5">
                    <button
                      type="button"
                      onClick={() => updateConfig('cardTransparent', false)}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium ${
                        !config.cardTransparent
                          ? 'bg-[#6366F1] text-white'
                          : 'text-[#A3A3A3] hover:text-white'
                      }`}
                    >
                      Solid Card
                    </button>
                    <button
                      type="button"
                      onClick={() => updateConfig('cardTransparent', true)}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium ${
                        config.cardTransparent
                          ? 'bg-[#6366F1] text-white'
                          : 'text-[#A3A3A3] hover:text-white'
                      }`}
                    >
                      Transparent
                    </button>
                  </div>
                </div>

                {!config.cardTransparent && (
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="color"
                        value={config.cardBgColor}
                        onChange={(e) => updateConfig('cardBgColor', e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span className="font-mono text-xs uppercase text-[#A3A3A3]">
                        {config.cardBgColor}
                      </span>
                    </label>
                    <div className="ml-auto flex items-center gap-1.5">
                      {['#FFFFFF', '#FFFDF7', '#F1F5F9', '#18181B'].map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          aria-label={`Set card color ${swatch}`}
                          onClick={() => updateConfig('cardBgColor', swatch)}
                          style={{ backgroundColor: swatch }}
                          className={`h-6 w-6 cursor-pointer rounded-md border ${
                            config.cardBgColor.toLowerCase() === swatch.toLowerCase()
                              ? 'border-[#6366F1] ring-2 ring-[#6366F1]/50'
                              : 'border-[#555555]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: OUTER BACKGROUND (THEMES / SOLID / GRADIENT / PHOTO UPLOAD) */}
          {activeTab === 'background' && (
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    { id: 'theme', label: 'Themes' },
                    { id: 'solid', label: 'Solid Color' },
                    { id: 'gradient', label: 'Gradient' },
                    { id: 'image', label: 'Custom Photo' },
                  ] as { id: QrOuterBgMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => updateConfig('outerBgMode', mode.id)}
                    className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      config.outerBgMode === mode.id
                        ? 'border-[#6366F1] bg-[#6366F1] text-white'
                        : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {config.outerBgMode === 'theme' && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {QR_CARD_THEMES.map((theme) => {
                    const active = config.themeId === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => handleSelectTheme(theme.id)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#6366F1] bg-[#6366F1]/20 text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                        }`}
                      >
                        <span
                          style={{ background: theme.previewCss }}
                          className="h-7 w-7 shrink-0 rounded-md border border-white/20"
                          aria-hidden="true"
                        />
                        <span className="truncate">{theme.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {config.outerBgMode === 'solid' && (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="color"
                      value={config.outerBgColor}
                      onChange={(e) => updateConfig('outerBgColor', e.target.value)}
                      className="h-9 w-11 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                    />
                    <span className="font-mono text-xs uppercase text-[#A3A3A3]">
                      {config.outerBgColor}
                    </span>
                  </label>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    {[
                      '#639A50',
                      '#2563EB',
                      '#6366F1',
                      '#DB2777',
                      '#18181B',
                      '#E7DEC8',
                    ].map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Set outer background ${swatch}`}
                        onClick={() => updateConfig('outerBgColor', swatch)}
                        style={{ backgroundColor: swatch }}
                        className={`h-6 w-6 cursor-pointer rounded-md border ${
                          config.outerBgColor.toLowerCase() === swatch.toLowerCase()
                            ? 'border-[#6366F1] ring-2 ring-[#6366F1]/50'
                            : 'border-[#555555]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

              {config.outerBgMode === 'gradient' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#D4D4D4]">
                      <input
                        type="color"
                        value={config.outerGradStart}
                        onChange={(e) => updateConfig('outerGradStart', e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span>Start Color</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#D4D4D4]">
                      <input
                        type="color"
                        value={config.outerGradEnd}
                        onChange={(e) => updateConfig('outerGradEnd', e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span>End Color</span>
                    </label>
                  </div>
                  <label className="flex items-center gap-3 text-xs text-[#D4D4D4]">
                    <span className="shrink-0">Angle</span>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={config.outerGradAngle}
                      onChange={(e) =>
                        updateConfig('outerGradAngle', Number(e.target.value))
                      }
                      className="w-full accent-[#6366F1]"
                    />
                    <span className="w-9 text-right font-mono text-[11px] text-[#A3A3A3]">
                      {config.outerGradAngle}°
                    </span>
                  </label>
                </div>
              )}

              {config.outerBgMode === 'image' && (
                <div className="space-y-4">
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      void handleUploadBgImage(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />

                  {config.bgImageDataUrl ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] p-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={config.bgImageDataUrl}
                          alt="Background preview"
                          className="h-11 w-11 rounded-md border border-[#4D4D4D] object-cover"
                        />
                        <span className="text-xs font-medium text-white">
                          Background Photo Active (cover fit)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => bgFileInputRef.current?.click()}
                          className="cursor-pointer rounded-md border border-[#4D4D4D] bg-[#222222] px-2.5 py-1.5 text-xs text-white hover:border-[#A5B4FC]"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => updateConfig('bgImageDataUrl', null)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => bgFileInputRef.current?.click()}
                      className="flex w-full cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[#4D4D4D] bg-[#2A2A2A] px-4 py-6 text-center transition-colors hover:border-[#A5B4FC]"
                    >
                      <Upload className="mb-1.5 h-5 w-5 text-[#A5B4FC]" aria-hidden="true" />
                      <span className="text-xs font-semibold text-white">
                        Upload Custom Background Photo
                      </span>
                      <span className="mt-0.5 text-[11px] text-[#888888]">
                        PNG, JPG, or WebP · Fitted cleanly with cover crop
                      </span>
                    </button>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="space-y-1.5 text-xs text-[#D4D4D4]">
                      <div className="flex justify-between">
                        <span>Subtle Blur</span>
                        <span className="font-mono text-[#A5B4FC]">
                          {config.bgImageBlur}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        value={config.bgImageBlur}
                        onChange={(e) =>
                          updateConfig('bgImageBlur', Number(e.target.value))
                        }
                        className="w-full accent-[#6366F1]"
                      />
                    </label>

                    <label className="space-y-1.5 text-xs text-[#D4D4D4]">
                      <div className="flex justify-between">
                        <span>Overlay Dim</span>
                        <span className="font-mono text-[#A5B4FC]">
                          {Math.round(config.bgImageOverlayOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={85}
                        value={Math.round(config.bgImageOverlayOpacity * 100)}
                        onChange={(e) =>
                          updateConfig(
                            'bgImageOverlayOpacity',
                            Number(e.target.value) / 100
                          )
                        }
                        className="w-full accent-[#6366F1]"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#A3A3A3]">Overlay Tint:</span>
                    {(['dark', 'light'] as QrOverlayTint[]).map((tint) => (
                      <button
                        key={tint}
                        type="button"
                        onClick={() => updateConfig('bgImageOverlayTint', tint)}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 capitalize ${
                          config.bgImageOverlayTint === tint
                            ? 'border-[#6366F1] bg-[#6366F1] text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4]'
                        }`}
                      >
                        {tint}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CENTER LOGO INSIDE CIRCLE BADGE (AUTO HIGH ECC) */}
          {activeTab === 'logo' && (
            <div className="mt-5 space-y-4">
              <input
                ref={logoFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml,image/webp"
                onChange={(e) => {
                  void handleUploadLogo(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />

              {config.logoDataUrl ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] p-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={config.logoDataUrl}
                      alt="Center logo"
                      className="h-11 w-11 rounded-full border border-[#4D4D4D] bg-white object-contain p-1"
                    />
                    <div>
                      <p className="text-xs font-semibold text-white">
                        Center Logo Active
                      </p>
                      <p className="text-[11px] text-[#4ADE80]">
                        High Error Correction (H) active automatically
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => logoFileInputRef.current?.click()}
                      className="cursor-pointer rounded-md border border-[#4D4D4D] bg-[#222222] px-2.5 py-1.5 text-xs text-white hover:border-[#A5B4FC]"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => updateConfig('logoDataUrl', null)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => logoFileInputRef.current?.click()}
                  className="flex w-full cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[#4D4D4D] bg-[#2A2A2A] px-4 py-6 text-center transition-colors hover:border-[#A5B4FC]"
                >
                  <Upload className="mb-1.5 h-5 w-5 text-[#A5B4FC]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-white">
                    Upload Center Logo (PNG, JPG, SVG)
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#888888]">
                    Placed in a neat circle badge with automatic High (H) error correction
                  </span>
                </button>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-white">Logo Badge Shape</p>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'circle', label: 'Circle' },
                        { id: 'rounded', label: 'Rounded' },
                        { id: 'none', label: 'None' },
                      ] as { id: QrLogoBadgeShape; label: string }[]
                    ).map((shape) => (
                      <button
                        key={shape.id}
                        type="button"
                        onClick={() => updateConfig('logoBadgeShape', shape.id)}
                        className={`cursor-pointer rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                          config.logoBadgeShape === shape.id
                            ? 'border-[#6366F1] bg-[#6366F1] text-white'
                            : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:text-white'
                        }`}
                      >
                        {shape.label}
                      </button>
                    ))}
                  </div>
                </div>

                {config.logoBadgeShape !== 'none' && (
                  <div>
                    <p className="text-xs font-medium text-white">Badge Color</p>
                    <label className="mt-2 flex cursor-pointer items-center gap-2">
                      <input
                        type="color"
                        value={config.logoBadgeColor}
                        onChange={(e) =>
                          updateConfig('logoBadgeColor', e.target.value)
                        }
                        className="h-8 w-10 cursor-pointer rounded border border-[#4D4D4D] bg-transparent p-0.5"
                      />
                      <span className="font-mono text-xs uppercase text-[#A3A3A3]">
                        {config.logoBadgeColor}
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <label className="block space-y-1.5 text-xs text-[#D4D4D4]">
                <div className="flex justify-between">
                  <span className="font-medium text-white">Logo Size</span>
                  <span className="font-mono text-[#A5B4FC]">
                    {Math.round(config.logoSizeRatio * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={28}
                  value={Math.round(config.logoSizeRatio * 100)}
                  onChange={(e) =>
                    updateConfig('logoSizeRatio', Number(e.target.value) / 100)
                  }
                  className="w-full accent-[#6366F1]"
                />
              </label>
            </div>
          )}

          <div className="mt-5 flex items-center justify-end border-t border-[#343434] pt-3.5">
            <button
              type="button"
              onClick={() => {
                clearQrImageCache();
                setConfig(DEFAULT_CONFIG);
                setFeedback(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#A3A3A3] transition-colors hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* RIGHT COLUMN: COMPACT REFERENCE CARD PREVIEW + EXPORT (5/12)       */}
      {/* ================================================================= */}
      <div className="lg:sticky lg:top-20 lg:col-span-5">
        <div className="rounded-xl border border-[#3D3D3D] bg-[#222222] p-5">
          {/* Compact Well-Proportioned Card Preview */}
          <div className="mx-auto flex w-full max-w-[340px] items-center justify-center overflow-hidden rounded-2xl border border-[#3D3D3D] bg-[#18181B]">
            <canvas
              ref={previewCanvasRef}
              width={560}
              height={config.bottomLabel.trim() ? Math.round(560 * 1.09) : 560}
              aria-label="Live scannable QR card preview"
              className={`h-auto w-full object-contain transition-opacity duration-150 ${
                isRendering ? 'opacity-85' : 'opacity-100'
              }`}
            />
          </div>

          {/* Only show quiet contrast warning if user picks low-contrast colors */}
          {contrast.isLow && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Low contrast ({contrast.ratio}:1)</span>
              </span>
              <button
                type="button"
                onClick={handleFixContrast}
                className="shrink-0 cursor-pointer rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-[#18181B] hover:bg-amber-400"
              >
                Fix Contrast
              </button>
            </div>
          )}

          {/* Resolution Options (512px, 1024px, 2048px) */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">Resolution</span>
              <span className="font-mono text-[11px] text-[#A5B4FC]">
                {exportDims.width} × {exportDims.height} px
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([512, 1024, 2048] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setExportSize(sz)}
                  className={`cursor-pointer rounded-lg border py-1.5 font-mono text-xs font-medium transition-colors ${
                    exportSize === sz
                      ? 'border-[#6366F1] bg-[#6366F1] text-white'
                      : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>
          </div>

          {/* Export & Clipboard Copy Buttons */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport('png')}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#6366F1] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{exporting === 'png' ? 'Exporting...' : 'Download PNG'}</span>
            </button>

            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport('jpg')}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#6366F1] hover:bg-[#323232] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#A5B4FC]" aria-hidden="true" />
              <span>{exporting === 'jpg' ? 'Exporting...' : 'Download JPG'}</span>
            </button>

            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport('svg')}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#6366F1] hover:bg-[#323232] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#A5B4FC]" aria-hidden="true" />
              <span>{exporting === 'svg' ? 'Exporting...' : 'Download SVG'}</span>
            </button>

            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleExport('copy')}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                copied
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-[#3D3D3D] bg-[#2A2A2A] text-white hover:border-[#6366F1] hover:bg-[#323232]'
              }`}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-[#4ADE80]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0 text-[#A5B4FC]" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied!' : 'Copy Image'}</span>
            </button>
          </div>

          {feedback && (
            <p className="mt-3 text-center text-xs font-medium text-[#A5B4FC]">
              {feedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
