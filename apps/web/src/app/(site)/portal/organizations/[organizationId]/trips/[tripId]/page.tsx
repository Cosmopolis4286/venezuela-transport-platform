import {
  BOOKING_STATUS_LABELS,
  SERVICE_CLASS_LABELS,
  longDate,
  networkClock,
  todayInVenezuela,
  type TripManifest,
  minorBoardingNotice,
} from '@vtp/shared-types';
import { Armchair, Clock, MapPin, Ticket, TriangleAlert, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { PrintButton } from '@/components/portal/print-button';
import { AssignmentLine, TripStateBadge } from '@/components/portal/trip-bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  BOARDING_FILTERS,
  BOARDING_FILTER_LABELS,
  filterPassengers,
  isFull,
  seatsFree,
  tripState,
  type BoardingFilter,
} from '@/lib/trips';
import { recordWalkIn, voidWalkIn } from './actions';

export default function ManifestPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/trips/[tripId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Manifest params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Manifest({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string; tripId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId, tripId } = await params;
  const { organization, permissions } = await requireOrganizationPermission(
    organizationId,
    'bookings.view',
  );
  const { q: rawQuery, show: rawShow } = await searchParams;
  const q = typeof rawQuery === 'string' ? rawQuery.slice(0, 80) : '';
  const show: BoardingFilter | null = BOARDING_FILTERS.find((value) => value === rawShow) ?? null;
  const manifest = await apiFetch<TripManifest>(
    `/organizations/${encodeURIComponent(organizationId)}/trips/${encodeURIComponent(tripId)}/manifest`,
  );

  const state = tripState(manifest);
  const paid = manifest.passengers.filter((p) => p.bookingStatus === 'confirmed');
  const boarded = paid.filter((p) => p.boardedAt !== null).length;
  const minors = manifest.passengers.filter((p) => p.minor);
  const rows = filterPassengers(manifest.passengers, { q, show });
  const filtered = q.trim() !== '' || show !== null;
  const printedAt = networkClock(new Date());
  // While the departure is still to leave today, the boarding moves: keep the figures current.
  const live = state === 'upcoming' && manifest.serviceDate === todayInVenezuela();
  const base = `/portal/organizations/${organization.id}`;
  const showHref = (value: BoardingFilter | null) => {
    const query = new URLSearchParams();
    if (q.trim()) query.set('q', q);
    if (value) query.set('show', value);
    const text = query.toString();
    return text ? `?${text}` : '?';
  };

  return (
    <>
      {live ? <AutoRefresh seconds={30} /> : null}
      <div className="flex flex-col gap-3">
        <Link
          href={`${base}/trips?date=${manifest.serviceDate}`}
          className="text-sm text-muted-foreground hover:underline print:hidden"
        >
          ← Salidas del {longDate(manifest.serviceDate)}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-2xl font-semibold tabular-nums">
              {manifest.departureTime.slice(0, 5)} · {manifest.route.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <TripStateBadge trip={manifest} />
              <Badge variant="outline">{SERVICE_CLASS_LABELS[manifest.serviceClass]}</Badge>
              {manifest.delay && state === 'upcoming' ? (
                <Badge variant="warning">Retraso de {manifest.delay.minutes} min</Badge>
              ) : null}
              {isFull(manifest) && state === 'upcoming' ? (
                <Badge variant="success">Lleno</Badge>
              ) : null}
              <span className="text-sm text-muted-foreground first-letter:uppercase">
                {longDate(manifest.serviceDate)}
              </span>
            </div>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <AssignmentLine trip={manifest} />
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            {permissions.includes('operations.dispatch') ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`${base}/dispatch?date=${manifest.serviceDate}`}>Ver en Despacho</Link>
              </Button>
            ) : null}
            {permissions.includes('tickets.validate') ? (
              <Button asChild size="sm">
                <Link href={`${base}/validar?tripId=${tripId}`}>Validar boletos</Link>
              </Button>
            ) : null}
            <PrintButton label="Imprimir lista" />
          </div>
        </div>
        <p className="hidden text-xs text-muted-foreground print:block">
          {organization.tradeName ?? organization.legalName} · lista impresa a las {printedAt}
        </p>
      </div>

      {manifest.cancellation ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm"
        >
          <TriangleAlert aria-hidden className="h-4 w-4 shrink-0 text-destructive" />
          <span>
            <strong>La empresa canceló esta salida:</strong> {manifest.cancellation.reason}
          </span>
        </p>
      ) : null}
      {manifest.delay && state === 'upcoming' ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm"
        >
          <Clock aria-hidden className="h-4 w-4 shrink-0 text-warning" />
          <span>
            <strong>Sale con {manifest.delay.minutes} min de retraso</strong>
            {manifest.delay.reason ? `: ${manifest.delay.reason}` : ''}
          </span>
        </p>
      ) : null}
      {manifest.emptySeatsPaid > 0 ? (
        <p className="text-sm font-medium text-teal">
          Un pasajero pagó {manifest.emptySeatsPaid} puesto(s) vacío(s): el carro puede salir ya.
          Esos puestos no llevan boleto ni aparecen en la lista.
        </p>
      ) : null}

      <PortalStats>
        <PortalStat
          icon={Ticket}
          tint="green"
          label="Vendidos"
          value={manifest.soldSeats}
          note={`de ${manifest.capacity} puestos`}
        />
        <PortalStat
          icon={Clock}
          tint="amber"
          label="Apartados"
          value={manifest.heldSeats}
          note={manifest.heldSeats > 0 ? 'sin pagar todavía' : undefined}
        />
        <PortalStat
          icon={UserCheck}
          tint="blue"
          label="Abordaron"
          value={`${boarded} de ${paid.length}`}
          note={paid.length > 0 && boarded === paid.length ? 'Todos abordaron' : undefined}
        />
        <PortalStat icon={Armchair} tint="teal" label="Libres" value={seatsFree(manifest)} />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Lista de pasajeros ({manifest.passengers.length})</CardTitle>
            <CardDescription>
              Datos personales: úsalos solo para el abordaje. Las reservas apartadas aún no están
              pagadas; el abordaje se marca al escanear el boleto.
            </CardDescription>
          </div>
          {minors.length > 0 ? (
            <p className="rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm">
              <strong>
                {minors.length === 1 ? '1 menor de edad' : `${minors.length} menores de edad`}
              </strong>{' '}
              en esta salida: al abordar, pide la autorización de su representante. Quienes dicen
              tenerla ya están marcados.
            </p>
          ) : null}
          {manifest.passengers.length > 0 ? (
            <div className="flex flex-col gap-3 print:hidden">
              <form role="search" className="flex flex-wrap gap-2">
                <Input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Nombre, documento, código de reserva o puesto"
                  aria-label="Buscar pasajero"
                  className="w-full max-w-sm"
                  maxLength={80}
                />
                {show ? <input type="hidden" name="show" value={show} /> : null}
                <Button type="submit" variant="outline">
                  Buscar
                </Button>
                {filtered ? (
                  <Button asChild variant="ghost">
                    <Link href="?">Quitar filtros</Link>
                  </Button>
                ) : null}
              </form>
              <nav aria-label="Filtrar por abordaje" className="flex flex-wrap gap-2">
                {(
                  [
                    [null, BOARDING_FILTER_LABELS.all, manifest.passengers.length],
                    ['pending', BOARDING_FILTER_LABELS.pending, paid.length - boarded],
                    ['boarded', BOARDING_FILTER_LABELS.boarded, boarded],
                  ] as const
                ).map(([value, label, count]) => (
                  <Link
                    key={value ?? 'all'}
                    href={showHref(value)}
                    aria-current={show === value ? 'true' : undefined}
                    className={
                      'rounded-full border px-3 py-1 text-sm hover:bg-muted ' +
                      (show === value ? 'border-primary bg-primary/10 font-medium' : '')
                    }
                  >
                    {label} <span className="tabular-nums">({count})</span>
                  </Link>
                ))}
              </nav>
            </div>
          ) : null}
          {manifest.passengers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay pasajeros.</p>
          ) : (
            <DataTable
              caption="Pasajeros del viaje"
              rows={rows}
              rowKey={(p) => `${p.bookingCode}:${p.seatNumber}`}
              empty={
                <>
                  Ningún pasajero coincide.{' '}
                  <Link href="?" className="font-medium text-foreground underline">
                    Quitar filtros
                  </Link>
                </>
              }
              columns={[
                { key: 'seat', header: 'Puesto', primary: true, cell: (p) => p.seatNumber },
                {
                  key: 'name',
                  header: 'Pasajero',
                  cell: (p) => (
                    <>
                      {p.firstName} {p.lastName}
                      {p.minor ? (
                        <Badge
                          variant="warning"
                          className="ml-2"
                          title={minorBoardingNotice(p.minorAuthorized)}
                        >
                          Menor
                        </Badge>
                      ) : null}
                      {p.pickup ? (
                        <span className="mt-1 flex items-start gap-1 text-xs text-muted-foreground">
                          <MapPin aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                          <span>
                            Recogerlo en la puerta: {p.pickup.reference}
                            {p.pickup.latitude !== null && p.pickup.longitude !== null ? (
                              <>
                                {' · '}
                                <a
                                  href={`https://www.openstreetmap.org/?mlat=${p.pickup.latitude}&mlon=${p.pickup.longitude}#map=17/${p.pickup.latitude}/${p.pickup.longitude}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium underline print:hidden"
                                >
                                  Ver en el mapa
                                </a>
                              </>
                            ) : null}
                          </span>
                        </span>
                      ) : null}
                    </>
                  ),
                },
                {
                  key: 'doc',
                  header: 'Documento',
                  hideBelow: 'md',
                  cell: (p) => `${p.documentType}-${p.documentNumber}`,
                },
                {
                  key: 'leg',
                  header: 'Tramo',
                  hideBelow: 'sm',
                  cell: (p) => `${p.from.city} → ${p.to.city}`,
                },
                {
                  key: 'booking',
                  header: 'Reserva',
                  cell: (p) => (
                    <>
                      {p.bookingStatus === 'confirmed' ? (
                        <Link
                          href={`${base}/boletos/${encodeURIComponent(p.bookingCode)}`}
                          className="mr-2 font-mono text-xs underline"
                          title="Imprimir boletos en impresora térmica"
                        >
                          {p.bookingCode}
                        </Link>
                      ) : (
                        <span className="mr-2 font-mono text-xs">{p.bookingCode}</span>
                      )}
                      <Badge
                        variant={statusVariant(p.bookingStatus === 'held' ? 'pending' : 'active')}
                      >
                        {BOOKING_STATUS_LABELS[p.bookingStatus]}
                      </Badge>
                    </>
                  ),
                },
                {
                  key: 'boarded',
                  header: 'Abordaje',
                  cell: (p) =>
                    p.boardedAt ? (
                      <span className="font-medium text-success">
                        Abordó {networkClock(p.boardedAt)}
                      </span>
                    ) : (
                      '—'
                    ),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>
      <WalkIns
        manifest={manifest}
        organizationId={organizationId}
        tripId={tripId}
        canWrite={permissions.includes('operations.dispatch') && state === 'upcoming'}
      />
    </>
  );
}

/** «Sin reserva» (ADR-316): the paper listín for whoever boards without a booking. */
function WalkIns({
  manifest,
  organizationId,
  tripId,
  canWrite,
}: {
  manifest: TripManifest;
  organizationId: string;
  tripId: string;
  canWrite: boolean;
}) {
  const active = manifest.walkIns.filter((w) => !w.voidedAt);
  if (!canWrite && manifest.walkIns.length === 0) return null;
  const free = seatsFree(manifest) - active.length;
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Sin reserva ({active.length})</CardTitle>
          <CardDescription>
            Pasajeros que se anotan en el terminal sin haber reservado. Solo son parte de la lista:
            no ocupan puesto, no llevan boleto ni se cobran por la plataforma.
          </CardDescription>
        </div>
        {free < 0 ? (
          <p
            role="status"
            className="rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm"
          >
            <strong>Hay más gente anotada que puestos libres</strong> ({-free} de más).
          </p>
        ) : null}
        {manifest.walkIns.length > 0 ? (
          <ul className="flex flex-col divide-y rounded-lg border">
            {manifest.walkIns.map((w) => (
              <li
                key={w.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm"
              >
                <span className={w.voidedAt ? 'line-through text-muted-foreground' : 'font-medium'}>
                  {w.firstName} {w.lastName}
                </span>
                {w.documentType && w.documentNumber ? (
                  <span className="text-muted-foreground">
                    {w.documentType}-{w.documentNumber}
                  </span>
                ) : null}
                <span className="text-xs text-muted-foreground">
                  {networkClock(w.recordedAt)} · {w.recordedBy}
                </span>
                {w.voidedAt ? (
                  <Badge variant="outline">Anulada: {w.voidReason}</Badge>
                ) : canWrite ? (
                  <ActionForm
                    action={voidWalkIn}
                    hidden={{ organizationId, tripId, walkInId: w.id }}
                    className="ml-auto flex items-center gap-2 print:hidden"
                  >
                    <Input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={200}
                      placeholder="Motivo"
                      aria-label="Motivo"
                      className="h-8 w-40"
                    />
                    <SubmitButton
                      variant="outline"
                      size="sm"
                      confirm="Se anula esta anotación con el motivo que escribiste. Queda registrada y no se borra."
                    >
                      Anular
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {canWrite ? (
          <ActionForm
            action={recordWalkIn}
            hidden={{ organizationId, tripId }}
            resetOnSuccess
            className="print:hidden"
          >
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="flex flex-col gap-1 text-sm">
                Nombre
                <Input name="firstName" required maxLength={80} autoComplete="off" />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Apellido
                <Input name="lastName" required maxLength={80} autoComplete="off" />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Documento (opcional)
                <span className="flex gap-2">
                  <Select name="documentType" aria-label="Tipo de documento" className="w-20">
                    <option value="V">V</option>
                    <option value="E">E</option>
                    <option value="P">P</option>
                  </Select>
                  <Input
                    name="documentNumber"
                    maxLength={20}
                    inputMode="numeric"
                    autoComplete="off"
                  />
                </span>
              </label>
            </div>
            <SubmitButton>Anotar pasajero</SubmitButton>
          </ActionForm>
        ) : null}
      </CardContent>
    </Card>
  );
}
