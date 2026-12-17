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
  getMainCategoryMeta,
  type MainCategory,
} from '../data/toolsCatalog';
import { SponsoredBanner } from './SponsoredBanner';
import { FaqAccordion } from './FaqAccordion';
import { UnifiedCategorySection } from './ToolsDirectoryPage';
import { WhyChooseSection } from './WhyChooseSection';
import { ToolIcon } from './ToolIcon';

interface HomePageProps {
  onSelectTool: (slug: string) => void;
  onAdvertiseClick: (slot?: number) => void;
  onBrowseAllTools: (category?: 'All' | MainCategory) => void;
}

export function HomePage({
  onSelectTool,
  onAdvertiseClick,
}: HomePageProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const heroLauncherRef = useRef<HTMLDivElement>(null);
  const [heroQuery, setHeroQuery] = useState('');
  const [heroDropdownOpen, setHeroDropdownOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'All' | MainCategory>('All');
  const [query, setQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<
    Record<string, boolean>
  >({});

  // Ctrl + K / Cmd + K focuses catalog search input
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

  // Close hero quick-launcher dropdown on outside click or Escape
  useEffect(() => {
    if (!heroDropdownOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        heroLauncherRef.current &&
        !heroLauncherRef.current.contains(e.target as Node)
      ) {
        setHeroDropdownOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeroDropdownOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [heroDropdownOpen]);

  const toggleCategory = (name: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [name]: !prev[name],
    }));
  };

  const heroQuickMatches = useMemo(() => {
    const q = heroQuery.trim().toLowerCase();
    if (!q) return [];
    return TOOLS_CATALOG.filter(
      (tool) =>
        tool.name.toLowerCase().includes(q) ||
        tool.shortDescription.toLowerCase().includes(q) ||
        tool.mainCategory.toLowerCase().includes(q) ||
        tool.subCategory.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [heroQuery]);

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

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (heroQuickMatches.length > 0) {
      setHeroDropdownOpen(false);
      onSelectTool(heroQuickMatches[0].slug);
      return;
    }
    if (heroQuery.trim()) {
      setQuery(heroQuery.trim());
      setHeroDropdownOpen(false);
      scrollToTools();
    }
  };

  return (
    <main>
      {/* Hero Section */}
      <section className="hero-dot-bg border-b border-[var(--ts-border-soft)]">
        <div className="mx-auto w-full max-w-[1680px] px-3 pb-14 pt-8 sm:px-6 sm:pt-12 lg:px-8">
          <div className="mx-auto max-w-4xl text-center">
            <h1 className="mx-auto max-w-3xl text-balance font-display text-4xl font-extrabold tracking-tight text-[var(--ts-text-heading)] sm:text-5xl lg:text-[54px] lg:leading-[1.1]">
              Every Smart Tool You Need,{' '}
              <span className="text-[var(--ts-accent-soft)]">in One Place.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[var(--ts-text-secondary)] sm:text-lg">
              All the tools you need for productivity, design, and development &mdash; fast, simple, and free.
            </p>

            {/* Unboxed Trust Metadata Row */}
            <p className="mt-5 text-xs font-medium tracking-wide text-[var(--ts-text-faint)] sm:text-sm">
              140+ Browser Tools · 100% Client-Side · No Signups · Runs Offline
            </p>

            {/* Stylish Quick-Launch Command Bar + 4-Metric Editorial Ribbon */}
            <div className="mx-auto mt-8 max-w-2xl">
              <div ref={heroLauncherRef} className="relative">
                <form
                  onSubmit={handleHeroSearchSubmit}
                  className="flex items-center rounded-2xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-1.5 shadow-sm transition-colors focus-within:border-[var(--ts-accent)]"
                >
                  <Search
                    className="ml-3 h-4 w-4 shrink-0 text-[var(--ts-text-faint)]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={heroQuery}
                    onFocus={() => setHeroDropdownOpen(true)}
                    onChange={(e) => {
                      setHeroQuery(e.target.value);
                      setHeroDropdownOpen(true);
                    }}
                    placeholder="Jump to any of 140+ tools (Merge PDF, Compress Image, QR Code...)"
                    aria-label="Quick launch any tool"
                    className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm text-[var(--ts-text-heading)] placeholder-[var(--ts-text-faint)] focus:outline-none"
                  />
                  {heroQuery && (
                    <button
                      type="button"
                      onClick={() => setHeroQuery('')}
                      aria-label="Clear quick launch search"
                      className="mr-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--ts-text-muted)] transition-colors hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--ts-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--ts-accent-hover)] sm:text-sm"
                  >
                    <span>Open Tool</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </form>

                {heroDropdownOpen && heroQuery.trim().length > 0 && (
                  <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-left shadow-xl">
                    {heroQuickMatches.length > 0 ? (
                      <ul className="divide-y divide-[var(--ts-border-soft)]">
                        {heroQuickMatches.map((match) => {
                          const meta = getMainCategoryMeta(match.mainCategory);
                          return (
                            <li key={match.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setHeroDropdownOpen(false);
                                  onSelectTool(match.slug);
                                }}
                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--ts-bg-surface-hover)]"
                              >
                                <span className="flex min-w-0 items-center gap-3">
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.solidIconBoxClass}`}
                                  >
                                    <ToolIcon name={match.icon} className="h-4 w-4" />
                                  </span>
                                  <span className="min-w-0">
                                    <span
                                      data-no-translate="true"
                                      className="block truncate font-display text-sm font-semibold text-[var(--ts-text-heading)]"
                                    >
                                      {match.name}
                                    </span>
                                    <span className="block truncate text-xs text-[var(--ts-text-muted)]">
                                      {match.mainCategory} · {match.subCategory}
                                    </span>
                                  </span>
                                </span>
                                <ArrowRight
                                  className="h-4 w-4 shrink-0 text-[var(--ts-accent-soft)]"
                                  aria-hidden="true"
                                />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div className="px-4 py-4 text-center text-xs text-[var(--ts-text-muted)]">
                        No direct tool match for &ldquo;{heroQuery.trim()}&rdquo;. Press Enter to filter below.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Clean 4-Metric Editorial Ribbon */}
              <div className="mt-6 grid grid-cols-2 divide-y divide-[var(--ts-border-soft)] rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                {[
                  { value: '140+', label: 'Smart Utilities' },
                  { value: '0', label: 'Server Uploads' },
                  { value: '25', label: 'Languages' },
                  { value: '100%', label: 'Free Forever' },
                ].map((stat) => (
                  <div key={stat.label} className="px-4 py-3.5 text-center">
                    <p className="font-display text-lg font-extrabold tracking-tight tabular-nums text-[var(--ts-text-heading)] sm:text-xl">
                      {stat.value}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ts-text-muted)]">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 6 Category Quick-Overview Bento Strip */}
          <div className="mt-12 grid grid-cols-1 border-l border-t border-[var(--ts-border)] bg-[var(--ts-bg-surface)] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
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
                  className={`group flex cursor-pointer flex-col items-start border-b border-r border-[var(--ts-border)] p-5 text-left transition-colors ${
                    isSelected
                      ? 'bg-[var(--ts-bg-surface-hover)] ring-1 ring-inset ring-[var(--ts-accent)]'
                      : 'bg-[var(--ts-bg-surface)] hover:bg-[var(--ts-bg-surface-hover)]'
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
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ts-text-muted)]">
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
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)] sm:text-3xl">
            Get Started with <span className="text-[var(--ts-text-faint)]">Tools</span>
          </h2>
          <p className="mt-2 text-sm text-[var(--ts-text-muted)]">
            Click a tool to open its browser workspace or filter by category below.
          </p>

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
              placeholder="Search for a tool (e.g., 'split', 'organize', 'qr', 'resize')..."
              aria-label="Search tools"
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
        </div>

        {/* 10-Slot Sponsored Banner */}
        <div className="mt-8">
          <SponsoredBanner onAdvertiseClick={onAdvertiseClick} />
        </div>

        {/* Active Filter Bar */}
        {(normalizedQuery || activeCategory !== 'All') && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ts-border-soft)] pb-3 text-xs text-[var(--ts-text-muted)]">
            <span>
              Showing{' '}
              <strong className="font-mono tabular-nums text-[var(--ts-text-heading)]">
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
              className="cursor-pointer font-medium text-[var(--ts-accent-soft)] hover:text-[var(--ts-text-heading)]"
            >
              Clear filters
            </button>
          </div>
        )}

        {/* Unified Continuous Category Sections (1 unbroken box per Main Category) */}
        {categoryGroups.length === 0 ? (
          <div className="mt-10 rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] px-6 py-14 text-center">
            <p className="font-display text-base font-semibold text-[var(--ts-text-heading)]">
              No matching tools found
            </p>
            <p className="mt-1.5 text-sm text-[var(--ts-text-muted)]">
              Try a broader term or reset your active category filter.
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
      </section>

      {/* Local-First Privacy Architecture Strip */}
      <section className="border-t border-[var(--ts-border-soft)]">
        <div className="mx-auto w-full max-w-[1680px] px-3 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)]">
              Built for Zero-Upload Speed and Privacy
            </h2>
            <p className="mt-2 text-sm text-[var(--ts-text-muted)]">
              Your browser is already fast enough to process documents, images,
              and utilities without sending private files to remote servers.
            </p>
          </div>

          <div className="mt-9 grid grid-cols-1 border-l border-t border-[var(--ts-border)] sm:grid-cols-2 lg:grid-cols-4">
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
                desc: 'Open any of the 140+ tools immediately with zero login walls.',
              },
              {
                icon: HardDrive,
                title: 'Adaptive Studio Themes',
                desc: 'Switch comfortably between Dark, Light, and Yellow modes anytime.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="border-b border-r border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-6"
                >
                  <Icon className="h-5 w-5 text-[var(--ts-accent-soft)]" aria-hidden="true" />
                  <h3 className="mt-4 font-display text-sm font-semibold text-[var(--ts-text-heading)]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ts-text-muted)]">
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
