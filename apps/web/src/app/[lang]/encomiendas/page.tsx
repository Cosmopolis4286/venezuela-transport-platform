import { networkClock, normalizeParcelCode, type ParcelTracking } from '@vtp/shared-types';
import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { embeddedMapUrl } from '@/components/taxi/driver-map';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getMessages } from '@/i18n/locale';
import { ApiError, apiRequest } from '@/lib/server/api';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.parcels.title };
}

/** `/es/encomiendas?codigo=…`: where a parcel is, with the code the company gave the sender (ADR-126). */
export default function ParcelTrackingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Tracking searchParams={searchParams} />
    </Suspense>
  );
}

async function lookup(code: string): Promise<ParcelTracking | null> {
  try {
    return await apiRequest<ParcelTracking>(`/parcels/track/${encodeURIComponent(code)}`, {
      auth: false,
      forwardClient: false,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

async function Tracking({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t, locale } = await getMessages();
  const c = t.parcels;
  const raw = (await searchParams).codigo;
  const code = normalizeParcelCode(typeof raw === 'string' ? raw : '').slice(0, 16);
  const parcel = code ? await lookup(code) : null;
  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'America/Caracas',
        }).format(new Date(iso))
      : null;
  const steps = parcel
    ? [
        [c.steps.registered, when(parcel.registeredAt)],
        [`${c.steps.loaded} ${parcel.from.city}`, when(parcel.loadedAt)],
        [c.steps.arrived, when(parcel.arrivedAt)],
        [c.steps.delivered, when(parcel.deliveredAt)],
      ].filter(([, at]) => at)
    : [];
  return (
    <div className="container flex max-w-2xl flex-col gap-6 py-10">
      <header>
        <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
          <Package className="h-7 w-7 text-teal" />
          {c.title}
        </h1>
        <p className="mt-1 text-muted-foreground">{c.intro}</p>
      </header>
      <form className="flex gap-2" method="get">
        <Input
          name="codigo"
          defaultValue={code}
          required
          maxLength={16}
          aria-label={c.code}
          placeholder={c.code}
          className="font-mono uppercase"
        />
        <Button type="submit">{c.search}</Button>
      </form>
      {code && !parcel ? <p className="text-destructive">{c.notFound}</p> : null}
      {parcel?.status === 'in_transit' ? <AutoRefresh seconds={30} /> : null}
      {parcel ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <p className="font-mono text-xl font-semibold">{parcel.code}</p>
            <p className="text-lg font-semibold">{c.status[parcel.status]}</p>
            <p className="text-sm text-muted-foreground">
              {c.route}: {parcel.from.name} ({parcel.from.city}) → {parcel.to.name} (
              {parcel.to.city}) · {c.size[parcel.size]}
            </p>
            <p className="text-sm text-muted-foreground">
              {c.sentBy}: {parcel.operator}
            </p>
            <ol className="mt-2 flex flex-col gap-1 border-l-2 pl-4 text-sm">
              {steps.map(([label, at]) => (
                <li key={label}>
                  <span className="font-medium">{label}</span> · {at}
                </li>
              ))}
              {parcel.cancelledAt ? (
                <li>
                  <span className="font-medium">{c.steps.cancelled}</span> ·{' '}
                  {when(parcel.cancelledAt)}
                </li>
              ) : null}
            </ol>
            {parcel.live ? (
              <div className="flex flex-col gap-2">
                <h2 className="font-semibold">{c.liveTitle}</h2>
                {parcel.live.eta ? (
                  <p className="text-sm">
                    {c.liveEta(
                      networkClock(parcel.live.eta.earliestAt),
                      networkClock(parcel.live.eta.latestAt),
                    )}
                  </p>
                ) : null}
                <iframe
                  title={c.liveMap}
                  src={embeddedMapUrl(
                    parcel.live.position.latitude,
                    parcel.live.position.longitude,
                  )}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  sandbox="allow-scripts allow-same-origin"
                  className="h-64 w-full rounded-md border"
                />
                <p className="text-xs text-muted-foreground">{c.liveNote}</p>
              </div>
            ) : null}
            {parcel.status === 'in_transit' || parcel.status === 'arrived' ? (
              <p className="text-sm text-muted-foreground">{c.pinNote}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
