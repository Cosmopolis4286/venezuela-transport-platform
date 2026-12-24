import {
  SHARED_MESSAGES,
  formatMoney,
  localTime,
  longDate,
  todayInVenezuela,
  type Booking,
} from '@vtp/shared-types';
import { ArrowRight, Bus, Clock, RotateCcw, Search, Ticket, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { departsIn } from '@/lib/relative-time';
import { apiRequest } from '@/lib/server/api';
import { cn } from '@/lib/utils';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata = { title: 'Mis viajes' };

const STATUS = SHARED_MESSAGES.es.bookingStatus;
const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

const TABS = [
  { id: 'proximos', label: 'Próximos' },
  { id: 'pasados', label: 'Pasados' },
  { id: 'cancelados', label: 'Cancelados y vencidos' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/**
 * `/portal/bookings`: the passenger's own trips on the web, no mobile app needed. Each one opens
 * the booking page (`/portal/bookings/<id>`) to pay, show the tickets, share them or cancel.
 * The API only ever returns the caller's own bookings (`GET /me/bookings`).
 */
export default function MyBookingsPage({ searchParams }: PageProps<'/portal/bookings'>) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>Mis viajes</PageTitle>
        <Button asChild>
          <Link href="/portal/search">
            <Search className="h-4 w-4" aria-hidden />
            Buscar viajes
          </Link>
        </Button>
      </div>
      <Suspense fallback={<LoadingBlock />}>
        <Bookings searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const currentTime = () => Date.now();

const isUpcoming = (b: Booking, now: number) =>
  (b.status === 'confirmed' || b.status === 'held') && Date.parse(b.trip.departsAt) > now;

async function Bookings({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const q = (typeof params.q === 'string' ? params.q : '').trim().toLowerCase();
  const tab: TabId = TABS.find((t) => t.id === params.tab)?.id ?? 'proximos';
  const pageSize = 50;
  const before =
    typeof params.before === 'string' && !Number.isNaN(Date.parse(params.before))
      ? params.before
      : undefined;
  // Fetch one extra row so the "older trips" link is shown only when another page exists.
  const pageQuery = new URLSearchParams({ limit: String(pageSize + 1) });
  if (before) pageQuery.set('before', before);
  const fetched = await apiRequest<Booking[]>(`/me/bookings?${pageQuery.toString()}`);
  const hasMore = fetched.length > pageSize;
  const bookings = fetched.slice(0, pageSize);
  const now = currentTime();

  if (bookings.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
            <Ticket className="h-7 w-7" aria-hidden />
          </span>
          <p className="text-lg font-semibold">Todavía no tienes viajes</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Busca una salida, elige tus asientos y paga: tu boleto aparece aquí.
          </p>
          <Button asChild>
            <Link href="/portal/search">Buscar viajes</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const upcoming = bookings
    .filter((b) => isUpcoming(b, now))
    .sort((a, b) => Date.parse(a.trip.departsAt) - Date.parse(b.trip.departsAt));
  const lost = bookings.filter((b) => b.status === 'cancelled' || b.status === 'expired');
  const past = bookings.filter((b) => !isUpcoming(b, now) && !lost.includes(b));
  const toPay = upcoming.filter((b) => b.status === 'held');
  const next = upcoming.find((b) => b.status === 'confirmed') ?? null;
  const groups: Record<TabId, Booking[]> = { proximos: upcoming, pasados: past, cancelados: lost };
  const shown = groups[tab].filter(
    (b) =>
      !q ||
      [b.code, b.from.name, b.to.name, b.operator.tradeName ?? '', b.operator.legalName]
        .join(' ')
        .toLowerCase()
        .includes(q),
  );
  const soonest = toPay
    .map((b) => (b.expiresAt ? Date.parse(b.expiresAt) : Infinity))
    .reduce((a, b) => Math.min(a, b), Infinity);
  const minutesLeft = Number.isFinite(soonest)
    ? Math.max(1, Math.ceil((soonest - now) / 60_000))
    : 0;
  const href = (next: Partial<{ tab: TabId; q: string; before: string }>) => {
    const query = new URLSearchParams();
    const nextTab = next.tab ?? tab;
    if (nextTab !== 'proximos') query.set('tab', nextTab);
    const nextQ = next.q ?? q;
    if (nextQ) query.set('q', nextQ);
    const nextBefore = next.before ?? (next.tab || next.q !== undefined ? '' : (before ?? ''));
    if (nextBefore) query.set('before', nextBefore);
    const text = query.toString();
    return `/portal/bookings${text ? `?${text}` : ''}`;
  };

  return (
    <>
      <PortalStats>
        <PortalStat label="Próximos" value={String(upcoming.length)} icon={Bus} tint="blue" />
        <PortalStat label="Por pagar" value={String(toPay.length)} icon={Clock} tint="amber" />
        <PortalStat
          label="Viajes hechos"
          value={String(past.filter((b) => b.status === 'confirmed').length)}
          icon={Ticket}
          tint="green"
        />
        <PortalStat label="Cancelados" value={String(lost.length)} icon={RotateCcw} tint="teal" />
      </PortalStats>

      {toPay.length > 0 ? (
        <Card className="border-warning">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
              {toPay.length === 1
                ? 'Tienes una reserva esperando pago'
                : `Tienes ${toPay.length} reservas esperando pago`}
              {minutesLeft > 0 ? ` · la primera vence en ${minutesLeft} min` : ''}
            </p>
            <Button asChild size="sm">
              <Link href={`/portal/bookings/${toPay[0]!.id}`}>Pagar ahora</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {next ? (
        <Link
          href={`/portal/bookings/${next.id}`}
          className="group overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-navy to-teal p-5 text-white shadow-lg transition-shadow hover:shadow-xl sm:p-6"
        >
          <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="rounded-full bg-white/15 px-3 py-1">Tu próximo viaje</span>
            <span className="rounded-full bg-amber-300 px-3 py-1 text-amber-950">
              Sale {departsIn(next.trip.departsAt, now)}
            </span>
            {next.trip.delay ? (
              <span className="rounded-full bg-red-500 px-3 py-1">Con retraso</span>
            ) : null}
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 text-2xl font-semibold">
            {next.from.name}
            <ArrowRight className="h-5 w-5 text-white/70" aria-hidden />
            {next.to.name}
          </p>
          <p className="mt-1 text-sm text-white/80">
            {longDate(next.trip.departsAt, 'es')}, {localTime(next.trip.departsAt)} ·{' '}
            {next.operator.tradeName ?? next.operator.legalName} ·{' '}
            <span className="font-mono">{next.code}</span>
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium">
            Ver mi boleto
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </p>
        </Link>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filtrar viajes" className="-mx-1 overflow-x-auto px-1">
          <ul className="flex w-max gap-1 rounded-xl bg-muted p-1">
            {TABS.map((item) => (
              <li key={item.id}>
                <Link
                  href={href({ tab: item.id })}
                  aria-current={item.id === tab ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                    item.id === tab
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                  <span className="rounded-full bg-muted px-1.5 text-xs">
                    {groups[item.id].length}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <form action="/portal/bookings" className="flex items-center gap-2">
          {tab !== 'proximos' ? <input type="hidden" name="tab" value={tab} /> : null}
          <Input
            name="q"
            defaultValue={q}
            placeholder="Código, ciudad o empresa"
            aria-label="Buscar en mis viajes"
            className="w-56"
          />
          <Button type="submit" variant="outline" size="icon" aria-label="Buscar">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {shown.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {q
              ? 'Ningún viaje coincide con tu búsqueda.'
              : tab === 'proximos'
                ? 'No tienes viajes próximos.'
                : 'No hay viajes en esta lista.'}
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((booking) => (
            <li key={booking.id}>
              <TripCard booking={booking} now={now} upcoming={isUpcoming(booking, now)} />
            </li>
          ))}
        </ul>
      )}
      {hasMore && bookings.length > 0 ? (
        <div className="flex justify-center">
          <Button asChild variant="outline">
            <Link href={href({ before: bookings[bookings.length - 1]!.createdAt })}>
              Ver viajes anteriores
            </Link>
          </Button>
        </div>
      ) : null}
    </>
  );
}

function TripCard({
  booking,
  now,
  upcoming,
}: {
  booking: Booking;
  now: number;
  upcoming: boolean;
}) {
  const date = booking.trip.departsAt;
  const left =
    booking.status === 'held' && booking.expiresAt
      ? Math.max(1, Math.ceil((Date.parse(booking.expiresAt) - now) / 60_000))
      : 0;
  const status = booking.trip.cancellation
    ? { text: 'Salida cancelada', variant: 'destructive' as const }
    : booking.trip.destinationArrivedAt
      ? { text: 'Viaje finalizado', variant: 'secondary' as const }
      : booking.trip.departedAt
        ? { text: 'Viaje en curso', variant: 'success' as const }
        : booking.status === 'confirmed' && !upcoming
          ? { text: 'Salida sin confirmar', variant: 'warning' as const }
          : {
              text: STATUS[booking.status],
              variant: (
                {
                  confirmed: 'success',
                  held: 'warning',
                  cancelled: 'secondary',
                  expired: 'destructive',
                } as const
              )[booking.status],
            };
  return (
    <Card className="overflow-hidden transition-shadow hover:shadow-md">
      <CardContent className="flex flex-wrap items-stretch gap-4 p-0">
        <div
          className={cn(
            'flex w-20 shrink-0 flex-col items-center justify-center gap-0.5 py-4',
            upcoming ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
          )}
          aria-hidden
        >
          <span className="text-xs font-semibold">{MONTHS[Number(date.slice(5, 7)) - 1]}</span>
          <span className="text-3xl leading-none font-bold">{date.slice(8, 10)}</span>
          <span className="text-xs">{localTime(date)}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-3">
          <p className="flex flex-wrap items-center gap-x-2 font-semibold">
            {booking.from.name}
            <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
            {booking.to.name}
          </p>
          <p className="text-sm text-muted-foreground">
            {longDate(date, 'es')}, {localTime(date)} ·{' '}
            {booking.operator.tradeName ?? booking.operator.legalName}
            {upcoming ? ` · sale ${departsIn(date, now)}` : ''}
          </p>
          <p className="text-sm">
            <span className="font-mono font-semibold">{booking.code}</span> ·{' '}
            {booking.passengers.length === 1
              ? '1 pasajero'
              : `${booking.passengers.length} pasajeros`}{' '}
            · {formatMoney(booking.total.amount, booking.total.currency, 'es')}
          </p>
          {left > 0 ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
              <Clock className="h-3.5 w-3.5" aria-hidden />
              Tienes {left} min para pagar
            </p>
          ) : null}
          {booking.trip.delay && upcoming ? (
            <p className="text-xs font-medium text-destructive">El viaje sale con retraso.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 pb-4 sm:pb-0">
          <Badge variant={status.variant}>{status.text}</Badge>
          <Button asChild size="sm" variant={booking.status === 'held' ? 'default' : 'outline'}>
            <Link href={`/portal/bookings/${booking.id}`}>
              {booking.status === 'held'
                ? 'Pagar'
                : booking.status === 'confirmed'
                  ? 'Ver boletos'
                  : 'Ver'}
            </Link>
          </Button>
          {upcoming && !booking.trip.cancellation ? (
            <Button asChild size="sm" variant="ghost">
              <Link href={`/portal/bookings/${booking.id}?cancelar=1`}>Cancelar</Link>
            </Button>
          ) : null}
          {!upcoming ? (
            <Button asChild size="sm" variant="ghost">
              <Link
                href={`/portal/search?from=${booking.from.id}&to=${booking.to.id}&date=${todayInVenezuela()}`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Volver a reservar
              </Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
