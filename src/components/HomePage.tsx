import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  HardDrive,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  GENERAL_FAQS,
  MAIN_CATEGORIES,
  TOOLS_CATALOG,
  type MainCategory,
} from '../data/toolsCatalog';
import { SponsoredBanner } from './SponsoredBanner';
import { FaqAccordion } from './FaqAccordion';
import { UnifiedCategorySection } from './ToolsDirectoryPage';
import { WhyChooseSection } from './WhyChooseSection';

interface HomePageProps {
  onSelectTool: (slug: string) => void;
  onAdvertiseClick: (slot?: number) => void;
  onBrowseAllTools: (category?: 'All' | MainCategory) => void;
}

export function HomePage({
  onSelectTool,
  onAdvertiseClick,
  onBrowseAllTools,
}: HomePageProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeCategory, setActiveCategory] = useState<'All' | MainCategory>('All');
  const [query, setQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<
    Record<string, boolean>
  >({});

  // Ctrl + K / Cmd + K focuses search input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleCategory = (name: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [name]: !prev[name],
    }));
  };

  const normalizedQuery = query.trim().toLowerCase();

  const filteredTools = useMemo(() => {
    return TOOLS_CATALOG.filter((tool) => {
      if (activeCategory !== 'All' && tool.mainCategory !== activeCategory) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        tool.name.toLowerCase().includes(normalizedQuery) ||
        tool.shortDescription.toLowerCase().includes(normalizedQuery) ||
        tool.mainCategory.toLowerCase().includes(normalizedQuery) ||
        tool.subCategory.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [activeCategory, normalizedQuery]);

  const categoryGroups = useMemo(() => {
    const categoriesToRender =
      activeCategory === 'All'
        ? MAIN_CATEGORIES
        : MAIN_CATEGORIES.filter((c) => c.name === activeCategory);

    return categoriesToRender
      .map((catMeta) => {
        const orderedTools = catMeta.subCategories.flatMap((subName) =>
          filteredTools.filter(
            (t) => t.mainCategory === catMeta.name && t.subCategory === subName
          )
        );
        return { catMeta, tools: orderedTools };
      })
      .filter((g) => g.tools.length > 0);
  }, [activeCategory, filteredTools]);

  const scrollToTools = () => {
    document
      .getElementById('home-tools-catalog')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main>
      {/* Hero Section */}
      <section className="hero-dot-bg border-b border-[#343434]">
        <div className="mx-auto w-full max-w-[1680px] px-3 pb-14 pt-8 sm:px-6 sm:pt-12 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[54px] lg:leading-[1.1]">
              One Private Workspace for{' '}
              <span className="text-[#A5B4FC]">160 Daily Browser Tools</span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#B3B3B3] sm:text-lg">
              Edit PDFs, compress and resize images, format viral text, generate
              QR codes &amp; barcodes, and run everyday calculators—all directly
              inside your browser with zero file uploads.
            </p>

            {/* Unboxed Trust Metadata Row */}
            <p className="mt-5 text-xs font-medium tracking-wide text-[#9A9A9A] sm:text-sm">
              100% Client-Side · No Signups · Unlimited Free Use · Runs Offline
            </p>

            {/* Primary CTA Buttons */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={scrollToTools}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#6366F1] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#4F46E5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6366F1]"
              >
                <span>Start Using Now</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onBrowseAllTools('All')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] px-5 py-3 text-sm font-medium text-[#D4D4D4] transition-colors hover:bg-[#323232] hover:text-white"
              >
                <span>Open Tools Directory</span>
              </button>
            </div>
          </div>

          {/* 6 Category Quick-Overview Bento Strip */}
          <div className="mt-12 grid grid-cols-1 border-l border-t border-[#3D3D3D] bg-[#222222] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {MAIN_CATEGORIES.map((cat) => {
              const isSelected = activeCategory === cat.name;
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() => {
                    setActiveCategory((prev) =>
                      prev === cat.name ? 'All' : cat.name
                    );
                    scrollToTools();
                  }}
                  className={`group flex cursor-pointer flex-col items-start border-b border-r border-[#3D3D3D] p-5 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#323232] ring-1 ring-inset ring-[#6366F1]'
                      : 'bg-[#2A2A2A] hover:bg-[#323232]'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-[3px] ${cat.dotBgClass}`}
                    aria-hidden="true"
                  />
                  <p
                    className={`mt-3 font-display text-sm font-bold ${cat.textClass}`}
                  >
                    {cat.name}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#A3A3A3]">
                    {cat.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Why Choose Tveezal Tools — 4-Circle Showcase right above Get Started with Tools */}
      <WhyChooseSection />

      {/* Main Catalog Section */}
      <section
        id="home-tools-catalog"
        className="mx-auto w-full max-w-[1680px] px-3 py-12 sm:px-6 lg:px-8"
      >
        {/* Search Bar + Category Filter Tabs */}
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Get Started with <span className="text-[#8E8E8E]">Tools</span>
          </h2>
          <p className="mt-2 text-sm text-[#A3A3A3]">
            Click a tool to open its browser workspace or filter by category below.
          </p>

          <div className="relative mx-auto mt-6 max-w-xl">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#888888]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for a tool (e.g., 'split', 'organize', 'qr', 'resize')..."
              aria-label="Search tools"
              className="h-12 w-full rounded-xl border border-[#3D3D3D] bg-[#2A2A2A] pl-11 pr-24 text-sm text-white placeholder-[#888888] transition-colors focus:border-[#6366F1] focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[#A3A3A3] hover:bg-[#383838] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-[#3D3D3D] bg-[#222222] px-2 py-1 font-mono text-[11px] font-medium text-[#D4D4D4]">
                Ctrl + K
              </kbd>
            )}
          </div>
        </div>

        {/* 10-Slot Sponsored Banner */}
        <div className="mt-8">
          <SponsoredBanner onAdvertiseClick={onAdvertiseClick} />
        </div>

        {/* Active Filter Bar */}
        {(normalizedQuery || activeCategory !== 'All') && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-[#343434] pb-3 text-xs text-[#A3A3A3]">
            <span>
              Showing{' '}
              <strong className="font-mono text-white">
                {filteredTools.length}
              </strong>{' '}
              {filteredTools.length === 1 ? 'tool' : 'tools'}
              {activeCategory !== 'All' ? ` in ${activeCategory}` : ''}
              {normalizedQuery ? ` for "${query.trim()}"` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveCategory('All');
              }}
              className="cursor-pointer font-medium text-[#A5B4FC] hover:text-white"
            >
              Clear filters
            </button>
          </div>
        )}

        {/* Unified Continuous Category Sections (1 unbroken box per Main Category) */}
        {categoryGroups.length === 0 ? (
          <div className="mt-10 rounded-xl border border-[#3D3D3D] bg-[#2A2A2A] px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-white">
              No matching tools found
            </p>
            <p className="mt-1.5 text-sm text-[#A3A3A3]">
              Try a broader term or reset your active category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveCategory('All');
              }}
              className="mt-5 cursor-pointer rounded-lg bg-[#6366F1] px-4 py-2 text-xs font-medium text-white hover:bg-[#4F46E5]"
            >
              Show All Tools
            </button>
          </div>
        ) : (
          <div className="mt-10 space-y-12">
            {categoryGroups.map(({ catMeta, tools }) => (
              <UnifiedCategorySection
                key={catMeta.name}
                catMeta={catMeta}
                tools={tools}
                isCollapsed={Boolean(collapsedCategories[catMeta.name])}
                onToggleCollapse={() => toggleCategory(catMeta.name)}
                onSelectTool={onSelectTool}
              />
            ))}
          </div>
        )}
      </section>

      {/* Local-First Privacy Architecture Strip */}
      <section className="border-t border-[#343434]">
        <div className="mx-auto w-full max-w-[1680px] px-3 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Built for Zero-Upload Speed and Privacy
            </h2>
            <p className="mt-2 text-sm text-[#A3A3A3]">
              Your browser is already fast enough to process documents, images,
              and utilities without sending private files to remote servers.
            </p>
          </div>

          <div className="mt-9 grid grid-cols-1 border-l border-t border-[#3D3D3D] sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: ShieldCheck,
                title: 'Zero File Uploads',
                desc: 'Files stay inside local browser memory from selection to download.',
              },
              {
                icon: Cpu,
                title: 'Instant Local Speed',
                desc: 'No upload queues, no server congestion, and instant exports.',
              },
              {
                icon: Lock,
                title: 'No Accounts Required',
                desc: 'Open any of the 160 tools immediately with zero login walls.',
              },
              {
                icon: HardDrive,
                title: 'Matte Dark Interface',
                desc: 'Focused neutral charcoal workspace built for comfortable long sessions.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="border-b border-r border-[#3D3D3D] bg-[#2A2A2A] p-6"
                >
                  <Icon className="h-5 w-5 text-[#A5B4FC]" aria-hidden="true" />
                  <h3 className="mt-4 font-display text-sm font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#A3A3A3]">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multi-Open General FAQ Section */}
      <section
        id="home-faq-section"
        className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8"
      >
        <FaqAccordion title="Frequently Asked Questions" items={GENERAL_FAQS} />
      </section>
    </main>
  );
}
