'use server';

import { NETWORK_UTC_OFFSET, type TaxiRide } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API checks that the ride is the caller's own and what can still be done with it.

/** A terminal ride (ADR-241): to or from a terminal with a taxi line. */
export async function requestTaxi(_: FormState, form: FormData): Promise<FormState> {
  let ride: TaxiRide;
  try {
    ride = await apiRequest<TaxiRide>('/me/taxi-rides', {
      method: 'POST',
      body: {
        kind: 'terminal',
        terminalStopId: text(form, 'terminalStopId'),
        direction: text(form, 'direction'),
        address: text(form, 'address'),
        passengers: Number(text(form, 'passengers')) || 1,
        contactPhone: text(form, 'contactPhone') || undefined,
        notes: text(form, 'notes') || undefined,
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: elige el terminal y escribe la dirección con al menos 5 letras.',
    });
  }
  redirect(`/portal/taxi/${ride.id}?new=1`);
}

/** A stretch ride (ADR-028): a taxi or motorcycle between two stops of a zone, now or later. */
export async function requestStretch(_: FormState, form: FormData): Promise<FormState> {
  const when = text(form, 'when');
  const day = text(form, 'day');
  const time = text(form, 'time');
  if (
    when === 'later' &&
    !(/^\d{4}-\d{2}-\d{2}$/.test(day) && /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
  ) {
    return { error: 'Elige el día y escribe la hora como 06:30.' };
  }
  let ride: TaxiRide;
  try {
    ride = await apiRequest<TaxiRide>('/me/taxi-rides', {
      method: 'POST',
      body: {
        kind: 'stretch',
        fromStopId: text(form, 'fromStopId'),
        toStopId: text(form, 'toStopId'),
        mode: text(form, 'mode'),
        scheduledFor:
          when === 'later'
            ? new Date(`${day}T${time}:00${NETWORK_UTC_OFFSET}`).toISOString()
            : undefined,
        address: text(form, 'address') || undefined,
        passengers: text(form, 'mode') === 'motorcycle' ? 1 : Number(text(form, 'passengers')) || 1,
        contactPhone: text(form, 'contactPhone') || undefined,
        notes: text(form, 'notes') || undefined,
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: la dirección, si la escribes, debe tener al menos 5 letras, y el teléfono debe ser válido.',
    });
  }
  redirect(`/portal/taxi/${ride.id}?new=1`);
}

export async function cancelTaxi(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/taxi-rides/${encodeURIComponent(text(form, 'rideId'))}/cancel`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Cancelamos tu taxi.' };
}

export async function rateTaxi(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/taxi-rides/${encodeURIComponent(text(form, 'rideId'))}/rate`, {
      method: 'POST',
      body: { rating: Number(text(form, 'rating')), comment: text(form, 'comment') || undefined },
    });
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Elige de 1 a 5 estrellas.' });
  }
  refresh();
  return { success: 'Gracias por calificar tu viaje.' };
}
