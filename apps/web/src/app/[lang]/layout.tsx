import { LOCALES, localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { LanguageSwitcher } from '@/components/site/language-switcher';
import { LegalFooter } from '@/components/site/legal-footer';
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
        <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
          <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-4">
            <Link
              href={`/${localeSegment(locale)}`}
              className="flex items-center gap-2 font-semibold"
              aria-label="VTP"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-navy text-white">
                <svg
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8 6v6M16 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3" />
                  <circle cx="7" cy="18" r="2" />
                  <path d="M9 18h5" />
                  <circle cx="16" cy="18" r="2" />
                </svg>
              </span>
              <span className="text-lg font-bold tracking-tight text-navy dark:text-foreground">
                VTP
              </span>
            </Link>
            <div className="flex items-center gap-4">
              <Suspense fallback={null}>
                <LanguageSwitcher current={locale} label={t.header.language} />
              </Suspense>
              <Link
                href="/portal"
                hrefLang="es"
                className="text-sm text-muted-foreground hover:underline"
              >
                {t.header.portal}
              </Link>
            </div>
          </nav>
        </header>
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-16">{children}</main>
        <LegalFooter
          segment={localeSegment(locale)}
          t={t.legal}
          support={
            <>
              <Link
                href={`/${localeSegment(locale)}/app`}
                className="font-medium text-foreground hover:underline"
              >
                {t.support.download}
              </Link>
              <Suspense fallback={null}>
                <SupportLink t={t.support} />
              </Suspense>
            </>
          }
        />
      </body>
    </html>
  );
}
