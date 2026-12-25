'use server';

import { refresh } from 'next/cache';
import {
  COLLECTION_REQUEST_NOTE_MAX,
  COLLECTION_REQUEST_NOTE_MIN,
  MAX_BULK_CONFIRM,
  PAYMENT_ACCOUNT_FIELDS,
  PAYMENT_METHODS,
  paymentAccountProblem,
  type PaymentMethod,
} from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// An operator that collects its own payments (ADR-027). The API checks `finance.manage`.

const org = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}`;

const methodOf = (form: FormData): PaymentMethod => {
  const method = text(form, 'method') as PaymentMethod;
  if (!PAYMENT_METHODS.includes(method)) throw new Error(`Unknown payment method ${method}`);
  return method;
};

export async function saveOwnAccount(_: FormState, form: FormData): Promise<FormState> {
  const method = methodOf(form);
  const fields = Object.fromEntries(
    PAYMENT_ACCOUNT_FIELDS[method].map(({ key }) => [key, text(form, key)]),
  );
  // The same rules as the API, so the message names the field that is wrong.
  const problem = paymentAccountProblem(method, fields);
  if (problem) return { error: problem };
  try {
    await apiRequest(`${org(form)}/payment-accounts/${method}`, {
      method: 'PUT',
      body: { fields, active: form.get('active') === 'on' },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Completa todos los datos de la cuenta (hasta 120 caracteres cada uno).',
    });
  }
  refresh();
  return { success: 'Cuenta guardada.' };
}

export async function removeOwnAccount(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${org(form)}/payment-accounts/${methodOf(form)}`, { method: 'DELETE' });
  } catch (error) {
    return failure(error, {});
  }
  refresh();
  return { success: 'Cuenta eliminada: ese método ya no se ofrece.' };
}

/** The organization stops offering a method the platform released, or offers it again (ADR-110). */
export async function chooseOwnMethod(_: FormState, form: FormData): Promise<FormState> {
  const use = form.get('use') === 'true';
  try {
    await apiRequest(`${org(form)}/payment-methods/${methodOf(form)}`, {
      method: 'PUT',
      body: { use },
    });
  } catch (error) {
    return failure(error, {});
  }
  refresh();
  return { success: use ? 'Método activado.' : 'Método apagado: tu empresa ya no lo ofrece.' };
}

export async function confirmOwnPayment(_: FormState, form: FormData): Promise<FormState> {
  const receivedAmount = text(form, 'receivedAmount').replace(',', '.');
  try {
    await apiRequest(
      `${org(form)}/payments/${encodeURIComponent(text(form, 'paymentId'))}/confirm`,
      { method: 'POST', body: receivedAmount ? { receivedAmount } : {} },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'El monto recibido debe ser un número con hasta dos decimales.',
    });
  }
  refresh();
  return { success: 'Pago confirmado.' };
}

/** «Conciliar con el banco» (ADR-285): confirms, one by one, the payments that matched. */
export async function confirmOwnMatching(_: FormState, form: FormData): Promise<FormState> {
  const ids = form.getAll('paymentId').map(String).slice(0, MAX_BULK_CONFIRM);
  let confirmed = 0;
  for (const id of ids) {
    try {
      await apiRequest(`${org(form)}/payments/${encodeURIComponent(id)}/confirm`, {
        method: 'POST',
        body: {},
      });
      confirmed += 1;
    } catch {
      // Left in the list: the person sees it and decides.
    }
  }
  refresh();
  return confirmed === ids.length
    ? { success: `${confirmed} pagos confirmados.` }
    : {
        error: `Se confirmaron ${confirmed} de ${ids.length}. Los demás siguen en la lista: revísalos uno por uno.`,
      };
}

export async function rejectOwnPayment(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${org(form)}/payments/${encodeURIComponent(text(form, 'paymentId'))}/reject`,
      { method: 'POST', body: { reason: text(form, 'reason') } },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Explica al pasajero por qué (entre 3 y 300 caracteres).',
    });
  }
  refresh();
  return { success: 'Pago rechazado; avisamos al pasajero.' };
}

export async function markOwnRefunded(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${org(form)}/refunds/${encodeURIComponent(text(form, 'paymentId'))}`, {
      method: 'POST',
      body: { reference: text(form, 'reference') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Escribe la referencia de la transferencia con la que devolviste el dinero.',
    });
  }
  refresh();
  return { success: 'Reembolso registrado; avisamos al pasajero.' };
}

const REQUEST_MESSAGES = {
  VALIDATION_FAILED: `Cuéntale a VTP por qué (entre ${COLLECTION_REQUEST_NOTE_MIN} y ${COLLECTION_REQUEST_NOTE_MAX} caracteres).`,
};

/** Asks the platform to let the organization collect in its own accounts (ADR-192). */
export async function requestOwnCollection(_: FormState, form: FormData): Promise<FormState> {
  const note = text(form, 'note');
  if (note.length < COLLECTION_REQUEST_NOTE_MIN)
    return { error: REQUEST_MESSAGES.VALIDATION_FAILED };
  try {
    await apiRequest(`${org(form)}/collection-requests`, { method: 'POST', body: { note } });
  } catch (error) {
    return failure(error, REQUEST_MESSAGES);
  }
  refresh();
  return { success: 'Solicitud enviada. VTP la revisará y verás la respuesta aquí.' };
}

export async function cancelOwnCollectionRequest(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${org(form)}/collection-requests/${encodeURIComponent(text(form, 'requestId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error, {});
  }
  refresh();
  return { success: 'Solicitud cancelada.' };
}
