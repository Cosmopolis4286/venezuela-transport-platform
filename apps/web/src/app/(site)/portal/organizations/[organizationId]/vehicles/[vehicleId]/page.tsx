import {
  BOAT_REQUIRED_DOCUMENT_KINDS,
  TRANSPORT_MODE_LABELS,
  todayInVenezuela,
  VEHICLE_AVAILABILITIES,
  VEHICLE_AVAILABILITY_LABELS,
  documentKindsFor,
  VEHICLE_DOCUMENT_LABELS,
  type FleetVehicle,
  type OrganizationMembershipSummary,
  type SeatLayout,
  type VehicleAvailabilityEntry,
  type SharedExpenseRef,
  type SplitRule,
  type RecentDriver,
  type VehicleAdvance,
  type VehicleBalance,
  type VehicleExpense,
  SEAT_LAYOUT_PRESETS,
  SEAT_LAYOUT_PRESET_BODIES,
  SEAT_LAYOUT_PRESET_LABELS,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { BODIES_FOR_MODE, VehicleLayoutField } from '@/components/portal/vehicle-layout-field';
import { RowTile } from '@/components/portal/list-bits';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate, formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import {
  archiveVehicle,
  removeVehicleDocument,
  saveVehiclePaper,
  setVehicleAvailability,
  updateVehicle,
  attachSeatTemplate,
} from '../actions';
import {
  AvailabilityChip,
  DOCUMENT_BADGE,
  expiryText,
  AmenityBadges,
  AmenityFields,
  BoatFields,
  SpecFields,
  vehicleSpec,
} from '../vehicle-bits';
import { VehicleExpensesCard } from '../vehicle-expenses';
import { VehicleAdvancesCard } from '../vehicle-advances';
import { VehicleSplitCard } from '../vehicle-split';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function VehiclePage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/vehicles/[vehicleId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Vehicle params={params} />
    </Suspense>
  );
}

async function Vehicle({
  params,
}: {
  params: Promise<{ organizationId: string; vehicleId: string }>;
}) {
  const { organizationId, vehicleId } = await params;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization, permissions }, vehicle, layouts] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<FleetVehicle>(`${base}/vehicles/${encodeURIComponent(vehicleId)}`),
    apiFetch<SeatLayout[]>(`${base}/seat-layouts`),
  ]);
  const canManage = permissions.includes('fleet.manage');
  const canDispatch = permissions.includes('operations.dispatch');
  const history = canDispatch
    ? await apiFetch<VehicleAvailabilityEntry[]>(
        `${base}/vehicles/${encodeURIComponent(vehicleId)}/availability`,
      )
    : [];
  const canSeeCosts = permissions.includes('finance.view');
  const costsPath = `${base}/vehicles/${encodeURIComponent(vehicleId)}/expenses`;
  const [expenses, sharedExpenses] = canSeeCosts
    ? await Promise.all([
        apiFetch<VehicleExpense[]>(costsPath),
        apiFetch<SharedExpenseRef[]>(`${costsPath}/shared`),
      ])
    : [[] as VehicleExpense[], [] as SharedExpenseRef[]];
  const splitRule = canSeeCosts
    ? await apiFetch<SplitRule | null | undefined>(
        `${base}/vehicles/${encodeURIComponent(vehicleId)}/split-rule`,
      )
    : null;
  const advances = canSeeCosts
    ? await apiFetch<VehicleAdvance[]>(
        `${base}/vehicles/${encodeURIComponent(vehicleId)}/driver-advances`,
      )
    : [];
  // The account as of today, carried days included, for this vehicle alone (ADR-333).
  const balance = splitRule
    ? (
        await apiFetch<VehicleBalance>(
          `${base}/reports/vehicle-balance/${encodeURIComponent(vehicleId)}`,
        )
      ).split
    : null;
  const advanceDrivers =
    canSeeCosts && permissions.includes('finance.manage')
      ? await apiFetch<RecentDriver[]>(
          `${base}/vehicles/${encodeURIComponent(vehicleId)}/driver-advances/drivers`,
        )
      : [];
  const motorcycles = organization.type === 'moto_line';
  const needsPolicy = organization.type === 'taxi_line' || motorcycles;
  const policy = vehicle.documents.find((d) => d.kind === 'insurance');
  const noPolicy = needsPolicy && vehicle.active && (!policy || policy.status === 'expired');
  const today = todayInVenezuela();
  // A boat takes no departure until these are written down and valid (ADR-202).
  const boatMissing =
    vehicle.mode === 'boat'
      ? [
          vehicle.passengerCapacity === null ? 'cuántos pasajeros puede llevar' : null,
          vehicle.lifeJackets === null ? 'los chalecos a bordo' : null,
          ...BOAT_REQUIRED_DOCUMENT_KINDS.filter((kind) => {
            const paper = vehicle.documents.find((d) => d.kind === kind);
            return !paper || paper.status === 'expired';
          }).map((kind) => `${VEHICLE_DOCUMENT_LABELS[kind].toLowerCase()} vigente`),
        ].filter(Boolean)
      : [];
  const root = `/portal/organizations/${organization.id}/vehicles`;
  const hidden = { organizationId: organization.id, vehicleId: vehicle.id };

  return (
    <>
      <div className="flex flex-col gap-3">
        <Link href={root} className="text-sm text-muted-foreground hover:underline">
          ← Vehículos
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <RowTile className="h-11 text-base">{vehicle.plate}</RowTile>
          <div className="flex flex-col">
            <PageTitle>{vehicle.label ?? TRANSPORT_MODE_LABELS[vehicle.mode]}</PageTitle>
            <span className="text-sm text-muted-foreground">
              {vehicleSpec(vehicle) ? `${vehicleSpec(vehicle)} · ` : ''}
              {TRANSPORT_MODE_LABELS[vehicle.mode]}
              {motorcycles ? '' : ` · ${vehicle.seatLayout?.name ?? 'Sin mapa de puestos'}`}
              {vehicle.owner
                ? ` · de ${[vehicle.owner.firstName, vehicle.owner.lastName].filter(Boolean).join(' ')} (independiente: solo lo usa su dueño)`
                : ''}
            </span>
          </div>
          <AvailabilityChip vehicle={vehicle} />
          {canManage ? (
            <Link
              href={`${root}/${vehicle.id}/sticker`}
              className="text-sm text-primary hover:underline"
            >
              Pegatina QR
            </Link>
          ) : null}
        </div>
        <AmenityBadges amenities={vehicle.amenities} />
        {boatMissing.length ? (
          <p className="rounded-md border border-destructive/50 px-3 py-2 text-sm">
            Esta lancha no toma salidas hasta que registres: {boatMissing.join(', ')}. Los chalecos
            deben alcanzar para todos los puestos de la salida.
          </p>
        ) : null}
        {noPolicy ? (
          <p className="rounded-md border border-destructive/50 px-3 py-2 text-sm">
            Sin póliza RCV vigente: este vehículo no toma viajes hasta que la registres abajo.
          </p>
        ) : null}
      </div>

      {canManage ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>Datos del vehículo</CardTitle>
            <ActionForm action={updateVehicle} hidden={hidden}>
              <div className="grid items-end gap-3 sm:grid-cols-2">
                <Field label="Nombre interno" htmlFor="label">
                  <Input
                    id="label"
                    name="label"
                    maxLength={80}
                    defaultValue={vehicle.label ?? ''}
                  />
                </Field>
                {motorcycles ? (
                  <span />
                ) : (
                  <VehicleLayoutField
                    layouts={layouts}
                    current={vehicle.seatLayout?.id ?? ''}
                    mode={vehicle.mode}
                  />
                )}
              </div>
              <div className="grid items-end gap-3 sm:grid-cols-4">
                <SpecFields vehicle={vehicle} />
                {vehicle.mode === 'boat' ? <BoatFields vehicle={vehicle} /> : null}
              </div>
              <AmenityFields amenities={vehicle.amenities} />
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex h-9 items-center gap-2 text-sm">
                  <input type="checkbox" name="active" defaultChecked={vehicle.active} />
                  Activo
                </label>
                <SubmitButton size="sm" variant="outline">
                  Guardar
                </SubmitButton>
              </div>
            </ActionForm>
            {motorcycles || vehicle.mode === 'boat' ? null : (
              <div className="flex flex-col gap-2 border-t pt-4">
                <p className="text-sm font-medium">¿Sin mapa propio? Usa una plantilla</p>
                <p className="text-sm text-muted-foreground">
                  Crea el mapa con un toque y lo deja puesto en esta unidad. Después puedes
                  ajustarlo en «Mapas de puestos».
                </p>
                <div className="flex flex-wrap gap-2">
                  {SEAT_LAYOUT_PRESETS.filter((preset) =>
                    (BODIES_FOR_MODE[vehicle.mode] ?? []).includes(
                      SEAT_LAYOUT_PRESET_BODIES[preset],
                    ),
                  ).map((preset) => (
                    <ActionForm
                      key={preset}
                      action={attachSeatTemplate}
                      hidden={{ ...hidden, preset }}
                    >
                      <SubmitButton size="sm" variant="outline">
                        {SEAT_LAYOUT_PRESET_LABELS[preset]}
                      </SubmitButton>
                    </ActionForm>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-col gap-2 border-t pt-4 text-sm">
              <ActionForm
                action={archiveVehicle}
                hidden={{ ...hidden, archived: vehicle.archived ? 'false' : 'true' }}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <SubmitButton
                    confirm={
                      vehicle.archived
                        ? undefined
                        : 'El vehículo sale de la flota activa y no se podrá asignar a salidas.'
                    }
                    confirmTitle="¿Archivar el vehículo?"
                    confirmLabel="Sí, archivar"
                    size="sm"
                    variant={vehicle.archived ? 'outline' : 'ghost'}
                  >
                    {vehicle.archived ? 'Restaurar a la flota' : 'Archivar vehículo'}
                  </SubmitButton>
                  <span className="text-muted-foreground">
                    {vehicle.archived
                      ? 'Está archivado: no sale en la lista ni se asigna a salidas.'
                      : 'Para una unidad que ya no está en la flota: sale de la lista y se conserva su historial.'}
                  </span>
                </div>
              </ActionForm>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {canDispatch ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>Estado de hoy</CardTitle>
            {vehicle.active ? (
              <ActionForm action={setVehicleAvailability} hidden={hidden}>
                <div className="grid items-end gap-3 sm:grid-cols-[12rem_1fr_auto]">
                  <Field label="Estado" htmlFor="availability">
                    <Select
                      id="availability"
                      name="availability"
                      defaultValue={vehicle.availability}
                    >
                      {VEHICLE_AVAILABILITIES.map((value) => (
                        <option key={value} value={value}>
                          {VEHICLE_AVAILABILITY_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label="Qué le pasó (obligatorio si no está disponible)"
                    htmlFor="availability-note"
                  >
                    <Input
                      id="availability-note"
                      name="note"
                      maxLength={300}
                      defaultValue={vehicle.availabilityNote ?? ''}
                      placeholder="Se partió la correa; el mecánico llega mañana"
                    />
                  </Field>
                  <SubmitButton size="sm" variant="outline">
                    Cambiar estado
                  </SubmitButton>
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted-foreground">
                Un vehículo inactivo no se asigna a salidas. Márcalo «Activo» para cambiar su
                estado.
              </p>
            )}
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Historial</h3>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aún no se ha cambiado su estado: siempre ha estado disponible.
                </p>
              ) : (
                <ol className="flex flex-col divide-y rounded-md border text-sm">
                  {history.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2"
                    >
                      <Badge
                        variant={entry.availability === 'available' ? 'success' : 'destructive'}
                      >
                        {VEHICLE_AVAILABILITY_LABELS[entry.availability]}
                      </Badge>
                      <span className="text-muted-foreground">{formatDateTime(entry.at)}</span>
                      <span className="text-muted-foreground">
                        {entry.days === 0
                          ? 'menos de un día'
                          : entry.days === 1
                            ? '1 día'
                            : `${entry.days} días`}
                      </span>
                      {entry.by ? (
                        <span className="text-muted-foreground">
                          por {[entry.by.firstName, entry.by.lastName].filter(Boolean).join(' ')}
                        </span>
                      ) : null}
                      {entry.note ? <span className="basis-full">{entry.note}</span> : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Documentos</CardTitle>
          <ul className="flex flex-col divide-y">
            {documentKindsFor(vehicle.mode).map((kind) => {
              const doc = vehicle.documents.find((d) => d.kind === kind);
              const ids = { ...hidden, kind };
              return (
                <li key={kind} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{VEHICLE_DOCUMENT_LABELS[kind]}</span>
                    {doc ? (
                      <>
                        <Badge variant={DOCUMENT_BADGE[doc.status].variant}>
                          {DOCUMENT_BADGE[doc.status].text}
                        </Badge>
                        <span className="text-sm text-muted-foreground">
                          N.º {doc.number} · {expiryText(doc.expiresOn, today)} (
                          {formatDate(`${doc.expiresOn}T12:00:00-04:00`)})
                        </span>
                        {doc.hasFile ? (
                          <a
                            href={`${root}/${vehicle.id}/documents/${kind}/file`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm underline"
                          >
                            Ver archivo
                          </a>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-sm text-muted-foreground">Sin registrar</span>
                    )}
                  </div>
                  {canManage ? (
                    <ActionForm action={saveVehiclePaper} hidden={ids}>
                      <div className="flex flex-wrap items-end gap-2">
                        <Input
                          name="number"
                          required
                          maxLength={60}
                          className="w-40"
                          placeholder="Número"
                          aria-label={`Número de ${VEHICLE_DOCUMENT_LABELS[kind]}`}
                          defaultValue={doc?.number ?? ''}
                        />
                        <Input
                          type="date"
                          name="expiresOn"
                          required
                          className="w-40"
                          aria-label={`Vencimiento de ${VEHICLE_DOCUMENT_LABELS[kind]}`}
                          defaultValue={doc?.expiresOn ?? ''}
                        />
                        <Input
                          type="file"
                          name="file"
                          accept="image/jpeg,image/png,application/pdf"
                          className="w-56"
                          aria-label={`Foto o PDF de ${VEHICLE_DOCUMENT_LABELS[kind]} (opcional)`}
                        />
                        <SubmitButton size="sm" variant="outline">
                          Guardar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                  {canManage && doc ? (
                    <ActionForm action={removeVehicleDocument} hidden={ids}>
                      <SubmitButton
                        confirm="Se quita el documento del vehículo."
                        confirmTitle="¿Quitar el documento?"
                        confirmLabel="Sí, quitar"
                        size="sm"
                        variant="ghost"
                      >
                        Quitar este documento
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      {canSeeCosts ? (
        <VehicleExpensesCard
          expenses={expenses}
          shared={sharedExpenses}
          canManage={permissions.includes('finance.manage')}
          hidden={hidden}
        />
      ) : null}
      {canSeeCosts ? (
        <VehicleSplitCard
          rule={splitRule ?? null}
          balance={balance}
          closeHref={`/portal/organizations/${organization.id}/day-close`}
          canManage={permissions.includes('finance.manage')}
          hidden={hidden}
        />
      ) : null}
      {canSeeCosts ? (
        <VehicleAdvancesCard
          advances={advances}
          drivers={advanceDrivers}
          canManage={permissions.includes('finance.manage')}
          hidden={hidden}
        />
      ) : null}
    </>
  );
}
