import {
  formatMoney,
  localTime,
  longDate,
  vehicleName,
  type Booking,
  type UserProfile,
  type WaitlistEntry,
} from '@vtp/shared-types';
import {
  BusFront,
  CalendarPlus,
  CarTaxiFront,
  CircleHelp,
  Clock,
  MapPin,
  MessageCircle,
  Route,
  Search,
  Ticket,
  TriangleAlert,
  UserRound,
  Armchair,
  Hourglass,
  CircleCheck,
  CreditCard,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { TripCountdown } from '@/components/portal/trip-countdown';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/server/api';
import { shareText } from '@/lib/trip-share';

const currentTime = () => Date.now();

/**
 * The passenger's home on the web (`/portal` for anyone who is not an operator): the next trip
 * with what matters before leaving (when, where from, seats, who drives, delays), what waits for
 * a payment and the usual places. The app is optional: everything it does can be done here.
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
  const others = upcoming.filter((b) => b !== next).slice(0, 4);
  const done = bookings.filter((b) => b.status === 'confirmed' && !upcoming.includes(b));
  const recent = done.slice(0, 3);
  const delayed = upcoming.filter((b) => b.trip.delay && !b.trip.departedAt);
  return (
    <>
      <PageTitle>{user.firstName ? `Hola, ${user.firstName}` : 'Mi panel'}</PageTitle>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{summary(next, toPay.length, upcoming)}</p>
        <Button asChild>
          <Link href="/portal/search">
            <Search aria-hidden /> Buscar viajes
          </Link>
        </Button>
      </div>

      {toPay.length > 0 ? (
        <Alert tone="warning" icon={CreditCard}>
          <span className="flex-1">
            {toPay.length === 1
              ? 'Tienes una reserva esperando pago: si no pagas a tiempo, se libera.'
              : `Tienes ${toPay.length} reservas esperando pago: si no pagas a tiempo, se liberan.`}
          </span>
          <Button asChild size="sm">
            <Link href={`/portal/bookings/${toPay[0]!.id}`}>Pagar ahora</Link>
          </Button>
        </Alert>
      ) : null}
      {delayed.map((b) => (
        <Alert key={b.id} tone="warning" icon={Clock}>
          <span className="flex-1">
            <strong>
              {b.from.name} → {b.to.name}
            </strong>{' '}
            sale con {b.trip.delay!.minutes} min de retraso
            {b.trip.delay!.reason ? `: ${b.trip.delay!.reason}` : ''}.
          </span>
          <Button asChild size="sm" variant="outline">
            <Link href={`/portal/bookings/${b.id}`}>Ver el viaje</Link>
          </Button>
        </Alert>
      ))}

      <PortalStats>
        <PortalStat
          icon={Ticket}
          tint="blue"
          label="Viajes próximos"
          value={String(upcoming.length)}
          href="/portal/bookings"
        />
        <PortalStat
          icon={CreditCard}
          tint="amber"
          label="Por pagar"
          value={String(toPay.length)}
          tone={toPay.length ? 'warning' : 'default'}
          href={toPay.length ? `/portal/bookings/${toPay[0]!.id}` : undefined}
        />
        <PortalStat
          icon={CircleCheck}
          tint="green"
          label="Viajes hechos"
          value={String(done.length)}
          href="/portal/bookings"
        />
        <PortalStat
          icon={Hourglass}
          tint="teal"
          label="En lista de espera"
          value={String(waitlist.length)}
          href="/portal/waitlist"
        />
      </PortalStats>

      {next ? <NextTrip booking={next} /> : <EmptyTrip hasHistory={bookings.length > 0} />}

      {others.length > 0 ? <TripList title="Otras reservas próximas" bookings={others} /> : null}
      {recent.length > 0 ? <TripList title="Viajes recientes" bookings={recent} past /> : null}

      <section aria-label="Accesos" className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Accesos</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Shortcut
            href="/portal/taxi"
            icon={CarTaxiFront}
            label="Pedir taxi o moto"
            hint="Al terminal o desde él"
          />
          <Shortcut
            href="/portal/road-reports"
            icon={TriangleAlert}
            label="Estado de las vías"
            hint="Antes de salir"
          />
          <Shortcut
            href="/portal/waitlist"
            icon={BusFront}
            label="Mi lista de espera"
            hint={waitlist.length ? `${waitlist.length} activa(s)` : 'Te avisamos si hay cupo'}
          />
          <Shortcut
            href="/portal/bookings"
            icon={Ticket}
            label="Mis viajes"
            hint={`${bookings.length} en total`}
          />
          <Shortcut
            href="/portal/account"
            icon={UserRound}
            label="Mi cuenta"
            hint="Datos, avisos y seguridad"
          />
          <Shortcut
            href="/portal/help"
            icon={CircleHelp}
            label="Ayuda y soporte"
            hint="Escríbenos por WhatsApp"
          />
        </div>
      </section>
    </>
  );
}

/** One line under the greeting: what is next. */
function summary(next: Booking | null, toPay: number, upcoming: Booking[]): string {
  if (next) {
    const where = `${longDate(next.trip.departsAt, 'es')}, ${localTime(next.trip.departsAt)}`;
    return `Tu próximo viaje sale el ${where}${upcoming.length > 1 ? ` · ${upcoming.length} próximos en total` : ''}.`;
  }
  if (toPay > 0) return 'Termina de pagar para confirmar tu viaje.';
  return 'Aún no tienes viajes próximos.';
}

function Alert({
  tone,
  icon: Icon,
  children,
}: {
  tone: 'warning';
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <Card className={tone === 'warning' ? 'border-warning' : undefined}>
      <CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
        <Icon className="h-5 w-5 shrink-0 text-warning" aria-hidden />
        {children}
      </CardContent>
    </Card>
  );
}

/** A day block: «24 / dic». */
function DayBlock({ iso }: { iso: string }) {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const day = new Intl.DateTimeFormat('es-VE', { day: 'numeric', timeZone: 'UTC' }).format(date);
  const month = new Intl.DateTimeFormat('es-VE', { month: 'short', timeZone: 'UTC' }).format(date);
  return (
    <span
      aria-hidden
      className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-navy text-white"
    >
      <span className="text-lg leading-none font-semibold">{day}</span>
      <span className="text-xs uppercase">{month.replace('.', '')}</span>
    </span>
  );
}

function NextTrip({ booking }: { booking: Booking }) {
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const seats = booking.passengers.map((p) => p.seatNumber);
  const { trip } = booking;
  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-navy via-navy to-teal px-6 py-3 text-white">
        <CardTitle className="text-base text-white">Tu próximo viaje</CardTitle>
        <div className="flex items-center gap-2">
          <TripCountdown departsAt={trip.departsAt} />
          <Badge variant="success">Confirmado</Badge>
        </div>
      </div>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex gap-4">
          <DayBlock iso={trip.departsAt} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="text-lg font-semibold">
              {booking.from.name} → {booking.to.name}
            </p>
            <p className="text-sm text-muted-foreground first-letter:uppercase">
              {longDate(trip.departsAt, 'es')} · sale a las {localTime(trip.departsAt)}
              {trip.delay ? ` (+${trip.delay.minutes} min)` : ''} · llega{' '}
              {localTime(trip.arrivesAt)}
            </p>
          </div>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Fact icon={MapPin} label="Sales desde">
            {booking.from.name}, {booking.from.city}
          </Fact>
          <Fact icon={Route} label="Empresa">
            {operator}
          </Fact>
          <Fact icon={Armchair} label={seats.length === 1 ? 'Puesto' : 'Puestos'}>
            {seats.join(', ')} ·{' '}
            {booking.passengers.length === 1
              ? '1 pasajero'
              : `${booking.passengers.length} pasajeros`}
          </Fact>
          <Fact icon={UserRound} label="Conductor y unidad">
            {trip.driver || trip.vehicle
              ? [trip.driver?.name, trip.vehicle ? vehicleName(trip.vehicle) : null]
                  .filter(Boolean)
                  .join(' · ')
              : 'Se asigna antes de salir'}
          </Fact>
        </dl>
        <p className="text-sm text-muted-foreground">
          Total pagado: {formatMoney(booking.total.amount, booking.total.currency, 'es')} · reserva{' '}
          <span className="font-mono">{booking.code}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`/portal/bookings/${booking.id}`}>
              <Ticket aria-hidden /> Ver mis boletos
            </Link>
          </Button>
          <Button asChild variant="outline">
            <a href={`/portal/bookings/${booking.id}/calendar`}>
              <CalendarPlus aria-hidden /> Agregar al calendario
            </a>
          </Button>
          <Button asChild variant="outline">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText(booking))}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle aria-hidden /> Avisar a alguien
            </a>
          </Button>
          <Button asChild variant="outline">
            <Link href="/portal/taxi">
              <CarTaxiFront aria-hidden /> Taxi al terminal
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium break-words">{children}</dd>
      </div>
    </div>
  );
}

/** No confirmed trip: what to do next, in three steps. */
function EmptyTrip({ hasHistory }: { hasHistory: boolean }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Tu próximo viaje</CardTitle>
          <CardDescription>
            {hasHistory
              ? 'No tienes un viaje confirmado. ¿Para cuándo es el próximo?'
              : 'Aún no tienes un viaje confirmado. Así de fácil:'}
          </CardDescription>
        </div>
        <ol className="grid gap-3 sm:grid-cols-3">
          {[
            ['1', 'Busca', 'Origen, destino y fecha.'],
            ['2', 'Aparta tus puestos', 'Elige el asiento en el mapa.'],
            ['3', 'Paga y viaja', 'Recibes el boleto con QR aquí mismo.'],
          ].map(([n, title, text]) => (
            <li key={n} className="flex gap-3">
              <span
                aria-hidden
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
              >
                {n}
              </span>
              <span className="flex flex-col text-sm">
                <span className="font-medium">{title}</span>
                <span className="text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ol>
        <div>
          <Button asChild>
            <Link href="/portal/search">
              <Search aria-hidden /> Buscar viajes
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Shortcut({
  href,
  icon: Icon,
  label,
  hint,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  hint?: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Card className="h-full transition-colors hover:bg-accent">
        <CardContent className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-5 w-5" aria-hidden />
          </span>
          <span className="flex flex-col">
            <span className="text-sm font-medium">{label}</span>
            {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}

function TripList({
  title,
  bookings,
  past = false,
}: {
  title: string;
  bookings: Booking[];
  past?: boolean;
}) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {bookings.map((b) => (
        <Link
          key={b.id}
          href={`/portal/bookings/${b.id}`}
          className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Card className="transition-colors hover:bg-accent">
            <CardContent className="flex items-center gap-4 p-4 text-sm">
              <DayBlock iso={b.trip.departsAt} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">
                  {b.from.name} → {b.to.name}
                </span>
                <span className="text-muted-foreground first-letter:uppercase">
                  {longDate(b.trip.departsAt, 'es')}, {localTime(b.trip.departsAt)} ·{' '}
                  {b.operator.tradeName ?? b.operator.legalName}
                </span>
              </span>
              {past ? null : b.status === 'held' ? (
                <Badge variant="warning">Por pagar</Badge>
              ) : b.trip.delay ? (
                <Badge variant="warning">Retraso {b.trip.delay.minutes} min</Badge>
              ) : (
                <Badge variant="success">Confirmado</Badge>
              )}
            </CardContent>
          </Card>
        </Link>
      ))}
    </section>
  );
}
