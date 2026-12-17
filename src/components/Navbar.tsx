import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Github,
  Instagram,
  LayoutGrid,
  Menu,
  X,
  Youtube,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { FiveColumnToolsList } from './AllToolsDirectoryList';
import { MAIN_CATEGORIES, type MainCategory } from '../data/toolsCatalog';
import { type LegalDocType } from './Footer';

export type NavSection = 'home' | 'tools' | 'advertise' | 'about';

interface NavbarProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onSelectTool: (slug: string) => void;
  onSelectCategory: (category: 'All' | MainCategory) => void;
  onOpenContact: () => void;
  onOpenFaq: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
}

export function Navbar({
  activeSection,
  onNavigate,
  onSelectTool,
  onSelectCategory,
  onOpenContact,
  onOpenFaq,
  onOpenLegal,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const links: { id: NavSection; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'tools', label: 'Tools' },
    { id: 'advertise', label: 'Advertise' },
    { id: 'about', label: 'About' },
  ];

  // Close open drawers on Escape key
  useEffect(() => {
    if (!drawerOpen && !mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, mobileOpen]);

  const closeAllMenus = () => {
    setMobileOpen(false);
    setDrawerOpen(false);
  };

  const handleLinkClick = (id: NavSection) => {
    closeAllMenus();
    onNavigate(id);
  };

  const handleDrawerToolSelect = (slug: string) => {
    closeAllMenus();
    onSelectTool(slug);
  };

  const handleDrawerCategorySelect = (category: 'All' | MainCategory) => {
    closeAllMenus();
    onSelectCategory(category);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--ts-border-soft)] bg-[var(--ts-bg-chrome)]">
      <div className="mx-auto flex h-16 w-full max-w-[1680px] items-center justify-between gap-6 px-3 sm:px-6 lg:px-8">
        {/* Zone 1: Official Brand Logo */}
        <button
          type="button"
          onClick={() => handleLinkClick('home')}
          className="cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ts-accent)]"
          aria-label="Tveezal Sutra Home"
        >
          <BrandLogo />
        </button>

        {/* Zone 2: Spacious Desktop Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 md:flex lg:gap-12 xl:gap-16"
        >
          {links.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleLinkClick(link.id)}
                className={`relative shrink-0 cursor-pointer whitespace-nowrap px-1 py-1.5 text-[15px] font-medium tracking-wide transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ts-accent)] ${
                  isActive
                    ? 'text-[var(--ts-text-heading)]'
                    : 'text-[var(--ts-text-secondary)] hover:text-[var(--ts-text-heading)]'
                }`}
              >
                {link.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[var(--ts-accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3 (Desktop): Clean Slim Explore Tools Button */}
        <div className="hidden shrink-0 items-center md:flex">
          <button
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="all-tools-mega-drawer"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className={`group inline-flex shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ts-accent)] ${
              drawerOpen
                ? 'border-[var(--ts-accent)] bg-[var(--ts-bg-surface-hover)] text-[var(--ts-text-heading)]'
                : 'border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-heading)] hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-hover)]'
            }`}
          >
            {/* 2x2 Category Color Mosaic Icon */}
            <span
              aria-hidden="true"
              className="grid grid-cols-2 gap-[3px] rounded-md bg-[var(--ts-bg-canvas)] p-1.5 ring-1 ring-[var(--ts-border)]"
            >
              <span className="h-1.5 w-1.5 rounded-[2px] bg-[#E53935]" />
              <span className="h-1.5 w-1.5 rounded-[2px] bg-[#F5B400]" />
              <span className="h-1.5 w-1.5 rounded-[2px] bg-[#1D8FE1]" />
              <span className="h-1.5 w-1.5 rounded-[2px] bg-[#2E9E45]" />
            </span>

            <span className="font-display tracking-tight">Explore Tools</span>

            <ChevronDown
              className={`h-4 w-4 text-[var(--ts-text-muted)] transition-transform duration-200 group-hover:text-[var(--ts-text-heading)] ${
                drawerOpen ? 'rotate-180 text-[var(--ts-text-heading)]' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Mobile / Small Screen Controls: Tools Drawer + 3-Line Menu Button */}
        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            aria-expanded={drawerOpen}
            onClick={() => {
              setMobileOpen(false);
              setDrawerOpen((prev) => !prev);
            }}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--ts-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--ts-accent-hover)]"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All Tools</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                drawerOpen ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setMobileOpen((prev) => !prev);
            }}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Top Full-Width All Tools Mega-Drawer */}
      {drawerOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-x-0 bottom-0 top-16 z-30 bg-black/55 backdrop-blur-[2px]"
          />

          <div
            id="all-tools-mega-drawer"
            role="dialog"
            aria-label="All Tools Menu"
            className="absolute inset-x-0 top-16 z-40 border-b border-[var(--ts-border)] bg-[var(--ts-bg-chrome)] shadow-2xl"
          >
            <div className="mx-auto w-full max-w-[1680px] px-3 py-6 sm:px-6 lg:px-8">
              <div className="max-h-[70vh] overflow-y-auto pr-1">
                <FiveColumnToolsList
                  onSelectTool={handleDrawerToolSelect}
                  onSelectCategory={(cat) => handleDrawerCategorySelect(cat)}
                  compact
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ts-border-soft)] pt-4 text-xs">
                <span className="text-[var(--ts-text-muted)]">
                  100% client-side browser tools · Zero login · Free forever
                </span>
                <button
                  type="button"
                  onClick={() => handleDrawerCategorySelect('All')}
                  className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[var(--ts-accent-soft)] transition-colors hover:text-[var(--ts-text-heading)]"
                >
                  <span>Explore All Tools</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Mobile 3-Line Full Navigation Menu Drawer */}
      {mobileOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-x-0 bottom-0 top-16 z-30 bg-black/55 backdrop-blur-[2px] md:hidden"
          />

          <div
            role="dialog"
            aria-label="Mobile menu"
            className="absolute inset-x-0 top-16 z-40 flex max-h-[calc(100vh-4rem)] flex-col overflow-y-auto border-b border-[var(--ts-border)] bg-[var(--ts-bg-chrome)] shadow-2xl md:hidden"
          >
            <div className="flex-1 space-y-6 px-4 py-5">
              {/* Section 1: Main Pages */}
              <div>
                <p className="mb-2 px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ts-text-faint)]">
                  Pages
                </p>
                <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile pages">
                  {links.map((link) => {
                    const isActive = activeSection === link.id;
                    return (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => handleLinkClick(link.id)}
                        className={`flex h-10 cursor-pointer items-center rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-[var(--ts-accent)] text-white'
                            : 'bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]'
                        }`}
                      >
                        {link.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      onOpenContact();
                    }}
                    className="flex h-10 cursor-pointer items-center rounded-lg bg-[var(--ts-bg-surface)] px-3 text-left text-sm font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
                  >
                    Contact Us
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      onOpenFaq();
                    }}
                    className="flex h-10 cursor-pointer items-center rounded-lg bg-[var(--ts-bg-surface)] px-3 text-left text-sm font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]"
                  >
                    FAQ
                  </button>
                </nav>
              </div>

              {/* Section 2: Tool Categories */}
              <div>
                <p className="mb-2 px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ts-text-faint)]">
                  Categories
                </p>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => handleDrawerCategorySelect('All')}
                    className="flex h-10 w-full cursor-pointer items-center justify-between rounded-lg bg-[var(--ts-bg-surface)] px-3 text-left text-sm font-medium text-[var(--ts-text-heading)] transition-colors hover:bg-[var(--ts-bg-surface-hover)]"
                  >
                    <span>All Tools</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ts-accent-soft)]" aria-hidden="true" />
                  </button>

                  {MAIN_CATEGORIES.map((cat) => (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => handleDrawerCategorySelect(cat.name)}
                      className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface)] hover:text-[var(--ts-text-heading)]"
                    >
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${cat.dotBgClass}`}
                        aria-hidden="true"
                      />
                      <span>{cat.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Section 3: Legal Pages */}
              <div>
                <p className="mb-2 px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ts-text-faint)]">
                  Legal
                </p>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      onOpenLegal('licensing');
                    }}
                    className="flex h-9 w-full cursor-pointer items-center rounded-lg px-3 text-left text-xs font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface)] hover:text-[var(--ts-text-heading)]"
                  >
                    Licensing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      onOpenLegal('terms');
                    }}
                    className="flex h-9 w-full cursor-pointer items-center rounded-lg px-3 text-left text-xs font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface)] hover:text-[var(--ts-text-heading)]"
                  >
                    Terms and Conditions
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAllMenus();
                      onOpenLegal('privacy');
                    }}
                    className="flex h-9 w-full cursor-pointer items-center rounded-lg px-3 text-left text-xs font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface)] hover:text-[var(--ts-text-heading)]"
                  >
                    Privacy Policy
                  </button>
                  <a
                    href="https://github.com/tveezal-sutra"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-9 w-full items-center rounded-lg px-3 text-left text-xs font-medium text-[var(--ts-text-primary)] transition-colors hover:bg-[var(--ts-bg-surface)] hover:text-[var(--ts-text-heading)]"
                  >
                    Public Source Code (GitHub)
                  </a>
                </div>
              </div>
            </div>

            {/* Bottom Pinned Social Media Icons */}
            <div className="border-t border-[var(--ts-border-soft)] bg-[var(--ts-bg-subtle)] px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[var(--ts-text-muted)]">
                  Follow Us
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href="https://instagram.com/tveezalsutra"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:text-[var(--ts-text-heading)]"
                  >
                    <Instagram className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <a
                    href="https://github.com/tveezal-sutra"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GitHub"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:text-[var(--ts-text-heading)]"
                  >
                    <Github className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <a
                    href="https://x.com/tveezalsutra"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="X"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:text-[var(--ts-text-heading)]"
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
                    aria-label="YouTube"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-primary)] transition-colors hover:border-[var(--ts-accent)] hover:text-[var(--ts-text-heading)]"
                  >
                    <Youtube className="h-4 w-4" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
