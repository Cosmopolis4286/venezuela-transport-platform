import { localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookingView } from '@/components/checkout/booking-view';
import { getMessages } from '@/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.checkout.bookingTitle, robots: { index: false } };
}

/**
 * `/es/reserva/<id>`: the held seats, how to pay and, once paid, the tickets. Only the browser
 * that booked (its guest or account session) can open it; the API checks the owner. Signed-in
 * passengers open the same view inside their portal (`/portal/bookings/<id>`).
 */
export default function BookingPage({ params, searchParams }: PageProps<'/[lang]/reserva/[id]'>) {
  return (
    <Suspense fallback={null}>
      <Booking params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Booking({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { locale } = await getMessages();
  return (
    <BookingView
      id={id}
      query={await searchParams}
      locale={locale}
      base={`/${localeSegment(locale)}/reserva/${id}`}
    />
  );
}
