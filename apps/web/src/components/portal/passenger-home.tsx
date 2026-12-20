import {
  formatMoney,
  localTime,
  longDate,
  type Booking,
  type UserProfile,
  type WaitlistEntry,
} from '@vtp/shared-types';
import { BusFront, CircleHelp, Search, Ticket, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/server/api';

const currentTime = () => Date.now();

/**
 * The passenger's home on the web (`/portal` for anyone who is not an operator): the next trip,
 * what is waiting for a payment and the usual places. The app is optional: everything a passenger
 * does in it can be done here.
 */
export async function PassengerHome({ user }: { user: UserProfile }) {
  const [bookings, waitlist] = await Promise.all([
    apiRequest<Booking[]>('/me/bookings?limit=50'),
    apiRequest<WaitlistEntry[]>('/me/waitlist').catch(() => [] as WaitlistEntry[]),
  ]);
  const now = currentTime();
  const upcoming = bookings
    .filter(
      (b) =>
        (b.status === 'confirmed' || b.status === 'held') && Date.parse(b.trip.departsAt) > now,
    )
    .sort((a, b) => Date.parse(a.trip.departsAt) - Date.parse(b.trip.departsAt));
  const toPay = upcoming.filter((b) => b.status === 'held');
  const next = upcoming.find((b) => b.status === 'confirmed') ?? null;
  const others = upcoming.filter((b) => b !== next).slice(0, 3);
  const done = bookings.filter((b) => b.status === 'confirmed' && !upcoming.includes(b));
  const recent = done.slice(0, 3);
  return (
    <>
      <PageTitle>{user.firstName ? `Hola, ${user.firstName}` : 'Mi panel'}</PageTitle>

      <PortalStats>
        <PortalStat label="Viajes próximos" value={String(upcoming.length)} />
        <PortalStat label="Por pagar" value={String(toPay.length)} />
        <PortalStat label="Viajes hechos" value={String(done.length)} />
        <PortalStat label="En lista de espera" value={String(waitlist.length)} />
      </PortalStats>

      {toPay.length > 0 ? (
        <Card className="border-warning">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
              {toPay.length === 1
                ? 'Tienes una reserva esperando pago.'
                : `Tienes ${toPay.length} reservas esperando pago.`}
            </p>
            <Button asChild size="sm">
              <Link href={`/portal/bookings/${toPay[0]!.id}`}>Pagar ahora</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Tu próximo viaje</CardTitle>
            {next ? <Badge variant="success">Confirmado</Badge> : null}
          </div>
          {next ? (
            <>
              <p className="text-lg font-semibold">
                {next.from.name} → {next.to.name}
              </p>
              <p className="text-sm text-muted-foreground">
                {longDate(next.trip.departsAt, 'es')}, {localTime(next.trip.departsAt)} ·{' '}
                {next.operator.tradeName ?? next.operator.legalName} ·{' '}
                {next.passengers.length === 1
                  ? '1 pasajero'
                  : `${next.passengers.length} pasajeros`}{' '}
                · {formatMoney(next.total.amount, next.total.currency, 'es')}
              </p>
              <div>
                <Button asChild>
                  <Link href={`/portal/bookings/${next.id}`}>Ver mis boletos</Link>
                </Button>
              </div>
            </>
          ) : (
            <>
              <CardDescription>Aún no tienes un viaje confirmado.</CardDescription>
              <div>
                <Button asChild>
                  <Link href="/es/buscar">Buscar viajes</Link>
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {others.length > 0 ? <TripList title="Otras reservas próximas" bookings={others} /> : null}
      {recent.length > 0 ? <TripList title="Viajes recientes" bookings={recent} /> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Shortcut href="/es/buscar" icon={<Search className="h-5 w-5" />} label="Buscar viajes" />
        <Shortcut
          href="/portal/bookings"
          icon={<Ticket className="h-5 w-5" />}
          label="Mis viajes"
          hint={`${upcoming.length} próximos`}
        />
        <Shortcut
          href="/portal/waitlist"
          icon={<BusFront className="h-5 w-5" />}
          label="Mi lista de espera"
        />
        <Shortcut
          href="/portal/help"
          icon={<CircleHelp className="h-5 w-5" />}
          label="Ayuda y soporte"
        />
      </div>
    </>
  );
}

function Shortcut({
  href,
  icon,
  label,
  hint,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  hint?: string;
}) {
  return (
    <Link href={href}>
      <Card className="h-full transition-colors hover:bg-accent">
        <CardContent className="flex items-center gap-3 p-4">
          <span className="text-primary">{icon}</span>
          <span className="flex flex-col">
            <span className="text-sm font-medium">{label}</span>
            {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}

function TripList({ title, bookings }: { title: string; bookings: Booking[] }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {bookings.map((b) => (
        <Link key={b.id} href={`/portal/bookings/${b.id}`}>
          <Card className="transition-colors hover:bg-accent">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <span className="font-medium">
                {b.from.name} → {b.to.name}
              </span>
              <span className="text-muted-foreground">
                {longDate(b.trip.departsAt, 'es')}, {localTime(b.trip.departsAt)}
              </span>
            </CardContent>
          </Card>
        </Link>
      ))}
    </section>
  );
}
