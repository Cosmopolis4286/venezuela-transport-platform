'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API restricts these routes to platform admins (ADR-028).

const PRODUCT_RULES = {
  VALIDATION_FAILED:
    'Revisa el paquete: dos paradas distintas de la zona, de 2 a 100 viajes, un precio mayor que cero y de 1 a 365 días de vigencia; el tope por viaje, si lo pones, mayor que cero.',
};

export async function createTripPackProduct(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/trip-pack-products', {
      method: 'POST',
      body: {
        zoneId: text(form, 'zoneId'),
        stopIds: [text(form, 'stopA'), text(form, 'stopB')],
        mode: text(form, 'mode'),
        trips: Number(text(form, 'trips')),
        price: text(form, 'price').replace(',', '.'),
        currency: text(form, 'currency'),
        validityDays: Number(text(form, 'validityDays')) || undefined,
        maxFare: text(form, 'maxFare').replace(',', '.') || null,
      },
    });
  } catch (error) {
    return failure(error, PRODUCT_RULES);
  }
  refresh();
  return { success: 'Paquete agregado al catálogo.' };
}

export async function setTripPackProductActive(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/trip-pack-products/${encodeURIComponent(text(form, 'productId'))}`, {
      method: 'PATCH',
      body: { active: text(form, 'active') === 'true' },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {};
}

const EDIT_RULES = {
  VALIDATION_FAILED:
    'Revisa los datos: de 2 a 100 viajes, un precio mayor que cero y de 1 a 365 días de vigencia; el tope por viaje, si lo pones, mayor que cero.',
};

/** Changes the terms of a product; packs already bought keep the terms they were sold with. */
export async function updateTripPackProduct(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/trip-pack-products/${encodeURIComponent(text(form, 'productId'))}`, {
      method: 'PATCH',
      body: {
        trips: Number(text(form, 'trips')),
        price: text(form, 'price').replace(',', '.'),
        validityDays: Number(text(form, 'validityDays')),
        maxFare: text(form, 'maxFare').replace(',', '.') || null,
      },
    });
  } catch (error) {
    return failure(error, EDIT_RULES);
  }
  refresh();
  return { success: 'Paquete actualizado.' };
}
