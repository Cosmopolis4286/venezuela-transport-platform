import { DEFAULT_BRAND, LEGAL_PAGES, type SiteBrand } from '@vtp/shared-types';
import { Mail, MapPin, Phone } from 'lucide-react';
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
  contact,
}: {
  segment: string;
  t: Pick<Messages, 'legal' | 'footer' | 'nav' | 'support'>;
  /** Extra links under "Legal and support", e.g. the WhatsApp support link. */
  support?: React.ReactNode;
  brand?: SiteBrand;
  /** Texts the administration set for the footer (ADR-125); empty ones use the built-in text. */
  contact?: { about?: string; email?: string; phone?: string; location?: string };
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
  const platform = [
    [home, t.nav.search],
    [`${home}/rutas`, t.nav.routes],
    [`${home}/destinos`, t.nav.destinations],
    [`${home}/turismo`, t.nav.tourism],
    [`${home}/terminales`, t.nav.terminals],
    [`${home}/taxi`, t.nav.taxi],
    [`${home}/encomiendas`, t.nav.parcels],
    [`${home}/estado-vias`, t.nav.roads],
    [`${home}/buscar-reserva`, t.nav.myBooking],
    [`${home}/app`, t.support.download],
  ] as const;
  // The sign-in and portal screens are in Spanish only (hrefLang es).
  const account = [
    ['/login', t.footer.signIn],
    ['/register', t.footer.signUp],
    ['/portal/bookings', t.footer.myAccount],
  ] as const;
  const operators = [
    ['/portal', t.footer.portal],
    ['/portal/organizations/new', t.footer.registerCompany],
    ['/portal', t.footer.fleet],
    ['/portal', t.footer.tickets],
  ] as const;
  // No invented e-mail or phone: what the administration did not fill in is not shown.
  const contacts = (
    [
      [Mail, contact?.email?.trim() ?? ''],
      [Phone, contact?.phone?.trim() ?? ''],
      [MapPin, contact?.location?.trim() || t.footer.location],
    ] as const
  ).filter(([, value]) => value !== '');
  const column = 'mb-3 text-sm font-semibold tracking-wider text-white/90 uppercase';
  const link = 'inline-block py-1 text-sm text-white/70 transition-colors hover:text-white';
  return (
    <footer className="border-t bg-navy text-white">
      <div className="container py-12">
        <div className="grid gap-8 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <BrandLogo href={home} light brand={brand} />
            <p className="mt-4 max-w-xs text-sm text-white/70">
              {contact?.about?.trim() || t.footer.about}
            </p>
            <ul className="mt-4 space-y-2 text-sm text-white/70">
              {contacts.map(([Icon, value]) => (
                <li key={value} className="flex items-center gap-2">
                  <Icon className="h-4 w-4" />
                  <span>{value}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.platform}</h3>
            <ul className="space-y-1">
              {platform.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className={link}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.account}</h3>
            <ul className="space-y-1">
              {account.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} hrefLang="es" className={link}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.operators}</h3>
            <ul className="space-y-1">
              {operators.map(([href, label]) => (
                <li key={label}>
                  <Link href={href} hrefLang="es" className={link}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className={column}>{t.footer.legalTitle}</h3>
            <nav aria-label={t.legal.footer}>
              <ul className="space-y-1">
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
          © {new Date().getFullYear()} {brand?.name ?? DEFAULT_BRAND.name}. {t.footer.rights}
        </div>
      </div>
    </footer>
  );
}
