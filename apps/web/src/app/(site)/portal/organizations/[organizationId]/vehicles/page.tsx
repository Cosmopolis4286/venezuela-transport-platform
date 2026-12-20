import {
  modesFor,
  TRANSPORT_MODE_LABELS,
  VEHICLE_AVAILABILITIES,
  VEHICLE_AVAILABILITY_LABELS,
  VEHICLE_DOCUMENT_KINDS,
  VEHICLE_DOCUMENT_LABELS,
  type FleetVehicle,
  type OrganizationMembershipSummary,
  type RiverTransportSettings,
  type SeatLayout,
  type VehicleDocumentStatus,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { RowTile } from '@/components/portal/list-bits';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import {
  createVehicle,
  removeVehicleDocument,
  saveVehicleDocument,
  setVehicleAvailability,
  updateVehicle,
  uploadVehicleDocumentFile,
} from './actions';

export default function VehiclesPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/vehicles'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <Vehicles params={params} />
    </Suspense>
  );
}

async function Vehicles({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization, permissions }, vehicles, layouts, river] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<FleetVehicle[]>(`${base}/vehicles`),
    apiFetch<SeatLayout[]>(`${base}/seat-layouts`),
    apiFetch<RiverTransportSettings>('/river-transport'),
  ]);
  // Boats are offered only while an administrator has river transport on (ADR-179).
  const modes = modesFor(organization.type).filter((mode) => mode !== 'boat' || river.enabled);
  const canManage = permissions.includes('fleet.manage');
  const canDispatch = permissions.includes('operations.dispatch');
  // A motorcycle carries one passenger and has no seat map.
  const motorcycles = organization.type === 'moto_line';
  const hidden = { organizationId: organization.id };

  const layoutSelect = (id: string, value: string | null) => (
    <Select id={id} name="seatLayoutId" defaultValue={value ?? ''}>
      <option value="">Sin mapa (cualquier salida)</option>
      {layouts.map((layout) => (
        <option key={layout.id} value={layout.id}>
          {layout.name} ({layout.capacity} puestos)
        </option>
      ))}
    </Select>
  );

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

      {canManage ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>Agregar vehículo</CardTitle>
            <ActionForm action={createVehicle} hidden={hidden} resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Placa" htmlFor="plate">
                  <Input id="plate" name="plate" required maxLength={20} placeholder="AB123CD" />
                </Field>
                <Field label="Nombre interno (opcional)" htmlFor="label">
                  <Input id="label" name="label" maxLength={80} placeholder="Unidad 12" />
                </Field>
                {motorcycles ? null : (
                  <Field label="Mapa de puestos" htmlFor="seatLayoutId">
                    {layoutSelect('seatLayoutId', null)}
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
              </div>
              <div>
                <SubmitButton>Agregar</SubmitButton>
              </div>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Flota ({vehicles.length})</CardTitle>
          {vehicles.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay vehículos.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {vehicles.map((vehicle) => (
                <li key={vehicle.id} className="flex flex-col gap-3 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <RowTile className="h-9 text-sm">{vehicle.plate}</RowTile>
                    <Badge variant="outline">{TRANSPORT_MODE_LABELS[vehicle.mode]}</Badge>
                    {vehicle.owner ? (
                      <span className="text-sm text-muted-foreground">
                        De{' '}
                        {[vehicle.owner.firstName, vehicle.owner.lastName]
                          .filter(Boolean)
                          .join(' ')}{' '}
                        (independiente: solo lo usa su dueño)
                      </span>
                    ) : null}
                    {vehicle.label ? (
                      <span className="text-sm text-muted-foreground">{vehicle.label}</span>
                    ) : null}
                    {vehicle.active ? null : <Badge variant="secondary">Inactivo</Badge>}
                    {vehicle.availability === 'available' ? null : (
                      <Badge variant="destructive">
                        {VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}
                        {vehicle.availabilitySince
                          ? ` desde el ${formatDate(vehicle.availabilitySince.slice(0, 10))}`
                          : ''}
                      </Badge>
                    )}
                    {canManage ? (
                      <Link
                        href={`/portal/organizations/${organization.id}/vehicles/${vehicle.id}/sticker`}
                        className="text-sm text-primary hover:underline"
                      >
                        Pegatina QR
                      </Link>
                    ) : null}
                    {canManage || motorcycles ? null : (
                      <span className="text-sm text-muted-foreground">
                        · {vehicle.seatLayout?.name ?? 'Sin mapa de puestos'}
                      </span>
                    )}
                  </div>
                  {canManage ? (
                    <ActionForm
                      action={updateVehicle}
                      hidden={{ ...hidden, vehicleId: vehicle.id }}
                    >
                      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
                        <Field label="Nombre interno" htmlFor={`label-${vehicle.id}`}>
                          <Input
                            id={`label-${vehicle.id}`}
                            name="label"
                            maxLength={80}
                            defaultValue={vehicle.label ?? ''}
                          />
                        </Field>
                        {motorcycles ? (
                          <span />
                        ) : (
                          <Field label="Mapa de puestos" htmlFor={`layout-${vehicle.id}`}>
                            {layoutSelect(`layout-${vehicle.id}`, vehicle.seatLayout?.id ?? null)}
                          </Field>
                        )}
                        <label className="flex h-9 items-center gap-2 text-sm">
                          <input type="checkbox" name="active" defaultChecked={vehicle.active} />
                          Activo
                        </label>
                        <SubmitButton size="sm" variant="outline">
                          Guardar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                  {vehicle.availabilityNote ? (
                    <p className="text-sm text-muted-foreground">{vehicle.availabilityNote}</p>
                  ) : null}
                  {canDispatch && vehicle.active ? (
                    <ActionForm
                      action={setVehicleAvailability}
                      hidden={{ ...hidden, vehicleId: vehicle.id }}
                    >
                      <div className="grid items-end gap-3 sm:grid-cols-[12rem_1fr_auto]">
                        <Field label="Estado" htmlFor={`availability-${vehicle.id}`}>
                          <Select
                            id={`availability-${vehicle.id}`}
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
                          htmlFor={`availability-note-${vehicle.id}`}
                        >
                          <Input
                            id={`availability-note-${vehicle.id}`}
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
                  ) : null}
                  <VehicleDocuments
                    vehicle={vehicle}
                    canManage={canManage}
                    hidden={hidden}
                    needsPolicy={organization.type === 'taxi_line' || motorcycles}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

const DOCUMENT_BADGE: Record<
  VehicleDocumentStatus,
  { text: string; variant: 'success' | 'warning' | 'destructive' }
> = {
  valid: { text: 'Vigente', variant: 'success' },
  expiring: { text: 'Por vencer', variant: 'warning' },
  expired: { text: 'Vencido', variant: 'destructive' },
};

/** Registration, insurance and transport permit of a vehicle, with their last valid day. */
function VehicleDocuments({
  vehicle,
  canManage,
  hidden,
  needsPolicy,
}: {
  vehicle: FleetVehicle;
  canManage: boolean;
  hidden: Record<string, string>;
  /** Taxi and moto lines: a vehicle without a valid RCV policy takes no rides (ADR-072). */
  needsPolicy: boolean;
}) {
  const policy = vehicle.documents.find((d) => d.kind === 'insurance');
  const noPolicy = needsPolicy && vehicle.active && (!policy || policy.status === 'expired');
  return (
    <details
      className="rounded-md border px-3 py-2 text-sm"
      open={vehicle.documentAlert !== null || noPolicy}
    >
      <summary className="cursor-pointer">
        Documentos{' '}
        {noPolicy ? <Badge variant="destructive">Sin póliza RCV: no toma viajes</Badge> : null}{' '}
        {vehicle.documentAlert ? (
          <Badge variant={DOCUMENT_BADGE[vehicle.documentAlert].variant}>
            {vehicle.documentAlert === 'expired'
              ? 'Hay documentos vencidos'
              : 'Hay documentos por vencer'}
          </Badge>
        ) : null}
      </summary>
      <ul className="mt-2 flex flex-col gap-3">
        {VEHICLE_DOCUMENT_KINDS.map((kind) => {
          const doc = vehicle.documents.find((d) => d.kind === kind);
          const ids = { ...hidden, vehicleId: vehicle.id, kind };
          return (
            <li key={kind} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{VEHICLE_DOCUMENT_LABELS[kind]}</span>
                {doc ? (
                  <>
                    <span className="text-muted-foreground">
                      N.º {doc.number} · vence {formatDate(`${doc.expiresOn}T12:00:00-04:00`)}
                    </span>
                    <Badge variant={DOCUMENT_BADGE[doc.status].variant}>
                      {DOCUMENT_BADGE[doc.status].text}
                    </Badge>
                    {doc.hasFile ? (
                      <a
                        href={`/portal/organizations/${hidden.organizationId}/vehicles/${vehicle.id}/documents/${kind}/file`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        Ver archivo
                      </a>
                    ) : null}
                  </>
                ) : (
                  <span className="text-muted-foreground">Sin registrar</span>
                )}
              </div>
              {canManage ? (
                <div className="flex flex-wrap items-end gap-2">
                  <ActionForm action={saveVehicleDocument} hidden={ids}>
                    <div className="flex flex-wrap items-end gap-2">
                      <Input
                        name="number"
                        minLength={1}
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
                      <SubmitButton size="sm" variant="outline">
                        Guardar
                      </SubmitButton>
                    </div>
                  </ActionForm>
                  {doc ? (
                    <ActionForm action={uploadVehicleDocumentFile} hidden={ids} resetOnSuccess>
                      <div className="flex flex-wrap items-end gap-2">
                        <Input
                          type="file"
                          name="file"
                          accept="image/jpeg,image/png,application/pdf"
                          required
                          className="w-56"
                          aria-label={`Archivo de ${VEHICLE_DOCUMENT_LABELS[kind]}`}
                        />
                        <SubmitButton size="sm" variant="outline">
                          {doc.hasFile ? 'Cambiar archivo' : 'Subir archivo'}
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  ) : null}
                  {doc ? (
                    <ActionForm action={removeVehicleDocument} hidden={ids}>
                      <SubmitButton size="sm" variant="ghost">
                        Quitar
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
