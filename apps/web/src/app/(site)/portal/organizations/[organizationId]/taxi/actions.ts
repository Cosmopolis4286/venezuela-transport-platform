'use server';

import type {
  AssignTaxiRideRequest,
  Currency,
  OnDemandMode,
  ReplaceOnDemandFaresRequest,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API checks `routes.manage` for the terminals and `operations.dispatch` for rides.

const taxiPath = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/taxi`;

function taxiFailure(error: unknown): FormState {
  return failure(error, {
    VALIDATION_FAILED: 'Revisa los datos: elige un conductor y escribe una tarifa mayor que cero.',
  });
}

export async function saveTaxiTerminals(_: FormState, form: FormData): Promise<FormState> {
  const stopIds = form.getAll('stopId').map(String);
  try {
    await apiRequest(`${taxiPath(form)}/terminals`, { method: 'PUT', body: { stopIds } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Terminales guardados.' };
}

/** The public map of available drivers near the terminals (ADR-063). */
export async function setAvailabilityMap(_: FormState, form: FormData): Promise<FormState> {
  const on = text(form, 'on') === 'true';
  try {
    await apiRequest(`${taxiPath(form)}/availability-map`, { method: 'PUT', body: { on } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {
    success: on
      ? 'Los pasajeros ya ven cuántos de tus conductores están disponibles cerca de los terminales.'
      : 'Ya no se muestra la disponibilidad de tus conductores.',
  };
}

export async function assignTaxiRide(_: FormState, form: FormData): Promise<FormState> {
  // Stretch rides have no fare fields: the line's fixed fare for the stretch applies.
  const fareAmount = text(form, 'fareAmount').replace(',', '.');
  const body: AssignTaxiRideRequest = {
    driverUserId: text(form, 'driverUserId'),
    vehicleId: text(form, 'vehicleId'),
    ...(fareAmount ? { fareAmount, fareCurrency: text(form, 'fareCurrency') as Currency } : {}),
  };
  try {
    await apiRequest(`${taxiPath(form)}/rides/${encodeURIComponent(text(form, 'rideId'))}/assign`, {
      method: 'POST',
      body,
    });
  } catch (error) {
    return taxiFailure(error);
  }
  refresh();
  return { success: 'Viaje asignado.' };
}

export async function releaseTaxiRide(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${taxiPath(form)}/rides/${encodeURIComponent(text(form, 'rideId'))}/release`,
      { method: 'POST' },
    );
  } catch (error) {
    return taxiFailure(error);
  }
  refresh();
  return { success: 'Viaje liberado: vuelve a las solicitudes.' };
}

/**
 * Rows `a:N`, `b:N`, `amount:N`, `currency:N` (N need not be consecutive: rows can be added and
 * removed in the form); a row without both stops and an amount is dropped.
 */
export async function saveStretchFares(_: FormState, form: FormData): Promise<FormState> {
  const mode = text(form, 'mode') as OnDemandMode;
  const fares: ReplaceOnDemandFaresRequest['fares'] = [];
  // The form row each fare came from, to point API errors at the right fields.
  const rowOf: number[] = [];
  const incomplete: Record<string, string> = {};
  const rows = [...form.keys()]
    .map((key) => /^a:(\d+)$/.exec(key)?.[1])
    .filter((n): n is string => n !== undefined)
    .map(Number)
    .sort((x, y) => x - y);
  for (const i of rows) {
    const a = text(form, `a:${i}`);
    const b = text(form, `b:${i}`);
    const amount = text(form, `amount:${i}`).replace(',', '.');
    // A row left blank is just not sent; one half filled is an error, never dropped silently.
    if (!a && !b && !amount) continue;
    if (!a || !b || !amount) {
      incomplete[a ? (b ? `amount:${i}` : `b:${i}`) : `a:${i}`] = !a
        ? 'Elige la primera parada.'
        : !b
          ? 'Elige la segunda parada.'
          : 'Escribe la tarifa.';
      continue;
    }
    fares.push({
      stopIds: [a, b],
      mode,
      amount,
      currency: text(form, `currency:${i}`) as Currency,
    });
    rowOf.push(i);
  }
  if (Object.keys(incomplete).length) {
    return {
      error: 'Hay tramos a medio llenar: completa los campos marcados o quita el tramo con la X.',
      fieldErrors: incomplete,
    };
  }
  // Saving replaces every fare: dropping all or most of them needs an explicit confirmation.
  const existing = Number(text(form, 'existing')) || 0;
  if (fares.length * 2 < existing && form.get('confirmShrink') !== 'on') {
    return {
      error: `Vas a quitar ${existing - fares.length} de ${existing} tarifas. Marca «Confirmo quitar las tarifas» y guarda otra vez.`,
      fieldErrors: { confirmShrink: 'Marca la casilla para confirmar.' },
    };
  }
  try {
    await apiRequest(`${taxiPath(form)}/stretch-fares`, {
      method: 'PUT',
      body: {
        fares,
        expectedVersion: text(form, 'version') || undefined,
        confirmFarFromOfficial: form.get('confirmFarFromOfficial') === 'on',
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.reason === 'FARE_FAR_FROM_OFFICIAL') {
      return {
        error:
          'Alguna tarifa se aparta más de 50 % de la tarifa oficial de su tramo. Revisa los montos (¿falta o sobra un cero?). Si son correctos, marca «Confirmo estas tarifas» y guarda otra vez.',
        fieldErrors: { confirmFarFromOfficial: 'Marca la casilla para confirmar.' },
      };
    }
    const state = failure(error, {
      VALIDATION_FAILED:
        'Revisa las tarifas: dos paradas distintas, montos mayores que cero con hasta dos decimales, y un solo monto por tramo.',
    });
    // `fares.2.amount` → the `amount:<row>` field of the row it came from.
    const fieldErrors: Record<string, string> = {};
    for (const [field, message] of Object.entries(state.fieldErrors ?? {})) {
      const match = /^fares\.(\d+)\.(stopIds|amount|currency)/.exec(field);
      const row = match ? rowOf[Number(match[1])] : undefined;
      if (match && row !== undefined) {
        fieldErrors[match[2] === 'stopIds' ? `a:${row}` : `${match[2]}:${row}`] = message;
      }
    }
    return { ...state, fieldErrors };
  }
  refresh();
  return { success: 'Tarifas guardadas.' };
}
