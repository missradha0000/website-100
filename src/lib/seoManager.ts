import { type RegistryTool } from '../data/toolsRegistry';

export interface SeoMetaPayload {
  title: string;
  description: string;
  canonicalPath: string;
  tool?: RegistryTool;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(payload: Record<string, unknown>) {
  const id = 'tveezal-seo-jsonld';
  let script = document.getElementById(id) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

/**
 * Updates document <title>, meta description, OpenGraph, Twitter Card,
 * canonical <link>, and WebApplication JSON-LD dynamically on every route.
 */
export function applyRouteSeo({
  title,
  description,
  canonicalPath,
  tool,
}: SeoMetaPayload): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const cleanPath =
    canonicalPath === '/'
      ? '/'
      : `/${canonicalPath.replace(/^\/+|\/+$/g, '')}`;
  const canonicalUrl = `${window.location.origin}${cleanPath}`;

  document.title = title;
  upsertMeta('name', 'description', description);
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:site_name', 'Tveezal Sutra');
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  upsertCanonical(canonicalUrl);

  upsertJsonLd({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: tool ? `${tool.name} — Tveezal Sutra` : 'Tveezal Sutra',
    url: canonicalUrl,
    applicationCategory: tool ? tool.category : 'UtilitiesApplication',
    operatingSystem: 'All',
    browserRequirements: 'Requires modern web browser with JavaScript enabled',
    description,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  });
}

export function buildToolSeoPayload(tool: RegistryTool): SeoMetaPayload {
  const title = `${tool.name} — Free Online Browser Tool | Tveezal Sutra`;
  const description = `${tool.description} Free, private, 100% browser-based ${tool.name} on Tveezal Sutra with zero server uploads or signups.`;
  return {
    title,
    description:
      description.length > 165 ? `${description.slice(0, 162).trimEnd()}…` : description,
    canonicalPath: `/${tool.slug}`,
    tool,
  };
}
