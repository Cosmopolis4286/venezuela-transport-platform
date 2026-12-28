import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

const seed = () => JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;

test('dispatch: filter departures by state, pause the refresh and ask for a vehicle before confirming', async ({
  page,
}) => {
  const s = seed();
  await page.goto(
    `/login?next=/portal/organizations/${s.organizationId}/dispatch?date=${s.serviceDate}`,
  );
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.ownerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Despacho' })).toBeVisible();
  // The board refreshes by itself and can be paused.
  await expect(page.getByText(/Actualizado hace \d+ s\./)).toBeVisible();
  await page.getByRole('button', { name: 'Pausar actualización' }).click();
  await expect(page.getByText('Actualización en pausa.')).toBeVisible();

  // Departures are counted by state and grouped by route.
  const filters = page.getByRole('navigation', { name: 'Filtrar por estado' });
  await expect(filters.getByRole('link', { name: /^Por asignar \(1\)/ })).toBeVisible();
  await filters.getByRole('link', { name: /^Necesitan acción/ }).click();
  await expect(page).toHaveURL(/state=action/);
  await expect(page.getByRole('heading', { level: 3, name: /Caracas – Valencia/ })).toBeVisible();
  await filters.getByRole('link', { name: /^Cancelada/ }).click();
  await expect(page.getByText('Ninguna salida coincide con el filtro.')).toBeVisible();
  await filters.getByRole('link', { name: /^Todas/ }).click();

  // Each departure's assignment is a group with its own label, and its history loads on demand.
  await expect(page.getByRole('group', { name: /^Asignar la salida de las/ })).toBeVisible();
  await page.getByText('Historial de cambios').click();
  // Loaded (empty or with whatever other tests did to this departure), not failed.
  await expect(page.getByText('Cargando…')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText('No pudimos cargar el historial.')).toHaveCount(0);

  // «Asignar y confirmar» needs both a vehicle and a driver.
  await page.getByRole('button', { name: 'Asignar y confirmar' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Para confirmar elige un vehículo y un conductor.' }),
  ).toBeVisible();
});
