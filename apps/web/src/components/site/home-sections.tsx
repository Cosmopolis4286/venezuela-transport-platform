import {
  localeSegment,
  pickImage,
  httpsImageUrl,
  tourismText,
  type Locale,
  type SiteModule,
} from '@vtp/shared-types';
import { ArrowRight, BadgeCheck, MapPin, Palmtree } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import type { Messages } from '@/i18n/messages';
import { getCatalogDestinations, getCatalogRoutes, getTourism } from '@/lib/server/site';
import { siteLines, sitePairs, siteText } from '@/lib/site-content';

interface SectionProps {
  module: SiteModule;
  locale: Locale;
  t: Messages;
}

const PEXELS = '?auto=compress&cs=tinysrgb&h=650&w=940';
const photo = (id: number) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg${PEXELS}`;

/** VenRuta's photos of its main cities; the admin sets one per city in /admin/destinations (ADR-123). */
const CITY_PHOTOS: Record<string, string> = {
  caracas: photo(38556235),
  valencia: photo(14951613),
  maracay: photo(14948046),
  barquisimeto: photo(17154092),
  maracaibo: photo(996954),
  mérida: photo(19199162),
  'puerto la cruz': photo(9457200),
  'san cristóbal': photo(19128209),
};
const ANY_CITY_PHOTO = CITY_PHOTOS.caracas!;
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
  const destinations = (await getCatalogDestinations()).slice(0, 8);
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
            <Link key={destination.stopId} href={`/${segment}/destinos/${destination.stopId}`}>
              <Card className="group overflow-hidden transition-shadow hover:shadow-md">
                <div className="relative aspect-[4/3] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element -- editable address, no fixed host */}
                  <img
                    src={
                      httpsImageUrl(destination.image) ??
                      CITY_PHOTOS[destination.city.toLowerCase()] ??
                      ANY_CITY_PHOTO
                    }
                    alt={destination.city}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  <div className="absolute bottom-3 left-3 text-white">
                    <p className="text-sm font-semibold">{destination.city}</p>
                    <p className="text-xs opacity-80">{destination.state}</p>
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
  const routes = (await getCatalogRoutes()).slice(0, 4);
  if (routes.length === 0) return null;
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
              <CardFooter className="flex items-center justify-between border-t pt-4">
                <p className="text-sm text-muted-foreground">
                  {route.stops} {l.featuredStops}
                </p>
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/${segment}/rutas/${route.id}`}>
                    {l.featuredDetails}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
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
                <li key={item} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-teal" />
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
          <div className="relative aspect-[16/10] overflow-hidden rounded-xl border bg-muted">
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
  return (
    <section aria-labelledby="faq-heading" className="bg-muted/50 py-12 lg:py-16">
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
          {sitePairs(module, locale, 'items', l.faq).map(([question, answer]) => (
            <details key={question} className="group rounded-lg border bg-card p-4">
              <summary className="flex cursor-pointer items-center justify-between font-medium text-navy dark:text-foreground">
                {question}
                <span className="ml-4 text-muted-foreground transition-transform group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <p className="mt-3 text-sm text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
