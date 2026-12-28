'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { NetworkImportResult } from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { failure as formFailure } from '@/lib/server/form-actions';

// The API restricts these routes to platform staff; the pages also check, for a clear UX.

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

function failure(error: unknown): FormState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect('/login?expired=1');
    return { error: error.userMessage };
  }
  return { error: 'No pudimos conectar con el servidor. Inténtalo de nuevo.' };
}

export async function reviewOrganization(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/organizations/${encodeURIComponent(text(form, 'organizationId'))}/review`,
      {
        method: 'POST',
        body: { decision: text(form, 'decision'), notes: text(form, 'notes') || undefined },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Decisión registrada.' };
}

export async function reviewApplication(_: FormState, form: FormData): Promise<FormState> {
  const documents = form
    .getAll('documentId')
    .map(String)
    .flatMap((documentId) => {
      const status = text(form, `status:${documentId}`);
      if (status !== 'accepted' && status !== 'rejected') return [];
      return [{ documentId, status, reason: text(form, `reason:${documentId}`) || undefined }];
    });
  const applicationId = text(form, 'applicationId');
  try {
    await apiRequest(`/admin/applications/${encodeURIComponent(applicationId)}/review`, {
      method: 'POST',
      body: {
        decision: text(form, 'decision'),
        notes: text(form, 'notes') || undefined,
        documents,
      },
    });
  } catch (error) {
    return failure(error);
  }
  redirect('/admin?reviewed=1');
}

/** A team member takes an open emergency alert (ADR-287): the reminders stop. */
export async function claimSafetyIncident(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/safety-incidents/${encodeURIComponent(text(form, 'incidentId'))}/claim`,
      { method: 'POST' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Tomaste la alerta: llama ya a quien la envió.' };
}

/** An emergency alert of a ride, attended (ADR-043): what staff did stays with it. */
export async function resolveSafetyIncident(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/safety-incidents/${encodeURIComponent(text(form, 'incidentId'))}/resolve`,
      { method: 'POST', body: { notes: text(form, 'notes') } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Alerta marcada como atendida.' };
}

/** A renewed licence, medical certificate or RCV policy of an approved driver (ADR-042). */
export async function reviewRenewal(_: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, 'decision');
  try {
    await apiRequest(
      `/admin/document-renewals/${encodeURIComponent(text(form, 'renewalId'))}/review`,
      {
        method: 'POST',
        body: { decision, reason: text(form, 'reason') || undefined },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: decision === 'accept' ? 'Documento aprobado.' : 'Documento rechazado.' };
}

/** A driver's selfie ("Vecino verificado", ADR-053). */
export async function reviewDriverPhoto(_: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, 'decision');
  try {
    await apiRequest(`/admin/driver-photos/${encodeURIComponent(text(form, 'photoId'))}/review`, {
      method: 'POST',
      body: { decision, reason: text(form, 'reason') || undefined },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: decision === 'approve' ? 'Foto aprobada.' : 'Foto rechazada.' };
}

const coordinate = (form: FormData, name: string) => {
  const value = text(form, name).replace(',', '.');
  return value ? Number(value) : undefined;
};

export async function createStop(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/stops', {
      method: 'POST',
      body: {
        kind: text(form, 'kind'),
        name: text(form, 'name'),
        city: text(form, 'city'),
        state: text(form, 'state'),
        address: text(form, 'address') || undefined,
        latitude: coordinate(form, 'latitude'),
        longitude: coordinate(form, 'longitude'),
        // Empty: the API picks the zone from the location.
        ...zoneField(form),
      },
    });
  } catch (error) {
    return formFailure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: nombre, ciudad y estado son obligatorios, y la latitud y la longitud van juntas.',
    });
  }
  refresh();
  return { success: 'Parada agregada al catálogo.' };
}

/** '' = automatic (omitted), 'none' = no zone, otherwise the zone id. */
function zoneField(form: FormData): { zoneId?: string | null } {
  const zone = text(form, 'zoneId');
  if (!zone) return {};
  return { zoneId: zone === 'none' ? null : zone };
}

export async function setStopZone(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/stops/${encodeURIComponent(text(form, 'stopId'))}`, {
      method: 'PATCH',
      body: { zoneId: text(form, 'zoneId') === 'none' ? null : text(form, 'zoneId') },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Zona actualizada.' };
}

/** Edits the data of a stop (name, kind, place, address, coordinates); the zone has its own form. */
export async function editStop(_: FormState, form: FormData): Promise<FormState> {
  try {
    const latitude = coordinate(form, 'latitude');
    const longitude = coordinate(form, 'longitude');
    await apiRequest(`/admin/stops/${encodeURIComponent(text(form, 'stopId'))}`, {
      method: 'PATCH',
      body: {
        kind: text(form, 'kind'),
        name: text(form, 'name'),
        city: text(form, 'city'),
        state: text(form, 'state'),
        address: text(form, 'address') || undefined,
        ...(latitude !== undefined && longitude !== undefined ? { latitude, longitude } : {}),
      },
    });
  } catch (error) {
    return formFailure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: nombre, ciudad y estado son obligatorios, y la latitud y la longitud van juntas.',
    });
  }
  refresh();
  return { success: 'Datos de la parada actualizados.' };
}

export async function setStopActive(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/stops/${encodeURIComponent(text(form, 'stopId'))}`, {
      method: 'PATCH',
      body: { active: text(form, 'active') === 'true' },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {};
}

export async function requestTaxiForCustomer(_: FormState, form: FormData): Promise<FormState> {
  // "from_terminal" / "to_terminal": taxi to or from a terminal; "stretch": between two stops.
  const trip = text(form, 'trip');
  const stretch = trip === 'stretch';
  try {
    await apiRequest('/admin/taxi-rides', {
      method: 'POST',
      body: {
        customerName: text(form, 'customerName'),
        customerPhone: text(form, 'customerPhone'),
        kind: stretch ? 'stretch' : 'terminal',
        ...(stretch
          ? {
              fromStopId: text(form, 'fromStopId'),
              toStopId: text(form, 'toStopId'),
              mode: text(form, 'mode'),
            }
          : { terminalStopId: text(form, 'terminalStopId'), direction: trip }),
        address: text(form, 'address'),
        passengers: Number(text(form, 'passengers') || '1'),
        notes: text(form, 'notes') || undefined,
      },
    });
  } catch (error) {
    // The same phone is the same guest passenger, with one open ride at a time.
    if (error instanceof ApiError && error.reason === 'TAXI_RIDE_OPEN') {
      return {
        error:
          'Este cliente ya tiene un viaje abierto: búscalo en la lista y reenvíale su enlace (desde ahí también se cancela).',
      };
    }
    return formFailure(error, {
      VALIDATION_FAILED:
        'Revisa los datos: nombre, teléfono, dirección y, por tramo, dos paradas distintas.',
    });
  }
  refresh();
  return {
    success: 'Pedido enviado a los conductores. Mándale el enlace al cliente desde la lista.',
  };
}

/** Resolve a reassignment report without changing the passenger boarding record. */
export async function reviewOfflineBoardingIncident(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const decision = text(form, 'decision');
  const notes = text(form, 'notes');
  try {
    await apiRequest(
      `/admin/offline-boarding-incidents/${encodeURIComponent(text(form, 'incidentId'))}/review`,
      {
        method: 'POST',
        body: { decision, notes },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Revisión registrada en la bitácora de auditoría.' };
}

const ROW_KINDS = {
  parada: 'Parada',
  ruta: 'Ruta',
  tramo: 'Tramo',
  tarifa: 'Tarifa',
  horario: 'Horario',
};

/** Checks (`apply=false`) or loads (`apply=true`) the network CSV; lists every row with a problem. */
export async function runNetworkImport(_: FormState, form: FormData): Promise<FormState> {
  const apply = text(form, 'apply') === 'true';
  let result: NetworkImportResult;
  try {
    result = await apiRequest<NetworkImportResult>('/admin/network/import', {
      method: 'POST',
      body: { csv: String(form.get('csv') ?? ''), apply },
    });
  } catch (error) {
    return formFailure(error, {
      VALIDATION_FAILED: 'Pega el contenido del archivo (máximo 200.000 caracteres).',
    });
  }
  const { ok, exists, skipped, error } = result.counts;
  const summary = `${ok} por crear, ${exists} ya existían, ${skipped} omitidas, ${error} con error.`;
  if (error > 0) {
    const problems = result.rows
      .filter((row) => row.status === 'error')
      .map(
        (row) => `Fila ${row.line} (${ROW_KINDS[row.kind]}): ${row.message ?? 'revisa los datos'}`,
      );
    return { error: `${summary} No se guardó nada hasta corregir:\n${problems.join('\n')}` };
  }
  if (result.applied) {
    refresh();
    return {
      success: `Cargado: ${summary} Las rutas quedan en borrador hasta que la línea las publique.`,
    };
  }
  return { success: `Todo en orden: ${summary} Ya puedes cargarlo.` };
}

/** Puts a notice that gave up back in the retry queue (ADR-216). */
export async function retryNotice(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/notification-delivery/${encodeURIComponent(text(form, 'noticeId'))}/retry`,
      { method: 'POST' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Se volverá a intentar en el próximo barrido.' };
}

/** Support's answer to a request from the help center (ADR-237); the person is notified. */
export async function replySupportRequest(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/support/tickets/${encodeURIComponent(text(form, 'ticketId'))}/messages`,
      {
        method: 'POST',
        body: { body: text(form, 'body') },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Enviamos la respuesta. La persona recibe un aviso.' };
}

/** "Recordar a la empresa" on a passenger report still open: push and e-mail to whoever answers. */
export async function remindProblemReport(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/problem-reports/${encodeURIComponent(text(form, 'reportId'))}/remind`,
      { method: 'POST' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Le avisamos a la empresa.' };
}

export async function closeSupportRequest(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/support/tickets/${encodeURIComponent(text(form, 'ticketId'))}/close`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Solicitud cerrada.' };
}
