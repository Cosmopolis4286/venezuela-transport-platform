import {
  VEHICLE_AVAILABILITY_LABELS,
  VEHICLE_DOCUMENT_KINDS,
  VEHICLE_DOCUMENT_LABELS,
  type FleetVehicle,
  type VehicleDocumentKind,
  type VehicleDocumentStatus,
} from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';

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
  if (!vehicle.active) return <Badge variant="secondary">Inactivo</Badge>;
  if (vehicle.availability === 'available') return <Badge variant="success">Operativo</Badge>;
  return <Badge variant="destructive">{VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}</Badge>;
}

/** Three traffic-light chips: certificate, insurance and permit (grey when not registered). */
export function DocumentChips({ vehicle }: { vehicle: FleetVehicle }) {
  return (
    <span className="flex flex-wrap gap-1">
      {VEHICLE_DOCUMENT_KINDS.map((kind) => {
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
