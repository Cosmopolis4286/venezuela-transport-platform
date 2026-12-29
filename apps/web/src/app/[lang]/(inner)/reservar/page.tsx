import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookTrip } from '@/components/checkout/book-trip';
import { getMessages } from '@/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.checkout.title, robots: { index: false } };
}

/**
 * `/es/reservar?scheduleId=…&date=…&from=…&to=…`: buy a departure from the web (no app needed):
 * seats, passengers, then the payment page. Buying without an account works (ADR-034).
 */
export default function BookPage({ searchParams }: PageProps<'/[lang]/reservar'>) {
  return (
    <Suspense fallback={null}>
      <Book searchParams={searchParams} />
    </Suspense>
  );
}

async function Book({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await getMessages();
  return <BookTrip searchParams={searchParams} locale={locale} />;
}
