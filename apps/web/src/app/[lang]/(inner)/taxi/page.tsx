import type { Metadata } from 'next';
import Link from 'next/link';
import { localeSegment } from '@vtp/shared-types';
import { Button } from '@/components/ui/button';
import { getMessages } from '@/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.catalog.taxi.title };
}

/** `/es/taxi`: how to request a taxi or motorcycle; the request itself is made in the app. */
export default async function TaxiPage() {
  const { t, locale } = await getMessages();
  const c = t.catalog.taxi;
  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.intro}</p>
      </header>
      <ol className="grid gap-6 sm:grid-cols-3">
        {c.steps.map(([title, description], i) => (
          <li key={title}>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground">
              {i + 1}
            </div>
            <h2 className="mt-3 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </li>
        ))}
      </ol>
      <div>
        <Button asChild>
          <Link href={`/${localeSegment(locale)}/app`}>{c.cta}</Link>
        </Button>
      </div>
    </section>
  );
}
