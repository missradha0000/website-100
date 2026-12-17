export const BRAND_LOGO_SRC =
  '/assets/aistudio/WhatsApp_Image_2026-12-14_at_6.59.54_PM_4e27b90d.png';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export function BrandLogo({ size = 'md', showText = true }: BrandLogoProps) {
  const iconBox =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-11 w-11' : 'h-8 w-8';
  const textSize =
    size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <span
      data-no-translate="true"
      className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none"
    >
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${iconBox}`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[9%] rounded-full bg-white"
        />
        <img
          src={BRAND_LOGO_SRC}
          alt="Tveezal Sutra logo"
          referrerPolicy="no-referrer"
          className="relative z-10 h-full w-full scale-[1.88] object-cover"
        />
      </span>
      {showText && (
        <span
          className={`font-display font-bold tracking-tight text-[var(--ts-text-heading)] ${textSize}`}
        >
          Tveezal Sutra
        </span>
      )}
    </span>
  );
}
