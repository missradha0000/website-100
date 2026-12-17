import { Github, Instagram, Youtube } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { MAIN_CATEGORIES, type MainCategory } from '../data/toolsCatalog';
import { type NavSection } from './Navbar';
import { LanguageSelector } from './LanguageSelector';
import { ThemeSwitcher } from './ThemeSwitcher';

export type LegalDocType = 'licensing' | 'terms' | 'privacy';

interface FooterProps {
  onNavigate: (section: NavSection) => void;
  onSelectCategory: (category: 'All' | MainCategory) => void;
  onOpenFaq: () => void;
  onOpenContact: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
}

export function Footer({
  onNavigate,
  onSelectCategory,
  onOpenFaq,
  onOpenContact,
  onOpenLegal,
}: FooterProps) {
  return (
    <footer className="border-t border-[var(--ts-border-soft)] bg-[var(--ts-bg-footer)]">
      <div className="mx-auto w-full max-w-[1680px] px-3 pb-10 pt-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Left Brand Column */}
          <div className="md:col-span-4">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ts-accent)]"
            >
              <BrandLogo size="sm" />
            </button>
            <p className="mt-3.5 max-w-xs text-xs leading-relaxed text-[var(--ts-text-muted)]">
              Privacy-first browser toolkit for PDF, Image, Text &amp; Viral, QR
              &amp; Barcode, and Daily Utility workflows—processed locally on your
              device.
            </p>
            <div className="mt-5 space-y-1 text-xs text-[var(--ts-text-faint)]">
              <p>© 2026 Tveezal Sutra. All rights reserved.</p>
              <p className="font-mono text-[11px] text-[var(--ts-text-muted)]">
                Version 2.0.0
              </p>
            </div>
          </div>

          {/* Column 1: Company */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-[var(--ts-text-heading)]">
              Company
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[var(--ts-text-muted)]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  Contact Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenFaq}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  FAQ
                </button>
              </li>
            </ul>
          </div>

          {/* Column 2: Tools */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-[var(--ts-text-heading)]">
              Tools
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[var(--ts-text-muted)]">
              <li>
                <button
                  type="button"
                  onClick={() => onSelectCategory('All')}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  All Tools
                </button>
              </li>
              {MAIN_CATEGORIES.map((cat) => (
                <li key={cat.name}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(cat.name)}
                    className="inline-flex cursor-pointer items-center gap-2 transition-colors hover:text-[var(--ts-text-heading)]"
                  >
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${cat.dotBgClass}`}
                      aria-hidden="true"
                    />
                    <span>{cat.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Legal */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-[var(--ts-text-heading)]">
              Legal
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[var(--ts-text-muted)]">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('licensing')}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  Licensing
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  Terms and Conditions
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="cursor-pointer transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <a
                  href="https://github.com/tveezal-sutra"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  Public Source Code (GitHub)
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Follow Us */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-[var(--ts-text-heading)]">
              Follow Us
            </h3>
            <p className="mt-3.5 text-xs leading-relaxed text-[var(--ts-text-muted)]">
              Stay updated with new client-side tools and releases.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href="https://instagram.com/tveezalsutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow Tveezal Sutra on Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
              >
                <Instagram className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="https://github.com/tveezal-sutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Tveezal Sutra on GitHub"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
              >
                <Github className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="https://x.com/tveezalsutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow Tveezal Sutra on X"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 fill-current"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
              <a
                href="https://youtube.com/@tveezalsutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Tveezal Sutra on YouTube"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
              >
                <Youtube className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Theme & Language Switcher Bar (All 25 Languages) */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--ts-border-soft)] pt-6">
          <div>
            <p className="font-display text-xs font-semibold text-[var(--ts-text-heading)]">
              Language &amp; Appearance
            </p>
            <p className="mt-0.5 text-xs text-[var(--ts-text-faint)]">
              Select Language or Switch Theme
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ThemeSwitcher />
            <LanguageSelector variant="footer" placement="up" align="right" />
          </div>
        </div>
      </div>
    </footer>
  );
}
