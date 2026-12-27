import { localeSegment } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { StretchSection } from '@/components/portal/stretch-section';
import { Alert } from '@/components/ui/alert';
import { getMessages } from '@/i18n/locale';
import { loadIsRegistered } from '@/lib/server/checkout';
import { getActiveZones } from '@/lib/server/network';
import { requestStretchAsGuest } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.taxiStretch.title };
}

/**
 * `/es/taxi/pedir`: a taxi or motorcycle by stretch with no account (the guest model of ADR-034).
 * Someone already signed in to an account goes to the portal's form, which knows their phone.
 */
export default function AskStretchPage({ searchParams }: PageProps<'/[lang]/taxi/pedir'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <AskStretch searchParams={searchParams} />
    </Suspense>
  );
}

async function AskStretch({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const [zones, query, signedIn] = await Promise.all([
    getActiveZones(),
    searchParams,
    loadIsRegistered(),
  ]);
  if (signedIn) redirect('/portal/taxi?tipo=tramo');
  const lang = localeSegment(locale);
  const c = t.taxiStretch;
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{c.title}</h1>
        <p className="mt-1 text-muted-foreground">{c.intro}</p>
      </header>
      {zones.length === 0 ? (
        <Alert>{c.none}</Alert>
      ) : (
        <StretchSection
          query={query}
          zones={zones}
          t={c}
          locale={locale}
          path={`/${lang}/taxi/pedir`}
          hidden={{}}
          action={requestStretchAsGuest}
          phoneRequired
          guest={{ lang }}
        />
      )}
      <p className="text-sm text-muted-foreground">{c.guestNote}</p>
      <p className="text-sm">
        <Link href="/login" className="font-medium text-primary hover:underline">
          {c.haveAccount}
        </Link>
      </p>
    </section>
  );
}
