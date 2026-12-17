import { Suspense, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  getMainCategoryMeta,
  getRelatedCatalogTools,
  getToolPageContent,
  type CatalogTool,
  type MainCategory,
} from '../data/toolsCatalog';
import { ToolIcon } from './ToolIcon';
import { ToolWorkspace } from './ToolWorkspace';
import { SponsoredBanner } from './SponsoredBanner';
import { FaqAccordion } from './FaqAccordion';
import { getLazyToolComponent } from '../tools/toolLoader';

interface ToolPageProps {
  tool: CatalogTool;
  onBackToTools: (category?: 'All' | MainCategory) => void;
  onSelectTool: (slug: string) => void;
  onAdvertiseClick: (slot?: number) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ToolInputWorkspace({ tool }: { tool: CatalogTool }) {
  const [textValue, setTextValue] = useState('');
  const [selectedFile, setSelectedFile] = useState<{ name: string; size: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (tool.isTextInputTool) {
    return (
      <div className="space-y-4">
        <textarea
          id="tool-text-input"
          rows={10}
          value={textValue}
          onChange={(e) => setTextValue(e.target.value)}
          placeholder={`Paste or type your input for ${tool.name} here...`}
          className="min-h-[280px] w-full rounded-xl border border-[var(--ts-border-strong)] bg-[var(--ts-bg-input)] p-5 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:border-[var(--ts-accent)] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[var(--ts-text-faint)]">
            Runs locally in your browser · Your data never leaves your device.
          </p>
          <div className="flex items-center gap-2.5">
            {textValue && (
              <button
                type="button"
                onClick={() => setTextValue('')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--ts-accent)] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--ts-accent-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Run {tool.name}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
          setSelectedFile({ name: file.name, size: file.size });
        }
      }}
      className={`group flex min-h-[340px] w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-16 text-center transition-colors sm:min-h-[390px] ${
        isDragging
          ? 'border-[var(--ts-accent)] bg-[var(--ts-accent-tint)]'
          : 'border-[var(--ts-border-strong)] bg-[var(--ts-bg-canvas)] hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-alt)]'
      }`}
    >
      <input
        type="file"
        accept={tool.accept ?? '*/*'}
        multiple={Boolean(tool.multiple)}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setSelectedFile({ name: file.name, size: file.size });
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      <Upload
        className="mb-4 h-7 w-7 text-[var(--ts-text-muted)] transition-colors group-hover:text-[var(--ts-accent-soft)]"
        strokeWidth={1.75}
        aria-hidden="true"
      />

      {selectedFile ? (
        <>
          <p className="font-display text-sm font-semibold text-[var(--ts-text-heading)] sm:text-base">
            {selectedFile.name}
          </p>
          <p className="mt-1.5 text-xs text-[var(--ts-text-faint)]">
            {formatBytes(selectedFile.size)} · Loaded locally in your browser
          </p>
          <span className="mt-4 inline-flex items-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ts-text-primary)] transition-colors group-hover:border-[var(--ts-accent)] group-hover:text-[var(--ts-text-heading)]">
            Select another file
          </span>
        </>
      ) : (
        <>
          <p className="text-sm text-[var(--ts-text-secondary)] sm:text-base">
            <span className="font-semibold text-[var(--ts-text-heading)]">Click to select a file</span> or drag and drop
          </p>
          <p className="mt-2.5 text-xs text-[var(--ts-text-faint)]">
            {tool.acceptLabel ?? 'Local files'}
          </p>
        </>
      )}
    </label>
  );
}

export function ToolPage({
  tool,
  onBackToTools,
  onSelectTool,
  onAdvertiseClick,
}: ToolPageProps) {
  const catMeta = getMainCategoryMeta(tool.mainCategory);
  const content = getToolPageContent(tool);
  const relatedTools = getRelatedCatalogTools(tool, 4);
  const LazyToolComponent = getLazyToolComponent(tool.slug);

  return (
    <main className="mx-auto w-full max-w-[1680px] px-3 pb-20 pt-4 sm:px-6 lg:px-8">
      {/* 1. Primary Tool Card Box — Full Edge-to-Edge Width */}
      <section className="rounded-2xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6 sm:p-8">
        {/* Back Button (No Divider Line Below) */}
        <div>
          <button
            type="button"
            onClick={() => onBackToTools(tool.mainCategory)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Tools</span>
          </button>
        </div>

        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mt-5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ts-text-faint)]"
        >
          <span data-no-translate="true">Tveezal Sutra</span>
          <ChevronRight className="h-3.5 w-3.5 text-[var(--ts-text-faint)]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onBackToTools(tool.mainCategory)}
            className={`cursor-pointer font-medium hover:underline ${catMeta.textClass}`}
          >
            {tool.mainCategory}
          </button>
          <ChevronRight className="h-3.5 w-3.5 text-[var(--ts-text-faint)]" aria-hidden="true" />
          <span data-no-translate="true" className="text-[var(--ts-text-primary)]">
            {tool.name}
          </span>
        </nav>

        {/* Title & Subtitle */}
        <div className="mt-3.5 flex items-center gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-sm ${catMeta.solidIconBoxClass}`}
          >
            <ToolIcon name={tool.icon} className="h-4.5 w-4.5" />
          </span>
          <h1
            data-no-translate="true"
            className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)] sm:text-3xl"
          >
            {tool.name}
          </h1>
        </div>
        <p className="mt-2 text-sm text-[var(--ts-text-muted)]">
          {tool.shortDescription}
        </p>

        {/* Workspace Area */}
        <div className="mt-6">
          {LazyToolComponent ? (
            <Suspense
              fallback={
                <div className="flex min-h-[240px] items-center justify-center gap-2.5 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)] text-sm text-[var(--ts-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--ts-accent-soft)]" aria-hidden="true" />
                  <span>Loading {tool.name}…</span>
                </div>
              }
            >
              <LazyToolComponent tool={tool} />
            </Suspense>
          ) : tool.hasWorkingEngine ? (
            <ToolWorkspace tool={tool} />
          ) : (
            <ToolInputWorkspace tool={tool} />
          )}
        </div>
      </section>

      {/* 2. Dedicated Ad Gap directly below the tool box */}
      <div aria-hidden="true" data-testid="tool-ad-gap" className="h-14 w-full sm:h-20" />

      {/* 3. 10-Slot Sponsored Banner Strip */}
      <div>
        <SponsoredBanner onAdvertiseClick={onAdvertiseClick} />
      </div>

      {/* 4. 4-Step "How to Use" — Left-Aligned Direct on Canvas */}
      <section className="mt-14 lg:mt-20">
        <div className="text-left">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)]">
            How to Use {tool.name}
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {content.steps.map((step, index) => (
            <div key={step.title} className="flex flex-col items-start text-left">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--ts-accent)] font-mono text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-3.5 font-display text-sm font-semibold text-[var(--ts-text-heading)]">
                {step.title}
              </h3>
              <p className="mt-1 text-xs text-[var(--ts-text-muted)]">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. ~100-Line Tool-Specific SEO Guide */}
      <section className="mt-14 w-full text-left lg:mt-24">
        <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)]">
          {tool.name} Guide
        </h2>
        <div className="mt-6 max-w-5xl space-y-6 text-sm leading-7 text-[var(--ts-text-secondary)]">
          {content.aboutSections.length > 0
            ? content.aboutSections.map((section) => (
                <div key={section.heading} className="space-y-2.5">
                  <h3 className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
                    {section.heading}
                  </h3>
                  {section.paragraphs.map((paragraph, pIdx) => (
                    <p key={pIdx}>{paragraph}</p>
                  ))}
                </div>
              ))
            : content.aboutParagraphs.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
        </div>
      </section>

      {/* 6. Multi-Open 10-Item FAQ Accordion */}
      <section className="mt-14 lg:mt-24">
        <FaqAccordion title="Frequently Asked Questions" items={content.faqs} />
      </section>

      {/* 7. Related Tools (Matching Bento Grid) */}
      {relatedTools.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--ts-text-heading)]">
              Related {tool.mainCategory}
            </h2>
            <button
              type="button"
              onClick={() => onBackToTools(tool.mainCategory)}
              className="cursor-pointer text-xs font-medium text-[var(--ts-accent-soft)] hover:text-[var(--ts-text-heading)]"
            >
              View all {tool.mainCategory} →
            </button>
          </div>

          <div className="grid grid-cols-1 border-l border-t border-[var(--ts-border)] sm:grid-cols-2 lg:grid-cols-4">
            {relatedTools.map((rel) => {
              const relMeta = getMainCategoryMeta(rel.mainCategory);
              return (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectTool(rel.slug)}
                  className="group flex cursor-pointer flex-col items-start border-b border-r border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-5 text-left transition-colors hover:bg-[var(--ts-bg-surface-hover)]"
                >
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg shadow-sm ${relMeta.solidIconBoxClass}`}
                  >
                    <ToolIcon name={rel.icon} className="h-4 w-4" />
                  </span>
                  <p
                    data-no-translate="true"
                    className="mt-3.5 font-display text-sm font-semibold text-[var(--ts-text-heading)]"
                  >
                    {rel.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ts-text-muted)]">
                    {rel.shortDescription}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
