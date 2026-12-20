import {
  formatMoney,
  localTime,
  longDate,
  type Booking,
  type UserProfile,
} from '@vtp/shared-types';
import { BusFront, CircleHelp, Search, Ticket, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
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
  const bookings = await apiRequest<Booking[]>('/me/bookings?limit=50');
  const now = currentTime();
  const upcoming = bookings
    .filter(
      (b) =>
        (b.status === 'confirmed' || b.status === 'held') && Date.parse(b.trip.departsAt) > now,
    )
    .sort((a, b) => Date.parse(a.trip.departsAt) - Date.parse(b.trip.departsAt));
  const toPay = upcoming.filter((b) => b.status === 'held');
  const next = upcoming.find((b) => b.status === 'confirmed') ?? null;
  return (
    <>
      <PageTitle>{user.firstName ? `Hola, ${user.firstName}` : 'Mi panel'}</PageTitle>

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
