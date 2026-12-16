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
import { LanguageProvider } from './i18n/LanguageContext';
import { DomTranslator } from './i18n/DomTranslator';
import {
  MAIN_CATEGORIES,
  TOOLS_CATALOG,
  getCatalogToolBySlug,
  type MainCategory,
} from './data/toolsCatalog';

type ViewState =
  | { type: 'home' }
  | { type: 'tools'; category: 'All' | MainCategory }
  | { type: 'tool'; slug: string }
  | { type: 'advertise'; slot?: number }
  | { type: 'about' }
  | { type: 'contact' }
  | { type: 'legal'; doc: LegalDocType };

const CATEGORY_HASH_MAP: Record<string, MainCategory> = {
  pdf: 'PDF Tools',
  image: 'Image Tools',
  text: 'Text & Viral Tools',
  qr: 'QR & Barcode Tools',
  utility: 'Utility & Daily Tools',
};

function categoryToSlug(cat: 'All' | MainCategory): string {
  if (cat === 'All') return '';
  const entry = Object.entries(CATEGORY_HASH_MAP).find(([, v]) => v === cat);
  return entry ? entry[0] : '';
}

function parseHashToView(): ViewState {
  if (typeof window === 'undefined') return { type: 'home' };
  const hash = window.location.hash.replace(/^#/, '');

  if (hash === 'advertise' || hash.startsWith('advertise/')) {
    const slotNum = Number(hash.split('/')[1]);
    return {
      type: 'advertise',
      slot: slotNum >= 1 && slotNum <= 10 ? slotNum : undefined,
    };
  }

  if (hash === 'about') return { type: 'about' };
  if (hash === 'contact') return { type: 'contact' };
  if (hash === 'licensing') return { type: 'legal', doc: 'licensing' };
  if (hash === 'terms') return { type: 'legal', doc: 'terms' };
  if (hash === 'privacy') return { type: 'legal', doc: 'privacy' };

  if (hash === 'tools') {
    return { type: 'tools', category: 'All' };
  }

  if (hash.startsWith('tools/')) {
    const catKey = hash.slice(6).toLowerCase();
    const matched = CATEGORY_HASH_MAP[catKey];
    if (matched && MAIN_CATEGORIES.some((m) => m.name === matched)) {
      return { type: 'tools', category: matched };
    }
    return { type: 'tools', category: 'All' };
  }

  if (hash.startsWith('tool/')) {
    const slug = hash.slice(5);
    if (TOOLS_CATALOG.some((t) => t.slug === slug || t.id === slug)) {
      return { type: 'tool', slug };
    }
  }

  return { type: 'home' };
}

export default function App() {
  const [view, setView] = useState<ViewState>(() => parseHashToView());
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleHashChange = () => {
      setView(parseHashToView());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 420);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const openTool = (slug: string) => {
    window.location.hash = `tool/${slug}`;
    setView({ type: 'tool', slug });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openToolsDirectory = (category: 'All' | MainCategory = 'All') => {
    const slug = categoryToSlug(category);
    window.location.hash = slug ? `tools/${slug}` : 'tools';
    setView({ type: 'tools', category });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAdvertise = (slot?: number) => {
    window.location.hash = slot ? `advertise/${slot}` : 'advertise';
    setView({ type: 'advertise', slot });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openContact = () => {
    window.location.hash = 'contact';
    setView({ type: 'contact' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openLegal = (doc: LegalDocType) => {
    window.location.hash = doc;
    setView({ type: 'legal', doc });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFaq = () => {
    if (view.type !== 'home') {
      window.location.hash = '';
      setView({ type: 'home' });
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
      window.location.hash = '';
      setView({ type: 'home' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
      window.location.hash = 'about';
      setView({ type: 'about' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
    <LanguageProvider>
      <DomTranslator />
      <div className="flex min-h-screen flex-col bg-[#222222] text-[#D4D4D4]">
        <Navbar
          activeSection={activeNavSection}
          onNavigate={handleNavigate}
          onSelectTool={openTool}
          onSelectCategory={openToolsDirectory}
          onOpenContact={openContact}
          onOpenFaq={openFaq}
          onOpenLegal={openLegal}
        />

        {/* Page-level Language Switcher aligned right below Explore Tools (scrolls naturally with the page) */}
        <div className={view.type === 'home' ? 'hero-dot-bg' : undefined}>
          <div className="mx-auto flex w-full max-w-[1680px] justify-end px-3 pt-3 sm:px-6 lg:px-8">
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
          className="fixed bottom-5 right-5 z-30 flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[#4D4D4D] bg-[#383838] text-white shadow-lg transition-colors hover:border-[#A5B4FC] hover:bg-[#444444]"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}
      </div>
    </LanguageProvider>
  );
}
