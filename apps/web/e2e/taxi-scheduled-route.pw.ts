import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SEED_FILE, type Seed } from './support/seed';

test(
  'a taxi line can publish a scheduled interurban route by capacity without a seat map',
  async ({ page }) => {
    const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
    await page.goto(`/login?next=/portal/organizations/${s.taxiOrganizationId}/routes`);
    await page.getByRole('tab', { name: 'Con contraseña' }).click();
    await page.getByLabel('Correo').fill(s.taxiOwnerEmail);
    await page.getByLabel('Contraseña').fill(s.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    await expect(page).toHaveURL(
      new RegExp(`/portal/organizations/${s.taxiOrganizationId}/routes`),
    );
    // Follow the route from the list to keep the portal session in the same navigation flow.
    await page.getByRole('link', { name: s.taxiRouteName, exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(
        `/portal/organizations/${s.taxiOrganizationId}/routes/${s.taxiRouteId}import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SEED_FILE, type Seed } from './support/seed';

test(
  'a taxi line can publish a scheduled interurban route by capacity without a seat map',
  async ({ page }) => {
    const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
    await page.goto(`/login?next=/portal/organizations/${s.taxiOrganizationId}/routes`);
    await page.getByRole('tab', { name: 'Con contraseña' }).click();
    await page.getByLabel('Correo').fill(s.taxiOwnerEmail);
    await page.getByLabel('Contraseña').fill(s.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    await expect(page).toHaveURL(
      new RegExp(`/portal/organizations/${s.taxiOrganizationId}/routes`),
    );
    // Follow the route from the list to keep the portal session in the same navigation flow.
    await page.getByRole('link', { name: s.taxiRouteName, exact: true }).click();
,
      ),
    );

    await expect(
      page.getByRole('heading', { level: 1, name: s.taxiRouteName }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Precios' })).toBeVisible();
    await expect(page.getByLabel(/Precio de .* a .*/)).toHaveValue('6.50');
    await expect(page.getByRole('heading', { name: 'Horarios' })).toBeVisible();
    await expect(page.getByText(/10:30 →/)).toBeVisible();
    await expect(page.getByText(/4 puestos/)).toBeVisible();

    // Taxi departures use a numeric capacity, not a bus-style seat layout.
    await expect(page.getByLabel('Mapa de puestos de las 10:30')).toHaveCount(0);
  },
);
