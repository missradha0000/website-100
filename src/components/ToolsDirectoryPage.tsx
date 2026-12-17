import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import {
  MAIN_CATEGORIES,
  TOOLS_CATALOG,
  getMainCategoryMeta,
  type CatalogTool,
  type MainCategory,
  type MainCategoryMeta,
} from '../data/toolsCatalog';
import { ToolIcon } from './ToolIcon';
import { SponsoredBanner } from './SponsoredBanner';

interface ToolsDirectoryPageProps {
  initialCategory?: 'All' | MainCategory;
  onSelectTool: (slug: string) => void;
  onAdvertiseClick: (slot?: number) => void;
}

/**
 * Continuous, unbroken 4-column bento tool grid.
 * All tools of a category flow together seamlessly without breaking into fragmented boxes,
 * while clearly displaying each card's sub-category label (highlighted where each new sub-category begins).
 */
export function BentoToolGrid({
  tools,
  onSelect,
}: {
  tools: CatalogTool[];
  onSelect: (slug: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 border-l border-t border-[var(--ts-border)] bg-[var(--ts-bg-surface)] sm:grid-cols-2 lg:grid-cols-4">
      {tools.map((tool, index) => {
        const meta = getMainCategoryMeta(tool.mainCategory);
        const isFirstOfSub =
          index === 0 || tools[index - 1]?.subCategory !== tool.subCategory;

        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => onSelect(tool.slug)}
            className="group relative flex min-h-[164px] cursor-pointer flex-col items-start border-b border-r border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6 text-left transition-colors duration-150 hover:bg-[var(--ts-bg-surface-hover)] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ts-accent)]"
          >
            <div className="flex w-full items-start justify-between gap-2">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-sm ${meta.solidIconBoxClass}`}
              >
                <ToolIcon name={tool.icon} className="h-[18px] w-[18px]" />
              </span>

              {isFirstOfSub && (
                <span
                  className={`text-right text-[11px] font-semibold leading-tight ${meta.textClass}`}
                >
                  {tool.subCategory}
                </span>
              )}
            </div>

            <h4
              data-no-translate="true"
              className="mt-4 font-display text-[15px] font-semibold text-[var(--ts-text-heading)] transition-colors group-hover:text-[var(--ts-text-heading)]"
            >
              {tool.name}
            </h4>

            <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--ts-text-muted)]">
              {tool.shortDescription}
            </p>
          </button>
        );
      })}
    </div>
  );
}

interface UnifiedCategorySectionProps {
  catMeta: MainCategoryMeta;
  tools: CatalogTool[];
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onSelectTool: (slug: string) => void;
}

/**
 * Renders ONE unified, unbroken bento box for an entire Main Category,
 * with inline sub-category filter links right below the collapsible header bar.
 */
export function UnifiedCategorySection({
  catMeta,
  tools,
  isCollapsed,
  onToggleCollapse,
  onSelectTool,
}: UnifiedCategorySectionProps) {
  const [selectedSub, setSelectedSub] = useState<string>('All');

  // Available sub-categories among currently visible (search-filtered) tools
  const availableSubs = useMemo(() => {
    return catMeta.subCategories.filter((subName) =>
      tools.some((t) => t.subCategory === subName)
    );
  }, [catMeta.subCategories, tools]);

  // Reset sub-category filter if search hides the previously active sub-category
  const effectiveSub =
    selectedSub !== 'All' && !availableSubs.includes(selectedSub)
      ? 'All'
      : selectedSub;

  const displayedTools = useMemo(() => {
    if (effectiveSub === 'All') return tools;
    return tools.filter((t) => t.subCategory === effectiveSub);
  }, [tools, effectiveSub]);

  return (
    <section aria-label={catMeta.name}>
      {/* Main Category Header Bar — Full-width clickable trigger with chevron on the far right */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!isCollapsed}
        className="group mb-3 flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left"
      >
        <span className="flex items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${catMeta.dotBgClass}`}
            aria-hidden="true"
          />
          <h3
            className={`font-display text-xl font-bold tracking-tight ${catMeta.textClass}`}
          >
            {catMeta.name}
          </h3>
        </span>

        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ts-text-muted)] transition-colors group-hover:bg-[var(--ts-bg-surface)] group-hover:text-[var(--ts-text-heading)]"
        >
          <ChevronDown
            className={`h-5 w-5 transition-transform duration-200 ${
              isCollapsed ? '-rotate-90' : 'rotate-0'
            }`}
          />
        </span>
      </button>

      {/* Inline Sub-Category Strip (keeps all tools inside ONE unbroken grid below) */}
      {!isCollapsed && (
        <>
          {availableSubs.length > 1 && (
            <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-[var(--ts-border-soft)] pb-3 text-xs">
              <button
                type="button"
                onClick={() => setSelectedSub('All')}
                className={`cursor-pointer font-medium transition-colors ${
                  effectiveSub === 'All'
                    ? 'text-[var(--ts-text-heading)] underline decoration-[var(--ts-accent)] decoration-2 underline-offset-8'
                    : 'text-[var(--ts-text-muted)] hover:text-[var(--ts-text-heading)]'
                }`}
              >
                All {catMeta.shortLabel}
              </button>

              {availableSubs.map((subName) => {
                const active = effectiveSub === subName;
                return (
                  <button
                    key={subName}
                    type="button"
                    onClick={() => setSelectedSub(subName)}
                    className={`cursor-pointer font-medium transition-colors ${
                      active
                        ? `${catMeta.textClass} underline decoration-current decoration-2 underline-offset-8`
                        : 'text-[var(--ts-text-muted)] hover:text-[var(--ts-text-heading)]'
                    }`}
                  >
                    {subName}
                  </button>
                );
              })}
            </div>
          )}

          {/* Single Continuous Unbroken Bento Box */}
          <BentoToolGrid tools={displayedTools} onSelect={onSelectTool} />
        </>
      )}
    </section>
  );
}

export function ToolsDirectoryPage({
  initialCategory = 'All',
  onSelectTool,
  onAdvertiseClick,
}: ToolsDirectoryPageProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeCategory, setActiveCategory] = useState<'All' | MainCategory>(
    initialCategory
  );
  const [query, setQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  // Ctrl + K / Cmd + K focuses search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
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
        // Keep tools ordered cleanly by sub-category order inside the single unified grid
        const orderedTools = catMeta.subCategories.flatMap((subName) =>
          filteredTools.filter(
            (t) => t.mainCategory === catMeta.name && t.subCategory === subName
          )
        );
        return { catMeta, tools: orderedTools };
      })
      .filter((group) => group.tools.length > 0);
  }, [activeCategory, filteredTools]);

  return (
    <main className="mx-auto w-full max-w-[1680px] px-3 pb-20 pt-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <section className="mx-auto max-w-3xl text-center">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--ts-text-heading)] sm:text-4xl">
          Get Started with <span className="text-[var(--ts-text-faint)]">Tools</span>
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[var(--ts-text-muted)] sm:text-base">
          Click any of our 140+ tools across PDF Organize, PDF Edit &amp; Security, PDF
          Converters, Image &amp; Photo, QR &amp; Barcode, and Text, Developer &amp; Daily
          Utilities to open its local browser workspace.
        </p>

        {/* Live Search Bar */}
        <div className="relative mx-auto mt-6 max-w-xl">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ts-text-faint)]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for a tool (e.g., 'merge', 'split', 'qr', 'compress', 'age')..."
            aria-label={`Search all ${TOOLS_CATALOG.length} tools`}
            className="h-12 w-full rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] pl-11 pr-24 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] transition-colors focus:border-[var(--ts-accent)] focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--ts-text-muted)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-[var(--ts-border)] bg-[var(--ts-bg-subtle)] px-2 py-1 font-mono text-[11px] font-medium text-[var(--ts-text-primary)]">
              Ctrl + K
            </kbd>
          )}
        </div>
      </section>

      {/* Top-Level Category Filter Tabs */}
      <section aria-label="Filter by main category" className="mt-7">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory('All')}
            className={`cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors sm:text-sm ${
              activeCategory === 'All'
                ? 'border-[var(--ts-accent)] bg-[var(--ts-accent)] text-white'
                : 'border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]'
            }`}
          >
            All Tools
          </button>

          {MAIN_CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => setActiveCategory(cat.name)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors sm:text-sm ${
                  isActive
                    ? cat.activeTabClass
                    : 'border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]'
                }`}
              >
                {!isActive && (
                  <span
                    className={`h-2.5 w-2.5 rounded-[3px] ${cat.dotBgClass}`}
                    aria-hidden="true"
                  />
                )}
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 10-Slot Sponsored Banner */}
      <div className="mt-8">
        <SponsoredBanner onAdvertiseClick={onAdvertiseClick} />
      </div>

      {/* Results Count Summary when filtering */}
      {(normalizedQuery || activeCategory !== 'All') && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ts-border-soft)] pb-3 text-xs text-[var(--ts-text-muted)]">
          <span>
            Showing{' '}
            <strong className="font-mono text-[var(--ts-text-heading)]">{filteredTools.length}</strong>{' '}
            {filteredTools.length === 1 ? 'tool' : 'tools'}
            {activeCategory !== 'All' ? ` in ${activeCategory}` : ''}
            {normalizedQuery ? ` matching "${query.trim()}"` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setActiveCategory('All');
            }}
            className="cursor-pointer font-medium text-[var(--ts-accent-soft)] hover:text-[var(--ts-text-heading)]"
          >
            Reset filters
          </button>
        </div>
      )}

      {/* Unified Continuous Category Sections */}
      {categoryGroups.length === 0 ? (
        <div className="mt-10 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] px-6 py-14 text-center">
          <p className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
            No tools found for &ldquo;{query.trim()}&rdquo;
          </p>
          <p className="mt-1.5 text-sm text-[var(--ts-text-muted)]">
            Try searching by keyword like PDF, resize, QR, barcode, JSON, or EMI.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setActiveCategory('All');
            }}
            className="mt-5 cursor-pointer rounded-lg bg-[var(--ts-accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--ts-accent-hover)]"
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
    </main>
  );
}
