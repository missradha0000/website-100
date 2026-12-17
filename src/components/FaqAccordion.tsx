import { useState } from 'react';
import { Plus, Minus } from 'lucide-react';

export interface AccordionFaqItem {
  question: string;
  answer: string;
}

interface FaqAccordionProps {
  title?: string;
  items: AccordionFaqItem[];
}

export function FaqAccordion({
  title = 'Frequently Asked Questions',
  items,
}: FaqAccordionProps) {
  // Independent Set so clicking one FAQ never closes other open FAQ answers
  const [openIndices, setOpenIndices] = useState<Set<number>>(() => new Set());

  const toggleIndex = (idx: number) => {
    setOpenIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  return (
    <section aria-label={title} className="w-full">
      <h2 className="mb-8 text-center font-display text-2xl font-bold tracking-tight text-[var(--ts-text-heading)] sm:text-3xl">
        {title}
      </h2>

      <div className="mx-auto max-w-3xl divide-y divide-[var(--ts-border)] overflow-hidden rounded-xl border border-[var(--ts-border)] bg-[var(--ts-bg-surface)]">
        {items.map((item, idx) => {
          const isOpen = openIndices.has(idx);
          return (
            <div key={item.question}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleIndex(idx)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-5 text-left transition-colors hover:bg-[var(--ts-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ts-accent)] sm:px-6"
              >
                <span className="font-display text-sm font-semibold text-[var(--ts-text-heading)] sm:text-base">
                  {item.question}
                </span>
                <span className="shrink-0 text-[var(--ts-text-muted)]" aria-hidden="true">
                  {isOpen ? (
                    <Minus className="h-4 w-4 text-[var(--ts-accent-soft)]" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-[var(--ts-border)] bg-[var(--ts-bg-surface-alt)] px-5 py-4 text-sm leading-relaxed text-[var(--ts-text-primary)] sm:px-6">
                  {item.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
