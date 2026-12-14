import { DEFAULT_BRAND, LEGAL_PAGES, type SiteBrand } from '@vtp/shared-types';
import { Smartphone } from 'lucide-react';
import Link from 'next/link';
import type * as React from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import type { Messages } from '@/i18n/messages';

/**
 * Footer of the public site (ADR-124): the brand with what a traveller needs most (the app,
 * WhatsApp support, the language), and three short columns: explore, carriers and legal.
 */
export function PublicFooter({
  segment,
  t,
  support,
  languageSwitcher,
  brand,
}: {
  segment: string;
  t: Pick<Messages, 'legal' | 'footer' | 'nav' | 'support'>;
  /** The WhatsApp support button, when the server has a number. */
  support?: React.ReactNode;
  languageSwitcher?: React.ReactNode;
  brand?: SiteBrand;
}) {
  const home = `/${segment}`;
  const explore = [
    [home, t.nav.search],
    [`${home}/rutas`, t.nav.routes],
    [`${home}/destinos`, t.nav.destinations],
    [`${home}/empresas`, t.nav.companies],
    [`${home}/terminales`, t.nav.terminals],
    [`${home}/taxi`, t.nav.taxi],
    [`${home}/turismo`, t.nav.tourism],
  ] as const;
  const carriers = [
    ['/portal', t.footer.portal],
    [`${home}/legal/${LEGAL_PAGES.operators}`, t.legal.operators],
    [`${home}/legal/${LEGAL_PAGES.drivers}`, t.legal.drivers],
  ] as const;
  const legal = [
    [LEGAL_PAGES.terms, t.legal.terms],
    [LEGAL_PAGES.privacy, t.legal.privacy],
    [LEGAL_PAGES.refunds, t.legal.refunds],
    [LEGAL_PAGES.cookies, t.legal.cookies],
  ] as const;
  const column = 'mb-3 text-sm font-semibold tracking-wider text-white/90 uppercase';
  const link = 'text-sm text-white/70 transition-colors hover:text-white';
  const name = brand?.name ?? DEFAULT_BRAND.name;
  return (
    <footer className="border-t bg-navy text-white">
      <div className="container py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2">
            <BrandLogo href={home} light brand={brand} />
            <p className="mt-4 max-w-xs text-sm text-white/70">{t.footer.about}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Link
                href={`${home}/app`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-sm font-medium text-navy transition-colors hover:bg-white/90"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                {t.support.download}
              </Link>
              {support}
            </div>
            {languageSwitcher ? <div className="mt-5">{languageSwitcher}</div> : null}
          </div>
          <div>
            <h3 className={column}>{t.footer.platform}</h3>
            <ul className="space-y-2">
              {explore.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className={link}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.operators}</h3>
            <ul className="space-y-2">
              {carriers.map(([href, label]) => (
                <li key={href}>
                  <Link
                    href={href}
                    hrefLang={href === '/portal' ? 'es' : undefined}
                    className={link}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.legalTitle}</h3>
            <nav aria-label={t.legal.footer}>
              <ul className="space-y-2">
                {legal.map(([slug, label]) => (
                  <li key={slug}>
                    <Link href={`${home}/legal/${slug}`} className={link}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
        <div className="mt-8 border-t border-white/10 pt-5 text-sm text-white/60">
          © {name}. {t.footer.rights}
        </div>
      </div>
    </footer>
  );
}
