import { formatMoney, localeSegment, tourismText, whatsappLink } from '@vtp/shared-types';
import { Clock, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/i18n/locale';
import { getSupport } from '@/lib/server/network';
import { getTourismItem } from '@/lib/server/site';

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
  const [item, support] = await Promise.all([getTourismItem(slug), getSupport()]);
  const text = tourismText(item, locale);
  const segment = localeSegment(locale);
  return (
    <article className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/turismo`} className="text-sm text-muted-foreground hover:underline">
        ← {c.title}
      </Link>
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{c.kindOne[item.kind]}</Badge>
          {item.featured ? <Badge>{c.featured}</Badge> : null}
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{text.title}</h1>
        <p className="text-lg text-muted-foreground">{text.summary}</p>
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
      {text.body ? <p className="whitespace-pre-line leading-relaxed">{text.body}</p> : null}
      {support.whatsapp ? (
        <div>
          <Button asChild>
            <a
              href={whatsappLink(support.whatsapp, c.askMessage(text.title))}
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
