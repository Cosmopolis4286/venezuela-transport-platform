import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

test('a passenger asks for a taxi from the web, follows it and cancels it', async ({ page }) => {
  const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(`pw-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  // The public page offers the request itself, not only the app.
  await page.goto('/es/taxi');
  await expect(page.getByRole('link', { name: 'Pedir un taxi ahora' })).toBeVisible();
  await page.getByRole('link', { name: 'Pedir un taxi ahora' }).click();
  await expect(page).toHaveURL(/\/portal\/taxi$/);

  await page
    .getByLabel('Terminal', { exact: true })
    .selectOption({ label: `${s.originName} · Caracas` });
  // The address question follows the direction of the ride.
  await expect(page.getByLabel('¿A dónde vas?')).toBeVisible();
  await page.getByText('Hacia el terminal', { exact: true }).click();
  await expect(page.getByLabel('¿Dónde te recogen?')).toBeVisible();
  await page.getByLabel('¿Dónde te recogen?').fill('Calle Bolívar, frente a la plaza');
  await page.getByRole('button', { name: 'Pedir taxi' }).click();

  await expect(page).toHaveURL(/\/portal\/taxi\/[0-9a-f-]+\?new=1/);
  await expect(page.getByText(/Enviamos tu pedido a las líneas del terminal/)).toBeVisible();
  await expect(page.getByText(/Calle Bolívar, frente a la plaza/).first()).toBeVisible();

  // With a ride open, the request page shows it instead of a second form.
  await page.goto('/portal/taxi');
  await expect(page.getByText('Ya tienes un taxi en curso')).toBeVisible();
  await page.getByRole('link', { name: 'Ver mi taxi' }).click();

  await page.getByRole('button', { name: 'Cancelar taxi' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, continuar' }).click();
  await expect(page.getByText('Este viaje se canceló.')).toBeVisible();
});

test('where a zone is active, the web offers a taxi or motorcycle by stretch', async ({ page }) => {
  const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
  // Public: the home and the taxi page point to the stretch request (ADR-310).
  await page.goto('/es');
  await expect(page.getByRole('link', { name: 'Pedir moto o taxi' })).toBeVisible();
  await page.goto('/es/taxi');
  await expect(page.getByRole('link', { name: 'Pedir moto o taxi por tramo' })).toBeVisible();

  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(`pw-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  await page.goto('/es/taxi');
  await page.getByRole('link', { name: 'Pedir moto o taxi por tramo' }).click();
  await expect(page).toHaveURL(/\/portal\/taxi\?tipo=tramo/);
  await page.getByLabel('Desde').selectOption({ label: `${s.stretchStops[0]} · Casacoima` });
  await page.getByLabel('Hasta').selectOption({ label: `${s.stretchStops[1]} · Casacoima` });
  await page.getByRole('button', { name: 'Ver vehículos y tarifas' }).click();
  // Either the lines that ride the stretch (with the request form) or, if none does yet, the notice.
  await expect(
    page
      .getByText('Ninguna línea hace este tramo bajo demanda todavía.')
      .or(page.getByText('Vehículo', { exact: true })),
  ).toBeVisible();
});

test('a visitor with no account sees the stretch request, with the Terms to accept', async ({
  page,
}) => {
  const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
  await page.goto('/es/taxi');
  await page.getByRole('link', { name: 'Pedir moto o taxi por tramo' }).click();
  await expect(page).toHaveURL(/\/es\/taxi\/pedir$/);
  await expect(page.getByText('No necesitas cuenta.')).toBeVisible();
  await page.getByLabel('Desde').selectOption({ label: `${s.stretchStops[0]} · Casacoima` });
  await page.getByLabel('Hasta').selectOption({ label: `${s.stretchStops[1]} · Casacoima` });
  await page.getByRole('button', { name: 'Ver vehículos y tarifas' }).click();
  // The lines' fares are set by another test, so either answer is right; with vehicles, the
  // form asks for the phone and the Terms before sending (the ride itself is in the API e2e).
  const none = page.getByText('Ninguna línea hace este tramo bajo demanda todavía.');
  const terms = page.getByRole('checkbox', { name: /Acepto los/ });
  await expect(none.or(terms)).toBeVisible();
  if (await terms.isVisible()) {
    await expect(page.getByLabel('Tu teléfono')).toHaveAttribute('required', '');
    await expect(terms).toHaveAttribute('required', '');
  }
  // The same page in English.
  await page.goto('/en/taxi/pedir');
  await expect(
    page.getByRole('heading', { name: 'Request a motorcycle or taxi by stretch' }),
  ).toBeVisible();
});
