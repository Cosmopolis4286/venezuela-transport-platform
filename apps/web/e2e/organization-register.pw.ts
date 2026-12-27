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

  // Help sits next to the form.
  await expect(page.getByRole('complementary', { name: 'Ayuda' })).toContainText(
    '¿Necesitas ayuda?',
  );
  await expect(page.getByRole('link', { name: 'Ayuda y soporte' }).last()).toBeVisible();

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

  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Datos legales' })).toHaveAttribute(
    'aria-current',
    'step',
  );

  // The RIF is masked as it is typed, and a wrong last digit warns without blocking.
  const rif = page.getByLabel('RIF');
  await rif.pressSequentially('j123456789');
  await expect(rif).toHaveValue('J-12345678-9');
  await expect(page.getByText('El último dígito debería ser 4.')).toBeVisible();
  const taken = randomRif();
  await rif.fill(taken);
  await page.getByLabel('Razón social').fill(`Taxis Prueba ${randomUUID().slice(0, 6)}`);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByLabel('Teléfono').fill('0414-5551234');
  // «Atrás» keeps what was typed.
  await page.getByRole('button', { name: 'Atrás' }).click();
  await expect(page.getByLabel('RIF')).toHaveValue(taken);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  // The state is a list and it suggests the cities of that state.
  await page.getByLabel('Estado').selectOption('Delta Amacuro');
  await expect(page.locator('#city-suggestions option[value="Tucupita"]')).toHaveCount(1);
  await page.getByLabel('Ciudad').fill('Tucupita');
  await page.getByRole('button', { name: 'Registrar' }).click();

  // What comes next: documents (with their count), team, the fares by stretch, the drivers and the brand.
  await expect(page).toHaveURL(/\/portal\/organizations\/[0-9a-f-]{36}\/start$/);
  await expect(
    page.getByRole('heading', { name: /^Primeros pasos de Taxis Prueba/ }),
  ).toBeVisible();
  await expect(page.getByText('0 de 3 subidos')).toBeVisible();
  await expect(page.getByText('4. Pon tus tarifas por tramo')).toBeVisible();
  await page.getByRole('link', { name: /Subir documentos/ }).click();
  await expect(page.getByText('Documentos de la empresa o línea', { exact: true })).toBeVisible();
});

test('the owner of an organization gets the access card, with their position and the structure', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/portal/organizations/new');
  const next = page.getByRole('button', { name: 'Siguiente' });
  const advance = async () => {
    if (await next.isVisible()) await next.click();
  };
  // The click can land before the page hydrates and do nothing: retry until the RIF field shows.
  await expect(async () => {
    await advance();
    await expect(page.getByLabel('RIF')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await page.getByLabel('RIF').fill(randomRif());
  await page.getByLabel('Razón social').fill(`Cargos ${randomUUID().slice(0, 6)}`);
  await next.click();
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page).toHaveURL(/\/portal\/organizations\/[0-9a-f-]{36}/);

  await page.goto('/portal/account');
  await expect(page.getByText('Tu acceso en VTP')).toBeVisible();
  await expect(page.getByText('Tus cargos y organizaciones')).toBeVisible();
  await page.getByText('Cómo se organizan los cargos').click();
  await expect(page.getByText('Tu cargo', { exact: true })).toBeVisible();
  await expect(page.getByText('Dirección', { exact: true })).toBeVisible();
});

test('a RIF that is already registered is reported on the RIF field', async ({ page }) => {
  const rif = randomRif();
  await signUp(page);
  for (const attempt of [1, 2]) {
    await page.goto('/portal/organizations/new');
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByLabel('RIF').fill(rif);
    await page.getByLabel('Razón social').fill(`Duplicada ${attempt} ${randomUUID().slice(0, 6)}`);
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.getByRole('button', { name: 'Registrar' }).click();
    if (attempt === 1)
      await expect(page).toHaveURL(/\/portal\/organizations\/[0-9a-f-]{36}\/start/);
  }
  await expect(page.getByText('Ya hay una organización registrada con ese RIF.')).toBeVisible();
  // The refusal is on step 2: the form goes back to it, keeps what was typed and focuses the RIF.
  await expect(page.getByLabel('RIF')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('RIF')).toBeFocused();
  await expect(page.getByLabel('RIF')).toHaveValue(rif);
  await expect(page.getByLabel('Razón social')).toHaveValue(/^Duplicada 2 /);
  await expect(page.getByLabel('RIF'))
    .toHaveAttribute('aria-invalid', 'true')
    .catch(() => {});
});

test('«Siguiente» does not move on while the step is incomplete', async ({ page }) => {
  await signUp(page);
  await page.goto('/portal/organizations/new');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  // Still on «Datos legales»: the RIF and the legal name are required.
  await expect(page.getByRole('listitem').filter({ hasText: 'Datos legales' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(page.getByRole('button', { name: 'Registrar' })).toHaveCount(0);
});

test('a half-filled registration comes back after reloading, can be discarded, and is erased once registered', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/portal/organizations/new');
  await page.getByText('Línea de mototaxis', { exact: true }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  const rif = randomRif();
  await page.getByLabel('RIF').fill(rif);
  await page.getByLabel('Razón social').fill('Mototaxis Borrador');

  await page.reload();
  await expect(page.getByText('Recuperamos lo que habías escrito')).toBeVisible();
  await expect(page.getByLabel('RIF')).toHaveValue(rif);
  await expect(page.getByLabel('Razón social')).toHaveValue('Mototaxis Borrador');
  // It also comes back to the step where it was left; the type is on the first one.
  await page.getByRole('button', { name: 'Atrás' }).click();
  await expect(page.getByRole('radio', { name: /mototaxis/i })).toBeChecked();
  await page.getByRole('button', { name: 'Siguiente' }).click();

  // Starting over empties the form and the draft.
  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(page.getByText('Recuperamos lo que habías escrito')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Recuperamos lo que habías escrito')).toHaveCount(0);

  // Registering erases it: coming back to the form starts clean.
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByLabel('RIF').fill(rif);
  await page.getByLabel('Razón social').fill('Mototaxis Borrador');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.getByText(/Primeros pasos de/)).toBeVisible();
  await page.goto('/portal/organizations/new');
  await expect(page.getByText('Recuperamos lo que habías escrito')).toHaveCount(0);
});
