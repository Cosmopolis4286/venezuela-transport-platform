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
