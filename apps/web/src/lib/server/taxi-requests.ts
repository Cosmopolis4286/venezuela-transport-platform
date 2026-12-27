import 'server-only';
import { NETWORK_UTC_OFFSET, type TaxiRide } from '@vtp/shared-types';
import { apiRequest } from './api';
import { text } from './form-actions';

/** «Para más tarde» needs a day and an HH:MM time; «Ahora» needs neither. */
export function stretchWhenValid(form: FormData): boolean {
  if (text(form, 'when') !== 'later') return true;
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(text(form, 'day')) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(text(form, 'time'))
  );
}

/** Asks for a stretch ride (ADR-028) with the caller's session, a guest's or an account's. */
export function createStretchRide(form: FormData): Promise<TaxiRide> {
  const later = text(form, 'when') === 'later';
  return apiRequest<TaxiRide>('/me/taxi-rides', {
    method: 'POST',
    body: {
      kind: 'stretch',
      fromStopId: text(form, 'fromStopId'),
      toStopId: text(form, 'toStopId'),
      mode: text(form, 'mode'),
      scheduledFor: later
        ? new Date(
            `${text(form, 'day')}T${text(form, 'time')}:00${NETWORK_UTC_OFFSET}`,
          ).toISOString()
        : undefined,
      address: text(form, 'address') || undefined,
      passengers: text(form, 'mode') === 'motorcycle' ? 1 : Number(text(form, 'passengers')) || 1,
      contactPhone: text(form, 'contactPhone') || undefined,
      notes: text(form, 'notes') || undefined,
    },
  });
}
