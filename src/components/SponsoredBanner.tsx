import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  Shield,
  Triangle,
  Waves,
  Zap,
  Box,
  Lock,
  Layers,
  Compass,
  Terminal,
  Sparkles,
} from 'lucide-react';
import { SPONSOR_BANNERS, type SponsorBanner } from '../config/banners';

interface SponsoredBannerProps {
  onAdvertiseClick: (preselectSlot?: number) => void;
}

function SponsorGlyph({ banner }: { banner: SponsorBanner }) {
  const iconProps = {
    className: 'h-5 w-5',
    style: { color: banner.accentColor },
    strokeWidth: 2,
  };

  switch (banner.logoGlyph) {
    case 'shield':
      return <Shield {...iconProps} />;
    case 'triangle':
      return <Triangle {...iconProps} fill={banner.accentColor} />;
    case 'wave':
      return <Waves {...iconProps} />;
    case 'bolt':
      return <Zap {...iconProps} />;
    case 'cube':
      return <Box {...iconProps} />;
    case 'lock':
      return <Lock {...iconProps} />;
    case 'layers':
      return <Layers {...iconProps} />;
    case 'compass':
      return <Compass {...iconProps} />;
    case 'terminal':
      return <Terminal {...iconProps} />;
    case 'spark':
      return <Sparkles {...iconProps} />;
  }
}

function getVisibleCount(width: number): number {
  if (width >= 1024) return 4;
  if (width >= 768) return 2;
  return 1;
}

export function SponsoredBanner({ onAdvertiseClick }: SponsoredBannerProps) {
  const [visibleCount, setVisibleCount] = useState<number>(() =>
    typeof window !== 'undefined' ? getVisibleCount(window.innerWidth) : 4
  );
  const [currentPage, setCurrentPage] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const totalSlots = SPONSOR_BANNERS.length; // 10 tall poster slots

  // Scroll full visible batches at once (4 on desktop, 2 on tablet, 1 on mobile)
  const pageStarts = useMemo(() => {
    const starts: number[] = [];
    const maxStart = Math.max(0, totalSlots - visibleCount);
    for (let i = 0; i < totalSlots; i += visibleCount) {
      const clamped = Math.min(i, maxStart);
      if (starts[starts.length - 1] !== clamped) {
        starts.push(clamped);
      }
    }
    return starts.length > 0 ? starts : [0];
  }, [totalSlots, visibleCount]);

  const safePage = Math.min(currentPage, pageStarts.length - 1);
  const activeIndex = pageStarts[safePage] ?? 0;

  useEffect(() => {
    const handleResize = () => {
      const nextCount = getVisibleCount(window.innerWidth);
      setVisibleCount(nextCount);
      setCurrentPage(0);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const goNext = useCallback(() => {
    setCurrentPage((prev) => (prev + 1) % pageStarts.length);
  }, [pageStarts.length]);

  const goPrev = useCallback(() => {
    setCurrentPage((prev) => (prev - 1 + pageStarts.length) % pageStarts.length);
  }, [pageStarts.length]);

  useEffect(() => {
    if (isPaused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      goNext();
    }, 4200);
    return () => window.clearInterval(timer);
  }, [isPaused, goNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsPaused(true);
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current !== null) {
      const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
      if (Math.abs(delta) > 36) {
        if (delta < 0) goNext();
        else goPrev();
      }
      touchStartX.current = null;
    }
    window.setTimeout(() => setIsPaused(false), 1800);
  };

  return (
    <section
      aria-label="Sponsored banners"
      className="w-full"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
    >
      {/* Header Row */}
      <div className="mb-3 flex items-center justify-between gap-4">
        <span className="text-sm font-medium text-[var(--ts-accent-soft)]">Sponsored</span>
        <button
          type="button"
          onClick={() => onAdvertiseClick()}
          className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-[var(--ts-text-secondary)] transition-colors hover:text-[var(--ts-text-heading)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ts-accent)]"
        >
          <span>Advertise here</span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ts-accent-soft)]" aria-hidden="true" />
        </button>
      </div>

      {/* Tall 10-Slot Poster Carousel Track (4 side-by-side desktop, 1 mobile) */}
      <div
        className="relative overflow-hidden border border-[var(--ts-border)] bg-[var(--ts-bg-surface)]"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform"
          style={{
            transform: `translate3d(-${(activeIndex * 100) / visibleCount}%, 0, 0)`,
          }}
        >
          {SPONSOR_BANNERS.map((banner, idx) => {
            const borderRight =
              idx < totalSlots - 1 ? 'border-r border-[var(--ts-border)]' : '';

            // Open / Bookable "Your logo here" Poster Slot (slotNumber kept internal for booking)
            if (banner.isAvailable) {
              return (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => onAdvertiseClick(banner.slotNumber)}
                  style={{
                    flex: `0 0 ${100 / visibleCount}%`,
                    maxWidth: `${100 / visibleCount}%`,
                  }}
                  className={`group flex min-h-[168px] min-w-0 cursor-pointer flex-col items-center justify-center bg-[var(--ts-bg-surface)] px-5 py-6 text-center transition-colors duration-150 hover:bg-[var(--ts-bg-surface-hover)] focus-visible:bg-[var(--ts-bg-surface-hover)] focus-visible:outline-none ${borderRight}`}
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-dashed border-[var(--ts-border-strong)] bg-[var(--ts-bg-canvas)] text-[var(--ts-text-muted)] transition-colors group-hover:border-[var(--ts-accent)] group-hover:text-[var(--ts-accent-soft)]">
                    <Plus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="mt-3 font-display text-sm font-semibold text-[var(--ts-text-heading)] transition-colors group-hover:text-[var(--ts-accent-soft)]">
                    Your logo here
                  </span>
                  <span className="mt-1 text-xs text-[var(--ts-text-muted)]">
                    Advertise here
                  </span>
                </button>
              );
            }

            // Booked Clickable Poster Banner Slot (supports custom full-bleed posterImage + link URL)
            return (
              <a
                key={banner.id}
                href={banner.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  flex: `0 0 ${100 / visibleCount}%`,
                  maxWidth: `${100 / visibleCount}%`,
                }}
                className={`group relative flex min-h-[168px] min-w-0 flex-col justify-between overflow-hidden bg-[var(--ts-bg-surface)] ${
                  banner.posterImage ? 'p-0' : 'p-5'
                } transition-colors duration-150 hover:bg-[var(--ts-bg-surface-hover)] focus-visible:bg-[var(--ts-bg-surface-hover)] focus-visible:outline-none ${borderRight}`}
              >
                {banner.posterImage ? (
                  <img
                    src={banner.posterImage}
                    alt={banner.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full min-h-[168px] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-canvas)]">
                        <SponsorGlyph banner={banner} />
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-[var(--ts-text-faint)] transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--ts-accent-soft)]" />
                    </div>

                    <div className="mt-4">
                      <p className="truncate font-display text-base font-bold text-[var(--ts-text-heading)] transition-colors group-hover:text-[var(--ts-accent-soft)]">
                        {banner.title}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ts-text-muted)]">
                        {banner.tagline}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between pt-2 text-xs font-medium text-[var(--ts-accent-soft)]">
                      <span>{banner.ctaLabel ?? 'Visit Partner'}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                  </>
                )}
              </a>
            );
          })}
        </div>
      </div>

      {/* Controls & Slide Indicators */}
      <div className="mt-3 flex items-center justify-between gap-4">
        <div
          className="flex items-center gap-1.5"
          role="tablist"
          aria-label="Sponsored banner slides"
        >
          {pageStarts.map((_, pageIdx) => {
            const isCurrent = pageIdx === safePage;
            return (
              <button
                key={pageIdx}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={`Show sponsor slide ${pageIdx + 1}`}
                onClick={() => setCurrentPage(pageIdx)}
                className={`h-1.5 cursor-pointer rounded-full transition-all duration-200 ${
                  isCurrent
                    ? 'w-6 bg-[var(--ts-accent)]'
                    : 'w-1.5 bg-[var(--ts-border)] hover:bg-[var(--ts-border-strong)]'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="mr-2 font-mono text-[11px] tabular-nums text-[var(--ts-text-faint)]">
            {activeIndex + 1}–{Math.min(activeIndex + visibleCount, totalSlots)} /{' '}
            {totalSlots}
          </span>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous sponsor"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next sponsor"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
