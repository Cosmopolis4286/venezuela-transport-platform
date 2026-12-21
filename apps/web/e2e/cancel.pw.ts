import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

const seed = () => JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;

/** A visitor holds one seat on the seeded daily departure, `days` after the seeded day. */
async function hold(page: Page, testInfo: TestInfo, days: number) {
  const s = seed();
  const day = new Date(Date.parse(`${s.serviceDate}T12:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await page.goto(`/es/buscar?from=${s.originId}&to=${s.destinationId}&date=${day}`);
  await page.getByRole('link', { name: 'Reservar', exact: true }).first().click();
  const free = page.locator('button[aria-label^="Asiento"]:not([disabled])');
  await expect(free.first()).toBeVisible();
  await (testInfo.project.name === 'phone' ? free.last() : free.first()).click();
  await page.getByLabel('Nombre').fill('Carla');
  await page.getByLabel('Apellido').fill(`Cancela ${testInfo.project.name}`);
  await page.getByLabel('Número').fill('12345678');
  await page.getByRole('checkbox', { name: /Acepto/ }).check();
  await page.getByRole('button', { name: 'Reservar y ver cómo pagar' }).click();
  await expect(page.getByRole('heading', { name: 'Tu reserva' })).toBeVisible();
}

test('a visitor cancels a booking they have not paid, after confirming', async ({
  page,
}, testInfo) => {
  await hold(page, testInfo, 2);
  await page.getByRole('link', { name: 'Cancelar reserva' }).click();
  await expect(page.getByRole('heading', { name: '¿Cancelar esta reserva?' })).toBeVisible();
  await expect(page.getByText('cancelar no tiene costo')).toBeVisible();
  // "No, keep" goes back without cancelling.
  await page.getByRole('link', { name: 'No, mantener mi reserva' }).click();
  await expect(page.getByRole('heading', { name: 'Tu reserva' })).toBeVisible();
  await page.getByRole('link', { name: 'Cancelar reserva' }).click();
  await page.getByRole('button', { name: 'Sí, cancelar' }).click();
  await expect(page.getByRole('heading', { name: 'Reserva cancelada' })).toBeVisible();
});

test('a visitor cancels a paid booking and sees the refund rule first', async ({
  page,
}, testInfo) => {
  await hold(page, testInfo, 3);
  await page
    .getByRole('button', { name: /^Pagar con/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Simular pago (pruebas)' }).click();
  await expect(page.getByRole('heading', { name: '¡Reserva confirmada!' })).toBeVisible();
  await page.getByRole('link', { name: 'Cancelar viaje' }).click();
  await expect(page.getByRole('heading', { name: '¿Cancelar esta reserva?' })).toBeVisible();
  await expect(page.getByText(/Si cancelas ahora/)).toBeVisible();
  await page.getByRole('button', { name: 'Sí, cancelar' }).click();
  await expect(page.getByRole('heading', { name: 'Reserva cancelada' })).toBeVisible();
});

test('a new passenger finds "Mis viajes" in the web portal, no app needed', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Pablo');
  await page.getByLabel('Apellido').fill('Pasajero');
  await page.getByLabel('Correo').fill(`pw-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  // The passenger lands on their own panel, with "Mis viajes" in its menu.
  await expect(page).toHaveURL(/\/portal$/);
  await page.goto('/portal/bookings');
  await expect(page.getByRole('heading', { name: 'Mis viajes' })).toBeVisible();
  await expect(page.getByText('Todavía no tienes viajes')).toBeVisible();
  // The breadcrumb starts at the panel and ends at the page.
  await expect(page.getByRole('navigation', { name: 'Dónde estás' })).toContainText('Mis viajes');
});
