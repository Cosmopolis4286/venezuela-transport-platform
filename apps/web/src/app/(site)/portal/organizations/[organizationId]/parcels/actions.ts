'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const base = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/parcels`;

const MESSAGES = {
  VALIDATION_FAILED: 'Revisa los datos: nombres, teléfonos, descripción y un monto mayor que cero.',
  CONFLICT: 'La encomienda ya cambió de estado: actualiza la lista.',
};

/** Registers a parcel and creates/links its scheduled departure. */
export async function createParcel(_: FormState, form: FormData): Promise<FormState> {
  const [routeId, scheduleId, fromStopId, toStopId] = text(form, 'departure').split('|');
  try {
    await apiRequest(base(form), {
      method: 'POST',
      body: {
        routeId,
        scheduleId,
        serviceDate: text(form, 'serviceDate'),
        fromStopId,
        toStopId,
        senderName: text(form, 'senderName'),
        senderPhone: text(form, 'senderPhone'),
        receiverName: text(form, 'receiverName'),
        receiverPhone: text(form, 'receiverPhone'),
        description: text(form, 'description'),
        size: text(form, 'size'),
        amount: text(form, 'amount'),
        currency: text(form, 'currency'),
        payer: text(form, 'payer'),
      },
    });
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      NOT_FOUND: 'No encontramos esa salida. Verifica que el horario opere en la fecha elegida.',
      CONFLICT: 'La salida ya pasó o no está disponible. Selecciona otra fecha u horario.',
    });
  }
  refresh();
  return {
    success: 'Encomienda vinculada a la salida. Dale al remitente el código de seguimiento.',
  };
}

export async function moveParcel(_: FormState, form: FormData): Promise<FormState> {
  const to = text(form, 'to');
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'parcelId'))}/move`, {
      method: 'POST',
      body: { to, ...(to === 'cancelled' ? { reason: text(form, 'reason') } : {}) },
    });
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      VALIDATION_FAILED: 'Escribe por qué se cancela (mínimo 3 letras).',
    });
  }
  refresh();
  return {
    success:
      to === 'in_transit'
        ? 'Marcada como en camino.'
        : to === 'arrived'
          ? 'Marcada como llegada al destino.'
          : 'Encomienda cancelada.',
  };
}

export async function deliverParcel(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'parcelId'))}/deliver`, {
      method: 'POST',
      body: { pin: text(form, 'pin') },
    });
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      VALIDATION_FAILED: 'El PIN no coincide. Pídeselo al destinatario (4 dígitos).',
    });
  }
  refresh();
  return { success: 'Entregada. Si el destinatario paga, cóbrale ahora.' };
}

/** Records the actual collection of the parcel charge. */
export async function collectParcel(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${base(form)}/${encodeURIComponent(text(form, 'parcelId'))}/collect`, {
      method: 'POST',
      body: {},
    });
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      CONFLICT: 'El cobro ya fue registrado o la encomienda fue cancelada. Actualiza la lista.',
    });
  }
  refresh();
  return { success: 'Cobro registrado.' };
}
