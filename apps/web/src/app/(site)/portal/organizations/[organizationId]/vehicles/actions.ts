'use server';

import {
  SEAT_LAYOUT_PRESETS,
  SEAT_LAYOUT_PRESET_LABELS,
  normalizeAmenities,
  presetLayout,
  type SeatLayout,
  type SeatLayoutPreset,
  type SetVehicleAvailabilityRequest,
  type VehicleImportResult,
  type VehicleAvailability,
  type VehicleInput,
  type TransportMode,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';
import { parseVehicleCsv } from '@/lib/vehicle-csv';

// The API checks `fleet.manage` and validates the plate (its message is in Spanish); a repeated
// plate comes back with a reason that `failure` turns into Spanish.

const vehiclesPath = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/vehicles`;

/**
 * Brand, model, color and year are optional; empty fields clear them. Boats also carry their
 * passenger capacity and life jackets (ADR-202); the fields are empty (so null) for other vehicles.
 */
function details(
  form: FormData,
): Pick<
  VehicleInput,
  | 'brand'
  | 'model'
  | 'color'
  | 'partnerName'
  | 'year'
  | 'passengerCapacity'
  | 'lifeJackets'
  | 'amenities'
> {
  const number = (name: string) => (text(form, name) ? Number(text(form, name)) : null);
  return {
    brand: text(form, 'brand') || null,
    model: text(form, 'model') || null,
    color: text(form, 'color') || null,
    partnerName: text(form, 'partnerName') || null,
    year: number('year'),
    passengerCapacity: number('passengerCapacity'),
    lifeJackets: number('lifeJackets'),
    // Ticked boxes only: unticking all of them clears the list.
    amenities: normalizeAmenities(form.getAll('amenities')),
  };
}

export async function createVehicle(_: FormState, form: FormData): Promise<FormState> {
  const body: VehicleInput = {
    plate: text(form, 'plate'),
    label: text(form, 'label') || null,
    seatLayoutId: text(form, 'seatLayoutId') || null,
    ...details(form),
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
    ...details(form),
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

/**
 * «Usar la plantilla…» on a vehicle (ADR-344): takes the company's map made from that template, or
 * makes it first, and attaches it to the unit in one step. A second tap reuses the same map.
 */
export async function attachSeatTemplate(_: FormState, form: FormData): Promise<FormState> {
  const preset = text(form, 'preset') as SeatLayoutPreset;
  if (!(SEAT_LAYOUT_PRESETS as readonly string[]).includes(preset)) {
    return { error: 'Esa plantilla no existe. Recarga la página.' };
  }
  const base = `/organizations/${encodeURIComponent(text(form, 'organizationId'))}`;
  try {
    const template = presetLayout(preset);
    const existing = (await apiRequest<SeatLayout[]>(`${base}/seat-layouts`)).find(
      (layout) => layout.name === template.name,
    );
    const layout =
      existing ??
      (await apiRequest<SeatLayout>(`${base}/seat-layouts`, { method: 'POST', body: template }));
    await apiRequest(`${base}/vehicles/${encodeURIComponent(text(form, 'vehicleId'))}`, {
      method: 'PATCH',
      body: { seatLayoutId: layout.id },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: `Listo: la unidad usa «${SEAT_LAYOUT_PRESET_LABELS[preset]}».` };
}

/** Retires a vehicle from the fleet keeping its history, or brings it back (ADR-196). */
export async function archiveVehicle(_: FormState, form: FormData): Promise<FormState> {
  const archived = text(form, 'archived') === 'true';
  try {
    await apiRequest(`${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}`, {
      method: 'PATCH',
      body: { archived },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {
    success: archived
      ? 'Vehículo archivado: ya no sale en la lista, pero guarda su historial.'
      : 'Vehículo restaurado. Está inactivo: márcalo «Activo» cuando vuelva a operar.',
  };
}

/** A fleet saved as CSV, pasted or uploaded: each line is created or reported on its own (ADR-196). */
export async function importVehicles(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  const source = file instanceof File && file.size > 0 ? await file.text() : text(form, 'csv');
  if (!source.trim()) return { error: 'Elige un archivo CSV o pega la lista.' };
  const { rows, problems } = parseVehicleCsv(source);
  if (rows.length === 0) return { error: problems[0] ?? 'No encontramos vehículos en la lista.' };
  let result: VehicleImportResult;
  try {
    result = await apiRequest<VehicleImportResult>(`${vehiclesPath(form)}/import`, {
      method: 'POST',
      body: { rows },
    });
  } catch (error) {
    return failure(error);
  }
  const left = [
    ...problems,
    ...result.lines
      .filter((line) => line.status !== 'created')
      .map((line) => `${line.plate}: ${line.message ?? 'no se agregó'}`),
  ];
  refresh();
  const summary = `Se agregaron ${result.created} de ${rows.length} vehículos.`;
  const detail = left.length
    ? ` Revisa: ${left.slice(0, 5).join(' · ')}${left.length > 5 ? ` · y ${left.length - 5} más` : ''}`
    : '';
  return result.created > 0 ? { success: summary + detail } : { error: summary + detail };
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

/**
 * The paper in one step: number and last valid day, and the scan or photo when one is chosen
 * (ADR-195). The two API calls stay separate; if the file fails the data is already saved.
 */
export async function saveVehiclePaper(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  const hasFile = file instanceof File && file.size > 0;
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
  if (hasFile) {
    const body = new FormData();
    body.set('file', file, file.name);
    try {
      await apiRequest(`${documentPath(form)}/file`, { method: 'PUT', body });
    } catch (error) {
      refresh();
      const problem = failure(error, {
        PAYLOAD_TOO_LARGE:
          'El archivo es muy grande: usa una foto más liviana o un PDF más pequeño.',
        VALIDATION_FAILED: 'Sube una foto JPG, PNG o un PDF.',
      });
      return { error: `Se guardó el documento, pero el archivo no: ${problem.error ?? ''}`.trim() };
    }
  }
  refresh();
  return { success: hasFile ? 'Documento y archivo guardados.' : 'Documento guardado.' };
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

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const expensePath = (form: FormData) =>
  `${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}/expenses`;

/** What the company spent on the vehicle (ADR-290); the API checks `finance.manage`. */
export async function addVehicleExpense(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(expensePath(form), {
      method: 'POST',
      body: {
        kind: text(form, 'kind'),
        amount: text(form, 'amount').replace(',', '.'),
        currency: text(form, 'currency'),
        spentOn: text(form, 'spentOn'),
        ...(text(form, 'note') ? { note: text(form, 'note') } : {}),
        // «none» says it repeats no cost a driver shared; a cost chosen from the list is linked, and
        // the reason is needed when the amount or the kind differs (ADR-293, ADR-336).
        ...(isUuid(text(form, 'covers'))
          ? {
              coversDriverExpenseId: text(form, 'covers'),
              ...(text(form, 'coverNote') ? { coverNote: text(form, 'coverNote') } : {}),
            }
          : text(form, 'covers') === 'none'
            ? { notDuplicate: true }
            : {}),
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa el monto (un número mayor que cero, con hasta dos decimales) y que la fecha no sea futura.',
    });
  }
  refresh();
  return { success: 'Gasto guardado.' };
}

export async function removeVehicleExpense(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${expensePath(form)}/${encodeURIComponent(text(form, 'expenseId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Gasto borrado.' };
}

/** Says a company cost is the same money as one a driver shared, so it counts once (ADR-293). */
export async function linkVehicleExpense(_: FormState, form: FormData): Promise<FormState> {
  if (!isUuid(text(form, 'covers')))
    return { error: 'Elige cuál gasto del conductor es el mismo.' };
  try {
    await apiRequest(`${expensePath(form)}/${encodeURIComponent(text(form, 'expenseId'))}/covers`, {
      method: 'PUT',
      body: {
        driverExpenseId: text(form, 'covers'),
        ...(text(form, 'coverNote') ? { coverNote: text(form, 'coverNote') } : {}),
      },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Enlazado: ese dinero se cuenta una sola vez.' };
}

/** Says a company cost repeats none a driver shared: it is not suggested or reminded again (ADR-336). */
export async function dismissVehicleExpenseDuplicate(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    await apiRequest(`${expensePath(form)}/${encodeURIComponent(text(form, 'expenseId'))}/covers`, {
      method: 'PUT',
      body: { driverExpenseId: null, notDuplicate: true },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Listo: no se vuelve a sugerir como duplicado.' };
}

export async function unlinkVehicleExpense(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${expensePath(form)}/${encodeURIComponent(text(form, 'expenseId'))}/covers`, {
      method: 'PUT',
      body: { driverExpenseId: null },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Enlace quitado: los dos gastos vuelven a contarse.' };
}

const splitPath = (form: FormData) =>
  `${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}/split-rule`;

/** The API checks `finance.manage` and the fields of the chosen mode (ADR-327). */
export async function saveSplitRule(_: FormState, form: FormData): Promise<FormState> {
  const mode = text(form, 'mode');
  try {
    await apiRequest(splitPath(form), {
      method: 'PUT',
      body:
        mode === 'quota'
          ? {
              mode,
              quotaAmount: text(form, 'quotaAmount').replace(',', '.'),
              quotaCurrency: text(form, 'quotaCurrency'),
            }
          : { mode, ownerPercent: text(form, 'ownerPercent').replace(',', '.') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: el porcentaje va de 0 a 100 y la cuota debe ser mayor que cero.',
    });
  }
  refresh();
  return { success: 'Regla guardada.' };
}

export async function clearSplitRule(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(splitPath(form), { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Regla quitada.' };
}

const advancesPath = (form: FormData) =>
  `${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}/driver-advances`;

/** A "vale": money handed to the vehicle's driver ahead of their share (ADR-328). */
export async function addDriverAdvance(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(advancesPath(form), {
      method: 'POST',
      body: {
        amount: text(form, 'amount').replace(',', '.'),
        currency: text(form, 'currency'),
        givenOn: text(form, 'givenOn'),
        driverName: text(form, 'driverName') || undefined,
        driverUserId: text(form, 'driverUserId') || undefined,
        note: text(form, 'note') || undefined,
      },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Vale anotado.' };
}

export async function removeDriverAdvance(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${advancesPath(form)}/${encodeURIComponent(text(form, 'advanceId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Vale quitado.' };
}

const settlementsPath = (form: FormData) =>
  `${vehiclesPath(form)}/${encodeURIComponent(text(form, 'vehicleId'))}/balance-settlements`;

/** Owner and driver square up the account through a day: later days no longer carry it (ADR-331). */
export async function settleBalance(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(settlementsPath(form), {
      method: 'POST',
      body: { throughDay: text(form, 'throughDay') },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Cuentas saldadas.' };
}

export async function undoSettlement(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${settlementsPath(form)}/${encodeURIComponent(text(form, 'settlementId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Saldo reabierto.' };
}
