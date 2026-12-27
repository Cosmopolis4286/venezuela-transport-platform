import {
  EMERGENCY_PHONE,
  formatMoney,
  localeSegment,
  networkClock,
  todayInVenezuela,
  sharedMessages,
  type PublicTaxiRide,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Badge } from '@/components/ui/badge';
import { DriverMap } from '@/components/taxi/driver-map';
import { Card, CardTitle, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import type { Messages } from '@/i18n/messages';
import { ApiError, apiFetch } from '@/lib/server/api';
import { cancelTrackedRide, rateTrackedRide, reviewTrackedLine } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  // The link is private to whoever received it: keep it out of search engines.
  return { title: t.track.title, robots: { index: false, follow: false } };
}

/**
 * `/es/taxi/<token>`: the link staff send on WhatsApp after asking for a taxi or moto for someone
 * (ADR-037). No account: it shows the ride, lets the person cancel before pickup and rate it after.
 */
export default function TrackedRidePage({ params }: PageProps<'/[lang]/taxi/[token]'>) {
  return (
    <section className="flex w-full max-w-xl flex-col gap-6">
      <Suspense fallback={<p className="text-muted-foreground">…</p>}>
        <TrackedRide params={params} />
      </Suspense>
    </section>
  );
}

const OPEN = new Set(['requested', 'accepted', 'in_progress']);

async function TrackedRide({ params }: { params: Promise<{ lang: string; token: string }> }) {
  const { token } = await params;
  const { t, locale } = await getMessages();
  const shared = sharedMessages(locale);
  let ride: PublicTaxiRide;
  try {
    ride = await apiFetch<PublicTaxiRide>(`/taxi/track/${encodeURIComponent(token)}`, {
      auth: false,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return <p className="text-lg">{t.track.notFound}</p>;
    }
    throw error;
  }
  const hidden = { token, lang: localeSegment(locale) };
  const open = OPEN.has(ride.status);

  return (
    <>
      {open ? <AutoRefresh seconds={15} /> : null}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{shared.transportMode[ride.mode]}</h1>
        <div>
          <Badge
            variant={
              ride.status === 'cancelled' || ride.status === 'expired'
                ? 'destructive'
                : ride.status === 'completed'
                  ? 'secondary'
                  : 'success'
            }
          >
            {shared.taxiRideStatus[ride.status]}
          </Badge>
        </div>
        <p className="text-lg">{t.track[ride.status]}</p>
        {open ? <p className="text-sm text-muted-foreground">{t.track.intro}</p> : null}
      </div>

      {ride.vehicle ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <dl className="grid gap-3 text-base sm:grid-cols-2">
              <Item label={t.track.plate}>
                <span className="text-2xl font-semibold tracking-wider">{ride.vehicle.plate}</span>
                {ride.vehicle.label ? ` · ${ride.vehicle.label}` : ''}
              </Item>
              {ride.vehicleAmenities.length ? (
                <Item label={t.track.amenities}>
                  {ride.vehicleAmenities.map((a) => shared.vehicleAmenity[a]).join(' · ')}
                </Item>
              ) : null}
              {ride.driverFirstName ? (
                <Item label={t.track.driver}>{ride.driverFirstName}</Item>
              ) : null}
              {ride.line ? <Item label={t.track.line}>{ride.line}</Item> : null}
              {ride.etaMinutes !== null ? (
                <Item label={t.track.eta}>{t.track.minutes(ride.etaMinutes)}</Item>
              ) : null}
              {ride.fare ? (
                <Item label={t.track.fare}>
                  {formatMoney(ride.fare.amount, ride.fare.currency, locale)}
                </Item>
              ) : null}
            </dl>
            <DriverMap ride={ride} label={t.track.driverMap} />
          </CardContent>
        </Card>
      ) : null}
      {open ? (
        <p className="text-sm text-muted-foreground">{t.track.emergency(EMERGENCY_PHONE)}</p>
      ) : null}

      {ride.alternatives && (ride.status === 'expired' || ride.status === 'requested') ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>{t.track.altTitle}</CardTitle>
            <p className="text-sm text-muted-foreground">{t.track.altIntro}</p>
            <ul className="flex flex-col gap-3">
              {ride.alternatives.departures.map((d) => {
                const a = ride.alternatives!;
                const query = new URLSearchParams({
                  scheduleId: d.scheduleId,
                  date: d.serviceDate,
                  from: a.fromStopId,
                  to: a.toStopId,
                });
                return (
                  <li
                    key={`${d.scheduleId}-${d.departsAt}`}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-base">
                      {a.date === todayInVenezuela() ? t.track.altToday : t.track.altTomorrow}{' '}
                      {networkClock(d.departsAt)} · {d.operatorName}
                      {d.fare ? ` · ${formatMoney(d.fare.amount, d.fare.currency, locale)}` : ''}
                      {` · ${t.track.altSeats(d.seatsAvailable)}`}
                    </span>
                    <Link
                      href={`/${hidden.lang}/reservar?${query.toString()}`}
                      className="text-sm font-medium underline"
                    >
                      {t.track.altBook}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <dl className="grid gap-3 text-base">
            <Item label={t.track.pickup}>
              {ride.kind === 'stretch'
                ? `${ride.address} (${ride.from})`
                : ride.direction === 'from_terminal'
                  ? ride.terminal
                  : ride.address}
            </Item>
            <Item label={t.track.destination}>
              {ride.kind === 'stretch'
                ? ride.to
                : ride.direction === 'from_terminal'
                  ? ride.address
                  : ride.terminal}
            </Item>
            {ride.scheduledFor ? (
              <Item label={t.track.at}>{networkClock(ride.scheduledFor)}</Item>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {t.track.passengers(ride.passengers)} · {networkClock(ride.requestedAt)}
            </p>
          </dl>
        </CardContent>
      </Card>

      {ride.canCancel ? (
        <ActionForm action={cancelTrackedRide} hidden={hidden}>
          <div>
            <SubmitButton
              variant="outline"
              size="lg"
              confirm={t.track.cancelAsk}
              confirmTitle={t.track.cancelAskTitle}
              confirmLabel={t.track.cancelAskYes}
            >
              {t.track.cancel}
            </SubmitButton>
          </div>
        </ActionForm>
      ) : null}

      {ride.rating ? <p className="text-lg">{t.track.rated(ride.rating)}</p> : null}
      {ride.canRate ? (
        <RateForm
          action={rateTrackedRide}
          title={t.track.rateTitle}
          send={t.track.send}
          t={t.track}
          hidden={hidden}
        />
      ) : null}
      {ride.lineReview.rating && ride.line ? (
        <p className="text-lg">{t.track.lineReviewed(ride.lineReview.rating)}</p>
      ) : null}
      {ride.lineReview.canReview && ride.line ? (
        <RateForm
          action={reviewTrackedLine}
          title={t.track.lineTitle(ride.line)}
          send={t.track.lineSend}
          t={t.track}
          hidden={hidden}
        />
      ) : null}
    </>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function RateForm({
  action,
  title,
  send,
  t,
  hidden,
}: {
  action: typeof rateTrackedRide;
  title: string;
  send: string;
  t: Messages['track'];
  hidden: Record<string, string>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <CardTitle>{title}</CardTitle>
        <ActionForm action={action} hidden={hidden}>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">{title}</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                className="flex cursor-pointer flex-col items-center rounded-md border px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/10"
              >
                <input
                  type="radio"
                  name="rating"
                  value={n}
                  defaultChecked={n === 5}
                  className="sr-only"
                />
                <span aria-hidden className="text-xl">
                  {'★'.repeat(n)}
                </span>
                <span className="text-xs text-muted-foreground">{t.star(n)}</span>
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">
            {t.comment}
            <textarea
              name="comment"
              maxLength={300}
              rows={3}
              className="rounded-md border bg-background px-3 py-2 text-base"
            />
          </label>
          <div>
            <SubmitButton size="lg">{send}</SubmitButton>
          </div>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
