import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Creates, through the real API, what the browser tests need: an approved bus company with a
 * route, fares and daily departures, a passenger with a paid booking for tomorrow, and a taxi
 * line serving the origin terminal (taxis asked for by WhatsApp). The
 * reviewer role is granted with the same CLI an operator uses (`pnpm platform:grant`).
 */
const API = process.env.API_BASE_URL ?? 'http://localhost:4000/api/v1';
const here = dirname(fileURLToPath(import.meta.url));
export const SEED_FILE = join(here, '..', '..', 'test-results', 'seed.json');

export interface Seed {
  password: string;
  ownerEmail: string;
  reviewerEmail: string;
  organizationId: string;
  /** The taxi line and its owner (the taxi dispatch page of the portal). */
  taxiOrganizationId: string;
  taxiOwnerEmail: string;
  /** A published interurban taxi route with capacity but no seat map. */
  taxiRouteId: string;
  taxiRouteName: string;
  taxiVehiclePlate: string;
  taxiDriverName: string;
  /** A tourism operator and its owner (ADR-261). */
  tourismOrganizationId: string;
  tourismOwnerEmail: string;
  /** Two published tourism offers: one complete (gallery, included, policy), one elsewhere. */
  tourism: {
    slug: string;
    title: string;
    city: string;
    code: string;
    otherTitle: string;
    otherCity: string;
  };
  /** A platform admin (site content, help center). */
  adminEmail: string;
  /** Two stops of a selling zone, by name. */
  stretchStops: [string, string];
  originId: string;
  destinationId: string;
  originName: string;
  destinationName: string;
  serviceDate: string;
  passengerLastName: string;
}

async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const response = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

interface Auth {
  user: { id: string; email: string; firstName: string; lastName: string };
  tokens: { accessToken: string };
}

export default async function seed(): Promise<void> {
  const run = randomUUID().slice(0, 8);
  const password = 'una frase larga de prueba';
  const register = (name: string, email = `pw-${name}-${run}@example.test`) =>
    call<Auth>('POST', '/auth/register', undefined, {
      email,
      password,
      firstName: name,
      lastName: `Prueba ${run}`,
      client: 'web',
      acceptTerms: true,
    });
  const reviewer = await register('revisora');
  const owner = await register('duena');
  const passenger = await register('pasajera');
  execFileSync(
    process.execPath,
    [
      '--env-file-if-exists=.env',
      'dist/cli/platform-grant.js',
      '--email',
      reviewer.user.email,
      '--role',
      'reviewer',
    ],
    { cwd: join(here, '..', '..', '..', 'api'), stdio: 'pipe' },
  );

  const rt = reviewer.tokens.accessToken;
  const ot = owner.tokens.accessToken;
  const stop = (city: string) =>
    call<{ id: string; name: string }>('POST', '/admin/stops', rt, {
      kind: 'terminal',
      name: `Terminal ${city} ${run}`,
      city,
      state: 'Estado',
    });
  const origin = await stop('Caracas');
  const destination = await stop('Valencia');
  const { organization } = await call<{ organization: { id: string } }>(
    'POST',
    '/organizations',
    ot,
    {
      type: 'bus_company',
      legalName: `Expresos Prueba ${run}`,
      rif: `J-${Math.floor(10_000_000 + Math.random() * 80_000_000)}-1`,
    },
  );
  await call('POST', `/admin/organizations/${organization.id}/review`, rt, {
    decision: 'approve',
  });
  const org = `/organizations/${organization.id}`;
  const layout = await call<{ id: string }>('POST', `${org}/seat-layouts`, ot, {
    name: 'Bus 2-1',
    decks: 1,
    rows: 4,
    columns: 4,
    seats: Array.from({ length: 12 }, (_, i) => ({
      number: String(i + 1),
      deck: 0,
      row: Math.floor(i / 3),
      column: [0, 2, 3][i % 3],
    })),
  });
  const route = await call<{ id: string }>('POST', `${org}/routes`, ot, {
    name: `Caracas – Valencia ${run}`,
    stops: [
      { stopId: origin.id, minutesFromOrigin: 0 },
      { stopId: destination.id, minutesFromOrigin: 180 },
    ],
  });
  await call('PUT', `${org}/routes/${route.id}/fares`, ot, {
    fares: [
      { fromStopId: origin.id, toStopId: destination.id, amount: '15', currency: 'USD' },
    ],
  });
  // Venezuela is UTC-4 all year.
  const today = new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
  const serviceDate = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  const { schedules } = await call<{ schedules: { id: string }[] }>(
    'POST',
    `${org}/routes/${route.id}/schedules`,
    ot,
    {
      departureTime: '09:00',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      validFrom: today,
      serviceClass: 'executive',
      seatLayoutId: layout.id,
    },
  );
  await call('POST', `${org}/routes/${route.id}/status`, ot, { status: 'active' });

  // A taxi line at the origin terminal, for taxis asked for by WhatsApp (ADR-037).
  const taxiOwner = await register('taxista');
  const line = await call<{ organization: { id: string } }>(
    'POST',
    '/organizations',
    taxiOwner.tokens.accessToken,
    {
      type: 'taxi_line',
      legalName: `Mototaxis Prueba ${run}`,
      rif: `J-${Math.floor(10_000_000 + Math.random() * 80_000_000)}-2`,
    },
  );
  await call('POST', `/admin/organizations/${line.organization.id}/review`, rt, {
    decision: 'approve',
  });
  await call(
    'PUT',
    `/organizations/${line.organization.id}/taxi/terminals`,
    taxiOwner.tokens.accessToken,
    { stopIds: [origin.id] },
  );

  // A scheduled interurban taxi service: ordinary capacity, deliberately without a seat map.
  const taxiRouteName = `Taxi interurbano ${run}`;
  const taxiOrg = `/organizations/${line.organization.id}`;
  const taxiRoute = await call<{ id: string }>(
    'POST',
    `${taxiOrg}/routes`,
    taxiOwner.tokens.accessToken,
    {
      name: taxiRouteName,
      stops: [
        // Reverse direction avoids a duplicate result in the bus purchase test.
        { stopId: destination.id, minutesFromOrigin: 0 },
        { stopId: origin.id, minutesFromOrigin: 150 },
      ],
    },
  );
  await call(
    'PUT',
    `${taxiOrg}/routes/${taxiRoute.id}/fares`,
    taxiOwner.tokens.accessToken,
    {
      fares: [
        {
          fromStopId: destination.id,
          toStopId: origin.id,
          amount: '6.50',
          currency: 'USD',
        },
      ],
    },
  );
  const { schedules: taxiSchedules } = await call<{ schedules: { id: string }[] }>(
    'POST',
    `${taxiOrg}/routes/${taxiRoute.id}/schedules`,
    taxiOwner.tokens.accessToken,
    {
      departureTime: '10:30',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      validFrom: today,
      serviceClass: 'standard',
      seats: 4,
      seatLayoutId: null,
    },
  );
  await call(
    'POST',
    `${taxiOrg}/routes/${taxiRoute.id}/status`,
    taxiOwner.tokens.accessToken,
    { status: 'active' },
  );

  // Assign and confirm the taxi departure with a driver, vehicle and valid RCV.
  const taxiDriverEmail = `pw-conductor-taxi-${run}@example.test`;
  await call(
    'POST',
    `${taxiOrg}/invitations`,
    taxiOwner.tokens.accessToken,
    { contactKind: 'email', destination: taxiDriverEmail, role: 'driver' },
  );
  const taxiDriver = await register('conductor-taxi', taxiDriverEmail);
  const taxiInvitations = await call<{ id: string }[]>(
    'GET',
    '/me/invitations',
    taxiDriver.tokens.accessToken,
  );
  const taxiInvitation = taxiInvitations[0];
  if (!taxiInvitation) {
    throw new Error('Falta la invitación del conductor taxi.');
  }
  await call(
    'POST',
    `/me/invitations/${taxiInvitation.id}/accept`,
    taxiDriver.tokens.accessToken,
  );
  const taxiVehicle = await call<{ id: string; plate: string }>(
    'POST',
    `${taxiOrg}/vehicles`,
    taxiOwner.tokens.accessToken,
    { plate: `TX${randomInt(100, 999)}CD`, mode: 'car' },
  );
  await call(
    'PUT',
    `${taxiOrg}/vehicles/${taxiVehicle.id}/documents/insurance`,
    taxiOwner.tokens.accessToken,
    {
      number: `RCV-TAXI-${run}`,
      expiresOn: new Date(Date.parse(today) + 30 * 86_400_000).toISOString().slice(0, 10),
    },
  );
  await call(
    'PUT',
    `${taxiOrg}/dispatch/assignment`,
    taxiOwner.tokens.accessToken,
    {
      scheduleId: taxiSchedules[0]!.id,
      serviceDate,
      vehicleId: taxiVehicle.id,
      driverUserId: taxiDriver.user.id,
    },
  );
  await call(
    'POST',
    `${taxiOrg}/dispatch/confirm`,
    taxiOwner.tokens.accessToken,
    { scheduleId: taxiSchedules[0]!.id, serviceDate },
  );

  // A zone that sells, with two stops, for the taxi line's fares by stretch.
  const admin = await register('administradora');
  execFileSync(
    process.execPath,
    [
      '--env-file-if-exists=.env',
      'dist/cli/platform-grant.js',
      '--email',
      admin.user.email,
      '--role',
      'admin',
    ],
    { cwd: join(here, '..', '..', '..', 'api'), stdio: 'pipe' },
  );
  const zone = await call<{ id: string }>('POST', '/admin/zones', admin.tokens.accessToken, {
    name: `Zona Prueba ${run}`,
    slug: `zona-prueba-${run}`,
    status: 'active',
  });
  const zoneStop = (name: string) =>
    call<{ id: string }>('POST', '/admin/stops', rt, {
      kind: 'stop',
      name,
      city: 'Casacoima',
      state: 'Delta Amacuro',
      zoneId: zone.id,
    });
  await zoneStop(`Parada Norte ${run}`);
  await zoneStop(`Parada Sur ${run}`);

  // A tourism operator that sells its own offers (ADR-261).
  const tourismOwner = await register('operador-turismo');
  const operator = await call<{ organization: { id: string } }>(
    'POST',
    '/organizations',
    tourismOwner.tokens.accessToken,
    {
      type: 'tourism_operator',
      legalName: `Campamento Prueba ${run}`,
      rif: `J-${Math.floor(10_000_000 + Math.random() * 80_000_000)}-3`,
    },
  );
  await call('POST', `/admin/organizations/${operator.organization.id}/review`, rt, {
    decision: 'approve',
  });

  // Two tourism offers for the public page's filters and detail.
  const offer = (slug: string, title: string, city: string, price: string, extra = {}) =>
    call<{ id: string; code: string }>('POST', '/admin/tourism', admin.tokens.accessToken, {
      slug,
      kind: 'experience',
      published: true,
      featured: false,
      position: 50,
      city,
      state: 'Bolívar',
      priceFrom: price,
      durationLabel: '1 día',
      gallery: [],
      content: { es: { title, summary: `Resumen de ${title}` } },
      ...extra,
    });
  const tourismTitle = `Salto ${run}`;
  const tourismOffer = await offer(`salto-${run}`, tourismTitle, `Canaima ${run}`, '80', {
    gallery: [
      'https://images.example.com/salto-1.jpg',
      'https://images.example.com/salto-2.jpg',
    ],
    content: {
      es: {
        title: tourismTitle,
        summary: `Resumen de ${tourismTitle}`,
        includes: '- Lancha\n- Almuerzo',
        excludes: 'Propinas',
        cancellation: 'Gratis hasta 48 horas antes.',
      },
    },
  });
  await call('POST', `/admin/tourism/${tourismOffer.id}/departures`, admin.tokens.accessToken, {
    startsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    capacity: 7,
    price: '95',
    status: 'open',
  });
  const otherTitle = `Posada ${run}`;
  await offer(`posada-${run}`, otherTitle, `Tucupita ${run}`, '30');

  // The passenger books and pays (simulated provider: development and CI only).
  const pt = passenger.tokens.accessToken;
  const booking = await call<{ id: string }>('POST', '/bookings', pt, {
    scheduleId: schedules[0]!.id,
    serviceDate,
    fromStopId: origin.id,
    toStopId: destination.id,
    passengers: [
      {
        seatNumber: '4',
        firstName: 'Rosa',
        lastName: `Pasajera ${run}`,
        documentType: 'V',
        documentNumber: '18765432',
      },
    ],
  });
  const payment = await call<{ id: string }>('POST', `/me/bookings/${booking.id}/payments`, pt, {
    method: 'usdt',
  });
  await call('POST', `/me/payments/${payment.id}/simulate`, pt, {});

  const data: Seed = {
    password,
    ownerEmail: owner.user.email,
    reviewerEmail: reviewer.user.email,
    organizationId: organization.id,
    taxiOrganizationId: line.organization.id,
    taxiOwnerEmail: taxiOwner.user.email,
    taxiRouteId: taxiRoute.id,
    taxiRouteName,
    taxiVehiclePlate: taxiVehicle.plate,
    taxiDriverName: `${taxiDriver.user.firstName} ${taxiDriver.user.lastName}`,
    tourismOrganizationId: operator.organization.id,
    tourismOwnerEmail: tourismOwner.user.email,
    tourism: {
      slug: `salto-${run}`,
      title: tourismTitle,
      city: `Canaima ${run}`,
      code: tourismOffer.code,
      otherTitle,
      otherCity: `Tucupita ${run}`,
    },
    adminEmail: admin.user.email,
    stretchStops: [`Parada Norte ${run}`, `Parada Sur ${run}`],
    originId: origin.id,
    destinationId: destination.id,
    originName: origin.name,
    destinationName: destination.name,
    serviceDate,
    passengerLastName: `Pasajera ${run}`,
  };
  mkdirSync(dirname(SEED_FILE), { recursive: true });
  writeFileSync(SEED_FILE, JSON.stringify(data));
}
