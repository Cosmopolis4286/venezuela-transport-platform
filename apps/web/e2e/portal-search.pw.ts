import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

test('searching trips from the portal keeps the person inside it', async ({ page }) => {
  const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(`pw-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  // The panel's button goes to the portal's own search, not to the public site.
  await page.getByRole('link', { name: 'Buscar viajes' }).first().click();
  await expect(page).toHaveURL(/\/portal\/search/);
  await expect(page.getByRole('search')).toBeVisible();

  // Results stay in the portal; the form and the filters send back to the same page.
  await page.goto(`/portal/search?from=${s.originId}&to=${s.destinationId}&date=${s.serviceDate}`);
  await expect(page).toHaveURL(/\/portal\/search\?/);
  await expect(page.getByRole('link', { name: 'Reservar', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('search')).toHaveAttribute('action', '/portal/search');

  // The trip planner is also part of the portal and preserves the departure's operational state.
  await page.goto(
    `/portal/search/plan?from=${s.originId}&to=${s.destinationId}&date=${s.serviceDate}`,
  );
  await expect(page).toHaveURL(/\/portal\/search\/plan\?/);
  await expect(page.getByRole('heading', { name: 'Planificar viaje' })).toBeVisible();
  // The seeded departure is intentionally not dispatched yet; it appears in planning,
  // but the UI must not offer a booking link before the operator confirms the unit.
  await expect(page.getByText(s.originName, { exact: false }).first()).toBeVisible();
  await expect(page.getByText(s.destinationName, { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Pendiente de confirmación')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Reservar', exact: true })).toHaveCount(0);
});
