import { LOCALES, SITE_MENU_PATHS, localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ConnectionBanner } from '@/components/site/connection-banner';
import { ServiceWorker } from '@/components/site/service-worker';
import { LanguageSwitcher } from '@/components/site/language-switcher';
import { BrandedFooter } from '@/components/layout/branded-footer';
import { PublicHeader } from '@/components/layout/public-header';
import { SupportLink } from '@/components/site/support-link';
import { getMessages } from '@/i18n/locale';
import { getBrandForMetadata, getSite } from '@/lib/server/site';
import { loadHeaderProfile } from '@/lib/server/session';
import { PublicAccountList, PublicAccountMenu } from '@/components/layout/public-account';
import '../globals.css';

/** One static copy of the public website per language: /es, /en, /pt-br. */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ lang: localeSegment(locale) }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  const brand = await getBrandForMetadata();
  return {
    title: { default: t.meta.title, template: `%s · ${brand.name}` },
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
        <Suspense fallback={null}>
          <ConnectionBanner />
        </Suspense>
        <ServiceWorker />
        <Suspense fallback={<div className="h-16 border-b" />}>
          <SiteHeader />
        </Suspense>
        <main className="flex w-full flex-1 flex-col">{children}</main>
        <Suspense fallback={null}>
          <BrandedFooter
            locale={locale}
            segment={localeSegment(locale)}
            t={t}
            support={
              <Suspense fallback={null}>
                <SupportLink t={t.support} />
              </Suspense>
            }
          />
        </Suspense>
      </body>
    </html>
  );
}

/** The header with the entries the admin left on, in the admin's order and wording. */
async function SiteHeader() {
  const { locale, t } = await getMessages();
  const site = await getSite();
  const segment = localeSegment(locale);
  const profile = await loadHeaderProfile();
  const links = site.menu
    .filter((item) => item.enabled)
    .map((item) => ({
      key: item.key,
      href: `/${segment}${SITE_MENU_PATHS[item.key]}`,
      label: item.labels[locale] || (t.nav as Record<string, string>)[item.key] || item.key,
    }));
  return (
    <PublicHeader
      segment={segment}
      links={links}
      brand={site.brand}
      account={profile ? profile.name : null}
      accountMenu={profile ? <PublicAccountMenu profile={profile} labels={t.header.user} /> : null}
      accountList={profile ? <PublicAccountList profile={profile} labels={t.header.user} /> : null}
      labels={{
        signIn: t.nav.signIn,
        account: t.header.account,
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
  );
}
