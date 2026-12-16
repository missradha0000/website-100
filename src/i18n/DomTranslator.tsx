import { useEffect, useRef } from 'react';
import { useLanguage } from './LanguageContext';
import { getTranslations, type LanguageCode } from './languages';
import { TOOLS_CATALOG } from '../data/toolsCatalog';

// Protected terms that must NEVER be translated: website name + all 100 tool names (longest first)
const PROTECTED_TERMS: string[] = Array.from(
  new Set([
    'Tveezal Sutra',
    'GitHub',
    ...TOOLS_CATALOG.map((t) => t.name),
  ])
).sort((a, b) => b.length - a.length);

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PROTECTED_REGEX = new RegExp(
  `\\b(${PROTECTED_TERMS.map(escapeRegex).join('|')})\\b`,
  'g'
);

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEXTAREA',
  'INPUT',
  'CODE',
  'PRE',
  'KBD',
  'SVG',
  'MATH',
]);

// Store original English source string per DOM Text node so switching languages never drifts
const originalTextMap = new WeakMap<Text, string>();
const trackedNodes = new Set<Text>();
const trackedInputs = new Set<HTMLInputElement | HTMLTextAreaElement>();

// In-memory translation cache: lang -> Map<sourceEnglish, translated>
const memoryCache = new Map<string, Map<string, string>>();

function seedCacheWithBuiltIns(lang: LanguageCode, map: Map<string, string>) {
  const en = getTranslations('en');
  const target = getTranslations(lang);
  (Object.keys(en) as (keyof typeof en)[]).forEach((k) => {
    const enVal = en[k]?.trim();
    const trVal = target[k]?.trim();
    if (enVal && trVal && trVal !== enVal && !map.has(enVal)) {
      map.set(enVal, trVal);
    }
  });
}

function getLangCache(lang: LanguageCode): Map<string, string> {
  let map = memoryCache.get(lang);
  if (!map) {
    map = new Map<string, string>();
    seedCacheWithBuiltIns(lang, map);
    try {
      const raw = window.sessionStorage.getItem(`tveezal_tr_v2_${lang}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        for (const [k, v] of Object.entries(parsed)) {
          map.set(k, v);
        }
      }
    } catch {
      // ignore storage errors
    }
    memoryCache.set(lang, map);
  }
  return map;
}

function persistLangCache(lang: string, map: Map<string, string>) {
  try {
    const entries = Array.from(map.entries()).slice(-900);
    window.sessionStorage.setItem(
      `tveezal_tr_v2_${lang}`,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {
    // ignore quota errors
  }
}

function isProtectedElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.getAttribute('data-no-translate') === 'true') return true;
    if (curr.getAttribute('translate') === 'no') return true;
    curr = curr.parentElement;
  }
  return false;
}

function shouldSkipText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return true;
  if (/^[\d\s.,₹$€£%+\-–—/:#()·•∞?→←]+$/.test(trimmed)) return true;
  if (/^v?\d+\.\d+(\.\d+)?$/i.test(trimmed)) return true;
  if (trimmed === 'Tveezal Sutra') return true;
  return false;
}

function maskProtectedTerms(text: string): {
  masked: string;
  tokens: string[];
} {
  const tokens: string[] = [];
  const masked = text.replace(PROTECTED_REGEX, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[TS${idx}]]`;
  });
  return { masked, tokens };
}

function unmaskProtectedTerms(text: string, tokens: string[]): string {
  if (tokens.length === 0) return text;
  let result = text;
  tokens.forEach((term, idx) => {
    const tokenPattern = new RegExp(`\\[\\[\\s*TS\\s*${idx}\\s*\\]\\]`, 'gi');
    result = result.replace(tokenPattern, term);
  });
  return result;
}

const SEPARATOR = '\n⟦S⟧\n';

async function fetchBatchTranslation(
  texts: string[],
  targetLang: string,
  signal: AbortSignal
): Promise<string[] | null> {
  if (texts.length === 0) return [];

  const maskedItems = texts.map((txt) => maskProtectedTerms(txt));
  const combined = maskedItems.map((m) => m.masked).join(SEPARATOR);

  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
    targetLang
  )}&dt=t&q=${encodeURIComponent(combined)}`;

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;

    const fullTranslated = (data[0] as unknown[])
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join('');

    const parts = fullTranslated.split(/\s*⟦\s*S\s*⟧\s*/);

    if (parts.length === texts.length) {
      return parts.map((part, idx) =>
        unmaskProtectedTerms(part.trim(), maskedItems[idx].tokens)
      );
    }

    // Fallback to individual translation if delimiter split drifted
    const individual = await Promise.all(
      texts.map(async (txt, idx) => {
        const singleUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
          targetLang
        )}&dt=t&q=${encodeURIComponent(maskedItems[idx].masked)}`;
        try {
          const r = await fetch(singleUrl, { signal });
          if (!r.ok) return txt;
          const d = (await r.json()) as unknown;
          if (!Array.isArray(d) || !Array.isArray(d[0])) return txt;
          const out = (d[0] as unknown[])
            .map((s) => (Array.isArray(s) && typeof s[0] === 'string' ? s[0] : ''))
            .join('');
          return unmaskProtectedTerms(out.trim(), maskedItems[idx].tokens) || txt;
        } catch {
          return txt;
        }
      })
    );
    return individual;
  } catch {
    return null;
  }
}

function collectTranslatableNodes(root: Node): {
  textNodes: Text[];
  inputs: (HTMLInputElement | HTMLTextAreaElement)[];
} {
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || isProtectedElement(parent)) {
        return NodeFilter.FILTER_REJECT;
      }
      const val = node.nodeValue ?? '';
      if (shouldSkipText(val)) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  const inputs: (HTMLInputElement | HTMLTextAreaElement)[] = [];
  if (root instanceof Element || root instanceof Document) {
    const candidates = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input[placeholder], textarea[placeholder]'
    );
    candidates.forEach((el) => {
      if (!isProtectedElement(el)) {
        inputs.push(el);
      }
    });
  }

  return { textNodes, inputs };
}

function restoreEnglishDom() {
  trackedNodes.forEach((node) => {
    if (!node.isConnected) {
      trackedNodes.delete(node);
      return;
    }
    const orig = originalTextMap.get(node);
    if (orig !== undefined && node.nodeValue !== orig) {
      node.nodeValue = orig;
    }
  });

  trackedInputs.forEach((el) => {
    if (!el.isConnected) {
      trackedInputs.delete(el);
      return;
    }
    const orig = el.getAttribute('data-orig-placeholder');
    if (orig !== null && el.placeholder !== orig) {
      el.placeholder = orig;
    }
  });
}

export function DomTranslator() {
  const { lang } = useLanguage();
  const isWritingRef = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    // Switching back to English restores every tracked node immediately
    if (lang === 'en') {
      isWritingRef.current = true;
      restoreEnglishDom();
      isWritingRef.current = false;
      return;
    }

    const controller = new AbortController();
    const cache = getLangCache(lang);
    let debounceTimer: number | null = null;

    const translatePage = async () => {
      if (controller.signal.aborted) return;

      const rootEl = document.getElementById('root');
      if (!rootEl) return;

      const { textNodes, inputs } = collectTranslatableNodes(rootEl);

      const pendingBySource = new Map<string, Text[]>();
      const pendingInputsBySource = new Map<
        string,
        (HTMLInputElement | HTMLTextAreaElement)[]
      >();

      isWritingRef.current = true;

      for (const node of textNodes) {
        const currentVal = node.nodeValue ?? '';
        let orig = originalTextMap.get(node);

        if (orig === undefined) {
          orig = currentVal;
          originalTextMap.set(node, orig);
          trackedNodes.add(node);
        } else {
          // Check if React replaced this text node with a brand-new English string
          const prevWasCachedInAnyLang = Array.from(memoryCache.values()).some(
            (m) => {
              const t = m.get(orig!.trim());
              return t !== undefined && currentVal.trim() === t;
            }
          );
          if (currentVal !== orig && !prevWasCachedInAnyLang) {
            orig = currentVal;
            originalTextMap.set(node, orig);
          }
        }

        const key = orig.trim();
        if (shouldSkipText(key)) continue;

        const leadingSpace = orig.match(/^\s*/)?.[0] ?? '';
        const trailingSpace = orig.match(/\s*$/)?.[0] ?? '';
        const cached = cache.get(key);

        if (cached) {
          const formatted = `${leadingSpace}${cached}${trailingSpace}`;
          if (node.nodeValue !== formatted) {
            node.nodeValue = formatted;
          }
        } else {
          // Restore English temporarily if switching between two non-English languages while fetching
          if (node.nodeValue !== orig) {
            node.nodeValue = orig;
          }
          const list = pendingBySource.get(key) ?? [];
          list.push(node);
          pendingBySource.set(key, list);
        }
      }

      for (const el of inputs) {
        let orig = el.getAttribute('data-orig-placeholder');
        if (!orig) {
          orig = el.placeholder;
          el.setAttribute('data-orig-placeholder', orig);
          trackedInputs.add(el);
        }
        const key = orig.trim();
        if (shouldSkipText(key)) continue;

        const cached = cache.get(key);
        if (cached) {
          if (el.placeholder !== cached) {
            el.placeholder = cached;
          }
        } else {
          const list = pendingInputsBySource.get(key) ?? [];
          list.push(el);
          pendingInputsBySource.set(key, list);
        }
      }

      isWritingRef.current = false;

      const uniqueMissing = Array.from(
        new Set([...pendingBySource.keys(), ...pendingInputsBySource.keys()])
      );

      if (uniqueMissing.length === 0) return;

      const chunks: string[][] = [];
      let currentChunk: string[] = [];
      let currentLen = 0;

      for (const str of uniqueMissing) {
        if (currentChunk.length >= 16 || currentLen + str.length > 1100) {
          if (currentChunk.length > 0) chunks.push(currentChunk);
          currentChunk = [str];
          currentLen = str.length;
        } else {
          currentChunk.push(str);
          currentLen += str.length + SEPARATOR.length;
        }
      }
      if (currentChunk.length > 0) chunks.push(currentChunk);

      const concurrency = 4;
      for (let i = 0; i < chunks.length; i += concurrency) {
        if (controller.signal.aborted) return;
        const slice = chunks.slice(i, i + concurrency);
        const results = await Promise.all(
          slice.map((chunk) => fetchBatchTranslation(chunk, lang, controller.signal))
        );

        if (controller.signal.aborted) return;

        isWritingRef.current = true;
        slice.forEach((chunk, chunkIdx) => {
          const translatedChunk = results[chunkIdx];
          if (!translatedChunk) return;

          chunk.forEach((sourceKey, idx) => {
            const translated = translatedChunk[idx];
            if (!translated) return;
            cache.set(sourceKey, translated);

            const nodes = pendingBySource.get(sourceKey);
            if (nodes) {
              nodes.forEach((node) => {
                if (!node.isConnected) return;
                const orig = originalTextMap.get(node) ?? sourceKey;
                const leading = orig.match(/^\s*/)?.[0] ?? '';
                const trailing = orig.match(/\s*$/)?.[0] ?? '';
                node.nodeValue = `${leading}${translated}${trailing}`;
              });
            }

            const inputList = pendingInputsBySource.get(sourceKey);
            if (inputList) {
              inputList.forEach((el) => {
                if (!el.isConnected) return;
                el.placeholder = translated;
              });
            }
          });
        });
        isWritingRef.current = false;
      }

      persistLangCache(lang, cache);
    };

    void translatePage();

    const rootEl = document.getElementById('root');
    const observer = new MutationObserver(() => {
      if (isWritingRef.current) return;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void translatePage();
      }, 90);
    });

    if (rootEl) {
      observer.observe(rootEl, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    return () => {
      controller.abort();
      observer.disconnect();
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    };
  }, [lang]);

  return null;
}
