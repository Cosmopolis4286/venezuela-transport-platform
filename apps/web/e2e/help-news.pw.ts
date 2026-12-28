import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

test('an admin schedules a piece of news and previews it for each audience', async ({
  page,
}, info) => {
  const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
  const title = `Novedad ${info.project.name} ${Date.now() % 100_000}`;
  await page.goto('/login?next=/admin/help?kind=news');
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.adminEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Nueva novedad' })).toBeVisible();
  const form = page.locator('form').filter({ hasText: 'Crear entrada' });
  // The form comes ready for news: the type and today's date are already there.
  await expect(form.locator('select[name="kind"]')).toHaveValue('news');
  await expect(form.getByLabel(/Fecha \(solo novedades/)).not.toHaveValue('');
  // Empty the base content first if the help center has none saved.
  const load = page.getByRole('button', { name: 'Cargar contenido base' });
  if (await load.isVisible()) {
    await load.click();
    // Loading the base content asks first (ADR-333).
    await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, cargar' }).click();
  }

  await form.getByPlaceholder('Título o pregunta').first().fill(title);
  await form
    .getByPlaceholder(/Respuesta/)
    .first()
    .fill('Texto de la novedad.');
  await form.getByLabel('Pasajeros (app)').check();
  await form.getByLabel(/Programar para/).fill('2099-01-01T08:00');
  await form.getByLabel(/Avisar en la campana/).check();
  await form.getByRole('button', { name: 'Crear entrada' }).click();
  await expect(page.getByText('Entrada creada.').first()).toBeVisible();

  // The preview shows it marked as scheduled, and the public help does not have it yet.
  await page.getByRole('link', { name: 'Pasajeros (app)', exact: true }).first().click();
  await expect(page).toHaveURL(/\/admin\/help\/preview\?audience=passenger/);
  await expect(page.getByRole('heading', { name: 'Vista previa de la ayuda' })).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(/Programada · /).first()).toBeVisible();
  await page
    .getByRole('link', { name: 'Conductores (app de transportistas)', exact: true })
    .click();
  await expect(page).toHaveURL(/audience=driver/);
  await expect(page.getByRole('heading', { name: 'Vista previa de la ayuda' })).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
});
