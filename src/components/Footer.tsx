import { Github, Instagram, Youtube } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { MAIN_CATEGORIES, type MainCategory } from '../data/toolsCatalog';
import { type NavSection } from './Navbar';
import { LanguageSelector } from './LanguageSelector';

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
    <footer className="border-t border-[#343434] bg-[#222222]">
      <div className="mx-auto w-full max-w-[1680px] px-3 pb-10 pt-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Left Brand Column */}
          <div className="md:col-span-4">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6366F1]"
            >
              <BrandLogo size="sm" />
            </button>
            <p className="mt-3.5 max-w-xs text-xs leading-relaxed text-[#A3A3A3]">
              Privacy-first browser toolkit for PDF, Image, Text &amp; Viral, QR
              &amp; Barcode, and Daily Utility workflows—processed locally on your
              device.
            </p>
            <div className="mt-5 space-y-1 text-xs text-[#888888]">
              <p>© 2026 Tveezal Sutra. All rights reserved.</p>
              <p className="font-mono text-[11px] text-[#A3A3A3]">
                Version 2.0.0
              </p>
            </div>
          </div>

          {/* Column 1: Company */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-white">
              Company
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[#A3A3A3]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  About Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  Contact Us
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenFaq}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  FAQ
                </button>
              </li>
            </ul>
          </div>

          {/* Column 2: Tools */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-white">
              Tools
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[#A3A3A3]">
              <li>
                <button
                  type="button"
                  onClick={() => onSelectCategory('All')}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  All Tools
                </button>
              </li>
              {MAIN_CATEGORIES.map((cat) => (
                <li key={cat.name}>
                  <button
                    type="button"
                    onClick={() => onSelectCategory(cat.name)}
                    className="inline-flex cursor-pointer items-center gap-2 transition-colors hover:text-white"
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
            <h3 className="font-display text-sm font-semibold text-white">
              Legal
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[#A3A3A3]">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('licensing')}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  Licensing
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  Terms and Conditions
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <a
                  href="https://github.com/tveezal-sutra"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block transition-colors hover:text-white"
                >
                  Public Source Code (GitHub)
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Follow Us */}
          <div className="md:col-span-2">
            <h3 className="font-display text-sm font-semibold text-white">
              Follow Us
            </h3>
            <p className="mt-3.5 text-xs leading-relaxed text-[#A3A3A3]">
              Stay updated with new client-side tools and releases.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href="https://instagram.com/tveezalsutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow Tveezal Sutra on Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] transition-colors hover:border-[#A5B4FC] hover:bg-[#323232] hover:text-white"
              >
                <Instagram className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="https://github.com/tveezal-sutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Tveezal Sutra on GitHub"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] transition-colors hover:border-[#A5B4FC] hover:bg-[#323232] hover:text-white"
              >
                <Github className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="https://x.com/tveezalsutra"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Follow Tveezal Sutra on X"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] transition-colors hover:border-[#A5B4FC] hover:bg-[#323232] hover:text-white"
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
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] transition-colors hover:border-[#A5B4FC] hover:bg-[#323232] hover:text-white"
              >
                <Youtube className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Language Switcher Bar (All 25 Languages) */}
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[#343434] pt-6">
          <div>
            <p className="font-display text-xs font-semibold text-white">
              Language
            </p>
            <p className="mt-0.5 text-xs text-[#888888]">
              Select Language
            </p>
          </div>

          <LanguageSelector variant="footer" placement="up" align="right" />
        </div>
      </div>
    </footer>
  );
}
