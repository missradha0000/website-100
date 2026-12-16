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
      <h2 className="mb-8 text-center font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
        {title}
      </h2>

      <div className="mx-auto max-w-3xl divide-y divide-[#3D3D3D] overflow-hidden rounded-xl border border-[#3D3D3D] bg-[#2A2A2A]">
        {items.map((item, idx) => {
          const isOpen = openIndices.has(idx);
          return (
            <div key={item.question}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleIndex(idx)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-5 text-left transition-colors hover:bg-[#323232] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#6366F1] sm:px-6"
              >
                <span className="font-display text-sm font-semibold text-white sm:text-base">
                  {item.question}
                </span>
                <span className="shrink-0 text-[#A3A3A3]" aria-hidden="true">
                  {isOpen ? (
                    <Minus className="h-4 w-4 text-[#A5B4FC]" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-[#3D3D3D] bg-[#242424] px-5 py-4 text-sm leading-relaxed text-[#D4D4D4] sm:px-6">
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
