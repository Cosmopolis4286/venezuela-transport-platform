import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { SEED_FILE, type Seed } from './support/seed';

const seed = () => JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;

test('tourism: filter by city and price, then read the full offer', async ({ page }) => {
  const { tourism: t } = seed();
  // The list is cached for a while: reload until the offers seeded for this run show up.
  await expect(async () => {
    await page.goto('/es/turismo');
    await expect(page.getByRole('heading', { name: t.title })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: t.otherTitle })).toBeVisible();

  // By city: only that one stays, and "clear" brings the other back.
  await page.getByLabel('Ciudad').selectOption(t.otherCity);
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByRole('heading', { name: t.otherTitle })).toBeVisible();
  await expect(page.getByRole('heading', { name: t.title })).toHaveCount(0);
  await page.getByRole('link', { name: 'Quitar filtros' }).click();
  await expect(page.getByRole('heading', { name: t.title })).toBeVisible();

  // By price: the US$ 30 one stays under 50; nothing matches a search with no results.
  await page.getByLabel('Precio máximo (US$)').fill('50');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByRole('heading', { name: t.otherTitle })).toBeVisible();
  await expect(page.getByRole('heading', { name: t.title })).toHaveCount(0);
  await page.getByLabel('Buscar').fill('zzzz-nada');
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await expect(page.getByText('Ninguna oferta coincide con esos filtros.')).toBeVisible();

  // The detail: gallery, what is included, policy and the code to quote.
  await page.goto(`/es/turismo/${t.slug}`);
  await expect(page.getByRole('heading', { name: t.title })).toBeVisible();
  await expect(page.locator('img[src="https://images.example.com/salto-1.jpg"]')).toHaveCount(1);
  await expect(page.locator('img[src="https://images.example.com/salto-2.jpg"]')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Incluye', exact: true })).toBeVisible();
  await expect(page.getByText('Almuerzo')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No incluye' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cancelación y cambios' })).toBeVisible();
  await expect(page.getByText('Gratis hasta 48 horas antes.')).toBeVisible();
  await expect(page.getByText(`Código: ${t.code}`)).toBeVisible();
  // Dated departures with the seats left (the departure's own price wins).
  await expect(page.getByRole('heading', { name: 'Próximas salidas' })).toBeVisible();
  await expect(page.getByText('Quedan 7 cupos')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Consultar esta fecha' }).or(page.getByText('US$ 95')),
  ).toBeVisible();
});
