import { LOCALES, localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LanguageSwitcher } from '@/components/site/language-switcher';
import { PublicFooter } from '@/components/layout/public-footer';
import { PublicHeader } from '@/components/layout/public-header';
import { SupportLink } from '@/components/site/support-link';
import { getMessages } from '@/i18n/locale';
import '../globals.css';

/** One static copy of the public website per language: /es, /en, /pt-br. */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ lang: localeSegment(locale) }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return {
    title: { default: t.meta.title, template: '%s · VTP' },
    description: t.meta.description,
    alternates: {
      languages: Object.fromEntries(LOCALES.map((l) => [l, `/${localeSegment(l)}`])),
    },
  };
}

/** Root layout of the public website (search, information pages), in the visitor's language. */
export default async function PublicLayout({ children }: LayoutProps<'/[lang]'>) {
  const { locale, t } = await getMessages();
  return (
    <html lang={locale} className="h-full">
      <body className="flex min-h-full flex-col font-sans">
        <Suspense fallback={<div className="h-16 border-b" />}>
          <PublicHeader
            segment={localeSegment(locale)}
            labels={{
              search: t.nav.search,
              app: t.nav.app,
              portal: t.header.portal,
              operator: t.nav.operator,
              menu: t.nav.menu,
              closeMenu: t.nav.closeMenu,
              main: t.nav.main,
              mobile: t.nav.mobile,
            }}
            languageSwitcher={
              <Suspense fallback={null}>
                <LanguageSwitcher current={locale} label={t.header.language} />
              </Suspense>
            }
          />
        </Suspense>
        <main className="flex w-full flex-1 flex-col">{children}</main>
        <PublicFooter
          segment={localeSegment(locale)}
          t={t}
          support={
            <Suspense fallback={null}>
              <SupportLink t={t.support} />
            </Suspense>
          }
        />
      </body>
    </html>
  );
}
