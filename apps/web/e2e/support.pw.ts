import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('a person writes to support from the help center and follows the request', async ({
  page,
}) => {
  const email = `pw-${randomUUID().slice(0, 8)}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  await page.goto('/portal/help');
  await expect(page.getByRole('heading', { name: 'Ayuda y soporte' })).toBeVisible();
  await expect(page.getByText('Aún no tienes ninguna.')).toBeVisible();

  // The search narrows the answers and says so when nothing matches.
  const search = page.getByRole('searchbox', { name: 'Buscar en la ayuda' });
  await search.fill('zzzzqx');
  await expect(page.getByText(/No encontramos nada para/)).toBeVisible();
  await search.fill('');

  await page.getByLabel('Asunto').fill('No me llegó el boleto');
  await page.getByLabel('Cuéntanos qué pasó').fill('Pagué hace una hora y no veo mi boleto.');
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();

  await expect(page).toHaveURL(/\/portal\/help\/requests\//);
  await expect(page.getByText(/Recibimos tu solicitud SOP-/)).toBeVisible();
  await expect(page.getByText('Esperando a soporte', { exact: true })).toBeVisible();
  await expect(page.getByText('Pagué hace una hora y no veo mi boleto.')).toBeVisible();

  await page.getByLabel('Tu mensaje').fill('Gracias, espero.');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Gracias, espero.')).toBeVisible();

  // It shows up in the list of the help center with its status.
  await page.goto('/portal/help');
  await expect(page.getByRole('link', { name: /No me llegó el boleto/ })).toBeVisible();
});
