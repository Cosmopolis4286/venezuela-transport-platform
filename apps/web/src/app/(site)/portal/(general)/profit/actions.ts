'use server';

import { randomUUID } from 'node:crypto';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API checks that the ride is the caller's own (ADR-198): it is a private book.

const RULES = {
  VALIDATION_FAILED:
    'Revisa la carrera: un monto mayor que cero, pasajeros de 1 a 60, y una fecha que no sea futura.',
};

export async function addOwnRide(_: FormState, form: FormData): Promise<FormState> {
  const passengers = text(form, 'passengers');
  try {
    await apiRequest('/me/own-rides', {
      method: 'POST',
      body: {
        clientId: randomUUID(),
        mode: text(form, 'mode'),
        amount: text(form, 'amount').replace(',', '.'),
        currency: text(form, 'currency'),
        passengers: passengers ? Number(passengers) : undefined,
        paymentMethod: text(form, 'paymentMethod'),
        occurredOn: text(form, 'occurredOn') || undefined,
        note: text(form, 'note') || undefined,
      },
    });
  } catch (error) {
    return failure(error, RULES);
  }
  refresh();
  return { success: 'Carrera anotada en tus cuentas.' };
}

export async function voidOwnRide(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/own-rides/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Carrera borrada.' };
}
