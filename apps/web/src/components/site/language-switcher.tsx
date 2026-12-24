'use client';

import { LOCALES, LOCALE_NAMES, type Locale } from '@vtp/shared-types';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { TopMenu } from '@/components/layout/top-menu';
import { languageCode, languageHref } from '@/lib/language-href';
import { cn } from '@/lib/utils';

/**
 * The language button of the public header: a globe with the current language, and a list with
 * every language by its own name. The list is built from `LOCALES`, so a new language only needs
 * its dictionary, never a change here, and the header never grows with it. Each choice is a real
 * link to the same page in that language; following one also remembers the choice (the proxy
 * stores the language of every `/[lang]` page visited).
 */
export function LanguageSwitcher({ current, label }: { current: Locale; label: string }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  return (
    <TopMenu
      label={`${label}: ${LOCALE_NAMES[current]}`}
      className="w-56 right-auto left-0 lg:right-0 lg:left-auto"
      trigger={
        <>
          <Globe className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span className="text-sm font-medium">{languageCode(current)}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        </>
      }
    >
      <p className="px-3 py-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {label}
      </p>
      <ul className="flex flex-col gap-0.5">
        {LOCALES.map((locale) => (
          <li key={locale}>
            <a
              href={languageHref(locale, pathname, search)}
              hrefLang={locale}
              lang={locale}
              aria-current={locale === current ? 'true' : undefined}
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
                locale === current && 'bg-muted font-medium',
              )}
            >
              <span className="flex items-center gap-2">
                <span className="w-6 text-xs text-muted-foreground">{languageCode(locale)}</span>
                {LOCALE_NAMES[locale]}
              </span>
              {locale === current ? <Check className="h-4 w-4 text-primary" aria-hidden /> : null}
            </a>
          </li>
        ))}
      </ul>
    </TopMenu>
  );
}
