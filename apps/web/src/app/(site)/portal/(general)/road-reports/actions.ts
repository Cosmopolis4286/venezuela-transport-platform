'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED: 'Revisa el lugar (mínimo 3 letras) y la categoría.',
  NOT_FOUND: 'El reporte ya no existe.',
  ROAD_REPORT_NOT_ELIGIBLE:
    'Solo puedes reportar si estás viajando o viajaste en las últimas 48 horas con una reserva confirmada.',
  ROAD_REPORT_ROUTE_NOT_TRAVELLED: 'Elige una de las rutas de tu viaje reciente.',
  ROAD_REPORT_CONFIRM_NOT_ELIGIBLE:
    'Solo confirman quienes viajan por esa ruta o viajaron por ella en las últimas 48 horas.',
};

export async function createRoadReport(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/me/road-reports', {
      method: 'POST',
      body: {
        category: text(form, 'category'),
        place: text(form, 'place'),
        note: text(form, 'note') || undefined,
        routeId: text(form, 'routeId') || undefined,
      },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return {
    success: 'Reporte enviado. Aparece como «sin verificar» hasta que el equipo lo revise.',
  };
}

export async function confirmRoadReport(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/road-reports/${encodeURIComponent(text(form, 'reportId'))}/confirm`, {
      method: 'POST',
      body: { kind: text(form, 'kind') },
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Gracias, anotamos tu respuesta.' };
}
