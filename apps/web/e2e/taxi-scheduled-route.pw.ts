import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SEED_FILE, type Seed } from './support/seed';

// prettier-ignore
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
      new RegExp(`/portal/organizations/${s.taxiOrganizationId}/routes/${s.taxiRouteId}$`),
    );

    await expect(page.getByRole('heading', { level: 1, name: s.taxiRouteName })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Precios' })).toBeVisible();
    await expect(page.getByLabel(/Precio de .* a .*/)).toHaveValue('6.50');
    await expect(page.getByRole('heading', { name: 'Horarios' })).toBeVisible();
    await expect(page.getByText(/10:30 →/)).toBeVisible();
    await expect(page.getByText(/4 puestos/)).toBeVisible();

    // Taxi departures use a numeric capacity, not a bus-style seat layout.
    await expect(page.getByLabel('Mapa de puestos de las 10:30')).toHaveCount(0);
  },
);

// prettier-ignore
test(
  'passengers can find the scheduled taxi route and see its available capacity',
  async ({ page }) => {
    const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
    await page.goto(
      `/es/buscar?from=${s.destinationId}&to=${s.originId}&date=${s.serviceDate}`,
    );

    const route = page.getByRole('listitem').filter({ hasText: s.taxiRouteName });
    await expect(route).toHaveCount(1);
    await expect(route).toContainText('4 de 4 puestos libres');
    await expect(route.getByRole('link', { name: 'Reservar', exact: true })).toBeVisible();
  },
);

// prettier-ignore
test(
  'the taxi departure is assigned and confirmed before a passenger can reserve it',
  async ({ page }) => {
    const s = JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Seed;
    const dispatchUrl =
      `/portal/organizations/${s.taxiOrganizationId}/dispatch?date=${s.serviceDate}`;
    await page.goto(`/login?next=${encodeURIComponent(dispatchUrl)}`);
    await page.getByRole('tab', { name: 'Con contraseña' }).click();
    await page.getByLabel('Correo').fill(s.taxiOwnerEmail);
    await page.getByLabel('Contraseña').fill(s.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    await expect(page).toHaveURL(/\/portal\/organizations\/[^/]+\/dispatch\?/);
    await expect(page.getByRole('heading', { name: 'Despacho' })).toBeVisible();
    const departure = page.getByRole('listitem').filter({ hasText: s.taxiRouteName });
    await expect(departure).toContainText('Confirmada');
    await expect(departure.getByLabel('Vehículo')).toHaveValue(s.taxiVehicleId);
    await expect(departure.getByLabel('Conductor')).toHaveValue(s.taxiDriverUserId);

    await page.goto(
      `/es/buscar?from=${s.destinationId}&to=${s.originId}&date=${s.serviceDate}`,
    );
    const result = page.getByRole('listitem').filter({ hasText: s.taxiRouteName });
    await expect(result).toContainText('4 de 4 puestos libres');
    await result.getByRole('link', { name: 'Reservar', exact: true }).click();
    await expect(page).toHaveURL(/\/es\/reservar\?/);
    await expect(
      page.getByRole('heading', { name: new RegExp(s.destinationName) }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: new RegExp(s.originName) }),
    ).toBeVisible();
  },
);
