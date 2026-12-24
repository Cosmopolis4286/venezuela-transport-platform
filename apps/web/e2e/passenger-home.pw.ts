import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

const seed = () => JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;

test('the passenger panel shows a held booking to pay, links every stat and serves the calendar file', async ({
  page,
}, testInfo) => {
  const s = seed();
  const password = 'una frase larga de prueba';
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Pedro');
  await page.getByLabel('Apellido').fill('Pasajero');
  await page.getByLabel('Correo').fill(`pw-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  // A new account: the three steps, no stale numbers.
  await expect(page.getByText('Aún no tienes un viaje confirmado.')).toBeVisible();
  await expect(page.getByText('Aparta tus puestos')).toBeVisible();
  await expect(page.getByRole('link', { name: /Pedir taxi o moto/ }).first()).toBeVisible();

  // Hold a seat on a day the other tests do not use.
  const day = new Date(Date.parse(`${s.serviceDate}T12:00:00Z`) + 4 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await page.goto(`/es/buscar?from=${s.originId}&to=${s.destinationId}&date=${day}`);
  await page.getByRole('link', { name: 'Reservar', exact: true }).first().click();
  const free = page.locator('button[aria-label^="Asiento"]:not([disabled])');
  await expect(free.first()).toBeVisible();
  await (testInfo.project.name === 'phone' ? free.last() : free.first()).click();
  await page.getByLabel('Nombre').fill('Pedro');
  await page.getByLabel('Apellido').fill(`Pasajero ${testInfo.project.name}`);
  await page.getByLabel('Número').fill('12345678');
  const terms = page.getByRole('checkbox', { name: /Acepto/ });
  if (await terms.isVisible()) await terms.check();
  await page.getByRole('button', { name: 'Reservar y ver cómo pagar' }).click();
  await expect(page.getByRole('heading', { name: 'Tu reserva' })).toBeVisible();
  const bookingUrl = page.url();

  await page.goto('/portal');
  await expect(page.getByText(/esperando pago/)).toBeVisible();
  await expect(page.getByText('Por pagar', { exact: true }).first()).toBeVisible();
  // The stat tiles are links.
  await page
    .getByRole('link', { name: /Por pagar/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/portal\/bookings\//);

  // The calendar file of the booking (a trip waiting for a payment is already worth a reminder).
  const id = bookingUrl.split('/').pop()!.split('?')[0];
  const response = await page.request.get(`/portal/bookings/${id}/calendar`);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/calendar');
  const ics = await response.text();
  expect(ics).toContain('BEGIN:VEVENT');
  expect(ics).toContain(s.originName);
});
