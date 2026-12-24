import { localeSegment, type Locale } from '@vtp/shared-types';

/** The same page in another language: the first path segment is the language, the rest stays. */
export function languageHref(locale: Locale, pathname: string, search: string): string {
  const rest = pathname.split('/').slice(2).join('/');
  return `/${localeSegment(locale)}${rest ? `/${rest}` : ''}${search ? `?${search}` : ''}`;
}

/** Two letters for the button (`es`, `en`, `pt-BR` → ES, EN, PT): a new language needs no entry. */
export function languageCode(locale: Locale): string {
  return locale.slice(0, 2).toUpperCase();
}
