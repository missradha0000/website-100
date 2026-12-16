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
          className="min-h-[280px] w-full rounded-xl border border-[#4D4D4D] bg-[#222222] p-5 text-sm text-white placeholder-[#888888] focus:border-[#6366F1] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#888888]">
            Runs locally in your browser · Your data never leaves your device.
          </p>
          <div className="flex items-center gap-2.5">
            {textValue && (
              <button
                type="button"
                onClick={() => setTextValue('')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222222] px-4 py-2 text-xs font-medium text-[#D4D4D4] transition-colors hover:bg-[#323232] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#4F46E5]"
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
          ? 'border-[#6366F1] bg-[#6366F1]/12'
          : 'border-[#4D4D4D] bg-[#222222] hover:border-[#A5B4FC] hover:bg-[#262626]'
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
        className="mb-4 h-7 w-7 text-[#A3A3A3] transition-colors group-hover:text-[#A5B4FC]"
        strokeWidth={1.75}
        aria-hidden="true"
      />

      {selectedFile ? (
        <>
          <p className="font-display text-sm font-semibold text-white sm:text-base">
            {selectedFile.name}
          </p>
          <p className="mt-1.5 text-xs text-[#888888]">
            {formatBytes(selectedFile.size)} · Loaded locally in your browser
          </p>
          <span className="mt-4 inline-flex items-center rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-3.5 py-1.5 text-xs font-medium text-[#D4D4D4] transition-colors group-hover:border-[#A5B4FC] group-hover:text-white">
            Select another file
          </span>
        </>
      ) : (
        <>
          <p className="text-sm text-[#B3B3B3] sm:text-base">
            <span className="font-semibold text-white">Click to select a file</span> or drag and drop
          </p>
          <p className="mt-2.5 text-xs text-[#888888]">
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
      <section className="rounded-2xl border border-[#3D3D3D] bg-[#2A2A2A] p-6 sm:p-8">
        {/* Back Button (No Divider Line Below) */}
        <div>
          <button
            type="button"
            onClick={() => onBackToTools(tool.mainCategory)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-[#A5B4FC] transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Tools</span>
          </button>
        </div>

        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mt-5 flex flex-wrap items-center gap-1.5 text-xs text-[#888888]"
        >
          <span data-no-translate="true">Tveezal Sutra</span>
          <ChevronRight className="h-3.5 w-3.5 text-[#666666]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onBackToTools(tool.mainCategory)}
            className={`cursor-pointer font-medium hover:underline ${catMeta.textClass}`}
          >
            {tool.mainCategory}
          </button>
          <ChevronRight className="h-3.5 w-3.5 text-[#666666]" aria-hidden="true" />
          <span data-no-translate="true" className="text-[#D4D4D4]">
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
            className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            {tool.name}
          </h1>
        </div>
        <p className="mt-2 text-sm text-[#A3A3A3]">
          {tool.shortDescription}
        </p>

        {/* Workspace Area */}
        <div className="mt-6">
          {LazyToolComponent ? (
            <Suspense
              fallback={
                <div className="flex min-h-[240px] items-center justify-center gap-2.5 rounded-xl border border-[#3D3D3D] bg-[#222222] text-sm text-[#A3A3A3]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#A5B4FC]" aria-hidden="true" />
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

      {/* 2. 10-Slot Sponsored Banner (directly below tool box, directly ABOVE "How It Works") */}
      <div className="mt-10">
        <SponsoredBanner onAdvertiseClick={onAdvertiseClick} />
      </div>

      {/* 3. How It Works — Left-Aligned Direct on Canvas (No Boxes, No Divider Line) */}
      <section className="mt-14 lg:mt-24">
        <div className="text-left">
          <h2 className="font-display text-2xl font-bold tracking-tight text-white">
            How {tool.name} Works
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {content.steps.map((step, index) => (
            <div key={step.title} className="flex flex-col items-start text-left">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#6366F1] font-mono text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-3.5 font-display text-sm font-semibold text-white">
                {step.title}
              </h3>
              <p className="mt-1 text-xs text-[#A3A3A3]">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. About Tool — Left-Aligned 6-7 Line SEO-Friendly Description with Generous Desktop Gap */}
      <section className="mt-14 w-full text-left lg:mt-44">
        <h2 className="font-display text-2xl font-bold tracking-tight text-white">
          About {tool.name}
        </h2>
        <div className="mt-4 max-w-6xl space-y-3.5 text-sm leading-7 text-[#B3B3B3]">
          {content.aboutParagraphs.map((paragraph, idx) => (
            <p key={idx}>{paragraph}</p>
          ))}
        </div>
      </section>

      {/* 5. Multi-Open 10-Item FAQ Accordion (Generous Desktop Gap, No Divider Line) */}
      <section className="mt-14 lg:mt-40">
        <FaqAccordion title="Frequently Asked Questions" items={content.faqs} />
      </section>

      {/* 6. Related Tools (Matching Bento Grid) */}
      {relatedTools.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-white">
              Related {tool.mainCategory}
            </h2>
            <button
              type="button"
              onClick={() => onBackToTools(tool.mainCategory)}
              className="cursor-pointer text-xs font-medium text-[#A5B4FC] hover:text-white"
            >
              View all {tool.mainCategory} →
            </button>
          </div>

          <div className="grid grid-cols-1 border-l border-t border-[#3D3D3D] sm:grid-cols-2 lg:grid-cols-4">
            {relatedTools.map((rel) => {
              const relMeta = getMainCategoryMeta(rel.mainCategory);
              return (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectTool(rel.slug)}
                  className="group flex cursor-pointer flex-col items-start border-b border-r border-[#3D3D3D] bg-[#2A2A2A] p-5 text-left transition-colors hover:bg-[#323232]"
                >
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg shadow-sm ${relMeta.solidIconBoxClass}`}
                  >
                    <ToolIcon name={rel.icon} className="h-4 w-4" />
                  </span>
                  <p
                    data-no-translate="true"
                    className="mt-3.5 font-display text-sm font-semibold text-white"
                  >
                    {rel.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#A3A3A3]">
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
