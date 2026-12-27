'use server';

import { PAYOUT_METHODS, type PayoutMethod } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Revisa los datos: escribe la referencia o el motivo.',
  ADVANCE_WRONG_STATE: 'Este adelanto ya cambió de estado. Se recargó la pantalla.',
  ADVANCE_PAYMENT_EXCEEDS: 'El pago es mayor que lo que falta por devolver.',
};

const id = (form: FormData, key = 'advanceId') => encodeURIComponent(text(form, key));

/** Approves or rejects a driver's request for an advance (ADR-310). */
export async function reviewAdvance(_: FormState, form: FormData): Promise<FormState> {
  const approve = text(form, 'decision') === 'approve';
  try {
    await apiRequest(`/admin/advances/${id(form)}/${approve ? 'approve' : 'reject'}`, {
      method: 'POST',
      ...(approve ? {} : { body: { reason: text(form, 'reason') } }),
    });
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      VALIDATION_FAILED: 'Para rechazarlo, escribe el motivo (lo verá el conductor).',
    });
  }
  refresh();
  return {
    success: approve
      ? 'Aprobado. Ahora transfiere el dinero y registra la referencia.'
      : 'Rechazado; avisamos al conductor.',
  };
}

/** Finance transferred the advance: from now the driver owes it. */
export async function markAdvanceSent(_: FormState, form: FormData): Promise<FormState> {
  const method = text(form, 'method') as PayoutMethod;
  try {
    await apiRequest(`/admin/advances/${id(form)}/sent`, {
      method: 'POST',
      body: {
        method: PAYOUT_METHODS.includes(method) ? method : 'pago_movil',
        reference: text(form, 'reference'),
      },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success: 'Adelanto entregado; avisamos al conductor. Se descuenta de sus pagos semanales.',
  };
}

/** The driver reported a payment of the advance: the money arrived, or it did not. */
export async function reviewAdvancePayment(_: FormState, form: FormData): Promise<FormState> {
  const confirm = text(form, 'decision') === 'confirm';
  try {
    await apiRequest(
      `/admin/advances/${id(form)}/payments/${id(form, 'reportId')}/${confirm ? 'confirm' : 'reject'}`,
      { method: 'POST', ...(confirm ? {} : { body: { reason: text(form, 'reason') } }) },
    );
  } catch (error) {
    return failure(error, {
      ...MESSAGES,
      VALIDATION_FAILED: 'Para rechazarlo, escribe el motivo (lo verá el conductor).',
    });
  }
  refresh();
  return {
    success: confirm ? 'Pago confirmado y descontado.' : 'Pago rechazado; avisamos al conductor.',
  };
}
