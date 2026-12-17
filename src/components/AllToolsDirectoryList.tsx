import { ArrowRight } from 'lucide-react';
import {
  MAIN_CATEGORIES,
  getCatalogToolsByCategory,
  type MainCategory,
} from '../data/toolsCatalog';
import { ToolIcon } from './ToolIcon';

interface FiveColumnToolsListProps {
  onSelectTool: (slug: string) => void;
  onSelectCategory?: (category: MainCategory) => void;
  compact?: boolean;
}

/**
 * Shared 6-column tool directory list used by both:
 * 1) The top Navbar "Explore Tools" mega-drawer
 * 2) The always-open pre-footer directory shown on every page
 */
export function FiveColumnToolsList({
  onSelectTool,
  onSelectCategory,
  compact = false,
}: FiveColumnToolsListProps) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
      {MAIN_CATEGORIES.map((cat) => {
        const tools = getCatalogToolsByCategory(cat.name);
        return (
          <div key={cat.name} className="min-w-0">
            {/* Category Column Header */}
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--ts-border-soft)] pb-2.5">
              {onSelectCategory ? (
                <button
                  type="button"
                  onClick={() => onSelectCategory(cat.name)}
                  className={`truncate cursor-pointer font-display text-[13px] font-bold tracking-tight transition-opacity hover:opacity-80 ${cat.textClass}`}
                >
                  {cat.name}
                </button>
              ) : (
                <h3
                  className={`truncate font-display text-[13px] font-bold tracking-tight ${cat.textClass}`}
                >
                  {cat.name}
                </h3>
              )}
            </div>

            {/* Tool Items List */}
            <ul className={compact ? 'space-y-1' : 'space-y-1.5'}>
              {tools.map((tool) => (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTool(tool.slug)}
                    className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors duration-150 hover:bg-[var(--ts-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--ts-accent)]"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${cat.solidIconBoxClass}`}
                    >
                      <ToolIcon name={tool.icon} className="h-3.5 w-3.5" />
                    </span>
                    <span
                      data-no-translate="true"
                      className="truncate text-xs font-medium text-[var(--ts-text-primary)] transition-colors group-hover:text-[var(--ts-text-heading)]"
                    >
                      {tool.name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

interface AllToolsPreFooterProps {
  onSelectTool: (slug: string) => void;
  onSelectCategory: (category: 'All' | MainCategory) => void;
}

/**
 * Always-open tool directory rendered directly above the Footer on every page.
 */
export function AllToolsPreFooter({
  onSelectTool,
  onSelectCategory,
}: AllToolsPreFooterProps) {
  return (
    <section
      aria-label="All Browser Tools Directory"
      className="border-t border-[var(--ts-border-soft)] bg-[var(--ts-bg-canvas)]"
    >
      <div className="mx-auto w-full max-w-[1680px] px-3 py-14 sm:px-6 lg:px-8">
        <div className="mb-9 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)] sm:text-3xl">
              All Browser Tools
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ts-text-muted)]">
              Jump straight into any utility across our 6 color-coded suites.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSelectCategory('All')}
            className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
          >
            <span>Open Full Category View</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <FiveColumnToolsList
          onSelectTool={onSelectTool}
          onSelectCategory={(cat) => onSelectCategory(cat)}
        />
      </div>
    </section>
  );
}
