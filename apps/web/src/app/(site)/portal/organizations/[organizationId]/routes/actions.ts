'use server';

import { normalizeAmenities, type Fare, type Route, type TransportMode } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// Every action calls the API with the caller's session; the API checks `routes.manage`.

const ROUTE_RULES = {
  VALIDATION_FAILED:
    'Revisa el recorrido: elige paradas activas sin repetir, y cada parada debe tener más tiempo desde el origen que la anterior.',
};
// Publishing refusals carry a reason (missing schedule, missing fare, organization not approved)
// whose Spanish text the API error already provides.
const STATUS_RULES = {};
const DISTANCE_RULES = {
  VALIDATION_FAILED:
    'Escribe los kilómetros como un número mayor que cero, con un decimal como máximo (410.5).',
};
const FARE_RULES = {
  VALIDATION_FAILED: 'Revisa los precios: usa números mayores que cero, con hasta dos decimales.',
};
const SCHEDULE_RULES = {
  VALIDATION_FAILED:
    'Revisa el horario: indica la hora, al menos un día, un mapa de puestos o entre 1 y 100 puestos, y que la fecha final no sea anterior a la inicial. Con frecuencia: entre 3 y 180 minutos y una última salida el mismo día, después de la primera.',
};

const routesPath = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/routes`;
const routePath = (form: FormData) =>
  `${routesPath(form)}/${encodeURIComponent(text(form, 'routeId'))}`;

/** Ordered stops from the route editor: parallel stopId / hours / minutes fields. */
function routeBody(form: FormData) {
  const hours = form.getAll('hours').map(Number);
  const minutes = form.getAll('minutes').map(Number);
  return {
    name: text(form, 'name'),
    stops: form
      .getAll('stopId')
      .map(String)
      .map((stopId, index) => ({
        stopId,
        minutesFromOrigin: (hours[index] || 0) * 60 + (minutes[index] || 0),
      })),
  };
}

export async function createRoute(_: FormState, form: FormData): Promise<FormState> {
  let route: Route;
  try {
    // `mode` is asked only of organizations that run more than one kind of vehicle.
    const mode = text(form, 'mode') as TransportMode | '';
    route = await apiRequest<Route>(routesPath(form), {
      method: 'POST',
      body: { ...routeBody(form), ...(mode ? { mode } : {}) },
    });
  } catch (error) {
    return failure(error, ROUTE_RULES);
  }
  redirect(`/portal/organizations/${route.organizationId}/routes/${route.id}`);
}

export async function updateRoute(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(routePath(form), { method: 'PATCH', body: routeBody(form) });
  } catch (error) {
    return failure(error, ROUTE_RULES);
  }
  refresh();
  return { success: 'Recorrido guardado.' };
}

/** Interurban or suburban, and who is paid (ADR-030); empty payee = the default for the scope. */
export async function setRoutePayee(_: FormState, form: FormData): Promise<FormState> {
  const payee = text(form, 'payeeOverride');
  try {
    await apiRequest(routePath(form), {
      method: 'PATCH',
      body: { scope: text(form, 'scope'), payeeOverride: payee || null },
    });
  } catch (error) {
    return failure(error, ROUTE_RULES);
  }
  refresh();
  return { success: 'Cobro guardado. Se aplica a las ventas desde ahora.' };
}

/** Kilometers of the route, for the fare suggestion (ADR-200); empty = not given. */
export async function setRouteDistance(_: FormState, form: FormData): Promise<FormState> {
  const km = text(form, 'distanceKm').replace(',', '.');
  try {
    await apiRequest(routePath(form), { method: 'PATCH', body: { distanceKm: km || null } });
  } catch (error) {
    return failure(error, DISTANCE_RULES);
  }
  refresh();
  return { success: km ? 'Kilómetros guardados.' : 'Kilómetros borrados.' };
}

/** Pickup at the passenger's door and its surcharge per passenger (ADR-054); empty = off. */
export async function setDoorPickup(_: FormState, form: FormData): Promise<FormState> {
  const surcharge = text(form, 'doorPickupSurcharge').replace(',', '.');
  try {
    await apiRequest(routePath(form), {
      method: 'PATCH',
      body: { doorPickupSurcharge: surcharge || null },
    });
  } catch (error) {
    return failure(error, ROUTE_RULES);
  }
  refresh();
  return {
    success: surcharge
      ? 'Recogida en la puerta activada. Se aplica a las reservas desde ahora.'
      : 'Recogida en la puerta desactivada.',
  };
}

/** "Voy saliendo" (ADR-056): whether the route's drivers may publish departures themselves. */
export async function setDriverDepartures(_: FormState, form: FormData): Promise<FormState> {
  const enabled = text(form, 'driverDepartures') === 'true';
  try {
    await apiRequest(routePath(form), { method: 'PATCH', body: { driverDepartures: enabled } });
  } catch (error) {
    return failure(error, ROUTE_RULES);
  }
  refresh();
  return {
    success: enabled
      ? 'Tus conductores ya pueden publicar salidas en esta ruta.'
      : 'Los conductores ya no publican salidas en esta ruta.',
  };
}

/** The real-time map (ADR-062): who sees the cars and how the drivers share their position. */
export async function setLiveMap(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(routePath(form), {
      method: 'PATCH',
      body: { liveMap: text(form, 'liveMap'), liveSharing: text(form, 'liveSharing') },
    });
  } catch (error) {
    return failure(error, ROUTE_RULES);
  }
  refresh();
  return { success: 'Mapa en tiempo real actualizado.' };
}

export async function changeRouteStatus(_: FormState, form: FormData): Promise<FormState> {
  const status = text(form, 'status');
  try {
    await apiRequest(`${routePath(form)}/status`, { method: 'POST', body: { status } });
  } catch (error) {
    return failure(error, STATUS_RULES);
  }
  refresh();
  return { success: status === 'active' ? 'Ruta publicada.' : 'Ruta desactivada.' };
}

export async function deleteRoute(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(routePath(form), { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  redirect(`/portal/organizations/${text(form, 'organizationId')}`);
}

/** One row per pair of stops: `amount:<from>:<to>` and `currency:<from>:<to>`; empty = no fare. */
export async function saveFares(_: FormState, form: FormData): Promise<FormState> {
  const fares: Fare[] = form.getAll('pair').flatMap((value) => {
    const [fromStopId, toStopId] = String(value).split(':');
    const amount = text(form, `amount:${value}`).replace(',', '.');
    if (!fromStopId || !toStopId || !amount) return [];
    return [
      {
        fromStopId,
        toStopId,
        amount,
        currency: text(form, `currency:${value}`) as Fare['currency'],
      },
    ];
  });
  try {
    await apiRequest(`${routePath(form)}/fares`, { method: 'PUT', body: { fares } });
  } catch (error) {
    return failure(error, FARE_RULES);
  }
  refresh();
  return { success: 'Precios guardados.' };
}

export async function addSchedule(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${routePath(form)}/schedules`, {
      method: 'POST',
      body: {
        departureTime: text(form, 'departureTime'),
        daysOfWeek: form.getAll('day').map(Number),
        validFrom: text(form, 'validFrom'),
        validUntil: text(form, 'validUntil') || null,
        serviceClass: text(form, 'serviceClass'),
        amenities: normalizeAmenities(form.getAll('amenities')),
        seats: Number(text(form, 'seats')) || undefined,
        // Frequency service: open tickets, so no seat map (ADR-032).
        seatLayoutId: text(form, 'headwayMinutes') ? null : text(form, 'seatLayoutId') || null,
        headwayMinutes: Number(text(form, 'headwayMinutes')) || null,
        lastDepartureTime: text(form, 'headwayMinutes')
          ? text(form, 'lastDepartureTime') || null
          : null,
        // "Sale cuando se llena" (ADR-132).
        minPassengers: Number(text(form, 'minPassengers')) || null,
        // Pay the empty seats (ADR-220): only the platform's own line sends this.
        ...(form.get('allowEmptySeats') === 'on'
          ? {
              allowEmptySeats: true,
              emptySeatsPercent: Number(text(form, 'emptySeatsPercent')) || null,
            }
          : {}),
      },
    });
  } catch (error) {
    return failure(error, SCHEDULE_RULES);
  }
  refresh();
  return { success: 'Horario agregado.' };
}

export async function setScheduleLayout(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${routePath(form)}/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      { method: 'PATCH', body: { seatLayoutId: text(form, 'seatLayoutId') || null } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Mapa asignado.' };
}

/** "Sale cuando se llena" (ADR-132): change or remove the minimum of a schedule. */
export async function setScheduleMinimum(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${routePath(form)}/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      { method: 'PATCH', body: { minPassengers: Number(text(form, 'minPassengers')) || null } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Mínimo guardado.' };
}

/** What the line promises on a schedule (ADR-282); an empty list clears it. */
export async function setScheduleAmenities(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${routePath(form)}/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      { method: 'PATCH', body: { amenities: normalizeAmenities(form.getAll('amenities')) } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Comodidades guardadas.' };
}

/** "Puestos vacíos" (ADR-220): allow paying the free seats, and at what percentage of the fare. */
export async function setScheduleEmptySeats(_: FormState, form: FormData): Promise<FormState> {
  const allow = form.get('allowEmptySeats') === 'on';
  try {
    await apiRequest(
      `${routePath(form)}/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      {
        method: 'PATCH',
        body: {
          allowEmptySeats: allow,
          emptySeatsPercent: allow ? Number(text(form, 'emptySeatsPercent')) || null : null,
        },
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Los puestos vacíos solo van en la línea de la plataforma, en una salida única de un vehículo de hasta 8 puestos, con un porcentaje de 50 a 100.',
    });
  }
  refresh();
  return { success: 'Puestos vacíos guardado.' };
}

export async function setScheduleActive(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${routePath(form)}/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      { method: 'PATCH', body: { active: text(form, 'active') === 'true' } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {};
}

export async function deleteSchedule(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `${routePath(form)}/schedules/${encodeURIComponent(text(form, 'scheduleId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {};
}

const CLOSURE_RULES = {
  VALIDATION_FAILED:
    'Revisa el día sin servicio: elige una fecha desde hoy (hasta dentro de un año) y escribe el motivo (entre 3 y 120 letras).',
};

/** Days without service (ADR-085): a holiday or a cancelled departure. */
export async function addClosure(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${routePath(form)}/closures`, {
      method: 'POST',
      body: {
        serviceDate: text(form, 'serviceDate'),
        reason: text(form, 'reason'),
        scheduleId: text(form, 'scheduleId') || null,
      },
    });
  } catch (error) {
    return failure(error, CLOSURE_RULES);
  }
  refresh();
  return { success: 'Día sin servicio guardado. Esa salida ya no se vende.' };
}

export async function removeClosure(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${routePath(form)}/closures/${encodeURIComponent(text(form, 'closureId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {};
}

/** The line the route follows, from a GPX or GeoJSON file (ADR-301). */
export async function setRouteGeometry(_: FormState, form: FormData): Promise<FormState> {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Elige un archivo GPX o GeoJSON con la línea de la ruta.' };
  }
  const body = new FormData();
  body.set('file', file, file.name);
  try {
    await apiRequest(`${routePath(form)}/geometry`, { method: 'PUT', body });
  } catch (error) {
    return failure(error, {
      PAYLOAD_TOO_LARGE: 'El archivo es muy grande (máximo 3 MB): simplifica el trazado.',
    });
  }
  refresh();
  return { success: 'Trazado cargado: ya se dibuja en los mapas de los pasajeros.' };
}

export async function removeRouteGeometry(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${routePath(form)}/geometry`, { method: 'DELETE' });
  } catch (error) {
    return failure(error, {});
  }
  refresh();
  return { success: 'Trazado quitado: los mapas vuelven a mostrar la línea recta entre paradas.' };
}
