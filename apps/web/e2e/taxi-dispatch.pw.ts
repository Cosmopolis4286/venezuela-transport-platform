import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

const seed = () => JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;

test('the taxi line board refreshes by itself, can be paused and is served as JSON to its staff only', async ({
  page,
}) => {
  const s = seed();
  await page.goto(`/login?next=/portal/organizations/${s.taxiOrganizationId}/taxi`);
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.taxiOwnerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Taxis' })).toBeVisible();
  // A taxi line can publish scheduled interurban routes separately from on-demand rides.
  await expect(page.getByRole('link', { name: 'Gestionar rutas y horarios' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Confirmar y despachar salidas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Solicitudes \(\d+\)$/ })).toBeVisible();

  // The updates can be paused (WCAG 2.2.2) and resumed.
  await expect(page.getByText(/Actualizado hace \d+ s\./)).toBeVisible();
  const pause = page.getByRole('button', { name: 'Pausar actualización' });
  await pause.click();
  await expect(page.getByText('Actualización en pausa.')).toBeVisible();
  await page.getByRole('button', { name: 'Reanudar actualización' }).click();
  await expect(page.getByText(/Actualizado hace \d+ s\./)).toBeVisible();

  // Fares by stretch: each stretch is a group, rows are added and removed, a bad amount is flagged.
  await expect(page.getByRole('group', { name: 'Tramo 1' })).toBeVisible();
  const first = page.getByRole('group', { name: 'Tramo 1' });
  await first.getByLabel('Entre').selectOption({ label: `Casacoima · ${s.stretchStops[0]}` });
  await first
    .getByLabel('y', { exact: true })
    .selectOption({ label: `Casacoima · ${s.stretchStops[1]}` });
  await first.getByLabel('Tarifa').fill('3.505');
  await page.getByRole('button', { name: 'Agregar tramo' }).click();
  await expect(page.getByRole('group', { name: 'Tramo 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Quitar el tramo 2' }).click();
  await expect(page.getByRole('group', { name: 'Tramo 2' })).toHaveCount(0);
  // Three decimals do not fit: the browser stops it before sending; a comma is accepted.
  const amount = first.getByLabel('Tarifa');
  expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
  await amount.fill('3,50');
  expect(await amount.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(true);
  await page.getByRole('button', { name: 'Guardar tarifas' }).click();
  await expect(page.getByText('Tarifas guardadas.').first()).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /^Tarifas por tramo, bajo demanda \(1\)$/ }),
  ).toBeVisible();

  // Only the board is refreshed, from a JSON route that the API protects.
  const board = await page.request.get(`/portal/organizations/${s.taxiOrganizationId}/taxi/board`);
  expect(board.status()).toBe(200);
  expect(await board.json()).toMatchObject({ requests: expect.any(Array) });
  await page.context().clearCookies();
  // Without a session it is sent to sign in (or refused), never answered with the board.
  const anonymous = await page.request.get(
    `/portal/organizations/${s.taxiOrganizationId}/taxi/board`,
    { maxRedirects: 0 },
  );
  expect(anonymous.status()).not.toBe(200);
});
