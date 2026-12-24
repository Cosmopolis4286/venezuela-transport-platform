'use server';

import type {
  AssignTripRequest,
  CancelDepartureResult,
  DispatchDeparture,
  MovePassengersResult,
  SetDepartureDelayResult,
  SetServiceNoticeResult,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API checks `operations.dispatch`, the seat map and that nobody is on two trips at once;
// its refusals carry a reason that `failure` turns into Spanish.

/** Confirms that the carrier will operate this exact departure. */
export async function confirmDeparture(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest<DispatchDeparture>(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/confirm`,
      {
        method: 'POST',
        body: {
          scheduleId: text(form, 'scheduleId'),
          serviceDate: text(form, 'serviceDate'),
        },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Salida confirmada. Ya puede recibir reservas.' };
}

export async function assignTrip(_: FormState, form: FormData): Promise<FormState> {
  const body: AssignTripRequest = {
    scheduleId: text(form, 'scheduleId'),
    serviceDate: text(form, 'serviceDate'),
    vehicleId: text(form, 'vehicleId') || null,
    driverUserId: text(form, 'driverUserId') || null,
  };
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/assignment`,
      { method: 'PUT', body },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Elige un conductor del equipo y una fecha de hoy en adelante.',
    });
  }
  // «Asignar y confirmar»: one step when vehicle and driver are both set.
  if (text(form, 'intent') === 'confirm') {
    if (!body.vehicleId || !body.driverUserId) {
      refresh();
      return { error: 'Para confirmar elige un vehículo y un conductor.' };
    }
    try {
      await apiRequest<DispatchDeparture>(
        `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/confirm`,
        { method: 'POST', body: { scheduleId: body.scheduleId, serviceDate: body.serviceDate } },
      );
    } catch (error) {
      refresh();
      const state = failure(error);
      return {
        ...state,
        error: `Se guardó la asignación, pero no se pudo confirmar. ${state.error ?? ''}`.trim(),
      };
    }
    refresh();
    return { success: 'Asignada y confirmada. Ya puede recibir reservas.' };
  }
  refresh();
  return { success: 'Asignación guardada.' };
}

/** Cancels a whole departure: every held booking is released and every paid one refunded. */
export async function cancelDeparture(_: FormState, form: FormData): Promise<FormState> {
  let result: CancelDepartureResult;
  try {
    result = await apiRequest<CancelDepartureResult>(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/cancel`,
      {
        method: 'POST',
        body: {
          scheduleId: text(form, 'scheduleId'),
          serviceDate: text(form, 'serviceDate'),
          reason: text(form, 'reason'),
        },
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Explica a los pasajeros por qué se cancela (entre 5 y 300 caracteres).',
    });
  }
  refresh();
  return {
    success: `Salida cancelada: ${result.cancelledBookings} reservas canceladas, ${result.refundsDue} por reembolsar.`,
  };
}

/** "Sale con retraso" (ADR-142): minutes late (5 to 240), or 0 for back on time. */
export async function setDelay(_: FormState, form: FormData): Promise<FormState> {
  const minutes = Number(text(form, 'minutes'));
  let result: SetDepartureDelayResult;
  try {
    result = await apiRequest<SetDepartureDelayResult>(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/delay`,
      {
        method: 'POST',
        body: { tripId: text(form, 'tripId'), minutes, reason: text(form, 'reason') || null },
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Indica 0 (a su hora) o entre 5 y 240 minutos de retraso.',
    });
  }
  refresh();
  return {
    success: result.delay
      ? `Retraso anunciado: ${result.notified} pasajeros avisados.`
      : `Salida a su hora: ${result.notified} pasajeros avisados.`,
  };
}

/** A backup car (ADR-055): every passenger of a departure to another one of the route that day. */
export async function movePassengers(_: FormState, form: FormData): Promise<FormState> {
  const [scheduleId, serviceDate] = text(form, 'target').split('|');
  let result: MovePassengersResult;
  try {
    result = await apiRequest<MovePassengersResult>(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/move`,
      {
        method: 'POST',
        body: { fromTripId: text(form, 'fromTripId'), scheduleId, serviceDate },
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Elige otra salida de la misma ruta y del mismo día.',
    });
  }
  refresh();
  const skipped = result.skipped.length
    ? ` ${result.skipped.length} se quedan (ya abordaron o la otra salida no pasa por su parada).`
    : '';
  return { success: `${result.moved} reservas movidas; avisamos a cada pasajero.${skipped}` };
}

/** "Sin servicio" (ADR-058): a route is not running (reason) or runs again (empty). */
export async function setServiceNotice(_: FormState, form: FormData): Promise<FormState> {
  const reason = text(form, 'reason');
  const lift = text(form, 'lift') === 'true';
  let result: SetServiceNoticeResult;
  try {
    result = await apiRequest<SetServiceNoticeResult>(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/dispatch/service-notice`,
      {
        method: 'POST',
        body: { routeId: text(form, 'routeId'), reason: lift ? null : reason },
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Explica el motivo en pocas palabras (entre 5 y 200 caracteres).',
    });
  }
  refresh();
  return {
    success: result.serviceNotice
      ? `Aviso publicado. Avisamos a ${result.notified} pasajeros con boleto.`
      : 'La ruta vuelve a venderse.',
  };
}
