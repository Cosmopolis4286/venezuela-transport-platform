import { TriangleAlert } from 'lucide-react';
import { vehicleName, type TripSummary } from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';
import { missingAssignment, tripState, type TripState } from '@/lib/trips';

type Progress = Pick<TripSummary, 'departedAt' | 'arrivedAt' | 'cancellation'>;

/** The badge of one departure, in the singular: "Por salir", "En ruta"… */
const STATE_BADGE: Record<
  TripState,
  { label: string; variant: 'outline' | 'teal' | 'secondary' | 'destructive' }
> = {
  upcoming: { label: 'Por salir', variant: 'outline' },
  enroute: { label: 'En ruta', variant: 'teal' },
  arrived: { label: 'Llegó', variant: 'secondary' },
  cancelled: { label: 'Cancelada', variant: 'destructive' },
};

export function TripStateBadge({ trip }: { trip: Progress }) {
  const { label, variant } = STATE_BADGE[tripState(trip)];
  return <Badge variant={variant}>{label}</Badge>;
}

const driverText = (driver: NonNullable<TripSummary['driver']>) =>
  [driver.firstName, driver.lastName].filter(Boolean).join(' ') || 'sin nombre';

/**
 * "Vehículo AB123CD · Conductor: Ana Pérez". A departure that has not left and lacks its car or
 * its driver says so in amber, with a warning icon, instead of a flat "Sin vehículo".
 */
export function AssignmentLine({
  trip,
}: {
  trip: Progress & Pick<TripSummary, 'vehicle' | 'driver'>;
}) {
  const missing = missingAssignment(trip);
  if (missing.length === 0) {
    return (
      <span>
        {trip.vehicle ? `Vehículo ${vehicleName(trip.vehicle)}` : 'Sin vehículo'}
        {' · '}
        {trip.driver ? `Conductor: ${driverText(trip.driver)}` : 'sin conductor'}
      </span>
    );
  }
  return (
    <>
      {trip.vehicle ? <span>Vehículo {vehicleName(trip.vehicle)}</span> : null}
      {trip.driver ? <span>Conductor: {driverText(trip.driver)}</span> : null}
      <span className="inline-flex items-center gap-1 font-medium text-warning">
        <TriangleAlert aria-hidden className="h-3.5 w-3.5" />
        Falta {missing.map((m) => (m === 'vehicle' ? 'vehículo' : 'conductor')).join(' y ')}
      </span>
    </>
  );
}
