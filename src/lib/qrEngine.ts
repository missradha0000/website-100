import QRCodeStyling, {
  type CornerDotType,
  type CornerSquareType,
  type DotType,
  type ErrorCorrectionLevel,
  type Options,
} from 'qr-code-styling';
import {
  downloadBlobAndCleanup,
  releaseCanvas,
  revokeObjectUrlSafe,
} from './perfUtils';

export type QrOuterBgMode = 'theme' | 'solid' | 'gradient' | 'image';
export type QrLogoBadgeShape = 'circle' | 'rounded' | 'none';
export type QrOverlayTint = 'dark' | 'light';

export interface QrCardTheme {
  id: string;
  name: string;
  outerColors: [string, ...string[]];
  outerAngle: number;
  cardBg: string;
  qrColor: string;
  previewCss: string;
}

export const QR_CARD_THEMES: QrCardTheme[] = [
  {
    id: 'forest-leaf',
    name: 'Forest Leaf',
    outerColors: ['#639A50'],
    outerAngle: 135,
    cardBg: '#FFFFFF',
    qrColor: '#027A2B',
    previewCss: '#639A50',
  },
  {
    id: 'ocean-sky',
    name: 'Ocean Sky',
    outerColors: ['#2563EB', '#0EA5E9'],
    outerAngle: 135,
    cardBg: '#FFFFFF',
    qrColor: '#0369A1',
    previewCss: 'linear-gradient(135deg, #2563EB 0%, #0EA5E9 100%)',
  },
  {
    id: 'instagram-sunset',
    name: 'Sunset Glow',
    outerColors: ['#6D28D9', '#DB2777', '#F97316'],
    outerAngle: 135,
    cardBg: '#FFFFFF',
    qrColor: '#BE185D',
    previewCss: 'linear-gradient(135deg, #6D28D9 0%, #DB2777 55%, #F97316 100%)',
  },
  {
    id: 'charcoal-dark',
    name: 'Charcoal',
    outerColors: ['#18181B', '#27272A'],
    outerAngle: 135,
    cardBg: '#FFFFFF',
    qrColor: '#18181B',
    previewCss: 'linear-gradient(135deg, #18181B 0%, #27272A 100%)',
  },
  {
    id: 'indigo-slate',
    name: 'Indigo Night',
    outerColors: ['#312E81', '#4F46E5'],
    outerAngle: 135,
    cardBg: '#FFFFFF',
    qrColor: '#3730A3',
    previewCss: 'linear-gradient(135deg, #312E81 0%, #4F46E5 100%)',
  },
  {
    id: 'warm-sand',
    name: 'Warm Paper',
    outerColors: ['#E7DEC8', '#D6C7A9'],
    outerAngle: 145,
    cardBg: '#FFFDF7',
    qrColor: '#292524',
    previewCss: 'linear-gradient(145deg, #E7DEC8 0%, #D6C7A9 100%)',
  },
];

export interface QrGeneratorConfig {
  text: string;
  bottomLabel: string;
  dotType: DotType;
  cornerSquareType: CornerSquareType;
  cornerDotType: CornerDotType;
  fgColor: string;
  useFgGradient: boolean;
  fgGradStart: string;
  fgGradEnd: string;
  customEyeColor: boolean;
  eyeColor: string;
  cardBgColor: string;
  cardTransparent: boolean;
  outerBgMode: QrOuterBgMode;
  outerBgColor: string;
  outerGradStart: string;
  outerGradEnd: string;
  outerGradAngle: number;
  themeId: string;
  bgImageDataUrl: string | null;
  bgImageOverlayOpacity: number; // 0 to 0.85
  bgImageOverlayTint: QrOverlayTint;
  bgImageBlur: number; // 0 to 16
  logoDataUrl: string | null;
  logoSizeRatio: number; // 0.16 to 0.28
  logoBadgeShape: QrLogoBadgeShape;
  logoBadgeColor: string;
  eccLevel: ErrorCorrectionLevel;
}

export interface ContrastResult {
  ratio: number;
  isLow: boolean;
  warning?: string;
}

// ============================================================================
// COLOR & CONTRAST HELPERS
// ============================================================================

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function blendRgb(
  base: [number, number, number],
  overlay: [number, number, number],
  alpha: number
): [number, number, number] {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    Math.round(base[0] * (1 - a) + overlay[0] * a),
    Math.round(base[1] * (1 - a) + overlay[1] * a),
    Math.round(base[2] * (1 - a) + overlay[2] * a),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
  );
}

function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(parseHex(hexA));
  const l2 = relativeLuminance(parseHex(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getOuterBgSampleHex(config: QrGeneratorConfig): string {
  if (config.outerBgMode === 'solid') return config.outerBgColor;
  if (config.outerBgMode === 'gradient') {
    const c1 = parseHex(config.outerGradStart);
    const c2 = parseHex(config.outerGradEnd);
    return rgbToHex([
      Math.round((c1[0] + c2[0]) / 2),
      Math.round((c1[1] + c2[1]) / 2),
      Math.round((c1[2] + c2[2]) / 2),
    ]);
  }
  if (config.outerBgMode === 'theme') {
    const theme =
      QR_CARD_THEMES.find((t) => t.id === config.themeId) ?? QR_CARD_THEMES[0];
    return theme.outerColors[0];
  }
  const overlayRgb: [number, number, number] =
    config.bgImageOverlayTint === 'dark' ? [0, 0, 0] : [255, 255, 255];
  return rgbToHex(blendRgb([128, 128, 128], overlayRgb, config.bgImageOverlayOpacity));
}

export function evaluateQrContrast(config: QrGeneratorConfig): ContrastResult {
  const fgSamples = config.useFgGradient
    ? [config.fgGradStart, config.fgGradEnd]
    : [config.fgColor];
  const surfaceHex = config.cardTransparent
    ? getOuterBgSampleHex(config)
    : config.cardBgColor;

  const worst = Math.min(...fgSamples.map((fg) => getContrastRatio(fg, surfaceHex)));
  const ratio = Number(worst.toFixed(1));

  if (worst < 3.0) {
    return {
      ratio,
      isLow: true,
      warning:
        'Low contrast between QR modules and card surface may prevent phone cameras from scanning.',
    };
  }
  return { ratio, isLow: false };
}

// ============================================================================
// LAYOUT METRICS (COMPACT REFERENCE CARD PROPORTIONS)
// ============================================================================

interface CardMetrics {
  canvasW: number;
  canvasH: number;
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
  cardRadius: number;
  qrX: number;
  qrY: number;
  qrSize: number;
  labelCenterY: number;
  labelFontSize: number;
  hasLabel: boolean;
}

export function getCardDimensions(
  config: QrGeneratorConfig,
  baseWidth: number
): { width: number; height: number } {
  const hasLabel = Boolean(config.bottomLabel.trim());
  return {
    width: baseWidth,
    height: hasLabel ? Math.round(baseWidth * 1.09) : baseWidth,
  };
}

function computeCardMetrics(
  config: QrGeneratorConfig,
  canvasW: number,
  canvasH: number
): CardMetrics {
  const hasLabel = Boolean(config.bottomLabel.trim());
  const outerPadX = Math.round(canvasW * 0.115);
  const outerPadY = Math.round(canvasW * 0.115);

  const cardW = canvasW - outerPadX * 2;
  const cardH = canvasH - outerPadY * 2;
  const cardX = outerPadX;
  const cardY = outerPadY;
  // Smooth generous rounded-3xl corners matching the reference card
  const cardRadius = Math.round(cardW * 0.105);

  const innerPad = Math.round(cardW * 0.115);
  const qrSize = cardW - innerPad * 2;
  const qrX = cardX + innerPad;
  const qrY = hasLabel
    ? cardY + Math.round(cardW * 0.105)
    : cardY + Math.round((cardH - qrSize) / 2);

  const remainingBelowQr = cardY + cardH - (qrY + qrSize);
  const labelCenterY = qrY + qrSize + Math.round(remainingBelowQr * 0.48);
  const labelFontSize = Math.round(cardW * 0.088);

  return {
    canvasW,
    canvasH,
    cardX,
    cardY,
    cardW,
    cardH,
    cardRadius,
    qrX,
    qrY,
    qrSize,
    labelCenterY,
    labelFontSize,
    hasLabel,
  };
}

// ============================================================================
// IMAGE CACHE & CANVAS DRAWING HELPERS
// ============================================================================

const loadedImageCache = new Map<string, HTMLImageElement>();

/**
 * Releases cached uploaded background/logo HTMLImageElement references
 * when the QR Code Generator workspace resets or unmounts.
 */
export function clearQrImageCache(): void {
  loadedImageCache.clear();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  const existing = loadedImageCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (loadedImageCache.size > 6) {
        const firstKey = loadedImageCache.keys().next().value;
        if (firstKey) loadedImageCache.delete(firstKey);
      }
      loadedImageCache.set(src, img);
      resolve(img);
    };
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

// Transparent SVG placeholder so qr-code-styling cleanly cuts center modules
// while our compositor draws a crisp circular/rounded badge + logo on top.
const TRANSPARENT_PLACEHOLDER_SVG =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"></svg>'
  );

function getEffectiveEcc(config: QrGeneratorConfig): ErrorCorrectionLevel {
  return config.logoDataUrl ? 'H' : config.eccLevel;
}

function buildQrStylingOptions(
  config: QrGeneratorConfig,
  qrSize: number,
  drawType: 'canvas' | 'svg' = 'canvas'
): Partial<Options> {
  const safeData = config.text.trim() || 'https://tveezalsutra.com';
  const fgGradient = config.useFgGradient
    ? {
        type: 'linear' as const,
        rotation: (135 * Math.PI) / 180,
        colorStops: [
          { offset: 0, color: config.fgGradStart },
          { offset: 1, color: config.fgGradEnd },
        ],
      }
    : undefined;

  const eyeColor = config.customEyeColor ? config.eyeColor : config.fgColor;
  const eyeGradient = config.customEyeColor ? undefined : fgGradient;
  const hasLogo = Boolean(config.logoDataUrl);
  const safeLogoRatio = Math.max(0.16, Math.min(0.28, config.logoSizeRatio));

  return {
    type: drawType,
    width: qrSize,
    height: qrSize,
    margin: 0,
    data: safeData,
    qrOptions: {
      errorCorrectionLevel: getEffectiveEcc(config),
    },
    dotsOptions: {
      type: config.dotType,
      color: config.fgColor,
      gradient: fgGradient,
    },
    cornersSquareOptions: {
      type: config.cornerSquareType,
      color: eyeColor,
      gradient: eyeGradient,
    },
    cornersDotOptions: {
      type: config.cornerDotType,
      color: eyeColor,
      gradient: eyeGradient,
    },
    backgroundOptions: {
      color: 'rgba(0,0,0,0)',
    },
    ...(hasLogo
      ? {
          image: TRANSPARENT_PLACEHOLDER_SVG,
          imageOptions: {
            hideBackgroundDots: true,
            imageSize: Math.min(0.32, safeLogoRatio + 0.03),
            margin: Math.round(qrSize * 0.012),
            crossOrigin: 'anonymous',
          },
        }
      : {}),
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawGradientRect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  colors: string[],
  angleDeg: number
) {
  if (colors.length === 1) {
    ctx.fillStyle = colors[0];
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = w / 2;
  const cy = h / 2;
  const halfLen = (Math.abs(Math.cos(rad)) * w + Math.abs(Math.sin(rad)) * h) / 2;
  const grad = ctx.createLinearGradient(
    cx - Math.cos(rad) * halfLen,
    cy - Math.sin(rad) * halfLen,
    cx + Math.cos(rad) * halfLen,
    cy + Math.sin(rad) * halfLen
  );
  colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), c));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  blurPx = 0
) {
  const imgW = img.naturalWidth || targetW;
  const imgH = img.naturalHeight || targetH;
  const imgRatio = imgW / imgH;
  const targetRatio = targetW / targetH;

  let sx = 0;
  let sy = 0;
  let sw = imgW;
  let sh = imgH;

  if (imgRatio > targetRatio) {
    sw = imgH * targetRatio;
    sx = (imgW - sw) / 2;
  } else if (imgRatio < targetRatio) {
    sh = imgW / targetRatio;
    sy = (imgH - sh) / 2;
  }

  ctx.save();
  if (blurPx > 0.5) {
    const bleed = Math.ceil(blurPx * 2.2);
    ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
    ctx.drawImage(
      img,
      sx,
      sy,
      sw,
      sh,
      -bleed,
      -bleed,
      targetW + bleed * 2,
      targetH + bleed * 2
    );
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  }
  ctx.restore();
}

// ============================================================================
// MAIN HTML5 CANVAS CARD COMPOSITOR
// ============================================================================

export async function renderQrCardToCanvas(
  canvas: HTMLCanvasElement,
  config: QrGeneratorConfig,
  baseWidth: number
): Promise<void> {
  const { width, height } = getCardDimensions(config, baseWidth);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, width, height);
  const m = computeCardMetrics(config, width, height);

  // 1. Outer Background Layer (Theme / Solid / Gradient / Cover-Fit Photo)
  if (config.outerBgMode === 'solid') {
    ctx.fillStyle = config.outerBgColor;
    ctx.fillRect(0, 0, width, height);
  } else if (config.outerBgMode === 'gradient') {
    drawGradientRect(
      ctx,
      width,
      height,
      [config.outerGradStart, config.outerGradEnd],
      config.outerGradAngle
    );
  } else if (config.outerBgMode === 'image' && config.bgImageDataUrl) {
    try {
      const bgImg = await loadImage(config.bgImageDataUrl);
      drawImageCover(
        ctx,
        bgImg,
        width,
        height,
        config.bgImageBlur * (width / 1024)
      );
      if (config.bgImageOverlayOpacity > 0) {
        const rgb =
          config.bgImageOverlayTint === 'dark' ? '0, 0, 0' : '255, 255, 255';
        ctx.fillStyle = `rgba(${rgb}, ${config.bgImageOverlayOpacity})`;
        ctx.fillRect(0, 0, width, height);
      }
    } catch {
      ctx.fillStyle = '#27272A';
      ctx.fillRect(0, 0, width, height);
    }
  } else if (config.outerBgMode === 'image') {
    ctx.fillStyle = '#27272A';
    ctx.fillRect(0, 0, width, height);
  } else {
    const theme =
      QR_CARD_THEMES.find((t) => t.id === config.themeId) ?? QR_CARD_THEMES[0];
    drawGradientRect(ctx, width, height, theme.outerColors, theme.outerAngle);
  }

  // 2. Soft Rounded Inner Card (rounded-3xl feel)
  if (!config.cardTransparent) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
    ctx.shadowBlur = Math.round(width * 0.035);
    ctx.shadowOffsetY = Math.round(width * 0.01);
    ctx.fillStyle = config.cardBgColor;
    drawRoundedRectPath(ctx, m.cardX, m.cardY, m.cardW, m.cardH, m.cardRadius);
    ctx.fill();
    ctx.restore();
  }

  // 3. Render Scannable QR Matrix Inside the Inner Card
  const qr = new QRCodeStyling(buildQrStylingOptions(config, m.qrSize, 'canvas'));
  const qrBlob = await qr.getRawData('png');
  if (qrBlob && qrBlob instanceof Blob) {
    const qrUrl = URL.createObjectURL(qrBlob);
    try {
      const qrImg = await loadImage(qrUrl);
      ctx.drawImage(qrImg, m.qrX, m.qrY, m.qrSize, m.qrSize);
    } finally {
      revokeObjectUrlSafe(qrUrl);
      loadedImageCache.delete(qrUrl);
    }
  }

  // 4. Optional Center Logo inside Neat Circle / Rounded Badge
  if (config.logoDataUrl) {
    try {
      const logoImg = await loadImage(config.logoDataUrl);
      const safeLogoRatio = Math.max(0.16, Math.min(0.28, config.logoSizeRatio));
      const badgeSize = Math.round(m.qrSize * safeLogoRatio);
      const centerX = m.qrX + m.qrSize / 2;
      const centerY = m.qrY + m.qrSize / 2;
      const badgeX = Math.round(centerX - badgeSize / 2);
      const badgeY = Math.round(centerY - badgeSize / 2);
      const pad = Math.round(badgeSize * 0.14);

      if (config.logoBadgeShape !== 'none') {
        ctx.save();
        ctx.fillStyle = config.logoBadgeColor;
        if (config.logoBadgeShape === 'circle') {
          ctx.beginPath();
          ctx.arc(centerX, centerY, badgeSize / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.fill();
        } else {
          drawRoundedRectPath(
            ctx,
            badgeX,
            badgeY,
            badgeSize,
            badgeSize,
            Math.round(badgeSize * 0.24)
          );
          ctx.fill();
        }
        ctx.restore();
      }

      const maxDim = Math.max(14, badgeSize - pad * 2);
      const natW = logoImg.naturalWidth || maxDim;
      const natH = logoImg.naturalHeight || maxDim;
      const fitScale = Math.min(maxDim / natW, maxDim / natH);
      const drawW = Math.round(natW * fitScale);
      const drawH = Math.round(natH * fitScale);
      const drawX = Math.round(centerX - drawW / 2);
      const drawY = Math.round(centerY - drawH / 2);

      ctx.save();
      if (config.logoBadgeShape === 'circle') {
        ctx.beginPath();
        ctx.arc(centerX, centerY, Math.max(8, badgeSize / 2 - pad * 0.5), 0, Math.PI * 2);
        ctx.clip();
      } else if (config.logoBadgeShape === 'rounded') {
        drawRoundedRectPath(
          ctx,
          badgeX + pad * 0.4,
          badgeY + pad * 0.4,
          Math.max(10, badgeSize - pad * 0.8),
          Math.max(10, badgeSize - pad * 0.8),
          Math.round(badgeSize * 0.18)
        );
        ctx.clip();
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
      ctx.restore();
    } catch {
      // ignore invalid logo
    }
  }

  // 5. Optional Bottom Label / Handle inside the Inner Card (only when user types text)
  if (m.hasLabel) {
    const labelText = config.bottomLabel.trim();
    const maxTextWidth = Math.round(m.cardW * 0.84);
    let fontSize = m.labelFontSize;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Auto-scale slightly downward if user types a longer handle/label so it never clips
    while (fontSize > Math.round(width * 0.032)) {
      ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
      if (ctx.measureText(labelText).width <= maxTextWidth) break;
      fontSize -= 2;
    }

    ctx.fillStyle = config.useFgGradient ? config.fgGradStart : config.fgColor;
    ctx.fillText(labelText, m.cardX + m.cardW / 2, m.labelCenterY, maxTextWidth);
    ctx.restore();
  }
}

// ============================================================================
// EXPORT HELPERS (PNG, JPG, VECTOR SVG, CLIPBOARD COPY)
// ============================================================================

function triggerBlobDownload(blob: Blob, filename: string) {
  downloadBlobAndCleanup(blob, filename);
}

export async function exportQrPng(
  config: QrGeneratorConfig,
  size: number,
  filename = 'tveezal-qr-card.png'
): Promise<void> {
  const canvas = document.createElement('canvas');
  try {
    await renderQrCardToCanvas(canvas, config, size);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (blob) triggerBlobDownload(blob, filename);
  } finally {
    releaseCanvas(canvas);
  }
}

export async function exportQrJpg(
  config: QrGeneratorConfig,
  size: number,
  filename = 'tveezal-qr-card.jpg'
): Promise<void> {
  const canvas = document.createElement('canvas');
  try {
    await renderQrCardToCanvas(canvas, config, size);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.95)
    );
    if (blob) triggerBlobDownload(blob, filename);
  } finally {
    releaseCanvas(canvas);
  }
}

export async function copyQrCardToClipboard(
  config: QrGeneratorConfig,
  size: number
): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const canvas = document.createElement('canvas');
  try {
    await renderQrCardToCanvas(canvas, config, size);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (!blob) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } finally {
    releaseCanvas(canvas);
  }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function exportQrSvg(
  config: QrGeneratorConfig,
  size: number,
  filename = 'tveezal-qr-card.svg'
): Promise<void> {
  const { width, height } = getCardDimensions(config, size);
  const m = computeCardMetrics(config, width, height);

  const qr = new QRCodeStyling(buildQrStylingOptions(config, m.qrSize, 'svg'));
  const rawBlob = await qr.getRawData('svg');
  if (!rawBlob || !(rawBlob instanceof Blob)) return;
  const qrSvgRaw = await rawBlob.text();

  // Extract inner content of qr-code-styling's <svg>
  const innerMatch = qrSvgRaw.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  const qrInner = innerMatch ? innerMatch[1] : '';

  // Outer background markup
  let outerDefs = '';
  let outerFill = '';
  if (config.outerBgMode === 'solid') {
    outerFill = `<rect width="${width}" height="${height}" fill="${config.outerBgColor}"/>`;
  } else if (config.outerBgMode === 'image' && config.bgImageDataUrl) {
    const veil =
      config.bgImageOverlayOpacity > 0
        ? `<rect width="${width}" height="${height}" fill="${
            config.bgImageOverlayTint === 'dark' ? '#000000' : '#ffffff'
          }" fill-opacity="${config.bgImageOverlayOpacity}"/>`
        : '';
    outerFill = `<image href="${config.bgImageDataUrl}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>${veil}`;
  } else {
    const theme =
      QR_CARD_THEMES.find((t) => t.id === config.themeId) ?? QR_CARD_THEMES[0];
    const colors =
      config.outerBgMode === 'gradient'
        ? [config.outerGradStart, config.outerGradEnd]
        : theme.outerColors;
    const angle =
      config.outerBgMode === 'gradient' ? config.outerGradAngle : theme.outerAngle;

    if (colors.length === 1) {
      outerFill = `<rect width="${width}" height="${height}" fill="${colors[0]}"/>`;
    } else {
      const stops = colors
        .map(
          (col, idx) =>
            `<stop offset="${Math.round(
              (idx / Math.max(1, colors.length - 1)) * 100
            )}%" stop-color="${col}"/>`
        )
        .join('');
      outerDefs = `<linearGradient id="ts-outer-bg" gradientTransform="rotate(${angle} 0.5 0.5)">${stops}</linearGradient>`;
      outerFill = `<rect width="${width}" height="${height}" fill="url(#ts-outer-bg)"/>`;
    }
  }

  // Inner rounded card markup
  const cardMarkup = config.cardTransparent
    ? ''
    : `<rect x="${m.cardX}" y="${m.cardY}" width="${m.cardW}" height="${m.cardH}" rx="${m.cardRadius}" ry="${m.cardRadius}" fill="${config.cardBgColor}"/>`;

  // Optional center logo badge markup
  let logoMarkup = '';
  if (config.logoDataUrl) {
    const safeLogoRatio = Math.max(0.16, Math.min(0.28, config.logoSizeRatio));
    const badgeSize = Math.round(m.qrSize * safeLogoRatio);
    const centerX = m.qrX + m.qrSize / 2;
    const centerY = m.qrY + m.qrSize / 2;
    const badgeX = Math.round(centerX - badgeSize / 2);
    const badgeY = Math.round(centerY - badgeSize / 2);
    const pad = Math.round(badgeSize * 0.14);
    const logoDim = Math.max(14, badgeSize - pad * 2);
    const logoX = Math.round(centerX - logoDim / 2);
    const logoY = Math.round(centerY - logoDim / 2);

    let badge = '';
    if (config.logoBadgeShape === 'circle') {
      badge = `<circle cx="${centerX}" cy="${centerY}" r="${badgeSize / 2}" fill="${config.logoBadgeColor}"/>`;
    } else if (config.logoBadgeShape === 'rounded') {
      const rx = Math.round(badgeSize * 0.24);
      badge = `<rect x="${badgeX}" y="${badgeY}" width="${badgeSize}" height="${badgeSize}" rx="${rx}" fill="${config.logoBadgeColor}"/>`;
    }
    logoMarkup = `${badge}<image href="${config.logoDataUrl}" x="${logoX}" y="${logoY}" width="${logoDim}" height="${logoDim}" preserveAspectRatio="xMidYMid meet"/>`;
  }

  // Optional bottom text markup
  let labelMarkup = '';
  if (m.hasLabel) {
    const textColor = config.useFgGradient ? config.fgGradStart : config.fgColor;
    labelMarkup = `<text x="${m.cardX + m.cardW / 2}" y="${m.labelCenterY}" text-anchor="middle" dominant-baseline="central" font-family="Inter, system-ui, -apple-system, sans-serif" font-weight="600" font-size="${m.labelFontSize}" fill="${textColor}">${escapeXml(config.bottomLabel.trim())}</text>`;
  }

  const finalSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${
    outerDefs ? `<defs>${outerDefs}</defs>` : ''
  }${outerFill}${cardMarkup}<g transform="translate(${m.qrX}, ${m.qrY})">${qrInner}</g>${logoMarkup}${labelMarkup}</svg>`;

  const finalBlob = new Blob([finalSvg], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(finalBlob, filename);
}
