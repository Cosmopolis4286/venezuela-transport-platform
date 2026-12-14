import { DEFAULT_BRAND, LEGAL_PAGES, type SiteBrand } from '@vtp/shared-types';
import { Smartphone } from 'lucide-react';
import Link from 'next/link';
import type * as React from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import type { Messages } from '@/i18n/messages';

/** Footer of the public site (VenRuta layout): about, platform links, carriers and legal. */
export function PublicFooter({
  segment,
  t,
  support,
  brand,
}: {
  segment: string;
  t: Pick<Messages, 'legal' | 'footer' | 'nav' | 'support'>;
  /** Extra links under "Legal and support", e.g. the WhatsApp support link. */
  support?: React.ReactNode;
  brand?: SiteBrand;
}) {
  const home = `/${segment}`;
  const legal = [
    [LEGAL_PAGES.terms, t.legal.terms],
    [LEGAL_PAGES.privacy, t.legal.privacy],
    [LEGAL_PAGES.refunds, t.legal.refunds],
    [LEGAL_PAGES.operators, t.legal.operators],
    [LEGAL_PAGES.drivers, t.legal.drivers],
    [LEGAL_PAGES.cookies, t.legal.cookies],
  ] as const;
  const column = 'mb-3 text-sm font-semibold tracking-wider text-white/90 uppercase';
  const link = 'text-sm text-white/70 transition-colors hover:text-white';
  return (
    <footer className="border-t bg-navy text-white">
      <div className="container py-12">
        <div className="grid gap-8 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <BrandLogo href={home} light brand={brand} />
            <p className="mt-4 max-w-xs text-sm text-white/70">{t.footer.about}</p>
          </div>
          <div>
            <h3 className={column}>{t.footer.platform}</h3>
            <ul className="space-y-2">
              <li>
                <Link href={home} className={link}>
                  {t.nav.search}
                </Link>
              </li>
              <li>
                <Link href={`${home}/app`} className={`${link} inline-flex items-center gap-1.5`}>
                  <Smartphone className="h-4 w-4" />
                  {t.support.download}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.operators}</h3>
            <ul className="space-y-2">
              <li>
                <Link href="/portal" hrefLang="es" className={link}>
                  {t.footer.portal}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.legalTitle}</h3>
            <nav aria-label={t.legal.footer}>
              <ul className="space-y-2">
                {support ? <li className={`${link} flex flex-col gap-2`}>{support}</li> : null}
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
        <div className="mt-8 border-t border-white/10 pt-6 text-sm text-white/60">
          © {brand?.name ?? DEFAULT_BRAND.name}. {t.footer.rights}
        </div>
      </div>
    </footer>
  );
}
