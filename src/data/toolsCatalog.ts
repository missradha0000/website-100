export type MainCategory =
  | 'PDF Tools'
  | 'Image Tools'
  | 'Text & Viral Tools'
  | 'QR & Barcode Tools'
  | 'Utility & Daily Tools';

export type ToolStatus = 'live' | 'frontend-ready';

export interface CatalogTool {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  mainCategory: MainCategory;
  subCategory: string;
  status: ToolStatus;
  icon: string;
  accept?: string;
  acceptLabel?: string;
  multiple?: boolean;
  isTextInputTool?: boolean;
  /** True for tools whose client-side processing engine is already wired live */
  hasWorkingEngine?: boolean;
}

export interface MainCategoryMeta {
  name: MainCategory;
  shortLabel: string;
  description: string;
  hex: string;
  textClass: string;
  iconBoxClass: string;
  solidIconBoxClass: string;
  activeTabClass: string;
  hoverBorderClass: string;
  dotBgClass: string;
  subCategories: string[];
}

export const MAIN_CATEGORIES: MainCategoryMeta[] = [
  {
    name: 'PDF Tools',
    shortLabel: 'PDF Tools',
    description: 'Edit text, merge, split, compress, sign, and convert PDF documents locally.',
    hex: '#E53935',
    textClass: 'text-[#F87171]',
    iconBoxClass: 'bg-[#E53935]/15 border-[#E53935]/35',
    solidIconBoxClass: 'bg-[#E53935] text-white',
    activeTabClass: 'bg-[#E53935] text-white border-[#E53935]',
    hoverBorderClass: 'hover:border-[#E53935]/70',
    dotBgClass: 'bg-[#E53935]',
    subCategories: [
      'Compress & Optimize',
      'PDF Converters',
      'Merge, Split & Organize',
      'Edit & Security',
    ],
  },
  {
    name: 'Image Tools',
    shortLabel: 'Image Tools',
    description: 'Compress, resize, crop, convert, and style photos directly inside your browser.',
    hex: '#F5B400',
    textClass: 'text-[#FACC15]',
    iconBoxClass: 'bg-[#F5B400]/15 border-[#F5B400]/35',
    solidIconBoxClass: 'bg-[#F5B400] text-[#141414]',
    activeTabClass: 'bg-[#F5B400] text-[#141414] border-[#F5B400]',
    hoverBorderClass: 'hover:border-[#F5B400]/70',
    dotBgClass: 'bg-[#F5B400]',
    subCategories: [
      'Compress & Optimize',
      'Resize, Crop & Rotate',
      'Image Converters',
      'Edit & Filters',
    ],
  },
  {
    name: 'Text & Viral Tools',
    shortLabel: 'Text & Viral',
    description: 'Fancy social text generators, case converters, line cleaners, and word counters.',
    hex: '#1D8FE1',
    textClass: 'text-[#60A5FA]',
    iconBoxClass: 'bg-[#1D8FE1]/15 border-[#1D8FE1]/35',
    solidIconBoxClass: 'bg-[#1D8FE1] text-white',
    activeTabClass: 'bg-[#1D8FE1] text-white border-[#1D8FE1]',
    hoverBorderClass: 'hover:border-[#1D8FE1]/70',
    dotBgClass: 'bg-[#1D8FE1]',
    subCategories: [
      'Viral & Social Text',
      'Case & Formatting',
      'Count, Extract & Compare',
    ],
  },
  {
    name: 'QR & Barcode Tools',
    shortLabel: 'QR & Barcode',
    description: 'Create custom QR codes, generate retail barcodes, and scan codes privately in your browser.',
    hex: '#2E9E45',
    textClass: 'text-[#4ADE80]',
    iconBoxClass: 'bg-[#2E9E45]/15 border-[#2E9E45]/35',
    solidIconBoxClass: 'bg-[#2E9E45] text-white',
    activeTabClass: 'bg-[#2E9E45] text-white border-[#2E9E45]',
    hoverBorderClass: 'hover:border-[#2E9E45]/70',
    dotBgClass: 'bg-[#2E9E45]',
    subCategories: ['Generators & Scanners'],
  },
  {
    name: 'Utility & Daily Tools',
    shortLabel: 'Utility & Daily',
    description: 'Everyday calculators, unit converters, JSON formatters, and privacy generators.',
    hex: '#8E24AA',
    textClass: 'text-[#C084FC]',
    iconBoxClass: 'bg-[#8E24AA]/15 border-[#8E24AA]/35',
    solidIconBoxClass: 'bg-[#8E24AA] text-white',
    activeTabClass: 'bg-[#8E24AA] text-white border-[#8E24AA]',
    hoverBorderClass: 'hover:border-[#8E24AA]/70',
    dotBgClass: 'bg-[#8E24AA]',
    subCategories: [
      'Calculators',
      'Converters',
      'Generators & Dev/Privacy Helpers',
    ],
  },
];

export function getMainCategoryMeta(cat: MainCategory): MainCategoryMeta {
  return MAIN_CATEGORIES.find((m) => m.name === cat) ?? MAIN_CATEGORIES[0];
}

export const TOOLS_CATALOG: CatalogTool[] = [
  // =========================================================================
  // 1. PDF TOOLS (24)
  // =========================================================================
  // Compress & Optimize (4)
  {
    id: 'compress-pdf',
    slug: 'compress-pdf',
    name: 'Compress PDF',
    shortDescription: 'Reduce PDF file size locally with lossless cleanup or visual compression.',
    mainCategory: 'PDF Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'zap',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'pdf-size-reducer-kb',
    slug: 'pdf-size-reducer-kb',
    name: 'PDF Size Reducer to KB',
    shortDescription: 'Target a specific file size in KB for government portals and email forms.',
    mainCategory: 'PDF Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'minimize-2',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },
  {
    id: 'optimize-pdf-web',
    slug: 'optimize-pdf-web',
    name: 'Optimize PDF for Web',
    shortDescription: 'Linearize and clean document streams for faster online viewing.',
    mainCategory: 'PDF Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'gauge',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },
  {
    id: 'grayscale-pdf',
    slug: 'grayscale-pdf',
    name: 'Grayscale PDF',
    shortDescription: 'Convert color PDF pages into ink-saving black and white documents.',
    mainCategory: 'PDF Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'contrast',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },

  // PDF Converters (5)
  {
    id: 'image-to-pdf',
    slug: 'image-to-pdf',
    name: 'Image to PDF',
    shortDescription: 'Combine JPG, PNG, and WebP photos into a clean print-ready PDF.',
    mainCategory: 'PDF Tools',
    subCategory: 'PDF Converters',
    status: 'frontend-ready',
    icon: 'image',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    acceptLabel: 'JPG, PNG, or WebP images',
    multiple: true,
    hasWorkingEngine: true,
  },
  {
    id: 'pdf-to-images',
    slug: 'pdf-to-images',
    name: 'PDF to Images',
    shortDescription: 'Render every PDF page into high-resolution PNG or JPG image files.',
    mainCategory: 'PDF Tools',
    subCategory: 'PDF Converters',
    status: 'frontend-ready',
    icon: 'file-image',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'word-to-pdf',
    slug: 'word-to-pdf',
    name: 'Word to PDF',
    shortDescription: 'Turn DOCX documents into clean, universally readable PDF files.',
    mainCategory: 'PDF Tools',
    subCategory: 'PDF Converters',
    status: 'frontend-ready',
    icon: 'file-text',
    accept: '.doc,.docx',
    acceptLabel: 'Word document (.docx)',
  },
  {
    id: 'excel-to-pdf',
    slug: 'excel-to-pdf',
    name: 'Excel to PDF',
    shortDescription: 'Export spreadsheet tables into neatly formatted PDF pages.',
    mainCategory: 'PDF Tools',
    subCategory: 'PDF Converters',
    status: 'frontend-ready',
    icon: 'table',
    accept: '.xls,.xlsx,.csv',
    acceptLabel: 'Spreadsheet (.xlsx, .csv)',
  },
  {
    id: 'html-to-pdf',
    slug: 'html-to-pdf',
    name: 'HTML to PDF',
    shortDescription: 'Convert clean HTML snippets or web templates into printable PDFs.',
    mainCategory: 'PDF Tools',
    subCategory: 'PDF Converters',
    status: 'frontend-ready',
    icon: 'file-code',
    accept: '.html,.htm',
    acceptLabel: 'HTML file or snippet',
  },
  {
    id: 'pdf-to-text',
    slug: 'pdf-to-text',
    name: 'PDF to Text',
    shortDescription: 'Extract clean, searchable plain text from any PDF document locally.',
    mainCategory: 'PDF Tools',
    subCategory: 'PDF Converters',
    status: 'frontend-ready',
    icon: 'file-text',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },

  // Merge, Split & Organize (6)
  {
    id: 'merge-pdf',
    slug: 'merge-pdf',
    name: 'Merge PDF',
    shortDescription: 'Combine multiple PDF files into one document in your preferred order.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'live',
    icon: 'layers',
    accept: '.pdf,application/pdf',
    acceptLabel: 'Multiple PDF files',
    multiple: true,
    hasWorkingEngine: true,
  },
  {
    id: 'split-pdf',
    slug: 'split-pdf',
    name: 'Split PDF',
    shortDescription: 'Extract custom page ranges or break every page into separate PDFs.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'frontend-ready',
    icon: 'scissors',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'rotate-pdf',
    slug: 'rotate-pdf',
    name: 'Rotate PDF',
    shortDescription: 'Rotate individual pages or the entire document by 90°, 180°, or 270°.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'frontend-ready',
    icon: 'rotate-cw',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'organize-pages',
    slug: 'organize-pages',
    name: 'Organize PDF Pages',
    shortDescription: 'Reorder, duplicate, rotate, and delete pages in one visual grid.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'frontend-ready',
    icon: 'layout-grid',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'delete-pages',
    slug: 'delete-pages',
    name: 'Delete PDF Pages',
    shortDescription: 'Visually inspect thumbnails and strip unwanted pages from a PDF.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'frontend-ready',
    icon: 'trash-2',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'extract-pages',
    slug: 'extract-pages',
    name: 'Extract PDF Pages',
    shortDescription: 'Select specific pages visually and save them as a standalone PDF.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'frontend-ready',
    icon: 'file-output',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'crop-pdf',
    slug: 'crop-pdf',
    name: 'Crop PDF',
    shortDescription: 'Trim excess white margins and frame PDF pages cleanly for reading or print.',
    mainCategory: 'PDF Tools',
    subCategory: 'Merge, Split & Organize',
    status: 'frontend-ready',
    icon: 'crop',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },

  // Edit & Security (5)
  {
    id: 'edit-pdf-text',
    slug: 'edit-pdf-text',
    name: 'Edit PDF Text',
    shortDescription: 'Click any detected text block and edit inline with auto-matched font styling.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'type',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'sign-pdf',
    slug: 'sign-pdf',
    name: 'Sign PDF',
    shortDescription: 'Draw or type your signature and place it accurately onto any PDF page.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'pen-tool',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'add-watermark',
    slug: 'add-watermark',
    name: 'Add Watermark',
    shortDescription: 'Stamp customizable text watermarks with angle, size, and opacity controls.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'droplet',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'page-numbers',
    slug: 'page-numbers',
    name: 'Page Numbers',
    shortDescription: 'Insert crisp sequential page numbers at top or bottom page margins.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'hash',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'header-footer',
    slug: 'header-footer',
    name: 'Header & Footer',
    shortDescription: 'Add custom titles, dates, or page counters across every PDF page.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'align-justify',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
    hasWorkingEngine: true,
  },
  {
    id: 'protect-pdf',
    slug: 'protect-pdf',
    name: 'Protect PDF',
    shortDescription: 'Lock PDF documents with password encryption right inside your browser.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'lock',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },
  {
    id: 'unlock-pdf',
    slug: 'unlock-pdf',
    name: 'Unlock PDF',
    shortDescription: 'Remove password restrictions from PDF files you are authorized to open.',
    mainCategory: 'PDF Tools',
    subCategory: 'Edit & Security',
    status: 'frontend-ready',
    icon: 'unlock',
    accept: '.pdf,application/pdf',
    acceptLabel: 'PDF file',
  },

  // =========================================================================
  // 2. IMAGE TOOLS (24)
  // =========================================================================
  // Compress & Optimize (4)
  {
    id: 'compress-image',
    slug: 'compress-image',
    name: 'Compress Image',
    shortDescription: 'Shrink JPG, PNG, and WebP file sizes locally with visual quality control.',
    mainCategory: 'Image Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'minimize-2',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'reduce-image-kb',
    slug: 'reduce-image-kb',
    name: 'Reduce Image to KB',
    shortDescription: 'Compress passport photos and documents to 20KB, 50KB, or 100KB limits.',
    mainCategory: 'Image Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'zap',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'strip-exif-metadata',
    slug: 'strip-exif-metadata',
    name: 'Remove EXIF Metadata',
    shortDescription: 'Scrub GPS location, camera model, and hidden timestamps from photos.',
    mainCategory: 'Image Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'shield-off',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'image-dpi-changer',
    slug: 'image-dpi-changer',
    name: 'Image DPI Changer',
    shortDescription: 'Adjust print resolution metadata to 72, 150, 300, or 600 DPI locally.',
    mainCategory: 'Image Tools',
    subCategory: 'Compress & Optimize',
    status: 'frontend-ready',
    icon: 'sliders',
    accept: 'image/jpeg,image/png',
    acceptLabel: 'JPG or PNG image',
  },

  // Resize, Crop & Rotate (5)
  {
    id: 'resize-image',
    slug: 'resize-image',
    name: 'Resize Image',
    shortDescription: 'Scale photos by exact pixels or percentage while locking aspect ratio.',
    mainCategory: 'Image Tools',
    subCategory: 'Resize, Crop & Rotate',
    status: 'frontend-ready',
    icon: 'maximize-2',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'crop-image',
    slug: 'crop-image',
    name: 'Crop Image',
    shortDescription: 'Trim photos freeform or with 1:1, 4:3, 16:9, and 9:16 aspect presets.',
    mainCategory: 'Image Tools',
    subCategory: 'Resize, Crop & Rotate',
    status: 'frontend-ready',
    icon: 'crop',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'rotate-flip-image',
    slug: 'rotate-flip-image',
    name: 'Rotate & Flip Image',
    shortDescription: 'Rotate photos in 90° steps or mirror horizontally and vertically.',
    mainCategory: 'Image Tools',
    subCategory: 'Resize, Crop & Rotate',
    status: 'frontend-ready',
    icon: 'flip-horizontal',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'social-media-resizer',
    slug: 'social-media-resizer',
    name: 'Social Media Image Resizer',
    shortDescription: 'Resize graphics for Instagram, YouTube thumbnails, LinkedIn, and X.',
    mainCategory: 'Image Tools',
    subCategory: 'Resize, Crop & Rotate',
    status: 'frontend-ready',
    icon: 'smartphone',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'circle-image-cropper',
    slug: 'circle-image-cropper',
    name: 'Circle Avatar Cropper',
    shortDescription: 'Crop profile pictures into crisp circular PNGs with transparent edges.',
    mainCategory: 'Image Tools',
    subCategory: 'Resize, Crop & Rotate',
    status: 'frontend-ready',
    icon: 'circle',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'passport-photo-maker',
    slug: 'passport-photo-maker',
    name: 'Passport Photo Maker',
    shortDescription: 'Format ID and passport photos into print-ready A4 or 4×6 sheets locally.',
    mainCategory: 'Image Tools',
    subCategory: 'Resize, Crop & Rotate',
    status: 'frontend-ready',
    icon: 'contact',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'Portrait photo (JPG, PNG, WebP)',
  },

  // Image Converters (6)
  {
    id: 'png-to-jpg',
    slug: 'png-to-jpg',
    name: 'PNG to JPG Converter',
    shortDescription: 'Convert bulky PNG images into compact JPG files with clean background fill.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'refresh-cw',
    accept: 'image/png,.png',
    acceptLabel: 'PNG image',
  },
  {
    id: 'jpg-to-png',
    slug: 'jpg-to-png',
    name: 'JPG to PNG Converter',
    shortDescription: 'Turn JPG photographs into lossless PNG format locally in your browser.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'refresh-cw',
    accept: 'image/jpeg,.jpg,.jpeg',
    acceptLabel: 'JPG or JPEG image',
  },
  {
    id: 'webp-to-png',
    slug: 'webp-to-png',
    name: 'WebP to PNG Converter',
    shortDescription: 'Convert WebP downloads into universally supported PNG files.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'file-image',
    accept: 'image/webp,.webp',
    acceptLabel: 'WebP image',
  },
  {
    id: 'image-to-webp',
    slug: 'image-to-webp',
    name: 'Image to WebP Converter',
    shortDescription: 'Convert PNG and JPG assets into ultra-fast modern WebP images.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'image',
    accept: 'image/jpeg,image/png',
    acceptLabel: 'JPG or PNG image',
  },
  {
    id: 'svg-to-png',
    slug: 'svg-to-png',
    name: 'SVG to PNG Converter',
    shortDescription: 'Rasterize vector SVG icons and logos into sharp high-DPI PNG files.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'shapes',
    accept: 'image/svg+xml,.svg',
    acceptLabel: 'SVG vector file',
  },
  {
    id: 'image-to-base64',
    slug: 'image-to-base64',
    name: 'Image to Base64',
    shortDescription: 'Encode any image into an inline Data URI string for HTML and CSS.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'binary',
    accept: 'image/*',
    acceptLabel: 'Any image file',
  },
  {
    id: 'favicon-generator',
    slug: 'favicon-generator',
    name: 'Favicon Generator',
    shortDescription: 'Turn any logo into crisp multi-size ICO and PNG website favicons offline.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'shapes',
    accept: 'image/png,image/jpeg,image/svg+xml,image/webp',
    acceptLabel: 'PNG, SVG, JPG, or WebP logo',
  },
  {
    id: 'heic-to-jpg',
    slug: 'heic-to-jpg',
    name: 'HEIC to JPG Converter',
    shortDescription: 'Convert iPhone HEIC photos into universally compatible JPG files locally.',
    mainCategory: 'Image Tools',
    subCategory: 'Image Converters',
    status: 'frontend-ready',
    icon: 'refresh-cw',
    accept: '.heic,.heif,image/heic,image/heif',
    acceptLabel: 'HEIC or HEIF photo',
  },

  // Edit & Filters (5)
  {
    id: 'image-watermark',
    slug: 'image-watermark',
    name: 'Add Watermark to Image',
    shortDescription: 'Stamp text or logo watermarks onto photos with custom opacity and position.',
    mainCategory: 'Image Tools',
    subCategory: 'Edit & Filters',
    status: 'frontend-ready',
    icon: 'droplet',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'blur-pixelate-image',
    slug: 'blur-pixelate-image',
    name: 'Blur & Pixelate Image',
    shortDescription: 'Hide faces, license plates, or private info on screenshots locally.',
    mainCategory: 'Image Tools',
    subCategory: 'Edit & Filters',
    status: 'frontend-ready',
    icon: 'eye-off',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'image-filters',
    slug: 'image-filters',
    name: 'Photo Filters & Adjustments',
    shortDescription: 'Fine-tune brightness, contrast, saturation, grayscale, and vintage tones.',
    mainCategory: 'Image Tools',
    subCategory: 'Edit & Filters',
    status: 'frontend-ready',
    icon: 'sparkles',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'meme-generator',
    slug: 'meme-generator',
    name: 'Meme Generator',
    shortDescription: 'Add classic top and bottom captions onto any image with crisp outlines.',
    mainCategory: 'Image Tools',
    subCategory: 'Edit & Filters',
    status: 'frontend-ready',
    icon: 'smile',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'color-palette-extractor',
    slug: 'color-palette-extractor',
    name: 'Image Color Palette Extractor',
    shortDescription: 'Extract dominant HEX and RGB color palettes from any uploaded photo.',
    mainCategory: 'Image Tools',
    subCategory: 'Edit & Filters',
    status: 'frontend-ready',
    icon: 'palette',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'JPG, PNG, or WebP image',
  },
  {
    id: 'image-collage-maker',
    slug: 'image-collage-maker',
    name: 'Photo Collage Maker',
    shortDescription: 'Combine multiple photos into clean grid collages with custom spacing.',
    mainCategory: 'Image Tools',
    subCategory: 'Edit & Filters',
    status: 'frontend-ready',
    icon: 'grid-2x2',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'Multiple JPG, PNG, or WebP photos',
    multiple: true,
  },

  // =========================================================================
  // 3. TEXT & VIRAL TOOLS (23)
  // =========================================================================
  // Viral & Social Text (7)
  {
    id: 'stylish-font-generator',
    slug: 'stylish-font-generator',
    name: 'Stylish Font Generator',
    shortDescription: 'Turn plain words into bold, cursive, gothic, and aesthetic Unicode fonts.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'sparkles',
    isTextInputTool: true,
  },
  {
    id: 'fancy-bio-maker',
    slug: 'fancy-bio-maker',
    name: 'Fancy Bio Text Maker',
    shortDescription: 'Style eye-catching bios and display names for Instagram, X, and gaming.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'at-sign',
    isTextInputTool: true,
  },
  {
    id: 'glitch-zalgo-text',
    slug: 'glitch-zalgo-text',
    name: 'Glitch & Zalgo Text',
    shortDescription: 'Generate creepy, distorted glitch Unicode text with adjustable intensity.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'zap',
    isTextInputTool: true,
  },
  {
    id: 'invisible-blank-text',
    slug: 'invisible-blank-text',
    name: 'Invisible Blank Text',
    shortDescription: 'Copy invisible empty Unicode characters for blank messages and bios.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'ghost',
    isTextInputTool: true,
  },
  {
    id: 'upside-down-text',
    slug: 'upside-down-text',
    name: 'Upside Down Text Flipper',
    shortDescription: 'Flip any sentence upside down or backwards for fun social posts.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'flip-vertical',
    isTextInputTool: true,
  },
  {
    id: 'text-repeater',
    slug: 'text-repeater',
    name: 'Text Repeater',
    shortDescription: 'Repeat any word, emoji, or phrase up to thousands of times in one click.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'repeat',
    isTextInputTool: true,
  },
  {
    id: 'instagram-caption-spacer',
    slug: 'instagram-caption-spacer',
    name: 'Caption Line Break Spacer',
    shortDescription: 'Format clean line breaks for Instagram and LinkedIn captions without dots.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Viral & Social Text',
    status: 'frontend-ready',
    icon: 'align-left',
    isTextInputTool: true,
  },

  // Case & Formatting (6)
  {
    id: 'case-converter',
    slug: 'case-converter',
    name: 'Case Converter',
    shortDescription: 'Convert text between UPPERCASE, lowercase, Title Case, camelCase, and snake_case.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'case-sensitive',
    isTextInputTool: true,
  },
  {
    id: 'remove-extra-spaces',
    slug: 'remove-extra-spaces',
    name: 'Remove Extra Spaces',
    shortDescription: 'Strip double spaces, tabs, and trailing blanks from messy copied text.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'eraser',
    isTextInputTool: true,
  },
  {
    id: 'remove-duplicate-lines',
    slug: 'remove-duplicate-lines',
    name: 'Remove Duplicate Lines',
    shortDescription: 'Deduplicate email lists, keywords, or pasted rows instantly in browser.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'list-filter',
    isTextInputTool: true,
  },
  {
    id: 'sort-lines',
    slug: 'sort-lines',
    name: 'Sort Lines A–Z',
    shortDescription: 'Sort text lines alphabetically, in reverse, by length, or randomly.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'arrow-up-down',
    isTextInputTool: true,
  },
  {
    id: 'text-to-pdf',
    slug: 'text-to-pdf',
    name: 'Text to PDF',
    shortDescription: 'Turn plain text notes or .txt files into a cleanly formatted PDF.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'file-text',
    accept: '.txt,text/plain',
    acceptLabel: 'TXT file or type directly',
    isTextInputTool: true,
    hasWorkingEngine: true,
  },
  {
    id: 'markdown-to-pdf',
    slug: 'markdown-to-pdf',
    name: 'Markdown to PDF',
    shortDescription: 'Convert Markdown headings, lists, and quotes into a polished PDF.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'file-code',
    accept: '.md,.markdown,.txt',
    acceptLabel: 'Markdown file or paste directly',
    isTextInputTool: true,
    hasWorkingEngine: true,
  },
  {
    id: 'markdown-previewer',
    slug: 'markdown-previewer',
    name: 'Markdown Live Editor',
    shortDescription: 'Write Markdown with real-time formatted preview and clean HTML export.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'file-code',
    isTextInputTool: true,
  },
  {
    id: 'slug-generator',
    slug: 'slug-generator',
    name: 'URL Slug Generator',
    shortDescription: 'Convert titles and headlines into clean, SEO-friendly URL slugs instantly.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Case & Formatting',
    status: 'frontend-ready',
    icon: 'link',
    isTextInputTool: true,
  },

  // Count, Extract & Compare (7)
  {
    id: 'word-counter',
    slug: 'word-counter',
    name: 'Word & Character Counter',
    shortDescription: 'Count words, characters, sentences, and paragraphs live as you type.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'hash',
    isTextInputTool: true,
  },
  {
    id: 'reading-time-calculator',
    slug: 'reading-time-calculator',
    name: 'Reading Time Estimator',
    shortDescription: 'Calculate exact reading and speaking duration for blogs and scripts.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'clock',
    isTextInputTool: true,
  },
  {
    id: 'extract-emails',
    slug: 'extract-emails',
    name: 'Email Extractor',
    shortDescription: 'Pull every unique email address out of raw text or pasted logs locally.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'mail',
    isTextInputTool: true,
  },
  {
    id: 'extract-urls',
    slug: 'extract-urls',
    name: 'URL & Link Extractor',
    shortDescription: 'Find and export all web links buried inside long documents or HTML.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'link',
    isTextInputTool: true,
  },
  {
    id: 'text-diff-checker',
    slug: 'text-diff-checker',
    name: 'Text Diff Checker',
    shortDescription: 'Compare two versions of text side-by-side and highlight every change.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'git-compare',
    isTextInputTool: true,
  },
  {
    id: 'find-replace-text',
    slug: 'find-replace-text',
    name: 'Find & Replace Text',
    shortDescription: 'Run bulk search and replace across large text blocks with Regex support.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'search',
    isTextInputTool: true,
  },
  {
    id: 'reverse-text',
    slug: 'reverse-text',
    name: 'Reverse Text & Words',
    shortDescription: 'Reverse characters, word order, or line sequence in a single click.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'undo-2',
    isTextInputTool: true,
  },
  {
    id: 'text-to-speech',
    slug: 'text-to-speech',
    name: 'Text to Speech Reader',
    shortDescription: 'Listen to pasted articles, study notes, or scripts using browser voices.',
    mainCategory: 'Text & Viral Tools',
    subCategory: 'Count, Extract & Compare',
    status: 'frontend-ready',
    icon: 'volume-2',
    isTextInputTool: true,
  },

  // =========================================================================
  // 4. QR & BARCODE TOOLS (3)
  // =========================================================================
  {
    id: 'qr-generator',
    slug: 'qr-generator',
    name: 'QR Code Generator',
    shortDescription:
      'Generate custom scannable QR codes for links, text, UPI, Wi-Fi, logos, and photo backgrounds.',
    mainCategory: 'QR & Barcode Tools',
    subCategory: 'Generators & Scanners',
    status: 'live',
    icon: 'qr-code',
    isTextInputTool: true,
    hasWorkingEngine: true,
  },
  {
    id: 'barcode-generator',
    slug: 'barcode-generator',
    name: 'Barcode Generator',
    shortDescription:
      'Create crisp Code 128, EAN-13, UPC-A, Code 39, and ISBN barcodes ready for print.',
    mainCategory: 'QR & Barcode Tools',
    subCategory: 'Generators & Scanners',
    status: 'frontend-ready',
    icon: 'barcode',
    isTextInputTool: true,
  },
  {
    id: 'qr-barcode-scanner',
    slug: 'qr-barcode-scanner',
    name: 'QR & Barcode Scanner',
    shortDescription:
      'Decode QR codes and retail barcodes from uploaded images or live camera locally.',
    mainCategory: 'QR & Barcode Tools',
    subCategory: 'Generators & Scanners',
    status: 'frontend-ready',
    icon: 'scan-line',
    accept: 'image/jpeg,image/png,image/webp',
    acceptLabel: 'Image containing a QR code or barcode',
  },

  // =========================================================================
  // 5. UTILITY & DAILY TOOLS (26)
  // =========================================================================
  // Calculators (7)
  {
    id: 'age-calculator',
    slug: 'age-calculator',
    name: 'Age Calculator',
    shortDescription: 'Calculate exact age in years, months, days, and next birthday countdown.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'live',
    icon: 'calendar',
    isTextInputTool: true,
    hasWorkingEngine: true,
  },
  {
    id: 'percentage-calculator',
    slug: 'percentage-calculator',
    name: 'Percentage Calculator',
    shortDescription: 'Compute percentage increase, decrease, ratios, and mark totals quickly.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'percent',
    isTextInputTool: true,
  },
  {
    id: 'emi-calculator',
    slug: 'emi-calculator',
    name: 'EMI Loan Calculator',
    shortDescription: 'Estimate monthly loan installments, total interest, and repayment split.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'calculator',
    isTextInputTool: true,
  },
  {
    id: 'gst-calculator',
    slug: 'gst-calculator',
    name: 'GST & Tax Calculator',
    shortDescription: 'Add or remove GST (5%, 12%, 18%, 28%) cleanly for invoices and billing.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'receipt',
    isTextInputTool: true,
  },
  {
    id: 'bmi-calculator',
    slug: 'bmi-calculator',
    name: 'BMI Calculator',
    shortDescription: 'Check Body Mass Index using metric or imperial height and weight.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'activity',
    isTextInputTool: true,
  },
  {
    id: 'discount-calculator',
    slug: 'discount-calculator',
    name: 'Discount & Sale Calculator',
    shortDescription: 'Calculate final sale prices and exact savings after stacked discounts.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'tag',
    isTextInputTool: true,
  },
  {
    id: 'date-difference',
    slug: 'date-difference',
    name: 'Date Difference Calculator',
    shortDescription: 'Count exact days, weeks, and working days between any two dates.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'calendar-range',
    isTextInputTool: true,
  },
  {
    id: 'compound-interest-calculator',
    slug: 'compound-interest-calculator',
    name: 'Compound Interest Calculator',
    shortDescription: 'Project savings, SIP, and investment returns with yearly compounding charts.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'trending-up',
    isTextInputTool: true,
  },
  {
    id: 'tip-split-calculator',
    slug: 'tip-split-calculator',
    name: 'Bill & Tip Splitter',
    shortDescription: 'Divide restaurant bills, taxes, and tips evenly across any group size.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Calculators',
    status: 'frontend-ready',
    icon: 'receipt',
    isTextInputTool: true,
  },

  // Converters (6)
  {
    id: 'unit-converter',
    slug: 'unit-converter',
    name: 'Length, Weight & Temp Converter',
    shortDescription: 'Switch seamlessly between metric and imperial measurements in browser.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'ruler',
    isTextInputTool: true,
  },
  {
    id: 'file-size-converter',
    slug: 'file-size-converter',
    name: 'File Size Converter',
    shortDescription: 'Convert Bytes, KB, MB, GB, and TB accurately with tabular alignment.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'hard-drive',
    isTextInputTool: true,
  },
  {
    id: 'color-converter',
    slug: 'color-converter',
    name: 'Color Converter (HEX/RGB/HSL)',
    shortDescription: 'Pick colors, convert CSS formats, and verify WCAG text contrast.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'palette',
    isTextInputTool: true,
  },
  {
    id: 'timestamp-converter',
    slug: 'timestamp-converter',
    name: 'Unix Timestamp Converter',
    shortDescription: 'Convert epoch seconds and milliseconds to local and UTC date strings.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'clock',
    isTextInputTool: true,
  },
  {
    id: 'roman-numeral-converter',
    slug: 'roman-numeral-converter',
    name: 'Roman Numeral Converter',
    shortDescription: 'Translate numbers to Roman numerals and decode Roman dates cleanly.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'hash',
    isTextInputTool: true,
  },
  {
    id: 'number-base-converter',
    slug: 'number-base-converter',
    name: 'Binary / Hex / Decimal Converter',
    shortDescription: 'Convert integers across Binary, Octal, Decimal, and Hexadecimal.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'binary',
    isTextInputTool: true,
  },
  {
    id: 'timezone-converter',
    slug: 'timezone-converter',
    name: 'World Time Zone Converter',
    shortDescription: 'Compare meeting schedules accurately across global cities and UTC offsets.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'globe',
    isTextInputTool: true,
  },
  {
    id: 'csv-to-json',
    slug: 'csv-to-json',
    name: 'CSV to JSON Converter',
    shortDescription: 'Transform CSV spreadsheets into clean JSON arrays and back offline.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Converters',
    status: 'frontend-ready',
    icon: 'table',
    isTextInputTool: true,
  },

  // Generators & Dev/Privacy Helpers (7)
  {
    id: 'password-generator',
    slug: 'password-generator',
    name: 'Strong Password Generator',
    shortDescription: 'Create cryptographically random passwords locally via Web Crypto.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'key-round',
    isTextInputTool: true,
  },
  {
    id: 'uuid-generator',
    slug: 'uuid-generator',
    name: 'UUID v4 Generator',
    shortDescription: 'Generate unique v4 UUIDs individually or in clean copy-ready batches.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'fingerprint',
    isTextInputTool: true,
  },
  {
    id: 'json-formatter',
    slug: 'json-formatter',
    name: 'JSON Formatter & Validator',
    shortDescription: 'Pretty-print, minify, and check syntax on JSON payloads offline.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'braces',
    isTextInputTool: true,
  },
  {
    id: 'base64-encoder',
    slug: 'base64-encoder',
    name: 'Base64 Encoder / Decoder',
    shortDescription: 'Encode UTF-8 text to Base64 or decode Base64 strings safely.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'code-2',
    isTextInputTool: true,
  },
  {
    id: 'url-encoder',
    slug: 'url-encoder',
    name: 'URL Encoder / Decoder',
    shortDescription: 'Escape query strings and decode percent-encoded URLs cleanly.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'link',
    isTextInputTool: true,
  },
  {
    id: 'sha256-hash',
    slug: 'sha256-hash',
    name: 'SHA-256 Hash Generator',
    shortDescription: 'Compute SHA-256 and SHA-512 checksums for text or files locally.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'shield-check',
    isTextInputTool: true,
  },
  {
    id: 'lorem-ipsum-generator',
    slug: 'lorem-ipsum-generator',
    name: 'Lorem Ipsum Generator',
    shortDescription: 'Generate clean placeholder paragraphs, sentences, or word lists.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'align-left',
    isTextInputTool: true,
  },
  {
    id: 'regex-tester',
    slug: 'regex-tester',
    name: 'Regex Tester & Debugger',
    shortDescription: 'Test regular expressions live with highlighted matches and capture groups.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'search',
    isTextInputTool: true,
  },
  {
    id: 'jwt-decoder',
    slug: 'jwt-decoder',
    name: 'JWT Token Decoder',
    shortDescription: 'Inspect JSON Web Token headers, payloads, and expiry timestamps safely.',
    mainCategory: 'Utility & Daily Tools',
    subCategory: 'Generators & Dev/Privacy Helpers',
    status: 'frontend-ready',
    icon: 'key-round',
    isTextInputTool: true,
  },
];

export function getCatalogToolBySlug(slug: string): CatalogTool {
  return TOOLS_CATALOG.find((t) => t.slug === slug || t.id === slug) ?? TOOLS_CATALOG[0];
}

export function getCatalogToolsByCategory(cat: MainCategory): CatalogTool[] {
  return TOOLS_CATALOG.filter((t) => t.mainCategory === cat);
}

export function getRelatedCatalogTools(tool: CatalogTool, limit = 4): CatalogTool[] {
  const sameSub = TOOLS_CATALOG.filter(
    (t) => t.id !== tool.id && t.mainCategory === tool.mainCategory && t.subCategory === tool.subCategory
  );
  const sameMain = TOOLS_CATALOG.filter(
    (t) => t.id !== tool.id && t.mainCategory === tool.mainCategory && t.subCategory !== tool.subCategory
  );
  return [...sameSub, ...sameMain].slice(0, limit);
}

export interface GeneratedToolContent {
  steps: [
    { title: string; description: string },
    { title: string; description: string },
    { title: string; description: string },
    { title: string; description: string },
  ];
  plainDescription: string;
  aboutParagraphs: string[];
  faqs: { question: string; answer: string }[];
}

const CATEGORY_SEO_DETAILS: Record<
  MainCategory,
  {
    workflowSummary: string;
    audienceAndUseCases: string;
    qualityHighlight: string;
  }
> = {
  'PDF Tools': {
    workflowSummary:
      'handle everyday document workflows cleanly without installing heavy desktop PDF editors or relying on slow cloud converters',
    audienceAndUseCases:
      'Whether you are preparing job applications, office reports, invoices, academic assignments, scanned forms, or print-ready documents, this tool keeps your layout crisp and predictable from start to finish',
    qualityHighlight:
      'All page handling, formatting, and export actions run directly in local browser memory so sensitive contracts, bank statements, and personal records remain completely private',
  },
  'Image Tools': {
    workflowSummary:
      'prepare sharp, lightweight, and properly formatted visuals directly in your browser without complex photo editing suites',
    audienceAndUseCases:
      'Ideal for bloggers, e-commerce sellers, students, designers, and social media creators who need fast image adjustments for websites, online forms, thumbnails, product listings, and everyday sharing',
    qualityHighlight:
      'Every adjustment is rendered locally on your device so you get fast previews, clean output quality, and full control over file size and format with zero server uploads',
  },
  'Text & Viral Tools': {
    workflowSummary:
      'write, style, clean, and organize text instantly for social profiles, posts, documents, and web content without manual retyping',
    audienceAndUseCases:
      'Built for creators, marketers, writers, students, and developers preparing Instagram bios, YouTube titles, captions, clean notes, or structured copy that is ready to copy and paste anywhere',
    qualityHighlight:
      'Because formatting and analysis happen in real time inside your browser tab, you can test variations freely, inspect exact counts or changes, and keep draft notes strictly private',
  },
  'QR & Barcode Tools': {
    workflowSummary:
      'create, customize, verify, and decode reliable scannable codes directly in your browser with zero tracking redirects or expiring links',
    audienceAndUseCases:
      'Useful for small businesses, retail packaging, restaurant menus, event tickets, business cards, Wi-Fi sharing, shipping labels, and warehouse inventory checks across print and digital media',
    qualityHighlight:
      'Codes are generated and scanned locally on your own hardware, producing sharp print-ready graphics and instant scan results without sending private URLs or product data to third-party servers',
  },
  'Utility & Daily Tools': {
    workflowSummary:
      'solve everyday calculations, unit conversions, and developer or privacy tasks quickly in one distraction-free workspace',
    audienceAndUseCases:
      'Designed for students, freelancers, shoppers, finance planners, and engineers who want accurate instant answers without searching through cluttered pages, popups, or spreadsheet formulas',
    qualityHighlight:
      'All calculations, conversions, and data formatting run immediately on your own device with clean readable results, full offline resilience after loading, and complete privacy',
  },
};

export function getToolPageContent(tool: CatalogTool): GeneratedToolContent {
  if (tool.id === 'qr-generator') {
    const qrAboutParagraphs = [
      'QR Code Generator on Tveezal Sutra lets you create permanent, static, scannable QR codes right inside your web browser with zero server uploads, no account signups, and no expiring redirect links. Simply type or paste any website URL, plain text note, phone number, or formatted payload, or tap the built-in quick-fill chips for URL, Text, UPI, Wi-Fi, WhatsApp, and vCard to format your code cleanly in seconds.',
      'For everyday business and personal workflows, static QR codes make sharing effortless across print and screens. Direct customers to website links, landing pages, app downloads, or social profiles from flyers and banners; accept instant UPI payments at shop counters, freelance invoices, and donation desks; and share guest Wi-Fi access in cafes, offices, hotels, or homes without spelling out long passwords.',
      'You can also encode complete digital business cards (vCard) so contacts save your name, phone number, email, and company in one camera tap. Retailers and creators rely on high-resolution QR codes for product labels, packaging inserts, warranty registration, user manuals, event passes, tickets, and contactless restaurant or cafe menus that scan reliably from any modern smartphone.',
      'Customize every visual detail to match your brand without breaking scannability: pick from six QR dot patterns ("QR fonts") and custom corner eye styles, apply solid or gradient foreground colors, toggle a transparent base for posters, choose curated background themes, or upload a custom photo background with an adjustable readability dim overlay. Adding a center logo automatically switches error correction to High (H), while the live contrast checker and 512px–4096px PNG, JPG, and crisp vector SVG exports ensure every QR code looks sharp in print and scans on the first try.',
    ];

    return {
      steps: [
        {
          title: 'Enter Text or Pick a Preset',
          description: 'Paste any link or use quick-fill chips for UPI, Wi-Fi, WhatsApp, or vCard.',
        },
        {
          title: 'Style Dots, Colors & Background',
          description: 'Choose QR dot fonts, corner eyes, themes, or upload a photo background.',
        },
        {
          title: 'Add a Center Logo (Optional)',
          description: 'Upload PNG, JPG, or SVG with auto High (H) error correction and contrast check.',
        },
        {
          title: 'Download or Copy Instantly',
          description: 'Export crisp PNG, JPG, or vector SVG up to 4096px—or copy straight to clipboard.',
        },
      ],
      plainDescription: qrAboutParagraphs.join(' '),
      aboutParagraphs: qrAboutParagraphs,
      faqs: [
        {
          question: 'Do QR codes created with Tveezal Sutra ever expire?',
          answer:
            'No. Every QR code generated here is a direct static QR code containing your exact link or text with no middleman tracking URL, so it works forever.',
        },
        {
          question: 'Is my QR data, logo, or background photo uploaded to a server?',
          answer:
            'Never. Everything renders 100% locally in your browser using HTML5 Canvas and client-side QR generation—your links, UPI IDs, Wi-Fi passwords, and photos never leave your device.',
        },
        {
          question: 'Can I make a UPI payment, Wi-Fi, WhatsApp, or vCard QR code here?',
          answer:
            'Yes. Click the URL, Text, UPI, Wi-Fi, WhatsApp, or vCard quick-fill chips below the input box to insert a ready-to-edit format immediately.',
        },
        {
          question: 'Will adding a center logo stop phones from scanning my QR code?',
          answer:
            'When you upload a center logo, the generator automatically locks Error Correction to High (H, 30% data recovery), caps the logo size safely, and adds a clean dot-cutout and optional backing badge so phones scan reliably.',
        },
        {
          question: 'How do I keep a QR code scannable over a custom photo background?',
          answer:
            'Use the built-in Readability Overlay Dim slider (Dark Veil with light QR dots, or Light Veil with dark QR dots) and watch the live Contrast Safety Check before downloading.',
        },
        {
          question: 'Which export format should I pick for print vs. digital use?',
          answer:
            'Use SVG for large banners, signage, and vector print workflows (infinite sharpness at any size), or high-resolution 1024px–2048px PNG/JPG for menus, flyers, stickers, and social sharing.',
        },
        {
          question: 'Can I export a QR code with a transparent background?',
          answer:
            'Yes. Switch QR Base Fill to Transparent and export as PNG or SVG to place your QR code cleanly over posters, packaging, or presentation slides.',
        },
        {
          question: 'Why do I see a low-contrast warning when picking certain colors?',
          answer:
            'Phone cameras rely on clear contrast between the QR modules and the background. If your chosen colors are too close in brightness, click Fix Contrast to restore instant high-scannability contrast.',
        },
        {
          question: 'Are there watermarks or daily generation limits?',
          answer:
            'None. You can generate, customize, and download unlimited commercial or personal QR codes completely free with zero watermarks.',
        },
        {
          question: 'Should I test my styled QR code before printing?',
          answer:
            'Yes—point your smartphone camera at the live preview on screen to verify instant scanning, especially after customizing gradients, photo backgrounds, or center logos.',
        },
      ],
    };
  }

  if (tool.id === 'age-calculator') {
    const ageAboutParagraphs = [
      'Age Calculator on Tveezal Sutra gives you an exact chronological age breakdown in years, months, and days directly inside your browser. By accurately accounting for leap years and varying 28-, 29-, 30-, and 31-day calendar months, it removes the guesswork from manual counting and instantly displays total months, total weeks, total days lived, and the remaining countdown to your next birthday.',
      'This tool is especially helpful for official exam and government job form eligibility checks where applications specify a strict cutoff date rather than today’s date. Simply adjust the "Age at the Date of" field to any past or future deadline to verify whether a candidate meets minimum or maximum age criteria down to the exact day.',
      'Parents and educators routinely use exact date-to-date age calculation for school and college admission forms, kindergarten age cutoffs, and sports tournament brackets. It is equally useful for passport renewals, visa applications, insurance underwriting, and personal ID verification where accurate chronological age records are required.',
      'Everything runs 100% locally on your device with zero server uploads, no account signups, and one-click result copying—giving you a fast, private, and dependable way to check age on desktop or mobile anytime.',
    ];

    return {
      steps: [
        {
          title: 'Pick Date of Birth',
          description: 'Select your birth date using the Date of Birth picker.',
        },
        {
          title: 'Set Target Date (Optional)',
          description: 'Keep today’s date or choose any past or future cutoff date.',
        },
        {
          title: 'View Exact Breakdown',
          description: 'Instantly see years, months, days, totals, and next birthday countdown.',
        },
        {
          title: 'Copy Result',
          description: 'Copy your formatted age summary to your clipboard in one click.',
        },
      ],
      plainDescription: ageAboutParagraphs.join(' '),
      aboutParagraphs: ageAboutParagraphs,
      faqs: [
        {
          question: 'How does the Age Calculator handle leap years and different month lengths?',
          answer:
            'It uses exact calendar interval math via date-fns, properly accounting for 28-, 29-, 30-, and 31-day months as well as leap years like February 29.',
        },
        {
          question: 'Can I calculate my age for a future exam or job application cutoff date?',
          answer:
            'Yes. Change the "Age at the Date of" field to the official cutoff date listed on your exam, job, or admission form to see your exact age on that day.',
        },
        {
          question: 'Can I also check how old someone was on a past date?',
          answer:
            'Yes. Set "Age at the Date of" to any past date on or after the Date of Birth to calculate exact age on that historical date.',
        },
        {
          question: 'Does Age Calculator store or send my Date of Birth to any server?',
          answer:
            'No. All date calculations happen locally inside your web browser, so your birth date stays strictly private on your own device.',
        },
        {
          question: 'How is the Next Birthday countdown calculated?',
          answer:
            'It computes the exact remaining calendar months and days from your selected target date until your next upcoming birthday (handling February 29 birthdays cleanly in non-leap years).',
        },
        {
          question: 'What happens if I enter a birth date in the future?',
          answer:
            'The calculator politely flags the input and asks you to pick a valid birth date that is not in the future or after the target date.',
        },
        {
          question: 'Is this Age Calculator suitable for school admissions and passport forms?',
          answer:
            'Yes. It provides exact years, months, and days for school admissions, competitive exams, passport/ID paperwork, and eligibility verification.',
        },
        {
          question: 'Can I copy the calculated age result quickly?',
          answer:
            'Yes. Click the Copy Result button beside your exact age headline to copy the full formatted summary to your clipboard.',
        },
        {
          question: 'Does this tool work offline or on mobile phones?',
          answer:
            'Yes. Once loaded, it runs completely client-side with native mobile date pickers and no daily usage limits.',
        },
        {
          question: 'Is Tveezal Sutra Age Calculator completely free?',
          answer:
            'Yes, it is 100% free with no login, no ads inside the workspace, and unlimited calculations.',
        },
      ],
    };
  }

  if (tool.id === 'merge-pdf') {
    const mergeAboutParagraphs = [
      'Merge PDF on Tveezal Sutra lets you combine multiple PDF files into one clean, unified document directly inside your browser with zero file uploads, no account signups, and no watermarks. Drop or select as many PDF documents as you need using the always-available upload box, sort them automatically by name, size, or page count, or drag cards into your exact custom sequence before merging.',
      'Use File Mode for fast document assembly with optional per-file page ranges—simply enter ranges like 1-3, 5 to pull only the pages you want from any PDF, or leave the Pages field blank to include every page. Whenever you need finer control, switch to Page Mode to inspect page thumbnails across all uploaded PDFs, drag individual pages into a new order, rotate sideways scans by 90 degrees, or remove unwanted pages before exporting.',
      'This workflow is ideal for combining monthly invoices and expense receipts for accounting, joining scanned ID cards, certificates, and application forms for government or job portals, assembling multi-chapter academic assignments and research handouts, or packaging client proposals, contracts, and appendices into a single shareable file. Built-in options for clean sequential page numbering and duplicate resource/metadata cleanup keep the final PDF tidy and reliable across every PDF viewer.',
      'Because merging runs 100% locally in your browser using pdf-lib, confidential financial statements, legal agreements, and personal documents never leave your device—giving you instant, private PDF merging on desktop, tablet, or mobile anytime.',
    ];

    return {
      steps: [
        {
          title: 'Add Your PDF Files',
          description: 'Drag and drop or select two or more PDFs into the persistent upload box.',
        },
        {
          title: 'Order & Pick Pages',
          description: 'Drag cards to reorder, set optional page ranges (e.g., 1-3, 5), or switch to Page Mode.',
        },
        {
          title: 'Choose Merge Options',
          description: 'Toggle clean sequential page numbering, output optimization, and filename.',
        },
        {
          title: 'Merge & Download',
          description: 'Click Merge PDFs to assemble locally and download your combined PDF instantly.',
        },
      ],
      plainDescription: mergeAboutParagraphs.join(' '),
      aboutParagraphs: mergeAboutParagraphs,
      faqs: [
        {
          question: 'Are my PDF files uploaded to a server when I merge them?',
          answer:
            'No. All PDF inspection, page thumbnail previews, and merging run 100% locally inside your browser tab using pdf-lib and pdfjs-dist, so your files never leave your device.',
        },
        {
          question: 'How do I merge only specific pages from one of my PDFs?',
          answer:
            'In File Mode, type a page range such as "1-3, 5" in that file’s Pages input box. Leave the Pages box blank to include all pages from that PDF.',
        },
        {
          question: 'What is the difference between File Mode and Page Mode?',
          answer:
            'File Mode lets you reorder whole PDF files quickly and optionally pick page ranges per file. Page Mode displays individual page thumbnails from every uploaded PDF so you can interleave, rotate, or delete individual pages before merging.',
        },
        {
          question: 'What happens if one of my PDF files is password-protected or corrupted?',
          answer:
            'The workspace checks each file as soon as you add it and displays a clear error message if a PDF is encrypted with a password or damaged, while keeping your other valid PDFs ready.',
        },
        {
          question: 'Can I add more PDF files after I have already uploaded some?',
          answer:
            'Yes. The upload drop-zone stays visible at the top alongside the Add More Files button so you can append extra PDFs at any time without starting over.',
        },
        {
          question: 'Does Merge PDF preserve original text sharpness and vector graphics?',
          answer:
            'Yes. Pages are copied directly at the PDF object level rather than rasterized into images, preserving selectable text, vector drawings, and original layout quality.',
        },
        {
          question: 'What does "Keep clean sequential page numbering" do?',
          answer:
            'It writes a fresh sequential PDF PageLabels table (1, 2, 3…) to the merged document so viewers display continuous page numbers instead of mismatched labels from different source files.',
        },
        {
          question: 'Is there a limit on the number of PDFs I can merge?',
          answer:
            'There are no artificial file count caps or daily limits—you can merge as many PDFs as your browser and device memory comfortably support.',
        },
        {
          question: 'Will Tveezal Sutra add a watermark or branding to my merged PDF?',
          answer:
            'Never. Your merged PDF stays completely clean with zero watermarks, covers, or promotional stamps.',
        },
        {
          question: 'Does Merge PDF work on mobile phones and tablets?',
          answer:
            'Yes. You can select multiple PDFs, reorder them with the up/down buttons, set page ranges, and download the merged PDF directly on modern mobile and desktop browsers.',
        },
      ],
    };
  }

  const isFileTool = !tool.isTextInputTool;
  const catSeo = CATEGORY_SEO_DETAILS[tool.mainCategory];
  const inputPhrase = isFileTool
    ? `Simply choose or drag and drop your ${tool.acceptLabel ?? 'local file'} into the workspace above to get started right away.`
    : `Just enter or paste your text and values into the workspace above to view clean, ready-to-use output right away.`;

  const aboutParagraphs = [
    `${tool.name} is a free, browser-based online utility in Tveezal Sutra’s ${tool.mainCategory} (${tool.subCategory}) suite designed to help you ${catSeo.workflowSummary}. ${tool.shortDescription} ${inputPhrase}`,
    `${catSeo.audienceAndUseCases}. By focusing specifically on ${tool.subCategory.toLowerCase()} tasks, ${tool.name} removes unnecessary menus and extra steps so you can finish routine work in seconds and move straight to your next task.`,
    `${catSeo.qualityHighlight}. Tveezal Sutra requires no account registration, no software installation, and adds no watermarks or artificial daily limits—giving you fast, dependable access to ${tool.name} on desktop, tablet, and mobile browsers whenever you need it.`,
  ];

  return {
    steps: [
      {
        title: isFileTool ? 'Select Your File' : 'Enter Your Input',
        description: isFileTool
          ? `Choose or drop your ${tool.acceptLabel ?? 'file'} locally.`
          : `Paste or type your content directly here.`,
      },
      {
        title: 'Adjust Settings',
        description: `Pick your preferred ${tool.subCategory.toLowerCase()} options.`,
      },
      {
        title: 'Process Locally',
        description: 'Runs instantly right inside your browser.',
      },
      {
        title: isFileTool ? 'Download Result' : 'Copy or Export',
        description: isFileTool
          ? 'Save your finished file in one click.'
          : 'Copy or export your result immediately.',
      },
    ],
    plainDescription: aboutParagraphs.join(' '),
    aboutParagraphs,
    faqs: [
      {
        question: `Does ${tool.name} upload my files or data to any server?`,
        answer: `No. ${tool.name} is built for 100% browser-based local execution so your files and text never leave your device.`,
      },
      {
        question: `Is ${tool.name} completely free to use?`,
        answer:
          'Yes. You can use this tool freely for both personal and commercial work with no subscriptions or hidden paywalls.',
      },
      {
        question: `Do I need to sign up or log in to use ${tool.name}?`,
        answer:
          'No account or email registration is required. Open the page and start using the tool immediately.',
      },
      {
        question: `Are there any daily usage limits on ${tool.name}?`,
        answer:
          'No. Because everything runs locally on your own hardware instead of remote servers, there are no artificial daily caps.',
      },
      {
        question: `Will ${tool.name} add any watermarks to my output?`,
        answer:
          'Never. Your exported files and results stay clean and free of branding or watermarks.',
      },
      {
        question: `Does ${tool.name} work on mobile phones and tablets?`,
        answer:
          'Yes. Tveezal Sutra is fully responsive and works smoothly on modern mobile browsers, tablets, and desktop computers.',
      },
      {
        question: `Can I use ${tool.name} without an internet connection after loading?`,
        answer:
          'Once the page has loaded in your browser, local processing does not rely on external API servers to handle your files.',
      },
      {
        question: `Which browsers support ${tool.name}?`,
        answer:
          'It works across all modern versions of Google Chrome, Microsoft Edge, Firefox, Safari, and Brave.',
      },
      {
        question: `How is ${tool.name} organized inside Tveezal Sutra?`,
        answer: `${tool.name} belongs to ${tool.mainCategory} under ${tool.subCategory}, making it easy to find alongside related utilities.`,
      },
      {
        question: 'Can I keep multiple FAQ answers open at the same time?',
        answer:
          'Yes. Every FAQ item toggles independently so opening a new question never closes the answers you are already reading.',
      },
    ],
  };
}

export const GENERAL_FAQS: { question: string; answer: string }[] = [
  {
    question: 'Does Tveezal Sutra upload my files or text to any server?',
    answer:
      'No. Every tool in Tveezal Sutra is built to run locally inside your web browser. Your PDFs, images, text, and QR codes stay strictly on your own device.',
  },
  {
    question: 'How many tools are available on Tveezal Sutra?',
    answer:
      'Tveezal Sutra organizes 100 browser-based tools across five color-coded categories: PDF Tools, Image Tools, Text & Viral Tools, QR & Barcode Tools, and Utility & Daily Tools.',
  },
  {
    question: 'Do I need to create an account or pay for a subscription?',
    answer:
      'No signup, login, or subscription is required. You can open any tool immediately with unlimited local usage and no watermarks.',
  },
  {
    question: 'Can I search across all 100 tools quickly?',
    answer:
      'Yes. Press Ctrl + K anywhere on the Home page or Tools Directory to jump directly into the live search bar and filter by tool name, description, main category, or sub-category.',
  },
  {
    question: 'Is Tveezal Sutra safe for confidential business or personal documents?',
    answer:
      'Yes. Because documents are processed inside your browser memory without being transmitted to cloud servers, your confidential files remain under your full control.',
  },
  {
    question: 'Are there file count or daily task limits?',
    answer:
      'No. You can run as many conversions, merges, edits, or calculations as your device memory supports with zero daily restrictions.',
  },
  {
    question: 'Does Tveezal Sutra work smoothly on mobile and tablet devices?',
    answer:
      'Yes. Every page, banner strip, tool directory, and workspace automatically adapts to phone, tablet, and widescreen desktop screens.',
  },
  {
    question: 'Do exported PDFs or files include any Tveezal Sutra watermark?',
    answer:
      'Never. Unless you explicitly use the Add Watermark tool yourself, all exported documents remain completely clean.',
  },
  {
    question: 'How do I browse all 100 tools from any page?',
    answer:
      'Click the All Tools drawer button in the top navigation bar or scroll down to the always-open 5-column tool directory right above the footer on every page.',
  },
  {
    question: 'How does advertising on Tveezal Sutra work?',
    answer:
      'Tveezal Sutra offers 10 clean, privacy-safe poster banner slots with fixed monthly pricing (₹2,000/month for prime slots #1–#4 and ₹1,000/month for standard slots #5–#10) and zero third-party ad trackers.',
  },
];


