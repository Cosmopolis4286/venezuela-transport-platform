import {
  formatMoney,
  type Locale,
  localeSegment,
  pickTourismImage,
  tourismLines,
  tourismText,
  whatsappLink,
} from '@vtp/shared-types';
import { Check, Clock, MapPin, X } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { photoSrc } from '@/lib/tourism-photo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/i18n/locale';
import { getSupport } from '@/lib/server/network';
import { getTourismDepartures, getTourismItem, getTourismReviews } from '@/lib/server/site';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/turismo/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const { locale } = await getMessages();
  const item = await getTourismItem(slug);
  const text = tourismText(item, locale);
  return { title: text.title, description: text.summary || undefined };
}

/** `/es/turismo/<slug>`: one published offer; people ask about it by WhatsApp. */
export default function TourismItemPage({ params }: PageProps<'/[lang]/turismo/[slug]'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <TourismItemView params={params} />
    </Suspense>
  );
}

async function TourismItemView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { t, locale } = await getMessages();
  const c = t.catalog.tourism;
  const [item, support, departures, opinions] = await Promise.all([
    getTourismItem(slug),
    getSupport(),
    getTourismDepartures(slug),
    getTourismReviews(slug),
  ]);
  const text = tourismText(item, locale);
  const segment = localeSegment(locale);
  const cover = pickTourismImage(item.content, locale);
  const photos = [...(cover ? [cover] : []), ...item.gallery.filter((url) => url !== cover)];
  const included = tourismLines(text.includes);
  const notIncluded = tourismLines(text.excludes);
  return (
    <article className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/turismo`} className="text-sm text-muted-foreground hover:underline">
        ← {c.title}
      </Link>
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{c.kindOne[item.kind]}</Badge>
          {item.featured ? <Badge>{c.featured}</Badge> : null}
          <span className="text-xs text-muted-foreground">
            {c.code}: {item.code}
          </span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{text.title}</h1>
        <p className="text-lg text-muted-foreground">{text.summary}</p>
        {item.operator ? (
          <p className="text-sm text-muted-foreground">
            {c.departures.operatedBy} <strong>{item.operator.name}</strong>
          </p>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1">
            <MapPin className="h-4 w-4" />
            {item.city}, {item.state}
          </span>
          {item.durationLabel ? (
            <span className="flex items-center gap-1">
              <Clock className="h-4 w-4" />
              {item.durationLabel}
            </span>
          ) : null}
        </p>
        {item.priceFrom ? (
          <p className="text-xl font-semibold">
            {c.from} {formatMoney(item.priceFrom, 'USD', locale)}{' '}
            <span className="text-sm font-normal text-muted-foreground">{c.perPerson}</span>
          </p>
        ) : null}
      </header>
      {photos.length > 0 ? (
        <div className="flex flex-col gap-2" aria-label={c.photos(text.title)}>
          {/* eslint-disable @next/next/no-img-element -- photo addresses come from the admin */}
          <img
            src={photoSrc(photos[0]!)}
            alt={text.title}
            className="aspect-video w-full rounded-xl object-cover"
          />
          {photos.length > 1 ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {photos.slice(1).map((url) => (
                <li key={url}>
                  <a href={photoSrc(url)} target="_blank" rel="noopener noreferrer">
                    <img
                      src={photoSrc(url)}
                      alt=""
                      loading="lazy"
                      className="aspect-[4/3] w-full rounded-lg object-cover"
                    />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {/* eslint-enable @next/next/no-img-element */}
        </div>
      ) : null}
      {text.body ? <p className="whitespace-pre-line leading-relaxed">{text.body}</p> : null}
      {included.length > 0 || notIncluded.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <ItemList
            title={c.includes}
            lines={included}
            icon={<Check className="h-4 w-4 text-emerald-600" />}
          />
          <ItemList
            title={c.excludes}
            lines={notIncluded}
            icon={<X className="h-4 w-4 text-muted-foreground" />}
          />
        </div>
      ) : null}
      {text.cancellation ? (
        <section className="flex flex-col gap-1 rounded-xl border bg-muted/30 p-4">
          <h2 className="font-semibold">{c.cancellation}</h2>
          <p className="whitespace-pre-line text-sm text-muted-foreground">{text.cancellation}</p>
        </section>
      ) : null}
      <section className="flex flex-col gap-3" aria-labelledby="salidas">
        <h2 id="salidas" className="text-lg font-semibold">
          {c.departures.title}
        </h2>
        {departures.length === 0 ? (
          <p className="text-sm text-muted-foreground">{c.departures.none}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {departures.map((departure) => {
              const date = formatDepartureDate(departure.startsAt, locale);
              return (
                <li
                  key={departure.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                >
                  <div className="flex flex-col">
                    <span className="font-medium capitalize">{date}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.departures.seats(departure.available)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {departure.price ? (
                      <span className="text-sm font-semibold">
                        {formatMoney(departure.price, 'USD', locale)}{' '}
                        <span className="font-normal text-muted-foreground">{c.perPerson}</span>
                      </span>
                    ) : null}
                    {departure.price && departure.available > 0 ? (
                      <Button asChild size="sm">
                        <Link href={`/portal/tourism/book/${departure.id}`}>
                          {c.departures.book}
                        </Link>
                      </Button>
                    ) : departure.available === 0 ? (
                      <Badge variant="secondary">{c.departures.soldOut}</Badge>
                    ) : null}
                    {support.whatsapp ? (
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={whatsappLink(
                            support.whatsapp,
                            c.askDeparture(text.title, item.code, date),
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {c.departures.askDate}
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="opiniones">
        <h2 id="opiniones" className="text-lg font-semibold">
          {c.departures.reviews.title}
          {opinions.average !== null ? (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              ★ {opinions.average.toLocaleString(locale)} {c.departures.reviews.outOf} ·{' '}
              {opinions.count}
            </span>
          ) : null}
        </h2>
        {opinions.count === 0 ? (
          <p className="text-sm text-muted-foreground">{c.departures.reviews.none}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {opinions.reviews.map((review) => (
              <li key={review.id} className="rounded-xl border p-3 text-sm">
                <p className="font-medium">
                  <span aria-label={`${review.rating} ${c.departures.reviews.outOf}`}>
                    {'★'.repeat(review.rating)}
                    <span className="text-muted-foreground">{'★'.repeat(5 - review.rating)}</span>
                  </span>{' '}
                  {review.author}
                </p>
                {review.comment ? (
                  <p className="mt-1 text-muted-foreground">{review.comment}</p>
                ) : null}
                {review.reply ? (
                  <p className="mt-2 border-l-2 pl-3 text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {c.departures.reviews.reply}:
                    </span>{' '}
                    {review.reply}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {support.whatsapp ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <a
              href={whatsappLink(support.whatsapp, c.askMessage(text.title, item.code))}
              target="_blank"
              rel="noopener noreferrer"
            >
              {c.ask}
            </a>
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{c.noContact}</p>
      )}
    </article>
  );
}

function ItemList({
  title,
  lines,
  icon,
}: {
  title: string;
  lines: string[];
  icon: React.ReactNode;
}) {
  if (lines.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{title}</h2>
      <ul className="flex flex-col gap-1 text-sm">
        {lines.map((line) => (
          <li key={line} className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0">{icon}</span>
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** «sábado, 10 de enero, 8:00 a. m.» in Venezuelan time, in the visitor's language. */
function formatDepartureDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  }).format(new Date(iso));
}
