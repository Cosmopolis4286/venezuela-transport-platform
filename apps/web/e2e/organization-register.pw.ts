import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

async function signUp(page: Page) {
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Olga');
  await page.getByLabel('Apellido').fill('Operadora');
  await page.getByLabel('Correo').fill(`pw-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);
}

const randomRif = () => `J-${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}-0`;

test('registering an organization: the type is chosen on cards that say what it can do and what it needs', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/portal/organizations/new');

  // Bus company is the default: it asks for the constitutive act and a permit.
  const checked = page.getByRole('radio', { name: /Empresa de autobuses/ });
  await expect(checked).toBeChecked();
  await expect(page.getByText('Acta constitutiva o documento de la asociación')).toBeVisible();

  // A terminal does not need a transport permit; a taxi line does.
  await page.getByText('Terminal de pasajeros', { exact: true }).first().click();
  await expect(page.getByRole('radio', { name: /Terminal/ })).toBeChecked();
  await expect(page.getByText('Permiso o habilitación de transporte')).toHaveCount(0);
  await page.getByText('Línea de taxis', { exact: true }).click();
  await expect(page.getByText('Permiso o habilitación de transporte')).toBeVisible();
  await expect(page.getByText('Acta constitutiva o documento de la asociación')).toHaveCount(0);

  await page.getByLabel('RIF').fill(randomRif());
  await page.getByLabel('Razón social').fill(`Taxis Prueba ${randomUUID().slice(0, 6)}`);
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page).toHaveURL(/\/portal\/organizations\/[0-9a-f-]{36}/);
});

test('the owner of an organization gets the access card, with their position and the structure', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/portal/organizations/new');
  // Works with the one-page form and with the step-by-step one.
  const next = page.getByRole('button', { name: 'Siguiente' });
  const advance = async () => {
    if (await next.isVisible()) await next.click();
  };
  await advance();
  await page.getByLabel('RIF').fill(randomRif());
  await page.getByLabel('Razón social').fill(`Cargos ${randomUUID().slice(0, 6)}`);
  await advance();
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page).toHaveURL(/\/portal\/organizations\/[0-9a-f-]{36}/);

  await page.goto('/portal/account');
  await expect(page.getByText('Tu acceso en VTP')).toBeVisible();
  await expect(page.getByText('Tus cargos y organizaciones')).toBeVisible();
  await page.getByText('Cómo se organizan los cargos').click();
  await expect(page.getByText('Tu cargo', { exact: true })).toBeVisible();
  await expect(page.getByText('Dirección', { exact: true })).toBeVisible();
});
