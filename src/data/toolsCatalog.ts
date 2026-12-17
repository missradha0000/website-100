import {
  MAIN_CATEGORIES,
  TOOLS_REGISTRY,
  getCatalogToolBySlug,
  getCatalogToolsByCategory,
  getCategoryBySlug,
  getMainCategoryMeta,
  getRelatedCatalogTools,
  getToolBySlugExact,
  resolveCanonicalToolSlug,
  type CatalogTool,
  type MainCategory,
  type MainCategoryMeta,
  type RegistryTool,
  type ToolCategory,
  type ToolStatus,
} from './toolsRegistry';
import {
  buildToolSeoGuide,
  type SeoGuideSection,
} from './toolSeoGuideBuilder';

export {
  MAIN_CATEGORIES,
  TOOLS_REGISTRY,
  getCatalogToolBySlug,
  getCatalogToolsByCategory,
  getCategoryBySlug,
  getMainCategoryMeta,
  getRelatedCatalogTools,
  getToolBySlugExact,
  resolveCanonicalToolSlug,
  type CatalogTool,
  type MainCategory,
  type MainCategoryMeta,
  type RegistryTool,
  type SeoGuideSection,
  type ToolCategory,
  type ToolStatus,
};

/** Alias pointing directly to the master tool registry */
export const TOOLS_CATALOG: CatalogTool[] = TOOLS_REGISTRY;

export interface GeneratedToolContent {
  steps: [
    { title: string; description: string },
    { title: string; description: string },
    { title: string; description: string },
    { title: string; description: string },
  ];
  plainDescription: string;
  aboutParagraphs: string[];
  aboutSections: SeoGuideSection[];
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
  'PDF Organize & Page Tools': {
    workflowSummary:
      'arrange, split, reorder, crop, resize, and inspect PDF page structures cleanly without installing bulky desktop PDF editors',
    audienceAndUseCases:
      'Whether you are preparing multi-document job applications, office reports, booklets, scanned forms, or print-ready handouts, this tool keeps page layout crisp and predictable from start to finish',
    qualityHighlight:
      'All page manipulation and PDF assembly run directly in local browser memory so confidential contracts, statements, and personal records remain completely private',
  },
  'PDF Edit & Security Tools': {
    workflowSummary:
      'edit text, apply signatures and watermarks, optimize file size, adjust colors, and protect sensitive PDF files right inside your browser',
    audienceAndUseCases:
      'Built for teams, freelancers, students, and legal or finance workflows that need fast document revisions, form filling, redaction, compression, or metadata cleanup without cloud queues',
    qualityHighlight:
      'Every edit, stamp, compression pass, and security action executes locally on your device so sensitive documents are never uploaded to third-party servers',
  },
  'Convert to & from PDF': {
    workflowSummary:
      'convert between PDF and everyday image, Office, web, e-book, and structured data formats cleanly without slow server queues',
    audienceAndUseCases:
      'Useful for accountants, developers, students, publishers, and business teams turning photos, spreadsheets, Markdown notes, invoices, or scans into portable PDFs or extracting reusable data',
    qualityHighlight:
      'Conversions run directly on your own hardware so you get predictable formatting, clean typography, and strict local privacy with zero account walls',
  },
  'Image & Photo Tools': {
    workflowSummary:
      'prepare sharp, lightweight, and properly formatted visuals directly in your browser without complex photo editing suites',
    audienceAndUseCases:
      'Ideal for bloggers, e-commerce sellers, students, designers, and social media creators who need fast image adjustments for websites, online forms, thumbnails, product listings, and everyday sharing',
    qualityHighlight:
      'Every adjustment renders locally on your device so you get fast previews, clean output quality, and full control over file size and format with zero server uploads',
  },
  'QR & Barcode Tools': {
    workflowSummary:
      'create, customize, verify, and decode reliable scannable codes directly in your browser with zero tracking redirects or expiring links',
    audienceAndUseCases:
      'Useful for small businesses, retail packaging, restaurant menus, event tickets, business cards, Wi-Fi sharing, shipping labels, and warehouse inventory checks across print and digital media',
    qualityHighlight:
      'Codes are generated and scanned locally on your own hardware, producing sharp print-ready graphics and instant scan results without sending private URLs or product data to third-party servers',
  },
  'Text, Developer & Daily Utilities': {
    workflowSummary:
      'solve everyday calculations, unit conversions, text formatting, and developer or security tasks quickly in one distraction-free workspace',
    audienceAndUseCases:
      'Designed for students, creators, shoppers, finance planners, and software engineers who want accurate instant answers without searching through cluttered pages, popups, or spreadsheet formulas',
    qualityHighlight:
      'All calculations, formatting, hashing, and conversions run immediately on your own device with clean readable results, offline resilience after loading, and complete privacy',
  },
};

export function getToolPageContent(tool: CatalogTool): GeneratedToolContent {
  if (tool.slug === 'qr-code-generator') {
    const qrAboutParagraphs = [
      'QR Code Generator on Tveezal Sutra lets you create permanent, static, scannable QR codes right inside your web browser with zero server uploads, no account signups, and no expiring redirect links. Simply type or paste any website URL, plain text note, phone number, or formatted payload, or tap the built-in quick-fill chips for URL, Text, UPI, Wi-Fi, WhatsApp, and vCard to format your code cleanly in seconds.',
      'For everyday business and personal workflows, static QR codes make sharing effortless across print and screens. Direct customers to website links, landing pages, app downloads, or social profiles from flyers and banners; accept instant UPI payments at shop counters, freelance invoices, and donation desks; and share guest Wi-Fi access in cafes, offices, hotels, or homes without spelling out long passwords.',
      'You can also encode complete digital business cards (vCard) so contacts save your name, phone number, email, and company in one camera tap. Retailers and creators rely on high-resolution QR codes for product labels, packaging inserts, warranty registration, user manuals, event passes, tickets, and contactless restaurant or cafe menus that scan reliably from any modern smartphone.',
      'Customize every visual detail to match your brand without breaking scannability: pick from curated color themes or upload a custom photo background, add an optional bottom handle or caption, and upload a center logo with automatic High (H) error correction. Export crisp PNG, JPG, or vector SVG up to 2048px or copy straight to clipboard in one click.',
    ];

    return {
      steps: [
        {
          title: 'Enter Text or Pick a Preset',
          description: 'Paste any link or use quick-fill chips for UPI, Wi-Fi, WhatsApp, or vCard.',
        },
        {
          title: 'Style Colors & Background',
          description: 'Choose themes, dot patterns, optional handle text, or upload a background photo.',
        },
        {
          title: 'Add a Center Logo (Optional)',
          description: 'Upload PNG, JPG, or SVG with auto High (H) error correction for reliable scanning.',
        },
        {
          title: 'Download or Copy Instantly',
          description: 'Export crisp PNG, JPG, or vector SVG—or copy straight to clipboard.',
        },
      ],
      ...buildToolSeoGuide(tool, qrAboutParagraphs),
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
            'Yes. Click the URL, Text, UPI, Wi-Fi, WhatsApp, or vCard quick-fill chips to insert a ready-to-edit format immediately.',
        },
        {
          question: 'Will adding a center logo stop phones from scanning my QR code?',
          answer:
            'When you upload a center logo, the generator automatically locks Error Correction to High (H, 30% data recovery) and places the logo cleanly inside a protective center badge so phones scan reliably.',
        },
        {
          question: 'Which export format should I pick for print vs. digital use?',
          answer:
            'Use SVG for large banners, signage, and vector print workflows (infinite sharpness at any size), or high-resolution 1024px–2048px PNG/JPG for menus, flyers, stickers, and social sharing.',
        },
        {
          question: 'Can I add a custom photo behind my QR card?',
          answer:
            'Yes. Upload any background photo and it automatically fits cleanly behind the soft rounded QR card while keeping the QR pattern sharp and scannable.',
        },
        {
          question: 'Can I add my Instagram or Telegram handle below the QR code?',
          answer:
            'Yes. Fill in the optional Bottom Text / Handle field to display a clean label below the QR code, or leave it blank for a minimal code-only card.',
        },
        {
          question: 'Are there watermarks or daily generation limits?',
          answer:
            'None. You can generate, customize, and download unlimited commercial or personal QR codes completely free with zero watermarks.',
        },
        {
          question: 'Can I copy the generated QR card directly without saving a file?',
          answer:
            'Yes. Click Copy Image to copy the rendered QR card directly to your clipboard for pasting into chats, slides, or documents.',
        },
        {
          question: 'Should I test my styled QR code before printing?',
          answer:
            'Yes—point your smartphone camera at the live preview on screen to verify instant scanning before sending designs to print.',
        },
      ],
    };
  }

  if (tool.slug === 'age-calculator') {
    const ageAboutParagraphs = [
      'Age Calculator on Tveezal Sutra gives you an exact chronological age breakdown in years, months, and days directly inside your browser. By accurately accounting for leap years and varying 28-, 29-, 30-, and 31-day calendar months, it removes the guesswork from manual counting and instantly displays total months, total weeks, total days, total hours, total minutes, live ticking seconds, and the remaining countdown to your next birthday.',
      'This tool is especially helpful for official exam and government job form eligibility checks where applications specify a strict cutoff date rather than today’s date. Simply adjust the "Age at the Date of" field to any past or future deadline—or type a full four-digit year like 1981 or 2015 straight into the Year selector—to verify whether a candidate meets minimum or maximum age criteria down to the exact day.',
      'Parents and educators routinely use exact date-to-date age calculation for school and college admission forms, kindergarten age cutoffs, and sports tournament brackets. It is equally useful for passport renewals, visa applications, insurance underwriting, and personal ID verification where accurate chronological age records are required.',
      'Everything runs 100% locally on your device with zero server uploads, no account signups, and one-click result copying—giving you a fast, private, and dependable way to check age on desktop or mobile anytime.',
    ];

    return {
      steps: [
        {
          title: 'Pick Date of Birth',
          description: 'Choose Day, Month, and Year or type a 4-digit year directly on your keyboard.',
        },
        {
          title: 'Set Target Date (Optional)',
          description: 'Keep today’s date for live seconds or pick any past or future cutoff date.',
        },
        {
          title: 'View Exact Breakdown',
          description: 'Instantly see years, months, days, hours, minutes, seconds, and next birthday.',
        },
        {
          title: 'Copy Result',
          description: 'Copy your formatted age summary to your clipboard in one click.',
        },
      ],
      ...buildToolSeoGuide(tool, ageAboutParagraphs),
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
          question: 'Can I type a year quickly on my keyboard instead of scrolling?',
          answer:
            'Yes. Focus or open the Year dropdown and type a full 4-digit year like 1995 or 2012 to jump straight to that year automatically.',
        },
        {
          question: 'Why does Total Seconds update live?',
          answer:
            'When "Age at the Date of" is set to Today, Total Hours, Total Minutes, and Total Seconds tick live every second using your device clock.',
        },
        {
          question: 'Can I copy the calculated age result quickly?',
          answer:
            'Yes. Click the Copy Result button beside your exact age headline to copy the full formatted summary including hours, minutes, and seconds.',
        },
        {
          question: 'Does this tool work offline or on mobile phones?',
          answer:
            'Yes. Once loaded, it runs completely client-side on mobile and desktop browsers with zero daily usage limits.',
        },
        {
          question: 'Is Tveezal Sutra Age Calculator completely free?',
          answer:
            'Yes, it is 100% free with no login, no ads inside the workspace, and unlimited calculations.',
        },
      ],
    };
  }

  if (tool.slug === 'merge-pdf') {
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
      ...buildToolSeoGuide(tool, mergeAboutParagraphs),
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

  if (tool.slug === 'split-pdf') {
    const splitAboutParagraphs = [
      'Split PDF on Tveezal Sutra lets you extract specific pages or divide a large PDF into multiple smaller PDF files directly inside your browser with zero file uploads, no account signups, and no watermarks. Drop any PDF into the upload box to view its total page count immediately, then pick your workflow from one unified Split Mode selector: Page Ranges (1-3, 5, 7-9), Odd Pages Only, Even Pages Only, Split Every N Pages, or Extract All Pages.',
      'Selecting Odd Pages Only, Even Pages Only, or entering custom ranges automatically highlights matching pages inside the built-in visual page preview grid below. Click any page card to toggle selection, or hover (and tap on mobile) to open a crisp large page viewer modal or exclude individual pages without slowing down large multi-hundred-page documents.',
      'This fast client-side workflow is ideal for pulling individual invoices or receipts from monthly accounting bundles, separating odd/even double-sided scans, extracting signature pages from multi-page contracts, and breaking oversized study packets into smaller files for email or portal upload limits. Single extracted PDFs download in one click, and multi-file splits bundle automatically into a clean ZIP archive alongside individual file download buttons.',
      'Because splitting runs 100% locally in your browser using background Web Workers and pdf-lib, private bank statements, tax documents, IDs, and internal business reports never leave your device—preserving sharp vector text and original layout across desktop, tablet, and mobile.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Click or drag and drop a PDF file into the full-width upload box to read its page count locally.',
        },
        {
          title: 'Choose Split Mode',
          description: 'Select Page Ranges, Odd Pages Only, Even Pages Only, Split Every N Pages, or Extract All Pages.',
        },
        {
          title: 'Refine Pages & Output',
          description: 'Click page thumbnails to include/exclude or zoom, then choose 1 combined PDF or separate PDFs (.zip).',
        },
        {
          title: 'Download Instantly',
          description: 'Save a single PDF immediately or download multiple split PDFs bundled in one ZIP.',
        },
      ],
      ...buildToolSeoGuide(tool, splitAboutParagraphs),
      faqs: [
        {
          question: 'Are my PDF files uploaded to a server when splitting?',
          answer:
            'No. All PDF parsing, page splitting, thumbnail previews, and ZIP bundling execute 100% locally inside your browser so your documents never leave your device.',
        },
        {
          question: 'How do I extract specific pages like 1-3, 5, and 7-9 into one PDF?',
          answer:
            'Select Page Ranges, enter "1-3, 5, 7-9", keep "Extract into 1 PDF" selected, and click Extract PDF to download one clean document containing only those pages.',
        },
        {
          question: 'Can I extract only odd pages or only even pages from a PDF?',
          answer:
            'Yes. Choose Odd Pages Only or Even Pages Only in the Split Mode dropdown and matching pages highlight automatically in the visual preview so you can export them into 1 PDF or separate files.',
        },
        {
          question: 'How do I split every single page of a PDF into separate files?',
          answer:
            'Choose Extract All Pages (or Split Every N Pages set to 1) and click Split PDF to generate one PDF per page and download them bundled together in a ZIP.',
        },
        {
          question: 'Can I visually inspect pages before choosing which ones to extract?',
          answer:
            'Yes. Page thumbnails load progressively right inside the workspace grid so you can click pages to toggle selection, exclude pages, or zoom into a full-screen preview modal.',
        },
        {
          question: 'What happens if I enter a page number higher than the PDF page count?',
          answer:
            'The range validator immediately flags out-of-range page numbers or syntax mistakes and shows the valid page range for your uploaded PDF before splitting.',
        },
        {
          question: 'Can Split PDF handle password-protected or corrupted PDF files?',
          answer:
            'The tool checks each PDF on upload and shows a clear message if the file is password-encrypted or corrupted so you know right away.',
        },
        {
          question: 'Does splitting reduce text sharpness or image quality?',
          answer:
            'No. Pages are copied directly at the PDF object level using pdf-lib without re-rendering them to images, preserving crisp vector text and original quality.',
        },
        {
          question: 'Can I download individual files from a multi-file split without opening the ZIP?',
          answer:
            'Yes. When multiple PDFs are created, you get both a one-click Download All (.zip) button and individual Download buttons for every generated PDF file.',
        },
        {
          question: 'Is there any watermark, signup, or page count limit?',
          answer:
            'Never. Tveezal Sutra Split PDF is completely free, requires no account, adds zero watermarks, and runs as fast as your local browser memory allows.',
        },
      ],
    };
  }

  if (tool.slug === 'edit-pdf-text') {
    const editAboutParagraphs = [
      'Edit PDF Text on Tveezal Sutra lets you modify existing PDF wording or place new editable text boxes directly inside your web browser with zero server uploads, no account signups, and no watermarks. Drop any PDF into the workspace to render your active page on demand while automatically detecting clickable text lines alongside their matched font family, point size, text color, and page background tone.',
      'For scanned documents, forms, invoices, or custom layout updates, click Add Text Box or Place on Click to add draggable text overlays anywhere on the page. Customize Helvetica, Times, or Courier typography, bold or italic styling, font size, text color, and an optional background cover mask box sized to hide old wording cleanly before writing replacement text on top.',
      'Switch smoothly between pages using Previous, Next, the direct Page Selector, or the on-demand Page Strip without loading every page into high-resolution memory upfront. Drag overlays with your pointer or nudge them cleanly into alignment, delete unwanted added items with a single click, and export your updated PDF locally via background Web Workers and pdf-lib.',
      'Because every rendering and PDF saving step executes 100% client-side in your own browser and cleans up temporary buffers after completion, sensitive contracts, resumes, bank statements, receipts, and internal office PDFs stay completely private across desktop, tablet, and mobile browsers.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Click or drag and drop a PDF into the upload box to inspect its pages locally.',
        },
        {
          title: 'Edit or Add Text',
          description: 'Click detected PDF text inline or drop a draggable replacement text overlay anywhere.',
        },
        {
          title: 'Style & Mask Background',
          description: 'Adjust font size, text color, position, and optional cover mask color to hide old text.',
        },
        {
          title: 'Export Updated PDF',
          description: 'Save and download your edited PDF locally in one click with zero watermarks.',
        },
      ],
      ...buildToolSeoGuide(tool, editAboutParagraphs),
      faqs: [
        {
          question: 'Does Edit PDF Text upload my PDF to an external server?',
          answer:
            'No. All PDF inspection, page rendering, text placement, and final saving run 100% inside your browser so your documents never leave your device.',
        },
        {
          question: 'Can I cover or white-out existing text before typing replacement text?',
          answer:
            'Yes. Keep Bg Mask enabled on any edited block or added text box, match or pick the cover color (white by default), and resize or drag the box cleanly over the old wording.',
        },
        {
          question: 'How do I move or reposition added text boxes on a PDF page?',
          answer:
            'Select any text overlay and drag its top Move grip handle with your mouse or finger, or use the keyboard arrow keys when the box frame is focused for fine 1pt alignment.',
        },
        {
          question: 'Can I change font size, bold/italic weight, and text color?',
          answer:
            'Yes. Selecting any detected block or custom overlay opens toolbar controls for Helvetica, Times, or Courier fonts, 6–72 pt sizing, Bold, Italic, and custom text color.',
        },
        {
          question: 'How do I delete a text box I added by mistake?',
          answer:
            'Select the added text box and click the X button on its top Move bar, click Delete Item in the toolbar, or press Delete while the box frame is selected.',
        },
        {
          question: 'Can I mask out existing PDF text without adding new text?',
          answer:
            'Yes. Click any detected text block and choose Mask Out in the toolbar to cover the original text cleanly with its sampled background color.',
        },
        {
          question: 'Will editing a multi-hundred-page PDF slow down my browser?',
          answer:
            'No. Edit PDF Text renders only the active page on demand and delegates PDF export to background Web Workers while cleaning up unused canvas buffers as you switch pages.',
        },
        {
          question: 'How do I jump between pages in a multi-page PDF?',
          answer:
            'Use the Previous and Next arrows, pick a page directly from the Page Selector dropdown, or open the optional Page Strip to preview thumbnails on demand.',
        },
        {
          question: 'What happens if my PDF is password-protected or encrypted?',
          answer:
            'The workspace validates the PDF right after upload and displays a clear notice if the document is encrypted or unreadable.',
        },
        {
          question: 'Does Tveezal Sutra add any watermark to exported PDFs?',
          answer:
            'Never. Exported PDFs remain completely clean with zero watermarks, account prompts, or daily file limits.',
        },
      ],
    };
  }

  if (tool.slug === 'add-page-numbers-pdf') {
    const pageNumAboutParagraphs = [
      'Add Page Numbers to PDF on Tveezal Sutra inserts crisp, publication-ready sequential numbering directly into any multi-page PDF inside your web browser with zero server uploads, no signup walls, and zero branding watermarks. Simply click or drop a PDF into the full-width upload area to inspect your document locally and unlock flexible page placement controls across Bottom Left, Bottom Center, Bottom Right, Top Left, Top Center, and Top Right margins.',
      'Pick from built-in format presets including {n}, Page {n}, Page {n} of {total}, or - {n} -, or enter a custom pattern tailored to contracts, academic theses, reports, invoices, and handbooks. Set any custom starting number, enable Skip First Page to leave cover sheets clean, or target specific page ranges such as 2-25 so front matter and appendices stay organized.',
      'Fine-tune Helvetica, Times Roman, or Courier typography, toggle bold weight, adjust font size and margin offset in exact points, and match any page theme with custom hex ink colors while verifying alignment on the lazy on-demand live preview page without rendering hundreds of unnecessary thumbnails upfront.',
      'Powered by client-side pdf-lib and pdfjs-dist, background Web Workers, batched async yielding, and automatic memory cleanup, Add Page Numbers to PDF numbers lengthy documents smoothly while keeping confidential files strictly on your own device.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Click or drag and drop a PDF file into the upload box to inspect total pages locally.',
        },
        {
          title: 'Pick Position & Format',
          description: 'Choose any top or bottom margin alignment, preset pattern, starting number, or cover skip.',
        },
        {
          title: 'Style & Preview Live',
          description: 'Customize font size, margin offset, range, and ink color on the on-demand page preview.',
        },
        {
          title: 'Download Numbered PDF',
          description: 'Stamp crisp sequential numbers via Web Workers and save your updated PDF instantly.',
        },
      ],
      ...buildToolSeoGuide(tool, pageNumAboutParagraphs),
      faqs: [
        {
          question: 'Does Add Page Numbers to PDF upload my files to a server?',
          answer:
            'No. All PDF inspection, preview rendering, page numbering, and final saving run 100% inside your browser so private documents never leave your device.',
        },
        {
          question: 'Can I skip the first cover page and start numbering at 1 on page 2?',
          answer:
            'Yes. Enable Skip first page with Start numbering at set to 1 so your cover sheet stays unnumbered and page 2 begins cleanly at 1.',
        },
        {
          question: 'Which page positions and number formats are supported?',
          answer:
            'You can align numbers at Bottom Left, Bottom Center, Bottom Right, Top Left, Top Center, or Top Right using presets like {n}, Page {n}, Page {n} of {total}, - {n} -, or your own custom {n}/{total} template.',
        },
        {
          question: 'Can I number only a specific page range inside a large PDF?',
          answer:
            'Yes. Switch Pages to number from All pages to Page range and enter comma-separated pages or ranges such as 2-15, 18.',
        },
        {
          question: 'How does Add Page Numbers handle mixed portrait and landscape pages?',
          answer:
            'Each page measures its own width, height, and visible crop box individually in pdf-lib so margins stay accurately aligned on every orientation.',
        },
        {
          question: 'Can I customize font size, margin distance, and ink color?',
          answer:
            'Yes. Adjust font family, bold weight, point size, margin offset in points, and any hex color while watching the live page preview update immediately.',
        },
        {
          question: 'Will numbering a multi-hundred-page PDF freeze my browser?',
          answer:
            'No. Processing runs off the main thread in a Web Worker with batched yielding and lazy single-page preview rendering so the interface stays responsive.',
        },
        {
          question: 'Does adding page numbers reduce text sharpness or vector quality?',
          answer:
            'Never. Your original PDF pages are preserved natively while crisp vector text numbers are drawn directly on top via pdf-lib.',
        },
        {
          question: 'What happens if I upload a password-protected PDF?',
          answer:
            'The tool validates the document right away and alerts you if it is encrypted so you know to unlock it first.',
        },
        {
          question: 'Are there any watermarks, daily limits, or signup requirements?',
          answer:
            'None. Add Page Numbers to PDF is completely free with zero watermarks, unlimited files, and instant downloads.',
        },
      ],
    };
  }

  if (tool.slug === 'add-watermark-pdf') {
    const watermarkAboutParagraphs = [
      'Add Watermark to PDF on Tveezal Sutra opens your document directly into a dedicated full-screen watermark studio inside your browser, keeping sensitive contracts, drafts, portfolios, invoices, and confidential briefs 100% private on your own device. As soon as you select or drop a PDF, the active page renders on demand via Web Workers and pdfjs-dist with a live, proportional watermark preview.',
      'Choose between crisp Text Watermarks (with presets like CONFIDENTIAL or DRAFT, Helvetica/Times/Courier typography, bold styling, font size, and custom hex colors) or Image Watermarks using your own transparent PNG logo or JPG stamp. Fine-tune opacity from 10% to 100%, rotate freely or snap to -45°, 0°, 45°, or 90°, pick any 9-point placement or 3×3 Tiled grid, and layer stamps either Over Content or Behind Content.',
      'Use the bottom navigation and zoom bar to verify placement across individual pages, target either All Pages or custom ranges like 1-3, 5, and click Export PDF to burn your configured watermark locally via pdf-lib and background Web Workers with instant download and automatic buffer cleanup.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Pick or drop a PDF file to launch directly into the full-screen watermark editor.',
        },
        {
          title: 'Choose Text or Image',
          description: 'Type custom watermark wording or upload a PNG/JPG logo with font, color, and scale options.',
        },
        {
          title: 'Tune Angle, Opacity & Layer',
          description: 'Adjust opacity, rotation, 9-point or tiled position, behind/over layering, and page range.',
        },
        {
          title: 'Export Watermarked PDF',
          description: 'Burn vector text or image stamps across pages in Web Workers and download locally.',
        },
      ],
      ...buildToolSeoGuide(tool, watermarkAboutParagraphs),
      faqs: [
        {
          question: 'Does Add Watermark to PDF upload my files or logo to any server?',
          answer:
            'No. Page rendering, watermark previewing, and PDF exporting all happen locally inside your browser using client-side Web Workers.',
        },
        {
          question: 'Can I add both text watermarks and image/logo watermarks?',
          answer:
            'Yes. Switch between Text mode (with custom wording, font, bold toggle, size, and color) and Image mode (PNG or JPG stamp with adjustable scale).',
        },
        {
          question: 'What watermark placement options are supported?',
          answer:
            'Pick any point on the 9-point page grid (Top/Middle/Bottom × Left/Center/Right), snap to Center Diagonal, or choose Tiled Across Page (3×3).',
        },
        {
          question: 'Can I place a watermark behind existing page text instead of over it?',
          answer:
            'Yes. Switch Layer between Over Content and Behind Content in the inspector to order the watermark stream behind existing page graphics.',
        },
        {
          question: 'How do I control watermark transparency and rotation angle?',
          answer:
            'Use the Opacity slider (10%–100%) and the Rotation slider (-180° to 180°) or quick presets (-45°, 0°, 45°, 90°) while watching the live canvas preview update.',
        },
        {
          question: 'Can I watermark only specific pages in a multi-page PDF?',
          answer:
            'Yes. Switch Pages to Watermark from All Pages to Custom Range and enter page numbers or ranges such as 1-3, 5.',
        },
        {
          question: 'Will opening a large multi-hundred-page PDF freeze my browser?',
          answer:
            'No. The workspace renders only the currently viewed page on demand and processes multi-page exports in yielded background Web Worker batches.',
        },
        {
          question: 'Does the exported PDF match what I see in the live preview?',
          answer:
            'Yes. Both the live preview and the pdf-lib exporter align positions, font scaling, opacity, and center-pivoted rotation proportionally to each page.',
        },
        {
          question: 'Can I open a different PDF without leaving the editor?',
          answer:
            'Yes. Click Open in the top bar to switch to another PDF, or click the back arrow (←) to return to the initial picker screen.',
        },
        {
          question: 'Are there any extra branding watermarks or file limits?',
          answer:
            'Never. Only your configured watermark is applied, with zero accounts, zero limits, and zero extra branding.',
        },
      ],
    };
  }

  if (tool.slug === 'sign-pdf') {
    const signAboutParagraphs = [
      'Sign PDF on Tveezal Sutra opens any contract, agreement, NDA, form, or offer letter directly into a full-screen client-side signature workspace inside your browser—keeping your documents and signature completely private on your own device with zero server uploads. Selecting or dropping a PDF immediately renders the active page on demand via Web Workers and pdfjs-dist.',
      'Create your signature in seconds using three flexible modes in the Signature Studio panel: Draw smoothly with mouse, trackpad, or touch using ink color and stroke width presets; Type your full name across four handwritten and editorial font styles; or Upload a PNG or JPG signature scan with optional automatic white-background removal.',
      'Drag and resize your signature directly over the live PDF page preview, fine-tune width and opacity, choose whether to stamp the active page only or every page in the document, and click Download Signed PDF to embed your signature cleanly via pdf-lib and Web Workers with instant local download and automatic memory cleanup.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Pick or drop a PDF document to launch immediately into the full-screen PDF signer.',
        },
        {
          title: 'Create Your Signature',
          description: 'Draw freehand on the smooth pad, type using handwritten styles, or upload a PNG/JPG image.',
        },
        {
          title: 'Position & Resize on Page',
          description: 'Drag your signature directly onto the live PDF preview, resize cleanly, and pick target pages.',
        },
        {
          title: 'Download Signed PDF',
          description: 'Embed your signature locally via pdf-lib in background Web Workers and save instantly.',
        },
      ],
      ...buildToolSeoGuide(tool, signAboutParagraphs),
      faqs: [
        {
          question: 'Does Sign PDF upload my documents or handwritten signature to a server?',
          answer:
            'No. Everything runs 100% inside your browser using client-side Web Workers, pdfjs-dist, and pdf-lib so sensitive agreements never leave your device.',
        },
        {
          question: 'What ways can I create a signature in Sign PDF?',
          answer:
            'You can draw freehand on the interactive signature pad, type your name in four signature font styles, or upload an existing PNG or JPG signature image.',
        },
        {
          question: 'Can I remove a white paper background from a photographed signature?',
          answer:
            'Yes. When uploading a JPG or white-background photo, leave the Remove white paper background option enabled to produce a clean transparent PNG automatically.',
        },
        {
          question: 'How do I position and resize my signature accurately on the PDF?',
          answer:
            'Drag the signature directly on the rendered page preview (or nudge with arrow keys), drag its bottom-right corner handle to resize, or adjust the width slider.',
        },
        {
          question: 'Can I sign just one page or stamp my signature across all pages?',
          answer:
            'Yes. Switch Apply Signature To between the current active page only (e.g. Page 1 Only) or All Pages before clicking Download Signed PDF.',
        },
        {
          question: 'Will opening a large multi-page PDF slow down my browser?',
          answer:
            'No. Sign PDF renders only the active page you are viewing on demand and yields background Web Worker batches during multi-page exports.',
        },
        {
          question: 'Does Sign PDF preserve original portrait, landscape, and rotated pages?',
          answer:
            'Yes. Both the live stage and pdf-lib exporter map coordinates across page CropBoxes and 0°, 90°, 180°, and 270° page rotations.',
        },
        {
          question: 'Can I switch to another PDF without leaving the full-screen editor?',
          answer:
            'Yes. Click Open in the top editor bar to choose a different PDF, or click the back arrow (←) to return to the initial picker and clear buffers.',
        },
        {
          question: 'Does signing a PDF compress or blur the original page text?',
          answer:
            'No. Your original PDF pages, vector text, and fonts stay completely intact while your crisp transparent signature is embedded directly via pdf-lib.',
        },
        {
          question: 'Are there any extra watermarks, file limits, or account signups?',
          answer:
            'Never. Sign unlimited PDF documents completely free with zero added watermarks and zero registration.',
        },
      ],
    };
  }

  if (tool.slug === 'add-stamps-pdf') {
    const stampsAboutParagraphs = [
      'Add Stamps to PDF on Tveezal Sutra launches your document immediately into a dedicated full-screen rubber stamp editor inside your browser—keeping contracts, invoices, permits, and approval packets 100% private on your own device with zero server uploads. As soon as you select or drop a PDF, the active page renders on demand via Web Workers and pdfjs-dist.',
      'Choose from classic one-click office stamp presets including APPROVED, DRAFT, PAID, CONFIDENTIAL, VERIFIED, and RECEIVED, enter your own custom stamp wording across double-framed, single-framed, or solid badge styles, or upload a transparent PNG or JPG image seal. Adjust ink color, rotation angle, opacity, and size while dragging and resizing the stamp live directly on the page.',
      'Inspect individual pages cleanly using the bottom navigation and zoom controls, target either the current page only, all pages, or custom page ranges such as 1-3, 5, and click Download Stamped PDF to embed crisp vector borders, bold typography, or raster emblems via pdf-lib and Web Workers with automatic buffer cleanup.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Pick or drop a PDF file to open immediately into the full-screen stamp studio.',
        },
        {
          title: 'Pick Preset, Custom Text, or Image',
          description: 'Choose APPROVED, PAID, DRAFT, CONFIDENTIAL, custom wording, or a PNG/JPG stamp.',
        },
        {
          title: 'Drag, Rotate & Target Pages',
          description: 'Position and resize the stamp live on the page, adjust angle and opacity, and pick pages.',
        },
        {
          title: 'Download Stamped PDF',
          description: 'Burn vector frames and text or image stamps locally via pdf-lib and Web Workers.',
        },
      ],
      ...buildToolSeoGuide(tool, stampsAboutParagraphs),
      faqs: [
        {
          question: 'Does Add Stamps to PDF upload my documents or company seals to a server?',
          answer:
            'No. Rendering, stamp previewing, and PDF exporting all execute locally inside your browser using client-side Web Workers, pdfjs-dist, and pdf-lib.',
        },
        {
          question: 'Which built-in stamp presets are included?',
          answer:
            'One-click presets include APPROVED, DRAFT, PAID, CONFIDENTIAL, VERIFIED, and RECEIVED, each paired with crisp rubber-stamp colors and customizable wording.',
        },
        {
          question: 'Can I upload my own company stamp or official PNG/JPG seal?',
          answer:
            'Yes. Switch to the Image Stamp tab in the right-hand inspector to upload any PNG or JPG seal, drag it onto the page, and adjust its scale, angle, and opacity.',
        },
        {
          question: 'What visual stamp border styles are available for text stamps?',
          answer:
            'Choose between classic Double Frame rubber stamps, Outline single-border stamps, or high-contrast Solid Badge stamps in Sans, Serif, or Mono typefaces.',
        },
        {
          question: 'Can I drag, resize, and rotate a stamp directly on the PDF page?',
          answer:
            'Yes. Drag the stamp anywhere across the live rendered page, drag its corner handle or slider to resize, and adjust the rotation angle freely from -180° to 180°.',
        },
        {
          question: 'Can I stamp only the current page, all pages, or a custom page range?',
          answer:
            'Yes. Choose between the current active page only, All pages, or Custom page ranges such as 1-3, 5 in the Pages to Stamp selector.',
        },
        {
          question: 'Will stamping a large multi-page PDF freeze my browser?',
          answer:
            'No. Only the visible page is rendered on demand, and multi-page stamp exports yield between small batches inside a background Web Worker.',
        },
        {
          question: 'Do stamps align properly on landscape and rotated PDF pages?',
          answer:
            'Yes. Both the live stage and the pdf-lib exporter account for each page CropBox and 0°, 90°, 180°, and 270° page rotation automatically.',
        },
        {
          question: 'Can I load another PDF without leaving the editor workspace?',
          answer:
            'Yes. Click Open in the top bar to load a new PDF file, or click the back arrow (←) to exit to the picker screen and clear memory buffers.',
        },
        {
          question: 'Are there any extra watermarks, daily quotas, or account requirements?',
          answer:
            'None. Stamp unlimited PDF documents completely free with zero added branding and zero registration.',
        },
      ],
    };
  }

  if (tool.slug === 'pdf-form-filler') {
    const formAboutParagraphs = [
      'PDF Form Filler in Tveezal Sutra lets you complete interactive AcroForm documents as well as flat non-fillable PDFs quickly inside a dedicated full-screen workspace right in your browser. As soon as you select a PDF file, the upload box transitions straight into a crisp live page viewer powered by pdfjs-dist Web Workers with automatic field detection via pdf-lib.',
      'All detected text inputs, multi-line fields, checkboxes, dropdown menus, and radio button groups appear both interactively over the PDF page and cleanly organized in the right-hand inspector panel, with one-click page jumping for multi-page packets. For scanned or flat forms without AcroForm inputs, you can place draggable custom text boxes and vector checkmarks anywhere on any page.',
      'When your form is ready, choose whether to preserve editable form fields for future changes or toggle Flatten form fields to lock every entry permanently into static page content so no recipient can accidentally alter values later. Every scan, render, and export runs 100% locally in your browser with zero file uploads, no watermarks, and no account registration required.',
    ];

    return {
      steps: [
        {
          title: 'Select PDF Form',
          description: 'Choose or drop a PDF document to open immediately into the full-screen form filler.',
        },
        {
          title: 'Fill Interactive Fields',
          description: 'Complete detected text inputs, checkboxes, dropdowns, and radio choices on the canvas or sidebar.',
        },
        {
          title: 'Place Text or Checkmarks',
          description: 'Add and drag custom text boxes or checkmarks anywhere on flat or non-fillable PDF pages.',
        },
        {
          title: 'Flatten or Save Editable PDF',
          description: 'Optionally toggle Flatten form fields and click Download Filled PDF cleanly in your browser.',
        },
      ],
      ...buildToolSeoGuide(tool, formAboutParagraphs),
      faqs: [
        {
          question: 'Is this PDF Form Filler 100% private and client-side?',
          answer:
            'Yes. Form field detection, live page rendering, and PDF saving run entirely in your browser via Web Workers. Your tax forms, contracts, and personal documents are never uploaded to any server.',
        },
        {
          question: 'What types of interactive PDF form fields are supported?',
          answer:
            'Tveezal Sutra detects standard AcroForm single-line and multi-line text inputs, checkboxes, dropdown lists, option lists, and radio button groups across all pages.',
        },
        {
          question: 'Can I still fill out a flat PDF that has no interactive fields?',
          answer:
            'Yes. Use the + Add Text or + Checkmark buttons—or switch to Click to Add Text / Check mode above the canvas—to place and drag custom text boxes and checkmarks anywhere on any page.',
        },
        {
          question: 'What does the Flatten form fields toggle do?',
          answer:
            'When Flatten form fields is turned on, interactive inputs are merged permanently into static PDF page graphics before download so completed values cannot be edited easily later. Leave it off to keep fields fillable.',
        },
        {
          question: 'Can I click directly on form fields on the PDF page preview?',
          answer:
            'Yes. Detected fields are highlighted directly over the rendered page so you can click checkboxes, select dropdown choices, type into text fields, or edit them from the right-hand inspector interchangeably.',
        },
        {
          question: 'How do multi-page forms jump to the right page?',
          answer:
            'Clicking any field in the right-hand Form Fields panel automatically switches the live canvas to that field’s page, or you can browse manually with the bottom page controls.',
        },
        {
          question: 'Can I customize placed text color, font, and size on flat PDFs?',
          answer:
            'Yes. Select any added text box or checkmark on the page to change its font family (Helvetica, Times, or Courier), toggle Bold, resize from 8pt to 32pt, or switch ink colors.',
        },
        {
          question: 'Will large multi-page PDF forms freeze the browser tab?',
          answer:
            'No. Active pages are rendered on demand with render-task cancellation, and form parsing and PDF writing yield between batches inside a background Web Worker.',
        },
        {
          question: 'Does PDF Form Filler handle rotated or cropped PDF pages accurately?',
          answer:
            'Yes. Both the interactive field overlay mapper and the final pdf-lib exporter adjust cleanly for each page CropBox and 0°, 90°, 180°, or 270° rotation.',
        },
        {
          question: 'Is there any limit on pages, downloads, or document size?',
          answer:
            'No. Because everything executes locally on your device without server queues, you can fill and download unlimited PDF forms completely free with zero added branding.',
        },
      ],
    };
  }

  if (tool.slug === 'create-fillable-pdf-form') {
    const createFormAboutParagraphs = [
      'Create Fillable PDF Form in Tveezal Sutra transforms any static PDF document into an interactive AcroForm directly inside your browser without uploading files to external servers. As soon as you select or drop a PDF, the upload box transitions straight into a full-screen form design workspace backed by pdfjs-dist Web Worker page rendering and pdf-lib AcroForm creation.',
      'Choose between Text Field, Checkbox, Dropdown, and Radio Button tools in the top mode strip or right-hand inspector, click on the page or add fields directly, drag boxes smoothly into position, and drag the bottom-right corner handle to resize every control. For each selected field, customize its unique PDF AcroForm field name, multi-line option, required flag, default value or checked state, and comma-separated dropdown or radio choices.',
      'When your layout is complete, click Download Fillable PDF to generate real interactive PDF form fields mapped cleanly from visual canvas coordinates to each page CropBox and rotation via Web Workers. Your downloaded form works seamlessly in Adobe Acrobat, Chrome, Edge, macOS Preview, and Tveezal Sutra’s own PDF Form Filler with zero watermarks or registration required.',
    ];

    return {
      steps: [
        {
          title: 'Select Base PDF',
          description: 'Pick or drop any PDF file to launch directly into the full-screen fillable form studio.',
        },
        {
          title: 'Place Form Controls',
          description: 'Add Text Fields, Checkboxes, Dropdowns, or Radio Buttons on any page and drag or resize them live.',
        },
        {
          title: 'Configure Names & Options',
          description: 'Set each unique field name, default text or checked state, required flag, and comma-separated choices.',
        },
        {
          title: 'Download Interactive PDF',
          description: 'Embed real pdf-lib AcroForm widgets locally in your browser and save your ready-to-fill PDF.',
        },
      ],
      ...buildToolSeoGuide(tool, createFormAboutParagraphs),
      faqs: [
        {
          question: 'Does Create Fillable PDF Form produce real interactive AcroForm fields?',
          answer:
            'Yes. Every Text Field, Checkbox, Dropdown, and Radio Button is created as a standard AcroForm object via pdf-lib so recipients can type, check, and pick options in any PDF reader.',
        },
        {
          question: 'Are my PDF templates or client forms uploaded to a server?',
          answer:
            'No. Page rendering via pdfjs-dist and AcroForm creation via pdf-lib run 100% locally in your browser with zero server uploads.',
        },
        {
          question: 'What form control types can I place onto a PDF?',
          answer:
            'You can place single-line or multi-line Text Fields, Checkboxes, Dropdown menus, and Radio Button groups across any page of your PDF.',
        },
        {
          question: 'How do I group multiple radio buttons together?',
          answer:
            'Either specify comma-separated options (such as Yes, No) inside one placed Radio field, or give multiple separate Radio buttons the same Radio Group Name so only one choice can be active at a time.',
        },
        {
          question: 'Can I move and resize fields visually on the PDF page?',
          answer:
            'Yes. Drag any placed box anywhere on the active page preview and drag the bottom-right handle on the selected box—or type exact percentages in the inspector panel.',
        },
        {
          question: 'What happens if two non-radio fields share the same field name?',
          answer:
            'The inspector highlights duplicate names immediately, and the exporter automatically appends a unique suffix during save so no field overwrites another.',
        },
        {
          question: 'Can I pre-fill default text, checked boxes, or default dropdown values?',
          answer:
            'Yes. Select any field on the page to set its initial default text value, default checked state for checkboxes, or default selected choice for dropdowns and radio groups.',
        },
        {
          question: 'Do created fields align cleanly on landscape or rotated PDF pages?',
          answer:
            'Yes. Visual top-left coordinates are mathematically mapped back through each page’s CropBox and 0°, 90°, 180°, or 270° rotation before creating widgets in pdf-lib.',
        },
        {
          question: 'Will designing forms on large multi-page PDFs freeze my browser?',
          answer:
            'No. Only the active visible page is rendered on demand via pdfjs-dist, and exporting batches across Web Workers with non-blocking yields.',
        },
        {
          question: 'Can I test and fill the exported form right away inside Tveezal Sutra?',
          answer:
            'Yes. Open your downloaded PDF in Tveezal Sutra’s PDF Form Filler, Adobe Acrobat, or any modern browser to verify every text input, checkbox, dropdown, and radio choice immediately.',
        },
      ],
    };
  }

  if (tool.slug === 'edit-pdf-metadata') {
    const metadataAboutParagraphs = [
      'Edit PDF Metadata in Tveezal Sutra lets you inspect, edit, or wipe hidden document properties directly inside your browser without uploading sensitive files to any external server. As soon as you choose or drop a PDF, the upload box transitions straight into a full-screen metadata studio featuring an interactive page preview powered by pdfjs-dist Web Workers alongside a structured property inspector driven by pdf-lib.',
      'Existing values for Title, Author, Subject, Keywords, Creator Application, and PDF Producer are read automatically without overwriting your original creator or producer signatures until you decide to change them. You can also view existing CreationDate and ModificationDate timestamps, track how many properties have been edited, revert back with Reset, or clear every editable metadata field in one click with Clear All.',
      'When you click Download Updated PDF, pdf-lib writes your exact metadata fields locally inside a background Web Worker, refreshes ModificationDate to the export timestamp, and streams out a clean standards-compliant PDF ready for publishing, archiving, SEO indexing, or private sharing with zero watermarks or file-size limits.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Pick or drop any PDF document to launch immediately into the full-screen metadata inspector.',
        },
        {
          title: 'Review Existing Fields',
          description: 'Inspect current Title, Author, Subject, Keywords, Creator, Producer, and date timestamps alongside a live page preview.',
        },
        {
          title: 'Edit or Clear Properties',
          description: 'Type updated document properties, separate keywords cleanly, Reset edits, or wipe everything with Clear All.',
        },
        {
          title: 'Download Updated PDF',
          description: 'Apply all metadata changes locally via pdf-lib Web Workers and save your updated PDF file.',
        },
      ],
      ...buildToolSeoGuide(tool, metadataAboutParagraphs),
      faqs: [
        {
          question: 'Which PDF metadata fields can I view and edit?',
          answer:
            'You can inspect and update Title, Author, Subject, Keywords, Creator Application, and PDF Producer, while also viewing recorded CreationDate and ModificationDate timestamps.',
        },
        {
          question: 'Are my confidential PDF documents uploaded anywhere when editing metadata?',
          answer:
            'No. All pdf-lib metadata parsing, updates, and pdfjs-dist page previews execute 100% locally inside your browser with zero server uploads.',
        },
        {
          question: 'Does opening a PDF overwrite existing Creator or Producer fields automatically?',
          answer:
            'No. Both inspection and saving load your document with metadata auto-overwriting disabled so your original Creator and Producer values stay intact unless you edit them.',
        },
        {
          question: 'Can I clear all identifying metadata before sharing a PDF?',
          answer:
            'Yes. Click Clear All in the right-hand inspector to blank out Title, Author, Subject, Keywords, Creator, and Producer in one click before downloading.',
        },
        {
          question: 'How should I format multiple keywords in the Keywords box?',
          answer:
            'Enter comma-separated terms (for example: finance, 2026 report, executive summary). Your exact keyword string is saved cleanly into the PDF document info dictionary.',
        },
        {
          question: 'Does editing metadata alter the text, fonts, or layout of my PDF pages?',
          answer:
            'No. Page streams, graphics, and annotations remain untouched—only the document info metadata properties and modification timestamp are updated.',
        },
        {
          question: 'Why does changing the Title matter for browsers and search engines?',
          answer:
            'Web browsers, operating system search indexes, and search engines often display the embedded PDF Title rather than the raw filename in tabs and search results.',
        },
        {
          question: 'Can I undo edits before downloading my file?',
          answer:
            'Yes. Click Reset in the inspector at any time to restore all six metadata inputs back to the original values read from the uploaded PDF.',
        },
        {
          question: 'Will previewing a long multi-page PDF freeze my browser?',
          answer:
            'No. Only the active visible page is rendered on demand in a pdfjs-dist Web Worker while metadata reads and saves yield across ticks.',
        },
        {
          question: 'Is Edit PDF Metadata free to use without watermarks or limits?',
          answer:
            'Yes. You can inspect and export unlimited PDF files locally inside Tveezal Sutra with zero watermarks, subscriptions, or sign-ups.',
        },
      ],
    };
  }

  if (tool.slug === 'remove-pdf-metadata') {
    const removeMetadataAboutParagraphs = [
      'Remove PDF Metadata in Tveezal Sutra scrubs hidden identifying information from your PDF files directly inside your browser before you send contracts, resumes, reports, or legal filings. As soon as you select or drop a PDF, the workspace transitions into a full-screen privacy inspector featuring an isolated zoomable page preview rendered by pdfjs-dist Web Workers alongside a detailed metadata audit driven by pdf-lib.',
      'Before removing anything, the right-hand panel reveals every hidden property currently embedded inside your PDF—Title, Author, Subject, Keywords, Creator Application, PDF Producer, Creation Date, Modification Date, and hidden XMP catalog packets. Keep the recommended Strip All Metadata option active for complete privacy scrubbing, or toggle individual checkboxes to remove only specific fields while leaving others intact.',
      'When you click Download Clean PDF, pdf-lib processes a fresh byte copy inside a background Web Worker, clears every selected Document Info property and timestamp without adding software branding, removes catalog XMP packets when Strip All is enabled, and saves a clean file ready for anonymous or external sharing.',
    ];

    return {
      steps: [
        {
          title: 'Select PDF Document',
          description: 'Pick or drop any PDF file locally to open directly into the full-screen privacy metadata scrubber.',
        },
        {
          title: 'Audit Hidden Metadata',
          description: 'Inspect detected Title, Author, Subject, Keywords, Creator, Producer, Dates, and XMP streams in real time.',
        },
        {
          title: 'Choose All or Selective Strip',
          description: 'Keep Strip All Metadata enabled for full privacy or check only the specific fields you want removed.',
        },
        {
          title: 'Download Clean PDF',
          description: 'Scrub selected properties in a background pdf-lib Web Worker and save your sanitized PDF locally.',
        },
      ],
      ...buildToolSeoGuide(tool, removeMetadataAboutParagraphs),
      faqs: [
        {
          question: 'What hidden information can a PDF leak if I do not strip metadata?',
          answer:
            'PDFs commonly store author names, company or workstation identifiers, software versions (Creator and Producer), document titles, keywords, exact creation and modification timestamps, and embedded XMP XML streams.',
        },
        {
          question: 'Are my private PDF documents uploaded to any server during scrubbing?',
          answer:
            'No. Metadata inspection via pdf-lib and page previews via pdfjs-dist run 100% locally inside your browser—files never leave your device.',
        },
        {
          question: 'What is the difference between Strip All Metadata and selective removal?',
          answer:
            'Strip All clears every Document Info entry (Title, Author, Subject, Keywords, Creator, Producer), removes CreationDate and ModDate timestamps, and deletes any hidden catalog XMP metadata stream. Selective checkboxes let you clear specific fields while keeping others.',
        },
        {
          question: 'Does Remove PDF Metadata inject a new Producer or date stamp on export?',
          answer:
            'No. Exporting disables pdf-lib automatic metadata writing so your downloaded clean PDF does not gain unwanted Producer or ModificationDate fingerprints.',
        },
        {
          question: 'Will stripping metadata change how my PDF pages look or print?',
          answer:
            'No. Page text, vector artwork, images, and fonts remain untouched—only hidden document properties and XMP metadata packets are removed.',
        },
        {
          question: 'Can I preview what metadata exists before removing it?',
          answer:
            'Yes. As soon as your PDF loads, the right-hand panel displays the exact "Before" value found for every metadata field and indicates which items will be cleared.',
        },
        {
          question: 'Does zooming or scrolling the PDF preview scale the side inspector?',
          answer:
            'No. The PDF page sits inside its own dedicated scrollable and zoomable container separate from the top bar, pagination footer, and metadata inspector.',
        },
        {
          question: 'Can I clear only Author and Dates while keeping the PDF Title?',
          answer:
            'Yes. Uncheck Strip All Metadata (or uncheck Title individually) so only the properties you leave checked are scrubbed from the exported file.',
        },
        {
          question: 'Will large multi-page PDFs freeze my browser while inspecting?',
          answer:
            'No. Only the currently visible preview page is rendered on demand in a pdfjs-dist Web Worker while metadata reads and writes yield cleanly across ticks.',
        },
        {
          question: 'Is Remove PDF Metadata completely free without limits or watermarks?',
          answer:
            'Yes. You can sanitize unlimited PDF documents locally inside Tveezal Sutra with zero watermarks, file caps, or sign-ups.',
        },
      ],
    };
  }

  if (tool.slug === 'compress-image') {
    const compressImageAboutParagraphs = [
      'Compress Image in Tveezal Sutra lets you shrink single or multiple JPG, PNG, WebP, GIF, or BMP images directly inside your web browser without uploading private photos, scanned forms, or brand graphics to any external server. As soon as you choose or drop your images, the upload box transitions smoothly into compact preview cards showing thumbnails, filenames, original file sizes, and exact pixel dimensions.',
      'Exact Target KB & MB Compression: Instead of guessing abstract quality percentages, simply enter your desired target number—such as 50 KB, 150 KB, or 1.2 MB—choose KB or MB, select your output format (JPG, PNG, or WebP), and click Compress & Download. The engine runs a fast, multi-step binary search over lossy encoding quality and automatically scales pixel dimensions only when required to fit cleanly inside your requested file-size budget.',
      'Format Guide — JPG (.jpg): JPEG is the best everyday format for photographs, portraits, ID photos, scanned paperwork, and social media pictures. By selectively discarding subtle color redundancies invisible to the human eye, JPEG reaches tight portal thresholds like 20 KB or 50 KB while keeping crisp facial features and readable document text.',
      'Format Guide — PNG (.png): PNG preserves crisp pixel edges, typography, and transparent backgrounds through lossless compression, making it ideal for UI screenshots, icons, logos, signatures, and diagrams. Because PNG encoding does not reduce quality with a slider, hitting strict KB targets in PNG works by gently scaling pixel dimensions proportionally until your file fits under the cap.',
      'Format Guide — WebP (.webp): Modern WebP delivers both lossy size efficiency and optional alpha transparency, often producing 25% to 35% smaller files than comparable JPG or PNG images. When browsers lack WebP canvas encoding support, our encoder automatically detects the browser MIME result and falls back cleanly to JPEG so target compression still succeeds.',
      'Exam, Visa, Passport & Government Portal Tips: Many scholarship, university admission, civil service, and passport application forms enforce strict 20 KB, 50 KB, or 100 KB upload limits. Upload your scan or portrait photo, type the exact portal maximum (for example 48 KB to stay safely under 50 KB), select JPG, and click Compress & Download for an instant portal-ready image.',
      'Website Performance, E-Commerce & Email Tips: Large unoptimized camera photos slow down landing pages, hurt Core Web Vitals (LCP), and bounce in email attachments. Compressing product shots and blog banners to 120–250 KB in WebP or JPG dramatically speeds up page loads across desktop and mobile networks without noticeable visual loss.',
      'Single & Multi-Image Batch Workflow: Compress one photo for immediate direct download, or add multiple images together to compress them in smooth background batches bundled into a neat ZIP archive alongside individual per-image Save buttons. Use Add More to append extra photos or Start Over to return cleanly to a fresh upload box.',
      '5 Core Performance Pillars & Complete Privacy: Heavy image decoding and canvas compression offload into an OffscreenCanvas Web Worker when supported, yield cleanly across animation frames during multi-step or batch runs so your tab never freezes, render previews lazily on demand, and immediately close ImageBitmap handles, reset canvas buffers, and revoke temporary Blob URLs. All camera EXIF/GPS coordinates are naturally stripped during canvas re-encoding with zero server uploads or watermarks.',
    ];

    return {
      steps: [
        {
          title: 'Select Image(s)',
          description: 'Click or drop one or multiple JPG, PNG, WebP, GIF, or BMP files onto the upload box.',
        },
        {
          title: 'Verify Preview Cards',
          description: 'Inspect each selected thumbnail, filename, pixel resolution, and original file size.',
        },
        {
          title: 'Choose Size & Format',
          description: 'Type your target KB or MB limit and pick JPG, PNG, or WebP output.',
        },
        {
          title: 'Compress & Download',
          description: 'Click Compress & Download to optimize locally via Web Workers and save immediately.',
        },
      ],
      ...buildToolSeoGuide(tool, compressImageAboutParagraphs),
      faqs: [
        {
          question: 'Which image formats can I compress in Tveezal Sutra?',
          answer:
            'You can select one or multiple JPG/JPEG, PNG, WebP, GIF, BMP, and browser-readable images and compress them locally without uploading anything.',
        },
        {
          question: 'Can I enter an exact target file size in KB or MB?',
          answer:
            'Yes. Type any target number directly into the size box and switch between KB and MB—the compressor tunes quality and, if needed, resolution smoothly to meet your budget.',
        },
        {
          question: 'Are my photos or screenshots sent to an external server?',
          answer:
            'No. All decoding via createImageBitmap and compression via OffscreenCanvas Web Workers or HTML5 Canvas happens 100% locally in your browser.',
        },
        {
          question: 'Can I compress multiple images at the same time?',
          answer:
            'Yes. Drop or add multiple images to see compact thumbnails for every file, click Compress & Download All to get a single clean ZIP, or save individual images one by one.',
        },
        {
          question: 'How does Auto format choose between WebP and JPEG?',
          answer:
            'Auto picks WebP (preserving transparency) for PNG/WebP inputs when supported by your browser—falling back cleanly to JPEG when WebP canvas encoding is unavailable—and uses JPEG for photos.',
        },
        {
          question: 'What happens if my image is already smaller than the target size I entered?',
          answer:
            'The compressor preserves high visual quality within your target budget and reports exact original vs. compressed sizes right below the button.',
        },
        {
          question: 'Will compressing large multi-megapixel photos freeze my browser tab?',
          answer:
            'No. Heavy decoding and canvas encoding offload to a background Web Worker when available, yield smoothly across animation frames during multi-image runs, and release memory immediately.',
        },
        {
          question: 'What if my browser does not support WebP canvas compression?',
          answer:
            'The engine checks the actual encoded Blob MIME type automatically and falls back cleanly to JPEG compression so target file sizes are still reached.',
        },
        {
          question: 'Do I have to configure complex sliders before compressing?',
          answer:
            'No. A sensible target size is pre-filled automatically based on your uploaded image—just adjust the number or KB/MB unit if needed and click Compress & Download.',
        },
        {
          question: 'Are there watermarks, file count caps, or daily limits?',
          answer:
            'No. You can compress and download unlimited images completely free with zero watermarks or registration.',
        },
      ],
    };
  }

  const isFileTool = !tool.isTextInputTool;
  const catSeo = CATEGORY_SEO_DETAILS[tool.mainCategory];
  const inputPhrase = isFileTool
    ? `Simply choose or drag and drop your ${tool.acceptLabel ?? 'local file'} into the workspace above to get started right away.`
    : `Just enter or paste your text and values into the workspace above to view clean, ready-to-use output right away.`;

  const fallbackHighlights = [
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
    ...buildToolSeoGuide(tool, fallbackHighlights),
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
    answer: `Tveezal Sutra organizes ${TOOLS_REGISTRY.length} non-duplicate browser tools across six color-coded categories: PDF Organize & Page Tools, PDF Edit & Security Tools, Convert to & from PDF, Image & Photo Tools, QR & Barcode Tools, and Text, Developer & Daily Utilities.`,
  },
  {
    question: 'Do I need to create an account or pay for a subscription?',
    answer:
      'No signup, login, or subscription is required. You can open any tool immediately with unlimited local usage and no watermarks.',
  },
  {
    question: `Can I search across all ${TOOLS_REGISTRY.length} tools quickly?`,
    answer:
      'Yes. Press Ctrl + K anywhere on the Home page or Tools Directory to jump directly into the live search bar and filter by tool name, description, category, or sub-category.',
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
      'Never. Unless you explicitly use the Add Watermark to PDF tool yourself, all exported documents remain completely clean.',
  },
  {
    question: `How do I browse all ${TOOLS_REGISTRY.length} tools from any page?`,
    answer:
      'Click the Explore Tools drawer button in the top navigation bar or scroll down to the always-open 6-column tool directory right above the footer on every page.',
  },
  {
    question: 'How does advertising on Tveezal Sutra work?',
    answer:
      'Tveezal Sutra offers 10 clean, privacy-safe poster banner slots with fixed monthly pricing (₹2,000/month for prime slots #1–#4 and ₹1,000/month for standard slots #5–#10) and zero third-party ad trackers.',
  },
];
