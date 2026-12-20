'use server';

import type {
  SetVehicleAvailabilityRequest,
  VehicleAvailability,
  VehicleInput,
  TransportMode,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API checks `fleet.manage` and validates the plate (its message is in Spanish); a repeated
// plate comes back with a reason that `failure` turns into Spanish.

const vehiclesPath = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/vehicles`;

export async function createVehicle(_: FormState, form: FormData): Promise<FormState> {
  const body: VehicleInput = {
    plate: text(form, 'plate'),
    label: text(form, 'label') || null,
    seatLayoutId: text(form, 'seatLayoutId') || null,
    // Asked only of organizations that run more than one kind of vehicle.
    ...(text(form, 'mode') ? { mode: text(form, 'mode') as TransportMode } : {}),
  };
  try {
    await apiRequest(vehiclesPath(form), { method: 'POST', body });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Vehículo agregado.' };
}

export async function updateVehicle(_: FormState, form: FormData): Promise<FormState> {
  const body: Partial<VehicleInput> = {
    label: text(form, 'label') || null,
    seatLayoutId: text(form, 'seatLayoutId') || null,
    active: form.get('active') === 'on',
  };
  try {
    await apiRequest(`${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}`, {
      method: 'PATCH',
      body,
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Vehículo guardado.' };
}

/** Dispatchers mark a vehicle broken down, in maintenance or available again (ADR-146). */
export async function setVehicleAvailability(_: FormState, form: FormData): Promise<FormState> {
  const body: SetVehicleAvailabilityRequest = {
    availability: text(form, 'availability') as VehicleAvailability,
    note: text(form, 'note') || null,
  };
  try {
    await apiRequest(
      `${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}/availability`,
      { method: 'PUT', body },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe qué le pasó al vehículo (hasta 300 letras).',
    });
  }
  refresh();
  return { success: 'Estado del vehículo guardado.' };
}

const documentPath = (form: FormData) =>
  `${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}/documents/${encodeURIComponent(text(form, 'kind'))}`;

export async function saveVehicleDocument(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(documentPath(form), {
      method: 'PUT',
      body: { number: text(form, 'number'), expiresOn: text(form, 'expiresOn') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe el número del documento y su fecha de vencimiento.',
    });
  }
  refresh();
  return { success: 'Documento guardado.' };
}

/** The scan or photo of a registered paper (JPG, PNG or PDF; the API checks the content). */
export async function uploadVehicleDocumentFile(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0)
    return { error: 'Elige el archivo del documento.' };
  const body = new FormData();
  body.set('file', file, file.name);
  try {
    await apiRequest(`${documentPath(form)}/file`, { method: 'PUT', body });
  } catch (error) {
    return failure(error, {
      PAYLOAD_TOO_LARGE: 'El archivo es muy grande: usa una foto más liviana o un PDF más pequeño.',
      VALIDATION_FAILED: 'Sube una foto JPG, PNG o un PDF.',
    });
  }
  refresh();
  return { success: 'Archivo guardado.' };
}

export async function removeVehicleDocument(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(documentPath(form), { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Documento quitado.' };
}

/** A new sticker for the vehicle; the old one stops working (ADR-088). */
export async function rotateVehicleSticker(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/credentials/vehicles/${encodeURIComponent(text(form, 'vehicleId'))}/rotate`,
      { method: 'POST' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Pegatina nueva lista: imprímela y pégala; la anterior ya no vale.' };
}
