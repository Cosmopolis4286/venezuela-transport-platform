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

  // The portal planner shows the confirmed departure and keeps its booking inside the portal.
  await page.goto(
    `/portal/search/plan?from=${s.originId}&to=${s.destinationId}&date=${s.serviceDate}`,
  );
  await expect(page).toHaveURL(/\/portal\/search\/plan\?/);
  await expect(page.getByRole('heading', { name: 'Planificar viaje' })).toBeVisible();
  await expect(page.getByText(/VTP no garantiza los transbordos/)).toBeVisible();

  const plannedLeg = page
    .getByRole('listitem')
    .filter({ hasText: s.originName })
    .filter({ hasText: s.destinationName })
    .last();
  await expect(plannedLeg).toBeVisible();
  await expect(plannedLeg.getByText('Salida confirmada')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Reservar', exact: true })).toHaveAttribute(
    'href',
    /\/portal\/search\/book\?/,
  );
});
