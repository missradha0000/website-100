import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { Navbar, type NavSection } from './components/Navbar';
import { HomePage } from './components/HomePage';
import { ToolsDirectoryPage } from './components/ToolsDirectoryPage';
import { ToolPage } from './components/ToolPage';
import {
  AdvertisePage,
  AboutPage,
  ContactPage,
  LegalPage,
} from './components/InfoPages';
import { Footer, type LegalDocType } from './components/Footer';
import { AllToolsPreFooter } from './components/AllToolsDirectoryList';
import { LanguageSelector } from './components/LanguageSelector';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { LanguageProvider } from './i18n/LanguageContext';
import { ThemeProvider } from './theme/ThemeContext';
import { DomTranslator } from './i18n/DomTranslator';
import {
  TOOLS_REGISTRY,
  getCatalogToolBySlug,
  getCategoryBySlug,
  getMainCategoryMeta,
  resolveCanonicalToolSlug,
  type MainCategory,
} from './data/toolsRegistry';
import { applyRouteSeo, buildToolSeoPayload } from './lib/seoManager';

type ViewState =
  | { type: 'home' }
  | { type: 'tools'; category: 'All' | MainCategory }
  | { type: 'tool'; slug: string }
  | { type: 'advertise'; slot?: number }
  | { type: 'about' }
  | { type: 'contact' }
  | { type: 'legal'; doc: LegalDocType };

function viewToPath(view: ViewState): string {
  switch (view.type) {
    case 'home':
      return '/';
    case 'tools':
      if (view.category === 'All') return '/tools';
      return `/tools/${getMainCategoryMeta(view.category).slug}`;
    case 'tool':
      return `/${view.slug}`;
    case 'advertise':
      return view.slot ? `/advertise/${view.slot}` : '/advertise';
    case 'about':
      return '/about';
    case 'contact':
      return '/contact';
    case 'legal':
      return `/${view.doc}`;
  }
}

function parseRouteToken(rawPath: string): ViewState | null {
  const clean = rawPath.replace(/^\/+|\/+$/g, '');
  if (!clean) return { type: 'home' };

  const segments = clean.split('/').filter(Boolean);
  const first = segments[0].toLowerCase();

  if (first === 'advertise') {
    const slotNum = Number(segments[1]);
    return {
      type: 'advertise',
      slot: slotNum >= 1 && slotNum <= 10 ? slotNum : undefined,
    };
  }
  if (first === 'about') return { type: 'about' };
  if (first === 'contact') return { type: 'contact' };
  if (first === 'licensing') return { type: 'legal', doc: 'licensing' };
  if (first === 'terms') return { type: 'legal', doc: 'terms' };
  if (first === 'privacy') return { type: 'legal', doc: 'privacy' };

  if (first === 'tools') {
    if (segments[1]) {
      const matchedCategory = getCategoryBySlug(segments[1]);
      if (matchedCategory) {
        return { type: 'tools', category: matchedCategory };
      }
    }
    return { type: 'tools', category: 'All' };
  }

  // Legacy `#tool/<slug>` or `/tool/<slug>` prefix support
  if (first === 'tool' && segments[1]) {
    const canonical = resolveCanonicalToolSlug(segments[1]);
    if (canonical) return { type: 'tool', slug: canonical };
  }

  // Direct permanent SEO tool route: `/<slug>` (e.g., `/merge-pdf`, `/qr-code-generator`)
  if (segments.length === 1) {
    const canonical = resolveCanonicalToolSlug(first);
    if (canonical) return { type: 'tool', slug: canonical };
  }

  return null;
}

function parseLocationToView(): { view: ViewState; shouldCanonicalize: boolean } {
  if (typeof window === 'undefined') {
    return { view: { type: 'home' }, shouldCanonicalize: false };
  }

  // 1. Check clean History API path first (preserves exact tool route on refresh)
  const pathname = window.location.pathname;
  if (pathname && pathname !== '/') {
    const fromPath = parseRouteToken(pathname);
    if (fromPath) {
      const canonical = viewToPath(fromPath);
      return {
        view: fromPath,
        shouldCanonicalize: pathname !== canonical,
      };
    }
  }

  // 2. Fallback to legacy hash routes (e.g. `#tool/merge-pdf`) and upgrade to clean path
  const hash = window.location.hash.replace(/^#/, '');
  if (hash) {
    const fromHash = parseRouteToken(hash);
    if (fromHash) {
      return { view: fromHash, shouldCanonicalize: true };
    }
  }

  return { view: { type: 'home' }, shouldCanonicalize: false };
}

export default function App() {
  const [view, setView] = useState<ViewState>(() => parseLocationToView().view);
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Canonicalize legacy hash/alias URLs cleanly on first mount
  useEffect(() => {
    const { view: parsed, shouldCanonicalize } = parseLocationToView();
    if (shouldCanonicalize) {
      const nextPath = viewToPath(parsed);
      try {
        window.history.replaceState(null, '', nextPath);
      } catch {
        // Ignore history restrictions in sandboxed iframes if any
      }
    }
  }, []);

  // Listen to browser Back/Forward (`popstate`) and legacy hash changes
  useEffect(() => {
    const syncFromLocation = () => {
      const { view: parsed } = parseLocationToView();
      setView(parsed);
    };
    window.addEventListener('popstate', syncFromLocation);
    window.addEventListener('hashchange', syncFromLocation);
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      window.removeEventListener('hashchange', syncFromLocation);
    };
  }, []);

  // Dynamic per-route SEO metadata (<title>, description, OG, Twitter, canonical, JSON-LD)
  useEffect(() => {
    if (view.type === 'tool') {
      const tool = getCatalogToolBySlug(view.slug);
      applyRouteSeo(buildToolSeoPayload(tool));
      return;
    }

    if (view.type === 'tools') {
      if (view.category === 'All') {
        applyRouteSeo({
          title: `All ${TOOLS_REGISTRY.length} Free Browser Tools Directory — Tveezal Sutra`,
          description: `Browse all ${TOOLS_REGISTRY.length} privacy-first client-side tools across PDF Organize, PDF Edit & Security, PDF Converters, Image & Photo, QR & Barcode, and Daily Utilities.`,
          canonicalPath: '/tools',
        });
      } else {
        const meta = getMainCategoryMeta(view.category);
        applyRouteSeo({
          title: `${meta.name} — Free Online Browser Tools | Tveezal Sutra`,
          description: `${meta.description} Run every tool locally in your browser on Tveezal Sutra with zero uploads or signups.`,
          canonicalPath: `/tools/${meta.slug}`,
        });
      }
      return;
    }

    if (view.type === 'advertise') {
      applyRouteSeo({
        title: 'Advertise & Sponsor Slots — Tveezal Sutra',
        description:
          'Reach privacy-conscious users with clean, tracker-free poster banner sponsorship slots on Tveezal Sutra.',
        canonicalPath: view.slot ? `/advertise/${view.slot}` : '/advertise',
      });
      return;
    }

    if (view.type === 'about') {
      applyRouteSeo({
        title: 'About Tveezal Sutra — 100% Client-Side Browser Toolkit',
        description: `Learn how Tveezal Sutra delivers ${TOOLS_REGISTRY.length} fast, private browser tools with zero file uploads, zero accounts, and full offline capability.`,
        canonicalPath: '/about',
      });
      return;
    }

    if (view.type === 'contact') {
      applyRouteSeo({
        title: 'Contact Us — Tveezal Sutra',
        description:
          'Get in touch with the Tveezal Sutra team for tool requests, bug reports, or banner sponsorships.',
        canonicalPath: '/contact',
      });
      return;
    }

    if (view.type === 'legal') {
      const docTitles: Record<LegalDocType, string> = {
        licensing: 'Open Source & Licensing — Tveezal Sutra',
        terms: 'Terms and Conditions — Tveezal Sutra',
        privacy: 'Privacy Policy — Zero-Upload Local Architecture | Tveezal Sutra',
      };
      applyRouteSeo({
        title: docTitles[view.doc],
        description:
          'Read Tveezal Sutra privacy guarantees, open-source MIT/Apache licensing details, and terms of use.',
        canonicalPath: `/${view.doc}`,
      });
      return;
    }

    applyRouteSeo({
      title: `Tveezal Sutra — 140+ Free Private Browser Tools for PDF, Image, QR & Daily Tasks`,
      description: `Tveezal Sutra is a 100% client-side toolkit with 140+ private browser tools across PDF Organize, PDF Edit & Security, PDF Converters, Image & Photo, QR & Barcode, and Text & Daily Utilities.`,
      canonicalPath: '/',
    });
  }, [view]);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 420);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navigateToView = (nextView: ViewState, shouldScrollTop = true) => {
    const nextPath = viewToPath(nextView);
    try {
      if (window.location.pathname !== nextPath || window.location.hash) {
        window.history.pushState(null, '', nextPath);
      }
    } catch {
      window.location.hash = nextPath === '/' ? '' : nextPath.slice(1);
    }
    setView(nextView);
    if (shouldScrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const openTool = (slug: string) => {
    const canonical = resolveCanonicalToolSlug(slug) ?? slug;
    navigateToView({ type: 'tool', slug: canonical });
  };

  const openToolsDirectory = (category: 'All' | MainCategory = 'All') => {
    navigateToView({ type: 'tools', category });
  };

  const openAdvertise = (slot?: number) => {
    navigateToView({ type: 'advertise', slot });
  };

  const openContact = () => {
    navigateToView({ type: 'contact' });
  };

  const openLegal = (doc: LegalDocType) => {
    navigateToView({ type: 'legal', doc });
  };

  const openFaq = () => {
    if (view.type !== 'home') {
      navigateToView({ type: 'home' }, false);
      window.setTimeout(() => {
        document
          .getElementById('home-faq-section')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    } else {
      document
        .getElementById('home-faq-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleNavigate = (section: NavSection) => {
    if (section === 'home') {
      navigateToView({ type: 'home' });
      return;
    }

    if (section === 'tools') {
      openToolsDirectory('All');
      return;
    }

    if (section === 'advertise') {
      openAdvertise();
      return;
    }

    if (section === 'about') {
      navigateToView({ type: 'about' });
    }
  };

  const activeNavSection: NavSection =
    view.type === 'tools' || view.type === 'tool'
      ? 'tools'
      : view.type === 'advertise'
        ? 'advertise'
        : view.type === 'about'
          ? 'about'
          : 'home';

  return (
    <ThemeProvider>
      <LanguageProvider>
        <DomTranslator />
        <div className="flex min-h-screen flex-col bg-[var(--ts-bg-canvas)] text-[var(--ts-text-primary)]">
          <Navbar
            activeSection={activeNavSection}
            onNavigate={handleNavigate}
            onSelectTool={openTool}
            onSelectCategory={openToolsDirectory}
            onOpenContact={openContact}
            onOpenFaq={openFaq}
            onOpenLegal={openLegal}
          />

          {/* Page-level Theme & Language Switcher aligned right below header (scrolls naturally with the page) */}
          <div className={view.type === 'home' ? 'hero-dot-bg' : undefined}>
            <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-end gap-2.5 px-3 pt-3 sm:px-6 lg:px-8">
              <ThemeSwitcher />
              <LanguageSelector
                variant="header-compact"
                placement="down"
                align="right"
              />
            </div>
          </div>

        <div className="flex-1">
          {view.type === 'home' && (
            <HomePage
              onSelectTool={openTool}
              onAdvertiseClick={openAdvertise}
              onBrowseAllTools={openToolsDirectory}
            />
          )}

          {view.type === 'tools' && (
            <ToolsDirectoryPage
              initialCategory={view.category}
              onSelectTool={openTool}
              onAdvertiseClick={openAdvertise}
            />
          )}

          {view.type === 'tool' && (
            <ToolPage
              tool={getCatalogToolBySlug(view.slug)}
              onBackToTools={(cat) => openToolsDirectory(cat ?? 'All')}
              onSelectTool={openTool}
              onAdvertiseClick={openAdvertise}
            />
          )}

          {view.type === 'advertise' && (
            <AdvertisePage
              initialSlot={view.slot}
              onBackHome={() => handleNavigate('home')}
            />
          )}

          {view.type === 'about' && (
            <AboutPage onBackHome={() => handleNavigate('home')} />
          )}

          {view.type === 'contact' && (
            <ContactPage onBackHome={() => handleNavigate('home')} />
          )}

          {view.type === 'legal' && (
            <LegalPage doc={view.doc} onBackHome={() => handleNavigate('home')} />
          )}
        </div>

        <AllToolsPreFooter
          onSelectTool={openTool}
          onSelectCategory={openToolsDirectory}
        />

        <Footer
          onNavigate={handleNavigate}
          onSelectCategory={(category) => openToolsDirectory(category)}
          onOpenFaq={openFaq}
          onOpenContact={openContact}
          onOpenLegal={openLegal}
        />

        {showScrollTop && (
          <button
            type="button"
            aria-label="Scroll back to top"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="fixed bottom-5 right-5 z-30 flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--ts-border-strong)] bg-[var(--ts-bg-surface)] text-[var(--ts-text-heading)] shadow-lg transition-colors hover:border-[var(--ts-accent)] hover:bg-[var(--ts-bg-surface-hover)]"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        )}
      </div>
    </LanguageProvider>
    </ThemeProvider>
  );
}
