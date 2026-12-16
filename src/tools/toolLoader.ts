import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { RegistryTool } from '../data/toolsRegistry';

type ToolComponentModule = {
  default: ComponentType<{ tool?: RegistryTool }>;
};

const toolModules = import.meta.glob<ToolComponentModule>('./*.tsx');
const lazyComponentCache = new Map<
  string,
  LazyExoticComponent<ComponentType<{ tool?: RegistryTool }>>
>();

/**
 * Resolves and caches a React.lazy component for `src/tools/<slug>.tsx`.
 * Adding any new live tool simply requires adding `src/tools/<slug>.tsx`
 * and marking its entry `status: 'live'` in `src/data/toolsRegistry.ts`.
 */
export function getLazyToolComponent(
  slug: string
): LazyExoticComponent<ComponentType<{ tool?: RegistryTool }>> | null {
  const modulePath = `./${slug}.tsx`;
  const loader = toolModules[modulePath];
  if (!loader) return null;

  const cached = lazyComponentCache.get(slug);
  if (cached) return cached;

  const LazyTool = lazy(loader);
  lazyComponentCache.set(slug, LazyTool);
  return LazyTool;
}

export function hasLazyToolModule(slug: string): boolean {
  return `./${slug}.tsx` in toolModules;
}
