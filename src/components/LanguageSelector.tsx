import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

interface LanguageSelectorProps {
  variant?: 'header-compact' | 'mobile-chip' | 'footer';
  placement?: 'down' | 'up';
  align?: 'right' | 'left';
  onSelected?: () => void;
}

export function LanguageSelector({
  variant = 'header-compact',
  placement = 'down',
  align = 'right',
  onSelected,
}: LanguageSelectorProps) {
  const { lang, language, setLang, t, languages } = useLanguage();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setSearch('');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.nativeName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
    );
  }, [languages, search]);

  const handleSelect = (code: typeof lang) => {
    setLang(code);
    setOpen(false);
    setSearch('');
    onSelected?.();
  };

  const panelPositionClass =
    placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2';
  const panelAlignClass = align === 'left' ? 'left-0' : 'right-0';

  return (
    <div
      ref={containerRef}
      data-no-translate="true"
      className="relative inline-block"
    >
      {/* Trigger Button */}
      {variant === 'header-compact' && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={`${t.selectLanguage}: ${language.nativeName}`}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            open
              ? 'border-[#6366F1] bg-[#2F2F36] text-white'
              : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:border-[#6366F1]/70 hover:bg-[#323232] hover:text-white'
          }`}
        >
          <Globe className="h-3 w-3 shrink-0 text-[#A5B4FC]" aria-hidden="true" />
          <span className="max-w-[110px] truncate text-white">
            {language.nativeName}
          </span>
          <span className="font-mono text-[10px] uppercase text-[#888888]">
            ({language.code})
          </span>
          <ChevronDown
            className={`h-3 w-3 text-[#888888] transition-transform duration-150 ${
              open ? 'rotate-180 text-white' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      {variant === 'mobile-chip' && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={`${t.selectLanguage}: ${language.nativeName}`}
          className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            open
              ? 'border-[#6366F1] bg-[#2F2F36] text-white'
              : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#E5E5E5] hover:border-[#6366F1]/70 hover:bg-[#323232]'
          }`}
        >
          <Globe className="h-3.5 w-3.5 shrink-0 text-[#A5B4FC]" aria-hidden="true" />
          <span className="font-mono text-[11px] font-semibold uppercase text-white">
            {language.code}
          </span>
          <ChevronDown
            className={`h-3 w-3 text-[#A3A3A3] transition-transform duration-150 ${
              open ? 'rotate-180 text-white' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      {variant === 'footer' && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={`${t.selectLanguage}: ${language.nativeName}`}
          className={`inline-flex min-w-[230px] cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors ${
            open
              ? 'border-[#6366F1] bg-[#2F2F36] text-white'
              : 'border-[#3D3D3D] bg-[#2A2A2A] text-[#D4D4D4] hover:border-[#6366F1]/70 hover:bg-[#323232] hover:text-white'
          }`}
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Globe className="h-4 w-4 shrink-0 text-[#A5B4FC]" aria-hidden="true" />
            <span className="truncate font-semibold text-white">
              {language.nativeName}
            </span>
            <span className="font-mono text-[11px] uppercase text-[#888888]">
              ({language.code})
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#A3A3A3] transition-transform duration-150 ${
              open ? 'rotate-180 text-white' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      {/* Dropdown Panel with All 25 Languages */}
      {open && (
        <div
          role="listbox"
          aria-label={t.selectLanguage}
          className={`absolute z-50 w-[300px] sm:w-[360px] rounded-xl border border-[#3D3D3D] bg-[#262626] p-2.5 shadow-2xl ${panelPositionClass} ${panelAlignClass}`}
        >
          {/* Search Input */}
          <div className="relative mb-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#888888]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchLanguage}
              className="h-8 w-full rounded-lg border border-[#3D3D3D] bg-[#222222] pl-8 pr-2.5 text-xs text-white placeholder-[#888888] focus:border-[#6366F1] focus:outline-none"
            />
          </div>

          {/* 25 Languages Grid */}
          <div className="grid max-h-[290px] grid-cols-1 gap-1 overflow-y-auto pr-0.5 sm:grid-cols-2">
            {filtered.map((item) => {
              const isSelected = item.code === lang;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(item.code)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#6366F1] text-white'
                      : 'text-[#D4D4D4] hover:bg-[#323232] hover:text-white'
                  }`}
                >
                  <span className="min-w-0 truncate">
                    <span className="block truncate text-xs font-medium">
                      {item.nativeName}
                    </span>
                    <span
                      className={`block truncate text-[10px] ${
                        isSelected ? 'text-white/80' : 'text-[#888888]'
                      }`}
                    >
                      {item.name} ({item.code})
                    </span>
                  </span>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />
                  )}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="col-span-full py-4 text-center text-xs text-[#888888]">
                No language found
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
