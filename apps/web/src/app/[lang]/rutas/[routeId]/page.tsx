import type { RouteDayStatus } from '@vtp/shared-types';
import { formatMoney, localTime, localeSegment, todayInVenezuela } from '@vtp/shared-types';
import { ArrowRight, Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ReliabilityBadge } from '@/components/site/reliability-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import type { Messages } from '@/i18n/messages';
import { getRouteDetail, getRouteStatus } from '@/lib/server/site';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/rutas/[routeId]'>): Promise<Metadata> {
  const { routeId } = await params;
  const route = await getRouteDetail(routeId);
  return { title: route.name };
}

/** `/es/rutas/<id>`: stops in order, weekly times and the fare of one active route. */
export default function RoutePage({ params }: PageProps<'/[lang]/rutas/[routeId]'>) {
  return (
    <Suspense fallback={<div className="min-h-96" />}>
      <Route params={params} />
    </Suspense>
  );
}

async function Route({ params }: { params: Promise<{ routeId: string }> }) {
  const { routeId } = await params;
  const { t, locale } = await getMessages();
  const d = t.catalog.detail;
  const [route, status] = await Promise.all([getRouteDetail(routeId), getRouteStatus(routeId)]);
  const segment = localeSegment(locale);
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const dayName = (n: number) => day.format(new Date(Date.UTC(2024, 0, 7 + n)));
  return (
    <div className="container flex max-w-3xl flex-col gap-6 py-10">
      <Link href={`/${segment}/rutas`} className="text-sm text-muted-foreground hover:underline">
        ← {t.catalog.routes.title}
      </Link>
      <header className="flex flex-col gap-2">
        <h1 className="flex flex-wrap items-center gap-2 text-3xl font-bold tracking-tight">
          {route.originCity} <ArrowRight className="h-6 w-6 text-muted-foreground" />{' '}
          {route.destinationCity}
        </h1>
        <p className="text-muted-foreground">
          {d.company}:{' '}
          <Link
            href={`/${segment}/empresas/${route.organizationId}`}
            className="font-medium underline-offset-4 hover:underline"
          >
            {route.organizationName}
          </Link>
          {route.fare ? (
            <>
              {' '}
              · {d.fare}:{' '}
              {formatMoney(route.fare.amount, route.fare.currency as 'USD' | 'VES', locale)}
            </>
          ) : null}
        </p>
        <ReliabilityBadge reliability={route.reliability} t={t.catalog.reliability} detailed />
      </header>
      {status && !status.notice ? <Today status={status} t={d.today} /> : null}
      {route.serviceNotice ? (
        <Card className="border-warning">
          <CardContent className="flex flex-col gap-2 p-5">
            <h2 className="font-semibold">{t.catalog.serviceNotice.title}</h2>
            <p className="text-sm">{route.serviceNotice.reason}</p>
            <Button variant="outline" asChild className="w-fit">
              <Link href={`/portal/waitlist?route=${route.id}`}>
                {t.catalog.serviceNotice.notify}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-3 p-5">
          <h2 className="font-semibold">{d.stops}</h2>
          <ol className="flex flex-col gap-2">
            {route.stopList.map((stop, i) => (
              <li key={stop.id} className="flex items-baseline justify-between gap-3 text-sm">
                <span>
                  {i + 1}. {stop.name} <span className="text-muted-foreground">· {stop.city}</span>
                </span>
                <span className="text-muted-foreground">
                  {stop.minutesFromOrigin === 0
                    ? '—'
                    : `${Math.floor(stop.minutesFromOrigin / 60)} h ${stop.minutesFromOrigin % 60} ${d.minutes}`}
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      {route.schedules.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5">
            <h2 className="font-semibold">{d.schedules}</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {route.schedules.map((schedule, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" />
                  <span className="font-medium">{schedule.time.slice(0, 5)}</span>
                  <span className="text-muted-foreground">
                    {schedule.days.length === 7
                      ? d.allDays
                      : schedule.days.map((n) => dayName(n)).join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <div>
        <Button asChild>
          <Link
            href={`/${segment}/buscar?${new URLSearchParams({
              from: route.originId,
              to: route.destinationId,
              date: todayInVenezuela(),
            })}`}
          >
            {t.catalog.seeTrips}
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** «Hoy»: is the route running? (ADR-312) The line's own «sin servicio» notice has its card below. */
function Today({
  status,
  t,
}: {
  status: RouteDayStatus;
  t: Messages['catalog']['detail']['today'];
}) {
  const lines: string[] = [];
  if (status.state === 'running') lines.push(t.running(status.carsOnTheWay));
  if (status.nextDepartureAt) {
    const time = localTime(status.nextDepartureAt);
    lines.push(
      status.delayMinutes > 0 ? t.upcomingLate(time, status.delayMinutes) : t.upcoming(time),
    );
  }
  if (status.state === 'finished') lines.push(t.finished);
  if (status.state === 'closed') lines.push(t.closed);
  if (status.state === 'not_today') lines.push(t.notToday);
  if (status.cancelledToday > 0) lines.push(t.cancelled(status.cancelledToday));
  if (lines.length === 0) return null;
  const warn = status.delayMinutes > 0 || status.cancelledToday > 0 || status.state === 'closed';
  return (
    <Card className={warn ? 'border-warning' : undefined}>
      <CardContent className="flex flex-col gap-1 p-5">
        <h2 className="font-semibold">{t.title}</h2>
        <p className="text-sm">{lines.join(' ')}</p>
      </CardContent>
    </Card>
  );
}
