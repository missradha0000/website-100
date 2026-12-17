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
  type ToolCategory,
  type ToolStatus,
};

/** Alias pointing directly to the 160-tool master registry */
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

  if (tool.slug === 'split-pdf') {
    const splitAboutParagraphs = [
      'Split PDF on Tveezal Sutra lets you extract specific pages or divide a large PDF into multiple smaller PDF files directly inside your browser with zero file uploads, no account signups, and no watermarks. Drop any PDF into the upload box to view its total page count immediately, then choose Page Ranges to pull exact pages like 1-3, 5, 7-9—either combined into one clean PDF or saved as separate PDF files for each range—or switch to Split Every N Pages to break long documents into equal chunks such as single pages or 5-page sections.',
      'Whenever you want to double-check which pages belong in your split, toggle the optional visual page picker to preview pages locally and click to include or exclude them without slowing down everyday text-range splits. Built-in range validation catches out-of-bounds page numbers and syntax typos immediately, while encrypted or damaged PDFs are detected cleanly with clear guidance.',
      'This fast client-side workflow is ideal for pulling individual invoices or receipts from monthly accounting bundles, extracting signature pages from multi-page legal contracts, separating study chapters or exam papers from long textbooks, and breaking oversized scanned packets into smaller files for email or portal upload limits. Single extracted PDFs download in one click, and multi-file splits bundle automatically into a clean ZIP archive alongside individual file download buttons.',
      'Because splitting runs 100% locally in your browser using pdf-lib, private bank statements, tax documents, IDs, and internal business reports never leave your device—preserving sharp vector text and original layout across desktop, tablet, and mobile.',
    ];

    return {
      steps: [
        {
          title: 'Select Your PDF',
          description: 'Click or drag and drop a PDF file into the full-width upload box to read its page count locally.',
        },
        {
          title: 'Choose Split Mode',
          description: 'Enter custom Page Ranges (e.g., 1-3, 5, 7-9) or choose Split Every N Pages.',
        },
        {
          title: 'Pick Output Format',
          description: 'Extract ranges into 1 combined PDF or split each range/chunk into separate PDF files.',
        },
        {
          title: 'Download Instantly',
          description: 'Save a single PDF immediately or download multiple split PDFs bundled in one ZIP.',
        },
      ],
      plainDescription: splitAboutParagraphs.join(' '),
      aboutParagraphs: splitAboutParagraphs,
      faqs: [
        {
          question: 'Are my PDF files uploaded to a server when splitting?',
          answer:
            'No. All PDF parsing, page splitting, optional previews, and ZIP bundling execute 100% locally inside your browser so your documents never leave your device.',
        },
        {
          question: 'How do I extract specific pages like 1-3, 5, and 7-9 into one PDF?',
          answer:
            'In Page Ranges mode, enter "1-3, 5, 7-9", keep "Extract into 1 PDF" selected, and click Extract PDF to download one clean document containing only those pages.',
        },
        {
          question: 'Can I split each entered page range into its own separate PDF file?',
          answer:
            'Yes. Select "Split each range into its own PDF" in Page Ranges mode and each comma-separated range will be saved as an individual PDF inside a clean ZIP bundle.',
        },
        {
          question: 'How do I split every single page of a PDF into separate files?',
          answer:
            'Switch to "Split Every N Pages", leave the chunk size set to 1 (or click "Every 1 page"), and click Split PDF to generate one PDF per page and download them together as a ZIP.',
        },
        {
          question: 'Can I visually see pages before choosing which ones to extract?',
          answer:
            'Yes. In Page Ranges mode, click "Pick Pages Visually" to load page thumbnails locally and click pages to add or remove them from your range automatically.',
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
      'Tveezal Sutra organizes 160 non-duplicate browser tools across six color-coded categories: PDF Organize & Page Tools, PDF Edit & Security Tools, Convert to & from PDF, Image & Photo Tools, QR & Barcode Tools, and Text, Developer & Daily Utilities.',
  },
  {
    question: 'Do I need to create an account or pay for a subscription?',
    answer:
      'No signup, login, or subscription is required. You can open any tool immediately with unlimited local usage and no watermarks.',
  },
  {
    question: 'Can I search across all 160 tools quickly?',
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
    question: 'How do I browse all 160 tools from any page?',
    answer:
      'Click the Explore Tools drawer button in the top navigation bar or scroll down to the always-open 6-column tool directory right above the footer on every page.',
  },
  {
    question: 'How does advertising on Tveezal Sutra work?',
    answer:
      'Tveezal Sutra offers 10 clean, privacy-safe poster banner slots with fixed monthly pricing (₹2,000/month for prime slots #1–#4 and ₹1,000/month for standard slots #5–#10) and zero third-party ad trackers.',
  },
];
