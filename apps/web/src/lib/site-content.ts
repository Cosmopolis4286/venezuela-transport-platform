import { parseLines, parsePairs, type Locale, type SiteModule } from '@vtp/shared-types';

/** The admin's text for a field in this language, or the built-in one. */
export function siteText(
  module: SiteModule | undefined,
  locale: Locale,
  field: string,
  fallback: string,
): string {
  return module?.content[locale]?.[field]?.trim() || fallback;
}

export function siteLines(
  module: SiteModule | undefined,
  locale: Locale,
  field: string,
  fallback: readonly string[],
): string[] {
  const value = module?.content[locale]?.[field];
  const lines = parseLines(value);
  return lines.length > 0 ? lines : [...fallback];
}

export function sitePairs(
  module: SiteModule | undefined,
  locale: Locale,
  field: string,
  fallback: readonly (readonly string[])[],
): [string, string][] {
  const pairs = parsePairs(module?.content[locale]?.[field]);
  return pairs.length > 0 ? pairs : fallback.map(([a = '', b = '']) => [a, b] as [string, string]);
}
