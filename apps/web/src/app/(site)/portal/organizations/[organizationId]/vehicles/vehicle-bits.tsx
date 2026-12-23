import {
  VEHICLE_AVAILABILITY_LABELS,
  BOAT_MAX_PASSENGERS,
  VEHICLE_DOCUMENT_LABELS,
  documentKindsFor,
  type FleetVehicle,
  type VehicleDocumentKind,
  type VehicleDocumentStatus,
} from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';

export const DOCUMENT_BADGE: Record<
  VehicleDocumentStatus,
  { text: string; variant: 'success' | 'warning' | 'destructive' }
> = {
  valid: { text: 'Vigente', variant: 'success' },
  expiring: { text: 'Por vencer', variant: 'warning' },
  expired: { text: 'Vencido', variant: 'destructive' },
};

const SHORT_DOCUMENT_LABELS: Record<VehicleDocumentKind, string> = {
  registration: 'Certificado',
  insurance: 'Seguro',
  transport_permit: 'Permiso',
  boat_registration: 'Matrícula',
  boat_navigability: 'Navegabilidad',
};

/** Whole days from `today` to `expiresOn` (negative once it has passed). */
export function daysUntil(expiresOn: string, today: string): number {
  return Math.round(
    (Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** "vence en 12 días", "vence hoy" or "venció hace 3 días". */
export function expiryText(expiresOn: string, today: string): string {
  const days = daysUntil(expiresOn, today);
  if (days === 0) return 'vence hoy';
  if (days === 1) return 'vence mañana';
  if (days > 1) return `vence en ${days} días`;
  return days === -1 ? 'venció ayer' : `venció hace ${-days} días`;
}

/** Operational state of a vehicle as one chip: green when it runs, red otherwise. */
export function AvailabilityChip({ vehicle }: { vehicle: FleetVehicle }) {
  if (vehicle.archived) return <Badge variant="secondary">Archivado</Badge>;
  if (!vehicle.active) return <Badge variant="secondary">Inactivo</Badge>;
  if (vehicle.availability === 'available') return <Badge variant="success">Operativo</Badge>;
  return <Badge variant="destructive">{VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}</Badge>;
}

/** Three traffic-light chips: the papers of its kind of vehicle (grey when not registered). */
export function DocumentChips({ vehicle }: { vehicle: FleetVehicle }) {
  return (
    <span className="flex flex-wrap gap-1">
      {documentKindsFor(vehicle.mode).map((kind) => {
        const doc = vehicle.documents.find((d) => d.kind === kind);
        return (
          <Badge
            key={kind}
            variant={doc ? DOCUMENT_BADGE[doc.status].variant : 'secondary'}
            title={`${VEHICLE_DOCUMENT_LABELS[kind]}: ${doc ? DOCUMENT_BADGE[doc.status].text : 'sin registrar'}`}
          >
            {SHORT_DOCUMENT_LABELS[kind]}
          </Badge>
        );
      })}
    </span>
  );
}

/** "Encava E-610 · 2018 · Blanco", or an empty string when none of it is registered. */
export function vehicleSpec(vehicle: FleetVehicle): string {
  return [
    [vehicle.brand, vehicle.model].filter(Boolean).join(' '),
    vehicle.year ? String(vehicle.year) : '',
    vehicle.color ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Brand, model, color and year fields shared by the "add" and "edit" forms. */
export function SpecFields({ vehicle }: { vehicle?: FleetVehicle }) {
  return (
    <>
      <Field label="Marca (opcional)" htmlFor="brand">
        <Input
          id="brand"
          name="brand"
          maxLength={40}
          defaultValue={vehicle?.brand ?? ''}
          placeholder="Encava"
        />
      </Field>
      <Field label="Modelo (opcional)" htmlFor="model">
        <Input
          id="model"
          name="model"
          maxLength={40}
          defaultValue={vehicle?.model ?? ''}
          placeholder="E-610"
        />
      </Field>
      <Field label="Color (opcional)" htmlFor="color">
        <Input
          id="color"
          name="color"
          maxLength={30}
          defaultValue={vehicle?.color ?? ''}
          placeholder="Blanco"
        />
      </Field>
      <Field
        label="Socio dueño de la unidad (opcional)"
        htmlFor="partnerName"
        hint="Si la línea tiene unidades de varios dueños, así se reparte lo que gana cada uno."
      >
        <Input
          id="partnerName"
          name="partnerName"
          maxLength={80}
          defaultValue={vehicle?.partnerName ?? ''}
          placeholder="José Rojas"
        />
      </Field>
      <Field label="Año (opcional)" htmlFor="year">
        <Input
          id="year"
          name="year"
          type="number"
          inputMode="numeric"
          min={1950}
          max={2100}
          defaultValue={vehicle?.year ?? ''}
          placeholder="2018"
        />
      </Field>
    </>
  );
}

/** Passengers and life jackets of a boat (ADR-202): the dispatch refuses a boat without them. */
export function BoatFields({ vehicle }: { vehicle?: FleetVehicle }) {
  return (
    <>
      <Field label="Pasajeros que puede llevar (solo lanchas)" htmlFor="passengerCapacity">
        <Input
          id="passengerCapacity"
          name="passengerCapacity"
          type="number"
          inputMode="numeric"
          min={1}
          max={BOAT_MAX_PASSENGERS}
          defaultValue={vehicle?.passengerCapacity ?? ''}
          placeholder="12"
        />
      </Field>
      <Field label="Chalecos a bordo (solo lanchas)" htmlFor="lifeJackets">
        <Input
          id="lifeJackets"
          name="lifeJackets"
          type="number"
          inputMode="numeric"
          min={0}
          max={BOAT_MAX_PASSENGERS}
          defaultValue={vehicle?.lifeJackets ?? ''}
          placeholder="12"
        />
      </Field>
    </>
  );
}
