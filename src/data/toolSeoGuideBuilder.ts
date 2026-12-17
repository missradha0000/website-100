import type { CatalogTool, MainCategory } from './toolsRegistry';

export interface SeoGuideSection {
  heading: string;
  paragraphs: string[];
}

export interface ToolSeoProfile {
  relatedTerms: string[];
  audienceCases: string[];
  practicalTips: string[];
  engineStack: string;
  outputSummary: string;
}

const SUBCATEGORY_PROFILES: Record<string, ToolSeoProfile> = {
  'Merge & Split': {
    relatedTerms: ['page organizer', 'PDF splitter', 'PDF combiner', 'page extractor', 'document assembler'],
    audienceCases: [
      'Students combining lecture slides, scanned notes, certificates, and assignment covers before portal submission.',
      'Finance teams separating monthly invoices, isolating bank statement pages, or bundling receipts for tax audits.',
      'Legal and HR coordinators extracting signature pages, deleting blank separator sheets, or fixing rotated scans.',
    ],
    practicalTips: [
      'Check page orientation on scanned attachments before exporting so portrait and landscape pages align cleanly.',
      'Use custom page ranges (such as 1-3, 6, 9-12) instead of manual one-by-one clicking when working with long contracts.',
      'Keep your original source PDF untouched in local storage—exports always save as a fresh file without overwriting originals.',
    ],
    engineStack: 'pdf-lib object-level page copying and pdfjs-dist lazy on-demand canvas previews',
    outputSummary: 'preserves crisp vector typography, embedded hyperlinks, and original page dimensions without rasterizing text',
  },
  'Page Layout & Printing': {
    relatedTerms: ['PDF imposition', 'print-ready layout', 'N-up sheet builder', 'page cropper', 'A4/Letter scaler'],
    audienceCases: [
      'Print shops, teachers, and event organizers arranging multi-page booklets, handouts, or tiled wall posters.',
      'Researchers and readers trimming wide white PDF margins so text fills tablet and e-reader screens comfortably.',
      'Office teams standardizing mixed US Letter and A4 scans into a single uniform paper format before duplex printing.',
    ],
    practicalTips: [
      'Match target sheet orientation (portrait vs. landscape) to the number of pages per sheet—2-up and 6-up usually print best on landscape sheets.',
      'Leave at least 10–15 pt of safe print margin when cropping or scaling pages destined for physical office printers.',
      'Preview a sample page before printing full booklets to verify gutter alignment and binding margins.',
    ],
    engineStack: 'pdf-lib vector XObject embedding and geometry CropBox/MediaBox transforms',
    outputSummary: 're-maps PDF coordinate boxes cleanly without blurring text or inflating file weight',
  },
  'Inspect, Compare & Batch': {
    relatedTerms: ['PDF document inspector', 'visual diff viewer', 'batch PDF archive', 'page cleanup utility'],
    audienceCases: [
      'Reviewers and contract editors verifying subtle wording or layout changes between two revised PDF drafts.',
      'Archivists and administrators packing multi-document folders into ZIP bundles or stripping empty scanner pages.',
      'Designers auditing exact millimeter dimensions, trim boxes, and page counts across print-ready submissions.',
    ],
    practicalTips: [
      'Compare normalized revisions exported from the same layout tool whenever possible to minimize false font-spacing diffs.',
      'Inspect total bundled file size before emailing ZIP archives to stay under 20 MB–25 MB mail attachment thresholds.',
      'Render only needed pages when reviewing 100+ page documents to keep browser tab memory light and responsive.',
    ],
    engineStack: 'pdfjs-dist Web Worker page rendering paired with fflate MIT ZIP compression and pdf-lib inspection',
    outputSummary: 'delivers fast visual diagnostics and clean multi-file outputs locally without server queues',
  },
  'Edit, Stamp & Sign': {
    relatedTerms: ['PDF text editor', 'electronic signature', 'PDF watermark', 'page numbering', 'rubber stamp tool'],
    audienceCases: [
      'Freelancers, HR managers, and clients signing NDAs, vendor agreements, offer letters, and consent forms quickly.',
      'Accounting and operations teams stamping PAID, APPROVED, DRAFT, or CONFIDENTIAL seals onto invoices and briefs.',
      'Authors and legal paralegals adding consistent headers, footers, Bates references, or sequential page numbers.',
    ],
    practicalTips: [
      'Enable cover mask boxes when updating existing wording so old characters stay completely hidden beneath new vector text.',
      'Use transparent PNG logos or signatures—or clean high-contrast drawn ink—for crisp placement over tinted paper.',
      'Double-check bottom margin clearances when combining page numbers with existing document footers.',
    ],
    engineStack: 'pdf-lib vector/font drawing primitives combined with pdfjs-dist Web Worker page previews',
    outputSummary: 'writes crisp vector overlays, stamps, and transparent signatures directly onto each target PDF page',
  },
  'Forms, Bookmarks & Attachments': {
    relatedTerms: ['AcroForm builder', 'PDF form filler', 'flatten interactive fields', 'PDF redaction', 'outline bookmarks'],
    audienceCases: [
      'Applicants completing tax, visa, school, or HR onboarding forms digitally without printing and re-scanning.',
      'Compliance and operations managers designing fillable intake questionnaires or permanently flattening completed submissions.',
      'Technical writers organizing long manuals with structured clickable bookmarks and generated Tables of Contents.',
    ],
    practicalTips: [
      'Flatten interactive form fields before final external sharing if you want completed answers locked against casual editing.',
      'Assign clear, unique field names when building fillable forms so spreadsheets or automated workflows read answers reliably.',
      'Use permanent vector black-out redaction rather than cosmetic colored shapes whenever removing confidential data.',
    ],
    engineStack: 'pdf-lib AcroForm catalog parsing, widget generation, and stream-safe document updates',
    outputSummary: 'produces standards-compliant interactive PDFs or cleanly flattened archival documents',
  },
  'Optimize, Enhance & Security': {
    relatedTerms: ['PDF compressor', 'PDF metadata editor', 'privacy metadata scrubber', 'PDF encryption', 'contrast enhancer'],
    audienceCases: [
      'Job applicants and students shrinking oversized PDFs below strict portal upload caps like 200 KB, 500 KB, or 2 MB.',
      'Legal, journalism, and corporate teams auditing or removing hidden author names, software strings, and timestamps before publication.',
      'Professionals protecting confidential PDFs with strong passwords or boosting faint scan legibility and dark-mode contrast.',
    ],
    practicalTips: [
      'Keep lossless stream cleanup active when text sharpness matters most; choose stronger visual passes when heavy photos dominate file size.',
      'Inspect and scrub both Document Info tags and XMP catalog streams prior to sharing sensitive documents externally.',
      'Store PDF passwords in a trusted password manager before encrypting archival documents locally.',
    ],
    engineStack: 'pdf-lib stream optimization with updateMetadata: false safeguards and Web Worker rendering',
    outputSummary: 'optimizes file footprints, secures permissions, and sanitizes hidden properties with zero server exposure',
  },
  'Images & Web to/from PDF': {
    relatedTerms: ['photo to PDF converter', 'PDF page renderer', 'Markdown PDF publisher', 'vector SVG to PDF'],
    audienceCases: [
      'Photographers, students, and travelers combining phone snapshots, receipts, or handwritten notes into one clean multi-page PDF.',
      'Developers and writers converting clean Markdown briefs, plain text docs, or HTML snippets into shareable A4/Letter handouts.',
      'Designers exporting individual PDF presentation slides or diagrams into high-DPI PNG, JPG, or SVG images.',
    ],
    practicalTips: [
      'Pick A4 or US Letter with balanced margins for documents destined for printing, or Fit-to-Image for digital portfolios.',
      'Select 2x (144 DPI) or 3x (216 DPI) when rendering PDF pages into images so small chart labels stay sharp.',
      'Re-order uploaded photos before clicking export so page sequence matches your narrative.',
    ],
    engineStack: 'pdf-lib image/typography layout generation paired with pdfjs-dist canvas rasterizers',
    outputSummary: 'delivers cleanly paginated PDFs and crisp high-resolution raster exports locally in browser memory',
  },
  'Office & Data Formats': {
    relatedTerms: ['document to PDF converter', 'PDF table extractor', 'CSV spreadsheet converter', 'JSON report builder'],
    audienceCases: [
      'Analysts, accountants, and developers turning structured CSV, JSON, XML, or Excel data into readable PDF summaries.',
      'Teams extracting tabular rows from financial statements or invoices back into reusable CSV or spreadsheet formats.',
      'Writers and office staff preserving formatting when sharing drafts as universal PDFs across Windows, macOS, and mobile.',
    ],
    practicalTips: [
      'Ensure headers and consistent column delimiters exist in raw CSV/JSON inputs for neat automatic column widths.',
      'Review numeric alignment and date formatting after extracting tables from multi-column financial statements.',
      'Keep sensitive customer ledgers or API payloads strictly offline inside browser memory rather than cloud converters.',
    ],
    engineStack: 'client-side structured parsers combined with pdf-lib paginated table/typography builders',
    outputSummary: 'keeps formatting predictable and structured data cleanly aligned without remote cloud queues',
  },
  'E-Books, OCR & Utilities': {
    relatedTerms: ['OCR searchable PDF', 'EPUB converter', 'comic CBZ archive', 'PDF invoice generator', 'PDF repair'],
    audienceCases: [
      'Freelancers, consultants, and small shops generating crisp itemized PDF invoices with tax subtotals on the fly.',
      'Researchers and archivists turning image-only scans into copyable text via OCR or repairing damaged cross-reference tables.',
      'E-reader and digital comic fans converting DRM-free EPUB books or CBZ picture archives into clean PDFs.',
    ],
    practicalTips: [
      'Use crisp high-contrast scans (300 DPI recommended) for maximum optical character accuracy during browser OCR.',
      'Include clear invoice numbers, due dates, and line descriptions before exporting billing PDFs for clients.',
      'Back up damaged source PDFs before running structural repair passes locally.',
    ],
    engineStack: 'pdf-lib stream repair/assembly, fflate archive handling, and client-side Web Worker processing',
    outputSummary: 'produces clean, portable documents and recovered PDF streams privately in your browser',
  },
  'Compress, Resize & Crop': {
    relatedTerms: ['image size reducer', 'KB target compressor', 'pixel dimension scaler', 'aspect ratio cropper', 'DPI resizer'],
    audienceCases: [
      'Candidates uploading passport photos, signatures, and ID scans to exam, visa, and government forms with strict KB limits.',
      'Web developers and bloggers optimizing hero banners, thumbnails, and product images for faster Core Web Vitals.',
      'Social media managers preparing crisp 1:1, 4:5, 16:9, or circular profile visuals without bloated desktop editors.',
    ],
    practicalTips: [
      'Use JPG or WebP for photographs to achieve 20 KB–150 KB targets effortlessly; choose PNG when crisp transparency or sharp UI edges are essential.',
      'Lock aspect ratio when resizing photos to prevent stretched faces or distorted product proportions.',
      'Check target dimensions against platform guidelines before batch-exporting social graphics.',
    ],
    engineStack: 'OffscreenCanvas Web Workers, createImageBitmap(imageOrientation: "from-image"), and Canvas 2D',
    outputSummary: 'balances visual fidelity, accurate EXIF orientation, and exact pixel/KB targets at native speed',
  },
  'Convert & Metadata': {
    relatedTerms: ['image format converter', 'EXIF privacy scrubber', 'photo metadata viewer', 'Base64 encoder', 'favicon builder'],
    audienceCases: [
      'Privacy-conscious users checking and stripping hidden GPS coordinates, device models, and timestamps before sharing photos online.',
      'Frontend engineers encoding UI icons to Base64 Data URIs or exporting multi-size favicons and rasterized SVG logos.',
      'iPhone and Mac users converting HEIC photos or modern WebP assets into universally accepted JPG and PNG formats.',
    ],
    practicalTips: [
      'Convert transparent logos to PNG or WebP rather than JPG so alpha channels remain clear instead of turning solid black or white.',
      'Always strip EXIF GPS coordinates from personal home or travel photos before posting on public forums or classifieds.',
      'Inspect raster output dimensions when converting scalable SVG artwork to PNG for Retina/high-DPI screens.',
    ],
    engineStack: 'HTML5 Canvas, binary EXIF/chunk inspectors, and fflate ZIP asset packaging',
    outputSummary: 'ensures clean color spaces, intact alpha transparency, and stripped privacy metadata locally',
  },
  'Effects, Colors & Mockups': {
    relatedTerms: ['photo filter editor', 'privacy blur mosaic', 'image watermark', 'color eyedropper', 'screenshot mockup'],
    audienceCases: [
      'Product builders and writers blurring sensitive emails, faces, or license plates on tutorial screenshots prior to publishing.',
      'Designers sampling exact HEX/RGB/HSL brand palettes from inspiration photos or rounding card corners for presentations.',
      'Creators adding subtle copyright watermarks, grayscale/contrast tuning, or clean device frames around app captures.',
    ],
    practicalTips: [
      'Use mosaic pixelation or strong Gaussian blur generously over confidential tokens or personal IDs so characters cannot be guessed.',
      'Keep photo watermarks subtle (15%–35% opacity) near corners or tiled lightly so artwork stays enjoyable while protected.',
      'Verify contrast ratios on sampled HEX/RGB foreground and background pairs before shipping UI styles.',
    ],
    engineStack: 'GPU-friendly Canvas 2D pixel buffers and OffscreenCanvas filtering pipelines',
    outputSummary: 'renders non-destructive live previews and crisp PNG/JPG/WebP exports completely offline',
  },
  'Generators & Scanners': {
    relatedTerms: ['static QR code maker', 'EAN/Code128 barcode generator', 'camera QR scanner', 'UPI & Wi-Fi QR'],
    audienceCases: [
      'Cafes, shops, events, and freelancers creating permanent print-ready QR codes for UPI payments, guest Wi-Fi, menus, and vCards.',
      'Retailers, publishers, and warehouse teams printing crisp Code 128, EAN-13, UPC-A, or ISBN product and shipping labels.',
      'Users decoding QR codes and retail barcodes directly from saved screenshots or webcam feeds without third-party apps.',
    ],
    practicalTips: [
      'Maintain strong foreground-to-background contrast (dark code on clean light surface) so smartphone cameras focus reliably.',
      'Export SVG for signage and large print banners, or 1024px–2048px PNG for crisp menus, stickers, and packaging.',
      'Scan your generated code with a phone camera at typical reading distance before finalizing commercial print runs.',
    ],
    engineStack: 'client-side QR matrix & barcode encoders paired with local Canvas/MediaStream decoding',
    outputSummary: 'creates zero-expiry direct static codes with zero tracking redirects or server logging',
  },
  'Calculators & Converters': {
    relatedTerms: ['exact date calculator', 'finance EMI/GST/SIP math', 'unit & storage converter', 'timezone & epoch utility'],
    audienceCases: [
      'Students and job applicants checking official age eligibility cutoffs, percentages, marks, and calendar day intervals.',
      'Shoppers, freelancers, and business owners calculating stacked sale discounts, GST tax slabs, loan EMIs, and SIP returns.',
      'Developers and remote teams converting Unix epoch timestamps, IANA time zones, binary/decimal storage sizes, and CSS colors.',
    ],
    practicalTips: [
      'Verify whether a portal or bank expects inclusive/exclusive boundary dates or binary (KiB/MiB) vs. decimal (KB/MB) units.',
      'Use one-click copy buttons after calculations to avoid manual transcription typos inside spreadsheets or forms.',
      'Save or bookmark direct tool URLs so daily math checks open instantly without clutter.',
    ],
    engineStack: 'deterministic precision JavaScript & date-fns interval math running on your device clock and CPU',
    outputSummary: 'gives instant live answers as you type with clean tabular numerals and zero telemetry',
  },
  'Text & Social Formatting': {
    relatedTerms: ['word & character counter', 'case converter', 'list deduplicator', 'diff checker', 'Unicode text styler'],
    audienceCases: [
      'Writers, SEO editors, and students tracking exact word counts, character budgets, reading times, and line sorting.',
      'Data managers and marketers cleaning messy spreadsheets—removing duplicate lines, extra spaces, or bulk-replacing patterns.',
      'Social creators styling distinctive Unicode fonts, comparing revised drafts side by side, or formatting captions cleanly.',
    ],
    practicalTips: [
      'Keep social handles and crucial SEO headings in standard ASCII characters alongside decorative Unicode accents for accessibility.',
      'Test find-and-replace Regex patterns on a small sample before running bulk transforms across huge lists.',
      'Watch live character counters against platform caps (X, Instagram, LinkedIn, Meta Descriptions) before publishing.',
    ],
    engineStack: 'fast zero-allocation string, Unicode grapheme, and diff algorithms inside browser memory',
    outputSummary: 'processes thousands of lines instantaneously with zero clipboard snooping or server text logs',
  },
  'Developer, Security & Timers': {
    relatedTerms: ['Web Crypto password/UUID/hash generator', 'JSON/CSV validator', 'JWT & Regex debugger', 'focus timer'],
    audienceCases: [
      'Software engineers validating JSON payloads, decoding JWT headers/claims, testing Regex matches, and minifying snippets.',
      'Security-minded users generating high-entropy passwords, UUID v4 IDs, and SHA-256/512 checksums via hardware Web Crypto.',
      'Focused professionals, teachers, and hosts running Pomodoro study sprints, millisecond lap stopwatches, or fair wheel picks.',
    ],
    practicalTips: [
      'Never paste live production API secrets or unverified JWT tokens into cloud debuggers—keep inspections 100% client-side here.',
      'Prefer 16+ character mixed Web Crypto passwords for sensitive accounts and check checksums locally after downloads.',
      'Use keyboard shortcuts and one-click JSON format/minify toggles to speed up daily debugging loops.',
    ],
    engineStack: 'Web Crypto API (crypto.getRandomValues / SubtleCrypto), local tokenizers, and high-precision timers',
    outputSummary: 'delivers cryptographically sound outputs, syntax diagnostics, and zero-network security',
  },
};

const CATEGORY_FALLBACK: Record<MainCategory, ToolSeoProfile> = {
  'PDF Organize & Page Tools': SUBCATEGORY_PROFILES['Merge & Split'],
  'PDF Edit & Security Tools': SUBCATEGORY_PROFILES['Edit, Stamp & Sign'],
  'Convert to & from PDF': SUBCATEGORY_PROFILES['Images & Web to/from PDF'],
  'Image & Photo Tools': SUBCATEGORY_PROFILES['Compress, Resize & Crop'],
  'QR & Barcode Tools': SUBCATEGORY_PROFILES['Generators & Scanners'],
  'Text, Developer & Daily Utilities': SUBCATEGORY_PROFILES['Calculators & Converters'],
};

const SLUG_SPECIFIC_NOTES: Record<
  string,
  { focus: string; keywords: string[]; tip: string }
> = {
  'merge-pdf': {
    focus: 'File Mode drag reordering, optional per-file page ranges (1-3, 5), and Page Mode visual thumbnail interleaving',
    keywords: ['combine PDFs', 'join PDF files', 'append documents', 'reorder PDF pages', 'merge scanned forms'],
    tip: 'Switch between File Mode (fastest for whole documents or page ranges) and Page Mode (best when interleaving pages from multiple scans).',
  },
  'split-pdf': {
    focus: 'unified Split Modes covering Page Ranges, Odd Pages Only, Even Pages Only, Split Every N Pages, and Extract All Pages with ZIP export',
    keywords: ['split PDF pages', 'extract PDF range', 'separate odd and even pages', 'break large PDF', 'PDF splitter ZIP'],
    tip: 'Click any thumbnail card in the preview grid to toggle inclusion or open a high-zoom preview modal before exporting.',
  },
  'organize-pdf-pages': {
    focus: 'visual drag-and-drop page reordering, duplicate page insertion, 90-degree page rotation, and unwanted page deletion in one canvas',
    keywords: ['reorder PDF pages', 'rearrange PDF', 'rotate and delete pages', 'PDF page organizer'],
    tip: 'Use the duplicate action to insert repeated separator or template pages cleanly before final PDF export.',
  },
  'extract-pdf-pages': {
    focus: 'visual page grid selection with instant All, Odd, Even, and Clear helpers to pull chosen pages into a clean standalone PDF',
    keywords: ['extract PDF pages', 'pull selected pages', 'save specific PDF pages', 'subset PDF'],
    tip: 'Use Odd or Even quick-select chips after scanning two-sided batches to isolate one side in a single click.',
  },
  'delete-pdf-pages': {
    focus: 'visual thumbnail inspection to mark and permanently strip unwanted cover sheets, blank pages, or redundant appendices',
    keywords: ['remove PDF pages', 'delete pages from PDF', 'trim unwanted pages', 'clean PDF'],
    tip: 'Double-check selected red-marked pages before clicking Export PDF—at least one valid page always stays protected.',
  },
  'rotate-pdf': {
    focus: 'single-page and document-wide 90°, 180°, 270°, and custom angle page rotation to fix upside-down or sideways scans permanently',
    keywords: ['rotate PDF permanently', 'fix sideways PDF', 'turn landscape to portrait', 'custom PDF rotation'],
    tip: 'Rotate individual sideways pages selectively or click All Left / All Right to orient an entire scanned packet at once.',
  },
  'edit-pdf-text': {
    focus: 'clickable detected text editing, draggable custom text overlays with Helvetica/Times/Courier styling, and optional background cover masks',
    keywords: ['edit text inside PDF', 'modify PDF wording', 'white out old text', 'replace PDF text'],
    tip: 'Keep Bg Mask enabled and match page background tone so edited lines replace old wording cleanly without overlap.',
  },
  'add-page-numbers-pdf': {
    focus: '6-position margin placement, {n} and Page {n} of {total} templates, custom starting numbers, Skip First Page toggle, and custom page ranges',
    keywords: ['number PDF pages', 'Bates/footer numbering', 'skip cover page number', 'PDF pagination'],
    tip: 'Enable Skip first page with Start numbering at 1 when numbering reports or theses that begin with an unnumbered title cover.',
  },
  'add-watermark-pdf': {
    focus: 'live full-screen preview with vector Text Watermarks, PNG/JPG Image Logos, 9-point or 3×3 Tiled placement, Behind/Over layering, and angle controls',
    keywords: ['stamp confidential watermark', 'PDF logo overlay', 'diagonal watermark PDF', 'tiled PDF stamp'],
    tip: 'Choose Behind Content when stamping logos or large subtle text over busy charts so foreground tables remain crisp.',
  },
  'header-footer-pdf': {
    focus: 'uniform running headers, confidentiality lines, dates, and dynamic {page}/{total} footers aligned Left, Center, or Right across every page',
    keywords: ['PDF running header', 'add footer to PDF', 'confidential document footer', 'page margin labels'],
    tip: 'Combine {page} and {total} tokens inside the Footer box to automatically stamp live page counts on every sheet.',
  },
  'add-stamps-pdf': {
    focus: 'classic APPROVED, DRAFT, PAID, CONFIDENTIAL, VERIFIED, and RECEIVED stamps plus custom double-framed badges and transparent PNG/JPG seals',
    keywords: ['PDF rubber stamp', 'approved stamp PDF', 'confidential PDF seal', 'invoice paid stamp'],
    tip: 'Drag the corner resize handle directly on the rendered canvas and set -12° to -18° rotation for authentic ink-stamp realism.',
  },
  'sign-pdf': {
    focus: 'Draw, Type (4 handwritten styles), and Upload Signature modes with automatic white-background removal, draggable scaling, and single/all-page placement',
    keywords: ['e-sign PDF free', 'electronic signature PDF', 'draw signature on contract', 'sign NDA in browser'],
    tip: 'When photographing a handwritten ink signature on white paper, enable white-background removal to turn it into a crisp transparent overlay.',
  },
  'create-fillable-pdf-form': {
    focus: 'interactive AcroForm designer supporting draggable & resizable Text Fields, Checkboxes, Dropdown menus, and Radio Button groups mapped across CropBoxes',
    keywords: ['make PDF fillable', 'create AcroForm PDF', 'add PDF checkboxes and dropdowns', 'interactive PDF form builder'],
    tip: 'Give every non-radio input a distinct Field Name and test your downloaded form directly inside Tveezal Sutra PDF Form Filler.',
  },
  'pdf-form-filler': {
    focus: 'automatic AcroForm detection for text inputs, checkboxes, dropdowns, and radios alongside freeform text/checkmark placement and optional field flattening',
    keywords: ['fill PDF form online', 'type on flat PDF', 'flatten completed form', 'add checkmark to PDF'],
    tip: 'Toggle Flatten form fields on before final submission so completed entries burn permanently into static page graphics.',
  },
  'compress-pdf': {
    focus: 'Lossless Cleanup, Balanced Compression, and Strong Compression presets preserving sharp typography while reducing oversized stream payloads',
    keywords: ['shrink PDF size', 'compress PDF offline', 'reduce PDF megabytes', 'optimize PDF for email'],
    tip: 'Start with Lossless Cleanup for pure text contracts; switch to Balanced or Strong when heavy camera scans inflate your PDF.',
  },
  'edit-pdf-metadata': {
    focus: 'live read-only Before snapshot comparison alongside editable Title, Author, Subject, Keywords, Creator, and Producer fields without overwriting software tags',
    keywords: ['change PDF author and title', 'edit PDF properties', 'update PDF SEO title', 'inspect PDF info dictionary'],
    tip: 'Set a clear human-readable Title property because Chrome, Edge, and search engines display PDF Title rather than filenames in browser tabs.',
  },
  'remove-pdf-metadata': {
    focus: 'real-time metadata & XMP packet audit paired with Strip All Metadata privacy scrubbing and selective field removal checkboxes',
    keywords: ['strip PDF metadata', 'remove PDF author history', 'clean XMP packets', 'anonymize PDF before sharing'],
    tip: 'Keep Strip All Metadata enabled to scrub Document Info entries, Creation/ModDate timestamps, and hidden catalog XMP packets in one click.',
  },
  'image-to-pdf': {
    focus: 'multi-image upload queue with drag/arrow reordering, A4/US Letter/Fit-to-Image sizing, and None/Standard/Wide margin presets',
    keywords: ['JPG to PDF', 'PNG to PDF', 'combine photos into PDF', 'scan receipts to PDF'],
    tip: 'Pick Fit to Image for digital art or mixed-ratio screenshots, and A4 Portrait with 24pt margin for standard document printing.',
  },
  'pdf-to-images': {
    focus: 'per-page PNG (Lossless) and JPG (Compact) exports rendered smoothly at 1x (72 DPI), 2x (144 DPI), or 3x (216 DPI) scales',
    keywords: ['PDF to PNG', 'PDF to JPG', 'save PDF pages as images', 'export slides from PDF'],
    tip: 'Select 2x or 3x PNG whenever extracting dense charts, receipts, or slides that contain fine typography.',
  },
  'text-to-pdf': {
    focus: 'instant plain-text formatting with automatic line wrapping, A4 or US Letter pagination, and Helvetica, Times, or Courier fonts',
    keywords: ['TXT to PDF', 'convert notes to PDF', 'create simple text PDF'],
    tip: 'Select Courier monospace when exporting structured logs, source snippets, or fixed-width plain tables.',
  },
  'markdown-to-pdf': {
    focus: 'client-side Markdown parsing turning #, ##, ### headings, lists, blockquotes, and dividers into clean multi-page PDF briefs',
    keywords: ['MD to PDF', 'Markdown document exporter', 'convert README to PDF'],
    tip: 'Structure reports with clear ## subheadings and bullet lists so page breaks flow naturally across A4 or Letter sheets.',
  },
  'compress-image': {
    focus: 'in-page multi-image preview cards, exact KB/MB target sizing, JPG/PNG/WebP format choice, and automatic Web Worker batch compression + ZIP export',
    keywords: ['compress image to KB', 'shrink photo size', 'reduce passport photo under 50KB', 'WebP JPG PNG optimizer'],
    tip: 'For strict exam or government portal caps (like 50 KB), target 46–48 KB in JPG format so files sit comfortably under the upload ceiling.',
  },
  'resize-image': {
    focus: 'unified image resizing supporting exact pixel dimensions, percentage scaling, social media presets, and print DPI metadata (72–600 DPI)',
    keywords: ['resize image pixels', 'social media image sizes', 'change photo DPI', 'scale image dimensions'],
    tip: 'Keep Aspect Ratio Lock enabled whenever resizing portraits or brand banners so graphics never appear squished or stretched.',
  },
  'crop-image': {
    focus: 'freeform image cropping, 1:1, 4:3, 16:9, and 9:16 social frames, plus circular transparent PNG avatar cutouts in one tool',
    keywords: ['crop photo online', 'circular profile picture maker', '16:9 thumbnail cropper'],
    tip: 'Export as PNG when using circular avatar masks so outer corners remain cleanly transparent instead of white.',
  },
  'qr-code-generator': {
    focus: 'static zero-expiry QR codes with URL/Text/UPI/Wi-Fi/WhatsApp/vCard chips, color themes, photo backgrounds, center logos (auto High H), and PNG/JPG/SVG exports',
    keywords: ['free static QR maker', 'UPI payment QR code', 'Wi-Fi QR generator', 'vCard QR with logo', 'SVG QR download'],
    tip: 'Use SVG export for physical signage and stickers, or 2048px PNG for high-contrast menus and digital cards.',
  },
  'age-calculator': {
    focus: 'exact leap-year-aware calendar breakdown in years, months, days, hours, minutes, live ticking seconds, historical/future cutoff dates, and next birthday countdown',
    keywords: ['exact age calculator', 'exam eligibility age check', 'DOB age on cutoff date', 'days alive calculator'],
    tip: 'Adjust the "Age at the Date of" selector to match any government exam or admission deadline for exact eligibility verification.',
  },
};

export function buildToolSeoGuide(
  tool: CatalogTool,
  customHighlights?: string[]
): {
  aboutSections: SeoGuideSection[];
  aboutParagraphs: string[];
  plainDescription: string;
} {
  const profile =
    SUBCATEGORY_PROFILES[tool.subCategory] ??
    CATEGORY_FALLBACK[tool.mainCategory];
  const specific = SLUG_SPECIFIC_NOTES[tool.slug];

  const isFileTool = !tool.isTextInputTool;
  const inputDescriptor = isFileTool
    ? tool.acceptLabel ?? 'local files'
    : 'text, numbers, or structured input';

  const focusDetail = specific
    ? specific.focus
    : `${tool.subCategory.toLowerCase()} workflows tailored directly for fast browser execution`;

  const keywordPhrase = specific
    ? specific.keywords.join(', ')
    : profile.relatedTerms.join(', ');

  const sec1P1 =
    customHighlights?.[0] ??
    `${tool.name} on Tveezal Sutra is a dedicated, privacy-first browser utility inside the ${tool.mainCategory} (${tool.subCategory}) collection. ${tool.shortDescription} Instead of requiring heavy desktop installers, paid cloud subscriptions, browser extensions, or account sign-ins, ${tool.name} opens straight inside your active tab so you can begin working with ${inputDescriptor} within seconds.`;

  const sec1P2 =
    customHighlights?.[1] ??
    `Built around ${focusDetail}, the workspace removes distracting popups, forced registration walls, and bloated multi-tier toolbars. Every control sits logically where you expect it, whether you are running a quick one-off task from a phone on the go or processing multi-item document and image batches on a widescreen desktop workstation.`;

  const sec1P3 = `Unlike traditional web utilities that upload your files to remote queues before letting you download results, ${tool.name} keeps the entire workflow immediate and deterministic on your own hardware, eliminating round-trip network delays and unpredictable server timeouts.`;

  const sec2P1 =
    customHighlights?.[2] ??
    `Under the hood, ${tool.name} leverages ${profile.engineStack}, ensuring that finished results ${profile.outputSummary}. Inputs stay strictly inside local browser memory from initial selection to final export, avoiding unpredictable server compression artifacts, unwanted resolution downgrades, or arbitrary format substitutions.`;

  const sec2P2 = `Users commonly reach for ${tool.name} when searching for terms like ${keywordPhrase}. By unifying all essential ${tool.subCategory.toLowerCase()} options inside one cohesive interface, you avoid bouncing across unreliable websites or re-uploading sensitive files multiple times just to reach clean, shareable output.`;

  const sec2P3 = `Consistent cross-platform standards compliance guarantees that documents, graphics, codes, or formatted text produced with ${tool.name} open accurately across Google Chrome, Apple Safari, Mozilla Firefox, Microsoft Edge, Adobe Acrobat, macOS Preview, Windows, Linux, iOS, and Android viewers.`;

  const sec3P1 = `Everyday professionals, students, educators, small business owners, and creators rely on ${tool.name} across a wide range of practical scenarios:`;
  const sec3P2 = `${profile.audienceCases.join(' ')} Because there are zero watermarks, zero locked export tiers, and zero daily quota caps, ${tool.name} scales smoothly from occasional personal tasks to demanding studio and office production.`;

  const step1Action = isFileTool
    ? `Start by clicking the upload drop-zone—or dragging and dropping your ${tool.acceptLabel ?? 'file'} directly from your computer, tablet, or phone storage.`
    : `Begin by entering, pasting, or selecting your ${inputDescriptor} directly inside the clean interactive workspace above.`;
  const step2Action = `Next, inspect the live preview or detected properties and adjust ${tool.subCategory.toLowerCase()} parameters—such as target sizes, ranges, alignment, styling, or format options—until the output matches your exact specification.`;
  const step3Action = `Once configured, ${tool.name} executes all calculations, geometry transforms, or encoding passes immediately inside local browser memory without waiting in remote upload queues or paying per export.`;
  const step4Action = isFileTool
    ? `Finally, click Export or Download to save your finished file straight to your local downloads folder—or bundle multi-file batches neatly in one click—while leaving your original source file completely untouched.`
    : `Finally, review the updated output immediately on screen and copy or download your finished result cleanly in a single tap or click.`;

  const sec4P1 = `${step1Action} ${step2Action}`;
  const sec4P2 = `${step3Action} ${step4Action}`;

  const tipLead = specific ? `${specific.tip} ` : '';
  const sec5P1 = `${tipLead}${profile.practicalTips[0]} ${profile.practicalTips[1]}`;
  const sec5P2 = `${profile.practicalTips[2]} Taking a quick moment to verify dimensions, visual contrast, page orientation, or target file-size metrics right before saving ensures crisp readability and prevents rejection on strict upload portals across desktop and mobile devices.`;

  const sec6P1 = `To prevent browser tab freezes even on large multi-page PDFs or high-resolution camera photos, ${tool.name} adheres strictly to Tveezal Sutra’s 5 core performance pillars: offloading heavy parsing and encoding to background Web Workers where applicable, yielding smoothly across animation frames (requestAnimationFrame) during multi-step or batch tasks, and rendering page previews lazily on demand rather than decoding hundreds of pages upfront.`;
  const sec6P2 = `After processing completes or when you reset or switch files, temporary ArrayBuffer slices, Uint8Array buffers, offscreen Canvas surfaces, ImageBitmap handles, and Blob URLs are explicitly closed, cleared, and revoked to keep browser tab memory clean. Every underlying library—including pdf-lib (MIT), pdfjs-dist (Apache-2.0), fflate (MIT), and native browser Canvas and Web Crypto APIs—is 100% permissive and non-AGPL-3.0.`;

  const sec7P1 = `Privacy is foundational to how ${tool.name} operates: zero bytes of your documents, photos, forms, or text inputs are ever transmitted to external servers or cloud buckets. Unlike server-backed converters that store uploaded files temporarily on third-party infrastructure, 100% client-side execution keeps tax records, contracts, personal IDs, resumes, and unpublished creative work strictly inside your device RAM.`;
  const sec7P2 = `Once the page loads in your browser, ${tool.name} continues working reliably with zero sign-up walls, zero watermarks, zero daily usage caps, and responsive touch-friendly controls alongside Tveezal Sutra’s 25-language interface whenever you need a fast, dependable utility.`;

  const extraCustom =
    customHighlights && customHighlights.length > 3
      ? customHighlights.slice(3)
      : [];

  const aboutSections: SeoGuideSection[] = [
    {
      heading: `What ${tool.name} Does`,
      paragraphs: [sec1P1, sec1P2, sec1P3],
    },
    {
      heading: `Capabilities, Formats & Related Workflows`,
      paragraphs: [sec2P1, sec2P2, sec2P3],
    },
    {
      heading: `Common Use Cases for ${tool.name}`,
      paragraphs: [sec3P1, sec3P2],
    },
    {
      heading: `Step-by-Step Guide to ${tool.name}`,
      paragraphs: [sec4P1, sec4P2],
    },
    {
      heading: `Pro Tips & Best Practices`,
      paragraphs: [sec5P1, sec5P2, ...extraCustom],
    },
    {
      heading: `Performance Architecture & Non-AGPL Open Source`,
      paragraphs: [sec6P1, sec6P2],
    },
    {
      heading: `100% Client-Side Privacy & Offline Reliability`,
      paragraphs: [sec7P1, sec7P2],
    },
  ];

  const aboutParagraphs = aboutSections.flatMap((s) => s.paragraphs);

  return {
    aboutSections,
    aboutParagraphs,
    plainDescription: aboutParagraphs.join(' '),
  };
}
