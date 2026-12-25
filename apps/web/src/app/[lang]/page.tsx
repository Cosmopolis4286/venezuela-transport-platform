import { localeSegment, type SiteModule } from '@vtp/shared-types';
import { Check, Clock, ShieldCheck, Tag } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import {
  FaqSection,
  FeaturedSection,
  HeroHighlights,
  PopularSection,
  TaxiBand,
  TourismSection,
} from '@/components/site/home-sections';
import { SearchForm } from '@/components/search/search-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import { getSite } from '@/lib/server/site';
import { siteLines, sitePairs, siteText } from '@/lib/site-content';

/** VenRuta's photos (Pexels); the admin can replace each one (ADR-120). Only https addresses are drawn. */
const HERO_IMAGE =
  'https://images.pexels.com/photos/19199162/pexels-photo-19199162.jpeg?auto=compress&cs=tinysrgb&h=650&w=940';
const HELP_IMAGE =
  'https://images.pexels.com/photos/14948085/pexels-photo-14948085.jpeg?auto=compress&cs=tinysrgb&h=650&w=940';

function httpsUrl(value: string): string | null {
  return value.startsWith('https://') && !/[\s"'()<>]/.test(value) ? value : null;
}

const TRUST_ICONS = [ShieldCheck, Clock, Tag];

/** The landing page: its sections, their order and texts come from the admin (ADR-116). */
export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Landing />
    </Suspense>
  );
}

async function Landing() {
  const { t, locale } = await getMessages();
  const site = await getSite();
  const l = t.landing;
  const text = (module: SiteModule, field: string, fallback: string) =>
    siteText(module, locale, field, fallback);
  const trust = (module: SiteModule) => siteLines(module, locale, 'items', l.trust);

  const hero = (module: SiteModule) => {
    const modules = site.modules;
    const trustModule = modules.find((item) => item.key === 'trust');
    const showTrust = trustModule?.enabled ?? true;
    return (
      <section key="hero" className="relative overflow-hidden bg-navy text-white">
        {/* A real image, not a CSS background: the browser finds it early and loads it first (LCP). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- the address is editable; no fixed host to allow */}
        <img
          src={httpsUrl(text(module, 'image', HERO_IMAGE)) ?? HERO_IMAGE}
          alt=""
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/90 to-navy" />
        <div className="container relative py-16 lg:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl lg:text-5xl">
              {text(module, 'heading', t.home.heading)}
            </h1>
            <p className="mt-4 text-lg text-balance text-white/80">
              {text(module, 'intro', t.home.intro)}
            </p>
          </div>
          <div className="mx-auto mt-8 max-w-5xl text-card-foreground">
            <Suspense fallback={<div className="h-24 rounded-xl bg-white/10" />}>
              <SearchForm locale={locale} action={`/${localeSegment(locale)}/buscar`} />
            </Suspense>
          </div>
          <Suspense fallback={<div className="mx-auto mt-6 h-16 max-w-5xl" />}>
            <HeroHighlights locale={locale} t={t} />
          </Suspense>
          {showTrust && trustModule ? (
            <ul className="mx-auto mt-6 flex max-w-3xl flex-wrap items-center justify-center gap-6">
              {trust(trustModule).map((label, i) => {
                const Icon = TRUST_ICONS[i % TRUST_ICONS.length]!;
                return (
                  <li key={label} className="flex items-center gap-2 text-sm text-white/80">
                    <Icon className="h-5 w-5 text-teal-300" />
                    {label}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </section>
    );
  };

  const how = (module: SiteModule) => (
    <section key="how" aria-labelledby="how-heading" className="py-12 lg:py-16">
      <div className="container">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2
            id="how-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground"
          >
            {text(module, 'title', l.howTitle)}
          </h2>
          <p className="mt-2 text-muted-foreground">{text(module, 'intro', l.howIntro)}</p>
        </div>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {sitePairs(module, locale, 'steps', l.steps).map(([title, description], i) => (
            <li key={title}>
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                {i + 1}
              </div>
              <h3 className="mt-4 text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );

  const benefits = (module: SiteModule) => (
    <section
      key="benefits"
      aria-labelledby="benefits-heading"
      className="bg-navy py-12 text-white lg:py-16"
    >
      <div className="container">
        <h2 id="benefits-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
          {text(module, 'title', l.benefitsTitle)}
        </h2>
        <p className="mt-2 text-white/70">{text(module, 'intro', l.benefitsIntro)}</p>
        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          {(
            [
              [
                text(module, 'passengersTitle', l.forPassengers),
                sitePairs(module, locale, 'passengerItems', l.passengerBenefits),
              ],
              [
                text(module, 'companiesTitle', l.forCompanies),
                sitePairs(module, locale, 'companyItems', l.companyBenefits),
              ],
            ] as const
          ).map(([heading, items]) => (
            <div key={heading}>
              <h3 className="mb-4 text-lg font-semibold">{heading}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {items.map(([title, description]) => (
                  <div key={title} className="rounded-lg border border-white/10 bg-white/5 p-4">
                    <h4 className="flex items-center gap-2 font-medium">
                      <Check className="h-4 w-4 text-teal-300" />
                      {title}
                    </h4>
                    <p className="mt-1 text-sm text-white/70">{description}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  const cta = (module: SiteModule) => (
    <section key="cta" className="py-12 lg:py-16">
      <div className="container">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
            <h2 className="text-2xl font-bold tracking-tight text-navy dark:text-foreground">
              {text(module, 'title', l.ctaTitle)}
            </h2>
            <p className="text-muted-foreground">{text(module, 'intro', l.ctaIntro)}</p>
            <Button variant="accent" size="lg" asChild>
              <Link href="/portal" hrefLang="es">
                {t.home.operatorsLink}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );

  const help = (module: SiteModule) => (
    <section key="help" aria-labelledby="help-heading" className="py-12 lg:py-16">
      <div className="container">
        <Card className="overflow-hidden">
          <div className="grid lg:grid-cols-2">
            <div className="p-8 lg:p-10">
              <h2
                id="help-heading"
                className="text-2xl font-bold tracking-tight text-navy dark:text-foreground"
              >
                {text(module, 'title', l.helpTitle)}
              </h2>
              <p className="mt-2 text-muted-foreground">{text(module, 'intro', l.helpIntro)}</p>
              <div className="mt-6 space-y-3 text-sm">
                {(
                  [
                    ['📧', l.helpEmail, text(module, 'email', 'soporte@venruta.com')],
                    ['📞', l.helpPhone, text(module, 'phone', '+58 212-555-0100')],
                  ] as const
                ).map(([icon, label, value]) => (
                  <div key={label} className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted ">
                      {icon}
                    </span>
                    <div>
                      <p className="font-medium">{label}</p>
                      <p className="text-muted-foreground">{value}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="relative min-h-52 bg-navy">
              {/* eslint-disable-next-line @next/next/no-img-element -- the address is editable; no fixed host to allow */}
              <img
                src={httpsUrl(text(module, 'image', HELP_IMAGE)) ?? HELP_IMAGE}
                alt={l.helpImageAlt}
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover opacity-60"
              />
            </div>
          </div>
        </Card>
      </div>
    </section>
  );

  const lazy = (module: SiteModule, node: React.ReactNode) => (
    <Suspense key={module.key} fallback={<div className="min-h-40" />}>
      {node}
    </Suspense>
  );
  const props = (module: SiteModule) => ({ module, locale, t });
  const sections: Partial<Record<SiteModule['key'], (module: SiteModule) => React.ReactNode>> = {
    hero,
    popular: (module) => lazy(module, <PopularSection {...props(module)} />),
    featured: (module) => lazy(module, <FeaturedSection {...props(module)} />),
    tourismPreview: (module) => lazy(module, <TourismSection {...props(module)} />),
    taxiBand: (module) => <TaxiBand key={module.key} {...props(module)} />,
    faq: (module) => <FaqSection key={module.key} {...props(module)} />,
    how,
    benefits,
    cta,
    help,
  };
  // `trust` is drawn inside the hero, under the search; every other section is its own block.
  const visible = site.modules.filter((module) => module.enabled && sections[module.key]);
  const hasHero = visible.some((module) => module.key === 'hero');
  return (
    <>
      {/* Without the hero the search still has to be reachable. */}
      {hasHero ? null : (
        <section className="container py-10">
          <Suspense fallback={<div className="h-24 rounded-xl bg-muted" />}>
            <SearchForm locale={locale} action={`/${localeSegment(locale)}/buscar`} />
          </Suspense>
        </section>
      )}
      {visible.map((module) => sections[module.key]!(module))}
    </>
  );
}
