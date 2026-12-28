import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

// Data created by e2e/support/seed.ts (globalSetup): a company with a daily departure and a
// passenger who booked and paid one seat for tomorrow.
const seed = () => JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;

test('the public search lists the departure with its price and free seats', async ({ page }) => {
  const s = seed();
  await page.goto(`/es/buscar?from=${s.originId}&to=${s.destinationId}&date=${s.serviceDate}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Resultados de búsqueda');
  // The route is the line under the title.
  await expect(page.getByText('Caracas → Valencia').first()).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: s.originName });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('11 de 12 puestos libres');
  await expect(card).toContainText('15');
});

test('the company sees the paid booking in its passenger list', async ({ page }) => {
  const s = seed();
  await page.goto(
    `/login?next=/portal/organizations/${s.organizationId}/trips?date=${s.serviceDate}`,
  );
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.ownerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Salidas y pasajeros' })).toBeVisible();
  await expect(page.getByText('1 vendidos · 0 apartados · 11 libres de 12')).toBeVisible();
  await page.getByRole('link', { name: 'Lista de pasajeros' }).click();

  await expect(page.getByText('Lista de pasajeros (1)')).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: s.passengerLastName });
  await expect(row).toContainText('V-18765432');
  await expect(row).toContainText('Caracas → Valencia');
});

test("the owner lands on a panel of their organizations with today's figures", async ({ page }) => {
  const s = seed();
  await page.goto('/login?next=/portal');
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.ownerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Mis organizaciones' })).toBeVisible();
  // Totals across organizations, and a card per organization with its day.
  await expect(page.getByText('Puestos vendidos')).toBeVisible();
  await expect(page.getByText(/Tu rol:/).first()).toBeVisible();
  await page.getByRole('main').getByRole('heading', { level: 2 }).first().getByRole('link').click();
  await expect(page).toHaveURL(/\/portal\/organizations\//);

  // The owner can change the logo by clicking it in the header.
  await page.getByRole('link', { name: /^Cambiar el logo de / }).click();
  await expect(page).toHaveURL(/\/portal\/organizations\/[^/]+\/brand$/);
  await expect(page.getByRole('heading', { name: 'Identidad comercial' })).toBeVisible();
});

test('a visitor books, pays and gets the ticket on the web without registering', async ({
  page,
}, testInfo) => {
  const s = seed();
  // The day after the seeded booking's: the other tests count the seats of the seeded day.
  const day = new Date(Date.parse(`${s.serviceDate}T12:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  await page.goto(`/es/buscar?from=${s.originId}&to=${s.destinationId}&date=${day}`);
  await page.getByRole('link', { name: 'Reservar', exact: true }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(s.originName);

  // Both browser projects run at once on the same departure: each takes a different end of the bus.
  const free = page.locator('button[aria-label^="Asiento"]:not([disabled])');
  await expect(free.first()).toBeVisible();
  await (testInfo.project.name === 'phone' ? free.last() : free.first()).click();

  await page.getByLabel('Nombre').fill('Marta');
  await page.getByLabel('Apellido').fill(`Visitante ${testInfo.project.name}`);
  await page.getByLabel('Número').fill('12345678');
  await page.getByRole('checkbox', { name: /Acepto/ }).check();
  await page.getByRole('button', { name: 'Reservar y ver cómo pagar' }).click();

  // The seats are held; the simulated provider (CI) confirms the payment on request.
  await expect(page.getByRole('heading', { name: 'Tu reserva' })).toBeVisible();
  await page
    .getByRole('button', { name: /^Pagar con/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Simular pago (pruebas)' }).click();
  await expect(page.getByRole('heading', { name: '¡Reserva confirmada!' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Boleto de/ })).toBeVisible();
});

test('a signed-in passenger is the first passenger without typing their data again', async ({
  page,
}, testInfo) => {
  const s = seed();
  const email = `yo-${randomUUID().slice(0, 8)}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  await page.goto(`/es/buscar?from=${s.originId}&to=${s.destinationId}&date=${s.serviceDate}`);
  await page.getByRole('link', { name: 'Reservar', exact: true }).first().click();
  const free = page.locator('button[aria-label^="Asiento"]:not([disabled])');
  await expect(free.first()).toBeVisible();
  await (testInfo.project.name === 'phone' ? free.last() : free.first()).click();

  // The account's name fills passenger 1; only the document is missing.
  await expect(page.getByRole('checkbox', { name: /Yo soy el pasajero/ })).toBeChecked();
  await expect(page.getByLabel('Nombre')).toHaveValue('Rosa');
  await expect(page.getByLabel('Apellido')).toHaveValue('Prueba');
  await expect(page.getByLabel('Número')).toHaveValue('');

  // Unticking clears them for someone else; ticking again brings the account back.
  await page.getByRole('checkbox', { name: /Yo soy el pasajero/ }).uncheck();
  await expect(page.getByLabel('Nombre')).toHaveValue('');
  await page.getByRole('checkbox', { name: /Yo soy el pasajero/ }).check();
  await expect(page.getByLabel('Nombre')).toHaveValue('Rosa');
});
