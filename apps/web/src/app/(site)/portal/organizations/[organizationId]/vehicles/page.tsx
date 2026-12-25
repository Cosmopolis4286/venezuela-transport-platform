import {
  modesFor,
  todayInVenezuela,
  TRANSPORT_MODE_LABELS,
  VEHICLE_FILTER_LABELS,
  VEHICLE_FILTERS,
  type FleetSummary,
  type FleetVehicle,
  type OrganizationMembershipSummary,
  type RiverTransportSettings,
  type SeatLayout,
  type VehicleFilter,
} from '@vtp/shared-types';
import { Bus, CircleAlert, CircleCheck, Wrench } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { RowTile } from '@/components/portal/list-bits';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { vehicleIssues } from '@/lib/fleet-issues';
import { apiFetch } from '@/lib/server/api';
import { createVehicle, importVehicles } from './actions';
import {
  AvailabilityChip,
  AmenityFields,
  BoatFields,
  DocumentChips,
  SpecFields,
  vehicleSpec,
} from './vehicle-bits';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function VehiclesPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/vehicles'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Vehicles params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Vehicles({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const raw = await searchParams;
  const q = (typeof raw.q === 'string' ? raw.q : '').trim().slice(0, 60);
  const filter = VEHICLE_FILTERS.find((value) => value === raw.filter);
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (filter) query.set('filter', filter);
  const [{ organization, permissions }, vehicles, summary, layouts, river] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<FleetVehicle[]>(`${base}/vehicles${query.size ? `?${query}` : ''}`),
    apiFetch<FleetSummary>(`${base}/vehicles/summary`),
    apiFetch<SeatLayout[]>(`${base}/seat-layouts`),
    apiFetch<RiverTransportSettings>('/river-transport'),
  ]);
  // Boats are offered only while an administrator has river transport on (ADR-179).
  const modes = modesFor(organization.type).filter((mode) => mode !== 'boat' || river.enabled);
  const canManage = permissions.includes('fleet.manage');
  const canDispatch = permissions.includes('operations.dispatch');
  // A motorcycle carries one passenger and has no seat map.
  const motorcycles = organization.type === 'moto_line';
  const needsPolicy = organization.type === 'taxi_line' || motorcycles;
  const root = `/portal/organizations/${organization.id}/vehicles`;
  const filtered = Boolean(q || filter);
  const attention = summary.documentsExpired + summary.documentsExpiring;
  const now = new Date();
  const today = todayInVenezuela(now);

  const filterHref = (value: VehicleFilter | null) => {
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    if (value) next.set('filter', value);
    return next.size ? `${root}?${next}` : root;
  };
  // Filters shown as chips; "no_policy" only where the policy decides whether a car takes rides.
  const chips = VEHICLE_FILTERS.filter((value) => value !== 'no_policy' || needsPolicy);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Vehículos</PageTitle>
        <p className="text-sm text-muted-foreground">
          {motorcycles
            ? 'Las motos que se asignan a cada salida. Cada moto lleva un pasajero.'
            : 'Las unidades que se asignan a cada salida. Un vehículo con mapa de puestos solo se asigna a salidas vendidas con ese mapa.'}
        </p>
      </div>

      <PortalStats>
        <Link href={filterHref(null)} className="rounded-xl focus-visible:ring-2">
          <PortalStat label="En la flota" value={summary.total} icon={Bus} />
        </Link>
        <Link href={filterHref('available')} className="rounded-xl focus-visible:ring-2">
          <PortalStat
            label="Disponibles"
            value={summary.available}
            icon={CircleCheck}
            tint="green"
          />
        </Link>
        <Link href={filterHref('unavailable')} className="rounded-xl focus-visible:ring-2">
          <PortalStat
            label="Averiados o en taller"
            value={summary.breakdown + summary.maintenance}
            icon={Wrench}
            tint="amber"
            tone={summary.breakdown + summary.maintenance > 0 ? 'warning' : 'default'}
          />
        </Link>
        <Link href={filterHref('documents')} className="rounded-xl focus-visible:ring-2">
          <PortalStat
            label="Documentos por atender"
            value={attention}
            icon={CircleAlert}
            tint="amber"
            tone={attention > 0 ? 'warning' : 'default'}
            note={
              attention > 0
                ? `${summary.documentsExpired} vencidos · ${summary.documentsExpiring} por vencer`
                : 'Todo al día'
            }
          />
        </Link>
      </PortalStats>
      {canDispatch ? (
        <p className="text-sm">
          <Link href={`${root}/out-of-service`} className="text-primary hover:underline">
            Ver días sin servicio por vehículo →
          </Link>
        </p>
      ) : null}
      {needsPolicy && summary.withoutPolicy > 0 ? (
        <p className="rounded-md border border-warning/50 px-3 py-2 text-sm">
          {summary.withoutPolicy === 1
            ? '1 vehículo no tiene póliza RCV vigente: no toma viajes hasta que la registres. '
            : `${summary.withoutPolicy} vehículos no tienen póliza RCV vigente: no toman viajes hasta que la registres. `}
          <Link href={filterHref('no_policy')} className="text-primary hover:underline">
            Ver cuáles
          </Link>
        </p>
      ) : null}

      {canManage ? (
        <details className="rounded-xl border bg-card" open={summary.total === 0 && !filtered}>
          <summary className="cursor-pointer px-6 py-4 text-sm font-semibold">
            Agregar vehículo
          </summary>
          <div className="flex flex-col gap-4 px-6 pb-6">
            <ActionForm
              action={createVehicle}
              hidden={{ organizationId: organization.id }}
              resetOnSuccess
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <Field
                  label={modes.includes('boat') ? 'Placa o matrícula' : 'Placa'}
                  htmlFor="plate"
                  hint={
                    modes.includes('boat')
                      ? 'Placa: de 5 a 8 letras o cifras, ej. AB123CD. Lancha: matrícula de 3 a 12.'
                      : 'De 5 a 8 letras o cifras, ej. AB123CD'
                  }
                >
                  <Input
                    id="plate"
                    name="plate"
                    required
                    maxLength={20}
                    minLength={modes.includes('boat') ? 3 : 5}
                    placeholder="AB123CD"
                    autoCapitalize="characters"
                    autoComplete="off"
                  />
                </Field>
                <Field label="Nombre interno (opcional)" htmlFor="label">
                  <Input id="label" name="label" maxLength={80} placeholder="Unidad 12" />
                </Field>
                {motorcycles ? null : (
                  <Field label="Mapa de puestos" htmlFor="seatLayoutId">
                    <Select id="seatLayoutId" name="seatLayoutId" defaultValue="">
                      <option value="">Sin mapa (cualquier salida)</option>
                      {layouts.map((layout) => (
                        <option key={layout.id} value={layout.id}>
                          {layout.name} ({layout.capacity} puestos)
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {modes.length > 1 ? (
                  <Field label="Tipo de vehículo" htmlFor="mode">
                    <Select id="mode" name="mode">
                      {modes.map((value) => (
                        <option key={value} value={value}>
                          {TRANSPORT_MODE_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                <SpecFields />
                {modes.includes('boat') ? <BoatFields /> : null}
              </div>
              <AmenityFields />
              <div>
                <SubmitButton>Agregar</SubmitButton>
              </div>
            </ActionForm>
          </div>
        </details>
      ) : null}

      {canManage ? (
        <details className="rounded-xl border bg-card">
          <summary className="cursor-pointer px-6 py-4 text-sm font-semibold">
            Agregar varios desde una hoja de cálculo (CSV)
          </summary>
          <div className="flex flex-col gap-4 px-6 pb-6">
            <p className="text-sm text-muted-foreground">
              En Excel o Google Sheets arma una tabla con la primera fila{' '}
              <code>placa, nombre, marca, modelo, color, año</code> (solo <code>placa</code> es
              obligatoria), guárdala como CSV y súbela aquí, o pega las filas. Hasta 200 por vez;
              las placas que ya existen se saltan y se te dice cuáles.
            </p>
            <ActionForm
              action={importVehicles}
              hidden={{ organizationId: organization.id }}
              resetOnSuccess
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Archivo CSV" htmlFor="csv-file">
                  <Input id="csv-file" name="file" type="file" accept=".csv,text/csv,text/plain" />
                </Field>
                <Field label="O pega la lista" htmlFor="csv-text">
                  <textarea
                    id="csv-text"
                    name="csv"
                    rows={4}
                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                    placeholder={
                      'placa,nombre,marca,modelo,año\nAB123CD,Unidad 1,Encava,E-610,2018'
                    }
                  />
                </Field>
              </div>
              <div>
                <SubmitButton variant="outline">Importar</SubmitButton>
              </div>
            </ActionForm>
          </div>
        </details>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>
            Flota ({vehicles.length}
            {filtered ? ` de ${summary.total}` : ''})
          </CardTitle>
          {summary.total > 0 ? (
            <>
              <form method="get" action={root} className="flex flex-wrap items-end gap-2">
                {filter ? <input type="hidden" name="filter" value={filter} /> : null}
                <div className="min-w-48 flex-1">
                  <Input
                    name="q"
                    defaultValue={q}
                    maxLength={60}
                    placeholder="Buscar por placa, nombre o dueño"
                    aria-label="Buscar vehículo"
                    type="search"
                  />
                </div>
                <Button type="submit" variant="outline" size="sm">
                  Buscar
                </Button>
                {filtered ? (
                  <Link href={root} className="text-sm text-primary hover:underline">
                    Quitar filtros
                  </Link>
                ) : null}
              </form>
              <div className="flex flex-wrap gap-2 text-sm">
                {chips.map((value) => (
                  <Link
                    key={value}
                    href={filter === value ? filterHref(null) : filterHref(value)}
                    aria-current={filter === value ? 'true' : undefined}
                    className={
                      filter === value
                        ? 'rounded-full border border-primary bg-primary px-3 py-1 text-primary-foreground'
                        : 'rounded-full border px-3 py-1 hover:bg-muted'
                    }
                  >
                    {VEHICLE_FILTER_LABELS[value]}
                  </Link>
                ))}
              </div>
            </>
          ) : null}

          {vehicles.length === 0 ? (
            filtered ? (
              <p className="text-sm text-muted-foreground">
                Ningún vehículo coincide.{' '}
                <Link href={root} className="text-primary hover:underline">
                  Ver toda la flota
                </Link>
              </p>
            ) : (
              <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Aún no hay vehículos.</p>
                <ol className="ml-5 list-decimal">
                  <li>Agrega la placa de cada unidad{canManage ? ' (arriba)' : ''}.</li>
                  <li>Registra su certificado, seguro y permiso con la fecha de vencimiento.</li>
                  <li>Asígnala a las salidas desde Despacho.</li>
                </ol>
              </div>
            )
          ) : (
            <ul className="flex flex-col divide-y">
              {vehicles.map((vehicle) => (
                <li key={vehicle.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <RowTile className="h-10 text-sm">{vehicle.plate}</RowTile>
                  <div className="flex min-w-40 flex-1 flex-col gap-0.5 text-sm">
                    <span className="font-medium">
                      {vehicle.label ?? TRANSPORT_MODE_LABELS[vehicle.mode]}
                    </span>
                    <span className="text-muted-foreground">
                      {vehicleSpec(vehicle) ? `${vehicleSpec(vehicle)} · ` : ''}
                      {TRANSPORT_MODE_LABELS[vehicle.mode]}
                      {motorcycles ? '' : ` · ${vehicle.seatLayout?.name ?? 'Sin mapa de puestos'}`}
                      {vehicle.owner
                        ? ` · de ${[vehicle.owner.firstName, vehicle.owner.lastName].filter(Boolean).join(' ')} (independiente)`
                        : ''}
                    </span>
                    {vehicleIssues(vehicle, now, today).map((issue) => (
                      <span key={issue} className="text-amber-700 dark:text-amber-400">
                        {issue}
                      </span>
                    ))}
                  </div>
                  <AvailabilityChip vehicle={vehicle} />
                  <DocumentChips vehicle={vehicle} />
                  <Link
                    href={`${root}/${vehicle.id}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {canManage ? 'Gestionar' : 'Ver'}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
