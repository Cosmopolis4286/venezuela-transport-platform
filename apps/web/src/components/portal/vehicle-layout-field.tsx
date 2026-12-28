'use client';

import {
  VEHICLE_BODY_LABELS,
  effectiveBody,
  type SeatLayout,
  type TransportMode,
  type VehicleBody,
} from '@vtp/shared-types';
import { useState } from 'react';
import { SeatLayoutView } from '@/components/portal/seat-layout-editor';
import { Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';

/** Shapes that fit each kind of unit: what the selector recommends first. */
export const BODIES_FOR_MODE: Partial<Record<TransportMode, readonly VehicleBody[]>> = {
  car: ['car', 'suv', 'van'],
  bus: ['bus', 'van'],
};

/**
 * «Mapa de puestos» of a vehicle (ADR-346): the maps that fit the unit come first, and the one
 * chosen is drawn right below as it will look to passengers, so nobody attaches a bus map to a car
 * by mistake. The field is named `seatLayoutId`, as the vehicle forms expect.
 */
export function VehicleLayoutField({
  layouts,
  current,
  mode,
}: {
  layouts: SeatLayout[];
  current: string;
  mode: TransportMode;
}) {
  const [selected, setSelected] = useState(current);
  const fits = BODIES_FOR_MODE[mode] ?? [];
  const recommended = layouts.filter((l) => fits.includes(effectiveBody(l)));
  const others = layouts.filter((l) => !fits.includes(effectiveBody(l)));
  const chosen = layouts.find((l) => l.id === selected);
  const option = (layout: SeatLayout) => (
    <option key={layout.id} value={layout.id}>
      {layout.name} ({layout.capacity} puestos · {VEHICLE_BODY_LABELS[effectiveBody(layout)]})
    </option>
  );
  return (
    <div className="flex flex-col gap-3 sm:col-span-2">
      <Field label="Mapa de puestos" htmlFor="seatLayoutId">
        <Select
          id="seatLayoutId"
          name="seatLayoutId"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Sin mapa (cualquier salida)</option>
          {recommended.length && others.length ? (
            <optgroup label="Recomendados para esta unidad">{recommended.map(option)}</optgroup>
          ) : (
            recommended.map(option)
          )}
          {recommended.length && others.length ? (
            <optgroup label="Otros mapas">{others.map(option)}</optgroup>
          ) : (
            others.map(option)
          )}
        </Select>
      </Field>
      {chosen ? (
        <div className="flex flex-wrap items-start gap-4">
          <SeatLayoutView layout={chosen} />
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">{chosen.name}</span>: {chosen.capacity}{' '}
              puestos para vender, forma de{' '}
              {VEHICLE_BODY_LABELS[effectiveBody(chosen)].toLowerCase()}.
            </p>
            {fits.length && !fits.includes(effectiveBody(chosen)) ? (
              <p className="text-amber-700 dark:text-amber-400">
                Ojo: este mapa tiene forma de{' '}
                {VEHICLE_BODY_LABELS[effectiveBody(chosen)].toLowerCase()}, no de la unidad. Revisa
                que sea el correcto.
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Sin mapa, la unidad toma cualquier salida y los pasajeros ven los asientos dibujados según
          la capacidad de la salida.
        </p>
      )}
    </div>
  );
}
