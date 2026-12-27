import {
  formatMoney,
  localeSegment,
  pickImage,
  todayInVenezuela,
  type Currency,
  httpsImageUrl,
  tourismText,
  type Locale,
  type SiteModule,
} from '@vtp/shared-types';
import { ArrowRight, BadgeCheck, Check, ChevronDown, Clock, MapPin, Palmtree } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import type { Messages } from '@/i18n/messages';
import { fill } from '@/lib/checkout';
import { getActiveZones } from '@/lib/server/network';
import { getCatalogHome, getTourism } from '@/lib/server/site';
import { cityPhoto } from '@/lib/city-photos';
import { siteLines, sitePairs, siteText } from '@/lib/site-content';

interface SectionProps {
  module: SiteModule;
  locale: Locale;
  t: Messages;
}

const PEXELS = '?auto=compress&cs=tinysrgb&h=650&w=940';
const photo = (id: number) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg${PEXELS}`;

export const TAXI_PHOTO = photo(3230239);

function Heading({
  id,
  title,
  intro,
  more,
  href,
}: {
  id: string;
  title: string;
  intro: string;
  more: string;
  href: string;
}) {
  return (
    <div className="mb-8 flex items-end justify-between">
      <div>
        <h2
          id={id}
          className="text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground"
        >
          {title}
        </h2>
        <p className="mt-2 text-muted-foreground">{intro}</p>
      </div>
      <Link
        href={href}
        className="hidden text-sm font-medium text-primary hover:underline sm:block"
      >
        {more}
      </Link>
    </div>
  );
}

export async function PopularSection({ module, locale, t }: SectionProps) {
  const l = t.landing;
  const segment = localeSegment(locale);
  const destinations = (await getCatalogHome())?.destinations ?? [];
  if (destinations.length === 0) return null;
  return (
    <section aria-labelledby="popular-heading" className="py-12 lg:py-16">
      <div className="container">
        <Heading
          id="popular-heading"
          title={siteText(module, locale, 'title', l.popularTitle)}
          intro={siteText(module, locale, 'intro', l.popularIntro)}
          more={siteText(module, locale, 'more', l.popularMore)}
          href={`/${segment}/destinos`}
        />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {destinations.map((destination) => (
            <Link
              key={destination.stopId}
              href={`/${segment}/destinos/${destination.stopId}`}
              className="rounded-xl focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
            >
              <Card className="group overflow-hidden transition-shadow hover:shadow-md">
                <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-navy to-teal-800">
                  {/* eslint-disable-next-line @next/next/no-img-element -- editable address, no fixed host */}
                  <img
                    src={cityPhoto(destination.city, destination.image)}
                    alt={destination.city}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  <div className="absolute bottom-3 left-3 text-white">
                    <p className="text-sm font-semibold">{destination.city}</p>
                    <p className="text-xs opacity-80">
                      {fill(l.statRoutes, { n: destination.routesIn + destination.routesOut })}
                      {destination.cheapestFare
                        ? ` · ${fill(l.fromPrice, {
                            price: formatMoney(
                              destination.cheapestFare.amount,
                              destination.cheapestFare.currency as Currency,
                              locale,
                            ),
                          })}`
                        : ''}
                    </p>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export async function FeaturedSection({ module, locale, t }: SectionProps) {
  const l = t.landing;
  const segment = localeSegment(locale);
  const routes = (await getCatalogHome())?.routes ?? [];
  if (routes.length === 0) return null;
  const today = todayInVenezuela();
  return (
    <section aria-labelledby="featured-heading" className="bg-muted/50 py-12 lg:py-16">
      <div className="container">
        <Heading
          id="featured-heading"
          title={siteText(module, locale, 'title', l.featuredTitle)}
          intro={siteText(module, locale, 'intro', l.featuredIntro)}
          more={siteText(module, locale, 'more', l.featuredMore)}
          href={`/${segment}/rutas`}
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {routes.map((route) => (
            <Card key={route.id} className="flex flex-col transition-shadow hover:shadow-md">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <BadgeCheck className="h-4 w-4 text-teal" />
                  <span>{route.organizationName}</span>
                </div>
              </CardHeader>
              <CardContent className="flex-1 space-y-3">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-primary" />
                  <span className="font-medium">{route.originCity}</span>
                </div>
                <div className="ml-2 border-l-2 border-dashed border-border pl-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-teal" />
                    <span className="font-medium">{route.destinationCity}</span>
                  </div>
                </div>
              </CardContent>
              <CardFooter className="flex flex-col items-stretch gap-3 border-t pt-4">
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {fill(l.weeklyDepartures, { n: route.scheduleCount })}
                  </span>
                  {route.fare ? (
                    <span className="font-semibold text-foreground">
                      {fill(l.fromPrice, {
                        price: formatMoney(
                          route.fare.amount,
                          route.fare.currency as Currency,
                          locale,
                        ),
                      })}
                    </span>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" asChild className="flex-1">
                    <Link
                      href={`/${segment}/buscar?from=${route.originId}&to=${route.destinationId}&date=${today}`}
                    >
                      {l.featuredSearch}
                    </Link>
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/${segment}/rutas/${route.id}`}>
                      {l.featuredDetails}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

export async function TourismSection({ module, locale, t }: SectionProps) {
  const l = t.landing;
  const segment = localeSegment(locale);
  const items = [...(await getTourism())]
    .sort((a, b) => Number(b.featured) - Number(a.featured))
    .slice(0, 3);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="tourism-heading" className="bg-muted/30 py-14 lg:py-20">
      <div className="container">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-teal">
              <Palmtree className="h-5 w-5" />
              <span className="text-sm font-semibold tracking-wider uppercase">
                {siteText(module, locale, 'kicker', l.tourismKicker)}
              </span>
            </div>
            <h2
              id="tourism-heading"
              className="mt-2 text-2xl font-bold text-navy lg:text-3xl dark:text-foreground"
            >
              {siteText(module, locale, 'title', l.tourismTitle)}
            </h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              {siteText(module, locale, 'intro', l.tourismIntro)}
            </p>
          </div>
          <Link
            href={`/${segment}/turismo`}
            className="hidden shrink-0 items-center gap-1 text-sm font-medium text-teal hover:underline sm:flex"
          >
            {siteText(module, locale, 'more', l.tourismMore)}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const text = tourismText(item, locale);
            const image = pickImage(item.content, locale);
            return (
              <Link
                key={item.id}
                href={`/${segment}/turismo/${item.slug}`}
                className="group overflow-hidden rounded-xl border bg-background transition hover:shadow-lg"
              >
                <div className="relative h-44 overflow-hidden bg-gradient-to-br from-teal-700 to-navy">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- editable address, no fixed host
                    <img
                      src={image}
                      alt={text.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <Palmtree className="absolute top-1/2 left-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-white/80" />
                  )}
                </div>
                <div className="p-4">
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" />
                    {item.city}, {item.state}
                  </p>
                  <h3 className="mt-1 font-semibold">{text.title}</h3>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{text.summary}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function TaxiBand({ module, locale, t }: SectionProps) {
  const l = t.landing;
  const image = httpsImageUrl(siteText(module, locale, 'image', '')) ?? TAXI_PHOTO;
  return (
    <section aria-labelledby="taxi-band-heading" className="py-12 lg:py-16">
      <div className="container">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <div>
            <Badge variant="teal" className="mb-3">
              {siteText(module, locale, 'badge', l.taxiBadge)}
            </Badge>
            <h2
              id="taxi-band-heading"
              className="text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground"
            >
              {siteText(module, locale, 'title', l.taxiTitle)}
            </h2>
            <p className="mt-3 text-muted-foreground">
              {siteText(module, locale, 'intro', l.taxiIntro)}
            </p>
            <ul className="mt-4 space-y-2 text-sm">
              {siteLines(module, locale, 'items', l.taxiItems).map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal/15">
                    <Check className="h-3 w-3 text-teal" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <Button variant="accent" className="mt-6" asChild>
              <Link href={`/${localeSegment(locale)}/taxi`}>
                {siteText(module, locale, 'cta', l.taxiCta)}
              </Link>
            </Button>
          </div>
          <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border bg-gradient-to-br from-navy to-teal-800 shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element -- editable address, no fixed host */}
            <img
              src={image}
              alt={l.taxiImageAlt}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export function FaqSection({ module, locale, t }: SectionProps) {
  const l = t.landing;
  const items = sitePairs(module, locale, 'items', l.faq);
  // Structured data so search engines can show the answers (FAQPage).
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(([name, text]) => ({
      '@type': 'Question',
      name,
      acceptedAnswer: { '@type': 'Answer', text },
    })),
  };
  return (
    <section aria-labelledby="faq-heading" className="bg-muted/50 py-12 lg:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <div className="container max-w-3xl">
        <div className="mb-8 text-center">
          <h2
            id="faq-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl dark:text-foreground"
          >
            {siteText(module, locale, 'title', l.faqTitle)}
          </h2>
          <p className="mt-2 text-muted-foreground">
            {siteText(module, locale, 'intro', l.faqIntro)}
          </p>
        </div>
        <div className="space-y-3">
          {items.map(([question, answer]) => (
            <details
              key={question}
              className="group rounded-xl border bg-card p-4 shadow-sm transition-shadow open:border-primary/40 open:shadow-md"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-navy marker:content-none focus-visible:outline-2 focus-visible:outline-primary dark:text-foreground [&::-webkit-details-marker]:hidden">
                {question}
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Under the search: the frequent routes as one-tap searches, and the platform's size in numbers. */
export async function HeroHighlights({ locale, t }: Omit<SectionProps, 'module'>) {
  const l = t.landing;
  const home = await getCatalogHome();
  if (!home) return null;
  const segment = localeSegment(locale);
  const today = todayInVenezuela();
  const stats = [
    fill(l.statRoutes, { n: home.stats.routes }),
    fill(l.statCompanies, { n: home.stats.companies }),
    fill(l.statDestinations, { n: home.stats.destinations }),
    fill(l.statTerminals, { n: home.stats.terminals }),
  ];
  return (
    <div className="mx-auto mt-6 max-w-5xl space-y-4">
      {home.chips.length > 0 ? (
        <nav aria-label={l.chipsTitle} className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-sm text-white/70">{l.chipsTitle}</span>
          {home.chips.map((chip) => (
            <Link
              key={`${chip.originId}-${chip.destinationId}`}
              href={`/${segment}/buscar?from=${chip.originId}&to=${chip.destinationId}&date=${today}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              {chip.originCity}
              <ArrowRight className="h-3.5 w-3.5 opacity-70" />
              {chip.destinationCity}
              {chip.fare ? (
                <span className="text-xs text-teal-300">
                  {formatMoney(chip.fare.amount, chip.fare.currency as Currency, locale)}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>
      ) : null}
      <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm text-white/60">
        {stats.map((label) => (
          <li key={label}>{label}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Where a zone is active, a line under the search that says buses, taxis and motorcycles of the
 * zone are sold here, with the way to ask for a motorcycle or taxi on the web (ADR-310).
 */
export async function ZoneBand({ locale, t }: Omit<SectionProps, 'module'>) {
  const zones = await getActiveZones();
  const zone = zones[0];
  if (!zone) return null;
  const l = t.landing;
  const name = zones.length > 1 ? zones.map((z) => z.name).join(' · ') : zone.name;
  return (
    <div className="mx-auto mt-6 flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-xl border border-white/20 bg-white/10 p-4 text-white">
      <div className="min-w-0">
        <p className="font-semibold">{fill(l.zoneTitle, { zone: name })}</p>
        <p className="text-sm text-white/70">{l.zoneText}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/${localeSegment(locale)}/taxi/pedir`}
          className="inline-flex items-center rounded-md bg-white px-4 py-2 text-sm font-medium text-navy hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        >
          {l.zoneRequest}
        </Link>
        <Link
          href={`/${localeSegment(locale)}/taxi`}
          className="inline-flex items-center rounded-md border border-white/40 px-4 py-2 text-sm text-white hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        >
          {l.zoneLearn}
        </Link>
      </div>
    </div>
  );
}
