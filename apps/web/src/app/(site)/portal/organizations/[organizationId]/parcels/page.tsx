import {
  CURRENCIES,
  PARCEL_SIZE_LABELS,
  PARCEL_SIZES,
  PARCEL_STATUS_LABELS,
  PARCEL_STATUSES,
  type OrganizationMembershipSummary,
  type Parcel,
  type ParcelStatus,
  type Route,
  type RouteSummary,
  todayInVenezuela,
} from '@vtp/shared-types';
import { Package, PackageCheck, Truck } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { collectParcel, createParcel, deliverParcel, moveParcel } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function ParcelsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/parcels'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Parcels params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const VARIANT: Record<
  ParcelStatus,
  'warning' | 'default' | 'success' | 'secondary' | 'destructive'
> = {
  registered: 'warning',
  in_transit: 'default',
  arrived: 'default',
  delivered: 'success',
  cancelled: 'destructive',
};

async function Parcels({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'parcels.handle');
  const raw = (await searchParams).status;
  const status = PARCEL_STATUSES.find((value) => value === raw);
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, parcels, routeList] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<Parcel[]>(`${base}/parcels${status ? `?status=${status}` : ''}`),
    apiFetch<RouteSummary[]>(`${base}/routes`),
  ]);
  const active = routeList.filter((route) => route.status === 'active');
  const routes = await Promise.all(
    active.map((route) => apiFetch<Route>(`${base}/routes/${route.id}`)),
  );
  const today = todayInVenezuela();
  const tomorrow = new Date(`${today}T12:00:00-04:00`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const defaultServiceDate = tomorrow.toISOString().slice(0, 10);
  // Only fixed departures can be assigned to one vehicle manifest.
  const departures = routes.flatMap((route) => {
    const stops = [...route.stops].sort((a, b) => a.sequence - b.sequence);
    const schedules = route.serviceNotice
      ? []
      : route.schedules.filter(
          (schedule) =>
            schedule.active &&
            !schedule.headwayMinutes &&
            !schedule.lastDepartureTime &&
            !schedule.minPassengers,
        );
    return stops.flatMap((from, i) =>
      stops.slice(i + 1).flatMap((to) =>
        schedules.map((schedule) => ({
          value: `${route.id}|${schedule.id}|${from.stop.id}|${to.stop.id}`,
          label: `${route.name} · ${schedule.departureTime} · ${from.stop.name} → ${to.stop.name}`,
        })),
      ),
    );
  });
  const count = (value: ParcelStatus) => parcels.filter((p) => p.status === value).length;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Encomiendas</PageTitle>
        <p className="text-sm text-muted-foreground">
          Paquetes y cargas que viajan en una salida concreta. Al recibir uno le das al remitente su
          código de seguimiento (lo ve en la web, sin cuenta); al entregarlo, el destinatario te
          dice su PIN.
        </p>
      </div>
      <PortalStats>
        <PortalStat icon={Package} tint="amber" label="Por cargar" value={count('registered')} />
        <PortalStat
          icon={Truck}
          tint="blue"
          label="En camino o llegadas"
          value={count('in_transit') + count('arrived')}
        />
        <PortalStat
          icon={PackageCheck}
          tint="green"
          label="Entregadas"
          value={count('delivered')}
        />
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Registrar una encomienda</CardTitle>
          {departures.length === 0 ? (
            <CardDescription>
              Necesitas una ruta publicada con al menos una salida fija activa. Las salidas por
              frecuencia todavía no admiten manifiesto individual.
            </CardDescription>
          ) : (
            <ActionForm action={createParcel} hidden={{ organizationId }} resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  Salida y tramo
                  <Select name="departure" required>
                    {departures.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Fecha del viaje
                  <Input
                    name="serviceDate"
                    type="date"
                    min={today}
                    defaultValue={defaultServiceDate}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Remitente
                  <Input name="senderName" required minLength={2} maxLength={80} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Teléfono del remitente
                  <Input name="senderPhone" type="tel" required placeholder="0414-1234567" />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Destinatario
                  <Input name="receiverName" required minLength={2} maxLength={80} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Teléfono del destinatario
                  <Input name="receiverPhone" type="tel" required placeholder="0424-7654321" />
                </label>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  Qué lleva
                  <Input
                    name="description"
                    required
                    minLength={3}
                    maxLength={200}
                    placeholder="Caja con repuestos"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Tamaño
                  <Select name="size" defaultValue="medium">
                    {PARCEL_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {PARCEL_SIZE_LABELS[size]}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Quién paga
                  <Select name="payer" defaultValue="sender">
                    <option value="sender">El remitente, ahora</option>
                    <option value="receiver">El destinatario, al recibir</option>
                  </Select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Monto
                  <Input name="amount" inputMode="decimal" required placeholder="3.50" />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Moneda
                  <Select name="currency" defaultValue="USD">
                    {CURRENCIES.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency === 'USD' ? 'Dólares (US$)' : 'Bolívares (Bs.)'}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              <SubmitButton>Registrar encomienda</SubmitButton>
            </ActionForm>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="mr-auto">Encomiendas</CardTitle>
            {[undefined, ...PARCEL_STATUSES].map((value) => (
              <Link
                key={value ?? 'all'}
                href={`/portal/organizations/${organization.id}/parcels${value ? `?status=${value}` : ''}`}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${value === status ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              >
                {value ? PARCEL_STATUS_LABELS[value] : 'Todas'}
              </Link>
            ))}
          </div>
          {parcels.length === 0 ? (
            <CardDescription>No hay encomiendas en esta lista.</CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {parcels.map((parcel) => (
                <li key={parcel.id} className="flex flex-col gap-2 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={VARIANT[parcel.status]}>
                      {PARCEL_STATUS_LABELS[parcel.status]}
                    </Badge>
                    <span className="font-mono font-semibold">{parcel.code}</span>
                    <span className="text-sm text-muted-foreground">
                      {parcel.from.name} → {parcel.to.name} ·{' '}
                      {parcel.trip
                        ? `salida ${formatDateTime(parcel.trip.departsAt)}`
                        : 'sin salida asignada'}{' '}
                      · {PARCEL_SIZE_LABELS[parcel.size].split(' (')[0]} · {parcel.amount}{' '}
                      {parcel.currency} ·{' '}
                      {parcel.payer === 'sender' ? 'paga el remitente' : 'paga el destinatario'}
                    </span>
                  </div>
                  <p className="text-sm">{parcel.description}</p>
                  <p className="text-sm text-muted-foreground">
                    Cobro:{' '}
                    {parcel.collectedAt
                      ? `registrado ${formatDateTime(parcel.collectedAt)}`
                      : parcel.payer === 'sender'
                        ? 'pendiente al recibir del remitente'
                        : 'pendiente al entregar al destinatario'}
                  </p>
                  {!parcel.collectedAt && parcel.status !== 'cancelled' ? (
                    <ActionForm
                      action={collectParcel}
                      hidden={{ organizationId, parcelId: parcel.id }}
                    >
                      <SubmitButton size="sm" variant="outline">
                        Registrar cobro recibido ({parcel.amount} {parcel.currency})
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                  <p className="text-sm text-muted-foreground">
                    De {parcel.senderName} ({parcel.senderPhone}) para {parcel.receiverName} (
                    {parcel.receiverPhone}) · recibida {formatDateTime(parcel.registeredAt)}
                    {parcel.status !== 'delivered' && parcel.status !== 'cancelled'
                      ? ` · PIN de entrega ${parcel.pin}`
                      : ''}
                    {parcel.cancelReason ? ` · motivo: ${parcel.cancelReason}` : ''}
                  </p>
                  {parcel.status === 'registered' ? (
                    <ActionForm
                      action={moveParcel}
                      hidden={{ organizationId, parcelId: parcel.id, to: 'in_transit' }}
                    >
                      <SubmitButton size="sm">Cargada: sale en camino</SubmitButton>
                    </ActionForm>
                  ) : null}
                  {parcel.status === 'in_transit' ? (
                    <ActionForm
                      action={moveParcel}
                      hidden={{ organizationId, parcelId: parcel.id, to: 'arrived' }}
                    >
                      <SubmitButton size="sm">Llegó al destino</SubmitButton>
                    </ActionForm>
                  ) : null}
                  {parcel.status === 'in_transit' || parcel.status === 'arrived' ? (
                    <ActionForm
                      action={deliverParcel}
                      hidden={{ organizationId, parcelId: parcel.id }}
                    >
                      <div className="flex flex-wrap items-end gap-2">
                        <Input
                          name="pin"
                          inputMode="numeric"
                          pattern="\d{4}"
                          maxLength={4}
                          required
                          className="w-28"
                          placeholder="PIN"
                          aria-label="PIN del destinatario"
                        />
                        <SubmitButton size="sm">Entregar</SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                  {parcel.status !== 'delivered' && parcel.status !== 'cancelled' ? (
                    <ActionForm
                      action={moveParcel}
                      hidden={{ organizationId, parcelId: parcel.id, to: 'cancelled' }}
                    >
                      <div className="flex flex-wrap items-end gap-2">
                        <Input
                          name="reason"
                          required
                          minLength={3}
                          maxLength={200}
                          className="max-w-xs"
                          placeholder="Motivo de la cancelación"
                          aria-label="Motivo"
                        />
                        <SubmitButton size="sm" variant="outline">
                          Cancelar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
