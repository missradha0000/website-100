import { Fragment } from 'react';
import { Infinity as InfinityIcon } from 'lucide-react';

interface HighlightCircle {
  id: string;
  headline: string;
  circleLabel: string;
  title: string;
  line1: string;
  line2: string;
  variant: 'blue' | 'white' | 'striped' | 'graphite';
}

const HIGHLIGHTS: HighlightCircle[] = [
  {
    id: 'tools',
    headline: '100+',
    circleLabel: 'Tools',
    title: '100+ Powerful Tools',
    line1: 'Convert, compress, merge, edit',
    line2: 'and more \u2014 everything you need.',
    variant: 'blue',
  },
  {
    id: 'uploads',
    headline: '0',
    circleLabel: 'No Uploads',
    title: 'No Uploads',
    line1: 'Your files stay on your device.',
    line2: 'Nothing is uploaded or stored.',
    variant: 'white',
  },
  {
    id: 'unlimited',
    headline: '∞',
    circleLabel: 'Unlimited Use',
    title: 'Unlimited Use',
    line1: 'No limits, no daily caps.',
    line2: 'Use any tool as often as you like.',
    variant: 'striped',
  },
  {
    id: 'free',
    headline: '$0',
    circleLabel: 'Forever Free',
    title: 'Forever Free',
    line1: 'No subscriptions, no paywalls.',
    line2: 'Free for everyone, forever.',
    variant: 'graphite',
  },
];

function CircleBadge({ item }: { item: HighlightCircle }) {
  const baseSize =
    'relative flex h-36 w-36 flex-col items-center justify-center rounded-full transition-transform duration-200 group-hover:-translate-y-1 sm:h-44 sm:w-44 lg:h-48 lg:w-48 xl:h-[212px] xl:w-[212px]';

  if (item.variant === 'blue') {
    return (
      <div
        className={`${baseSize} bg-[radial-gradient(circle_at_30%_22%,#38BDF8_0%,#2563EB_48%,#1D4ED8_76%,#172554_100%)] shadow-[0_14px_38px_rgba(37,99,235,0.4)] ring-1 ring-[#60A5FA]/55`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded-full border-b-2 border-white/45 opacity-80"
        />
        <span className="relative z-10 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
          {item.headline}
        </span>
        <span className="relative z-10 mt-1.5 text-sm font-medium text-white/95 sm:text-base">
          {item.circleLabel}
        </span>
      </div>
    );
  }

  if (item.variant === 'white') {
    return (
      <div
        className={`${baseSize} bg-[radial-gradient(circle_at_35%_25%,#FFFFFF_0%,#F4F4F5_65%,#E4E4E7_100%)] shadow-[0_12px_28px_rgba(15,23,42,0.14)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] ring-1 ring-black/10 dark:ring-white`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2.5 rounded-full border border-black/[0.06]"
        />
        <span className="relative z-10 font-display text-4xl font-extrabold tracking-tight text-[#0F0F10] sm:text-5xl">
          {item.headline}
        </span>
        <span className="relative z-10 mt-1.5 text-sm font-semibold text-[#1A1A1D] sm:text-base">
          {item.circleLabel}
        </span>
      </div>
    );
  }

  if (item.variant === 'striped') {
    return (
      <div
        className={`${baseSize} overflow-hidden border border-[#52525B] bg-[#161618] shadow-[0_14px_34px_rgba(0,0,0,0.48)]`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded-full border border-white/[0.08] bg-[repeating-linear-gradient(-45deg,rgba(255,255,255,0.05)_0px,rgba(255,255,255,0.05)_7px,transparent_7px,transparent_18px)]"
        />
        <InfinityIcon
          className="relative z-10 h-12 w-12 text-white sm:h-14 sm:w-14"
          strokeWidth={2.4}
          aria-hidden="true"
        />
        <span className="relative z-10 mt-1.5 text-sm font-medium text-[#E5E5E5] sm:text-base">
          {item.circleLabel}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`${baseSize} border border-[#6B7280]/75 bg-[radial-gradient(circle_at_55%_28%,#3A3A40_0%,#232327_58%,#161618_100%)] shadow-[0_14px_34px_rgba(0,0,0,0.48)]`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-2 rounded-full border border-white/[0.06]"
      />
      <span className="relative z-10 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
        {item.headline}
      </span>
      <span className="relative z-10 mt-1.5 text-sm font-medium text-[#E5E5E5] sm:text-base">
        {item.circleLabel}
      </span>
    </div>
  );
}

function DottedConnector() {
  return (
    <div
      aria-hidden="true"
      className="hidden shrink-0 items-center justify-center gap-1.5 lg:mt-[94px] lg:flex xl:mt-[104px]"
    >
      {Array.from({ length: 6 }).map((_, idx) => (
        <span
          key={idx}
          className="h-1.5 w-1.5 rounded-full bg-[var(--ts-border-strong)]"
        />
      ))}
    </div>
  );
}

export function WhyChooseSection() {
  return (
    <section
      aria-labelledby="why-choose-tveezal-heading"
      className="mx-auto w-full max-w-[1680px] px-3 pb-10 pt-16 sm:px-6 sm:pb-14 sm:pt-20 lg:px-8"
    >
      {/* Heading */}
      <div className="mx-auto max-w-3xl text-center">
        <h2
          id="why-choose-tveezal-heading"
          className="font-display text-3xl font-extrabold tracking-tight text-[var(--ts-text-heading)] sm:text-4xl lg:text-[42px]"
        >
          <span>Why choose</span>{' '}
          <span
            data-no-translate="true"
            className="bg-gradient-to-r from-[#38BDF8] via-[#3B82F6] to-[#2563EB] bg-clip-text text-transparent"
          >
            Tveezal Sutra
          </span>
          <span>?</span>
        </h2>
        <p className="mt-3 text-sm text-[var(--ts-text-muted)] sm:text-base">
          All your documents, images and files in one place &ndash; fast, private and completely free
        </p>
      </div>

      {/* 4 Connected Feature Circles */}
      <div className="mx-auto mt-12 grid max-w-6xl grid-cols-2 gap-x-6 gap-y-10 sm:gap-x-10 lg:mt-14 lg:flex lg:items-start lg:justify-between lg:gap-0">
        {HIGHLIGHTS.map((item, idx) => (
          <Fragment key={item.id}>
            <div className="group flex flex-col items-center text-center lg:w-[224px] xl:w-[240px]">
              <CircleBadge item={item} />

              <h3 className="mt-6 font-display text-sm font-semibold text-[var(--ts-text-heading)] sm:text-base">
                {item.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[var(--ts-text-muted)] sm:text-[13px]">
                {item.line1}
                <br />
                {item.line2}
              </p>
            </div>

            {idx < HIGHLIGHTS.length - 1 && <DottedConnector />}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
