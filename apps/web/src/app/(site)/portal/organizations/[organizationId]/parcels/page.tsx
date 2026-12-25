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
  formatMoney,
  type RouteSummary,
  todayInVenezuela,
} from '@vtp/shared-types';
import { Banknote, Clock, Package, Truck } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { formatDateTime } from '@/lib/labels';
import {
  countByStatus,
  hoursAtDestination,
  isOpen,
  matchesQuery,
  matchesView,
  totalsByCurrency,
  uncollected,
  waitingAtDestination,
} from '@/lib/parcels';
import { whatsappNumber } from '@/lib/problems';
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
  const query = await searchParams;
  const raw = query.status;
  // «open» (the default) is everything still in the line's hands; old ?status= links still work.
  const view: ParcelStatus | 'open' | 'all' =
    raw === 'all' ? 'all' : (PARCEL_STATUSES.find((value) => value === raw) ?? 'open');
  const q = (typeof query.q === 'string' ? query.q : '').slice(0, 80);
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, parcels, routeList] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<Parcel[]>(`${base}/parcels`),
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
  const counts = countByStatus(parcels);
  const openCount = parcels.filter(isOpen).length;
  const now = new Date().getTime();
  const owed = uncollected(parcels);
  const owedTotals = totalsByCurrency(owed);
  const stuck = parcels.filter((p) => waitingAtDestination(p, now));
  const shown = parcels.filter((p) => matchesView(p, view) && matchesQuery(p, q));
  const hrefFor = (next: string) => {
    const params = new URLSearchParams();
    if (next !== 'open') params.set('status', next);
    if (q) params.set('q', q);
    const qs = params.toString();
    return `/portal/organizations/${organization.id}/parcels${qs ? `?${qs}` : ''}`;
  };
  const TABS: { value: string; label: string; count: number }[] = [
    { value: 'open', label: 'Abiertas', count: openCount },
    ...(['registered', 'in_transit', 'arrived', 'delivered', 'cancelled'] as const).map(
      (value) => ({
        value,
        label: PARCEL_STATUS_LABELS[value],
        count: counts[value],
      }),
    ),
    { value: 'all', label: 'Todas', count: parcels.length },
  ];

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
        <PortalStat
          icon={Banknote}
          tint="amber"
          label="Por cobrar"
          value={
            owedTotals.length ? formatMoney(owedTotals[0]!.amount, owedTotals[0]!.currency) : '—'
          }
          note={
            owedTotals.length > 1
              ? `y ${owedTotals
                  .slice(1)
                  .map((t) => formatMoney(t.amount, t.currency))
                  .join(' + ')}`
              : `en ${owed.length} ${owed.length === 1 ? 'encomienda' : 'encomiendas'}`
          }
        />
        <PortalStat icon={Package} tint="blue" label="Por cargar" value={counts.registered} />
        <PortalStat
          icon={Truck}
          tint="teal"
          label="En camino"
          value={counts.in_transit}
          note={counts.arrived ? `${counts.arrived} esperan en el destino` : undefined}
        />
        <PortalStat
          icon={Clock}
          tint="amber"
          label="Sin recoger"
          value={stuck.length}
          note="en el destino desde hace 2 días o más"
          tone={stuck.length ? 'warning' : 'default'}
        />
      </PortalStats>
      <details open={openCount === 0} className="group">
        <summary className="cursor-pointer list-none rounded-lg border bg-card px-6 py-4 text-base font-semibold shadow-xs hover:bg-muted group-open:hidden">
          + Registrar una encomienda
        </summary>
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
      </details>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Estado">
            {TABS.map((tab) => (
              <Link
                key={tab.value}
                role="tab"
                aria-selected={view === tab.value}
                href={hrefFor(tab.value)}
                className={
                  'rounded-full border px-4 py-1.5 text-sm hover:bg-muted ' +
                  (view === tab.value ? 'border-primary bg-primary/10 font-medium' : '')
                }
              >
                {tab.label} <span className="tabular-nums">({tab.count})</span>
              </Link>
            ))}
          </div>
          <form className="flex flex-wrap items-center gap-2" role="search">
            {view !== 'open' ? <input type="hidden" name="status" value={view} /> : null}
            <Input
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Buscar por código, nombre, teléfono o contenido"
              aria-label="Buscar una encomienda"
              className="max-w-md"
            />
            <Button type="submit" variant="outline" size="sm">
              Buscar
            </Button>
            {q ? (
              <Link href={hrefFor(view)} className="text-sm text-muted-foreground underline">
                Quitar la búsqueda
              </Link>
            ) : null}
          </form>
          {stuck.length && view !== 'arrived' ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
              {stuck.length === 1
                ? '1 encomienda lleva 2 días o más en el destino sin recoger. '
                : `${stuck.length} encomiendas llevan 2 días o más en el destino sin recoger. `}
              <Link href={hrefFor('arrived')} className="font-medium underline">
                Ver las que llegaron
              </Link>
            </p>
          ) : null}
          {shown.length === 0 ? (
            <CardDescription>
              {q
                ? 'Ninguna encomienda coincide con la búsqueda.'
                : view === 'open'
                  ? 'No hay encomiendas abiertas.'
                  : 'No hay encomiendas en esta lista.'}
            </CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {shown.map((parcel) => (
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
                  {parcel.status === 'arrived' ? (
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge variant={waitingAtDestination(parcel, now) ? 'warning' : 'secondary'}>
                        En el destino hace {hoursAtDestination(parcel, now) ?? 0} h
                      </Badge>
                      {whatsappNumber(parcel.receiverPhone) ? (
                        <a
                          href={`https://wa.me/${whatsappNumber(parcel.receiverPhone)}?text=${encodeURIComponent(
                            `Hola ${parcel.receiverName}, tu encomienda ${parcel.code} ya llegó. Puedes pasar a recogerla con tu PIN de 4 dígitos.`,
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium underline"
                        >
                          Avisar por WhatsApp
                        </a>
                      ) : null}
                    </p>
                  ) : null}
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
                        <SubmitButton
                          confirm="Se cancela el envío con el motivo que escribiste. No se puede deshacer."
                          confirmTitle="¿Cancelar el envío?"
                          confirmLabel="Sí, cancelar el envío"
                          size="sm"
                          variant="outline"
                        >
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
