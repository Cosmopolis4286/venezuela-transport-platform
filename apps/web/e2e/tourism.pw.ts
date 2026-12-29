import { randomUUID } from 'node:crypto';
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
  // The booking test below takes 2 seats from this same departure (once per browser project, in
  // parallel), so the count left depends on the order: check that it is shown, not its value.
  await expect(page.getByText(/^Quedan? \d+ cupos?$/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Consultar esta fecha' }).or(page.getByText('US$ 95')),
  ).toBeVisible();
});

test('a traveler books a departure, pays and gets the confirmed booking', async ({ page }) => {
  const { tourism: t } = seed();
  const email = `viajero-${randomUUID().slice(0, 8)}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Viajera');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill('una frase larga de prueba');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  await page.goto(`/es/turismo/${t.slug}`);
  await page.getByRole('link', { name: 'Reservar', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Reservar' })).toBeVisible();
  await page.getByLabel('Cupos').fill('2');
  await page.getByLabel('Nombre de contacto').fill('Rosa Viajera');
  await page.getByLabel(/Teléfono/).fill('04141234567');
  await page.getByRole('button', { name: 'Apartar cupos y pagar' }).click();

  // Held and waiting for the money: the same payment area as a bus ticket.
  await expect(page.getByText('Esperando el pago')).toBeVisible();
  await page
    .getByRole('button', { name: /^Pagar con/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Simular pago (pruebas)' }).click();
  await expect(page.getByText('¡Reserva confirmada!')).toBeVisible();
  await expect(
    page
      .getByText('US$ 190.00')
      .or(page.getByText(/190[.,]00/))
      .first(),
  ).toBeVisible();

  // It shows in the traveler's list.
  await page.goto('/portal/tourism');
  await expect(page.getByText(t.title)).toBeVisible();
  await expect(page.getByText('Confirmada')).toBeVisible();
});

test('a tourism operator saves an offer that waits for the platform to review it', async ({
  page,
}, testInfo) => {
  const s = seed();
  const base = `/portal/organizations/${s.tourismOrganizationId}/tourism`;
  const title = `Paseo en curiara ${testInfo.project.name} ${randomUUID().slice(0, 6)}`;
  await page.goto(`/login?next=${base}`);
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.tourismOwnerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mis ofertas' })).toBeVisible();

  await page.getByRole('link', { name: 'Nueva oferta' }).click();
  // An operator never sets visibility or order: the platform decides.
  await expect(page.getByLabel(/Publicada/)).toHaveCount(0);
  await page
    .getByLabel('Dirección (en la web: /turismo/…)')
    .fill(`curiara-${randomUUID().slice(0, 8)}`);
  await page.getByLabel('Ciudad').fill('Tucupita');
  await page.getByLabel('Estado').fill('Delta Amacuro');
  await page.getByLabel('Título').first().fill(title);
  await page.getByRole('button', { name: 'Guardar para revisión' }).click();

  await expect(page).toHaveURL(new RegExp(`${base}$`));
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText('En revisión').first()).toBeVisible();

  // The operator uploads a photo into the gallery (ADR-265).
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await page.getByLabel('Foto', { exact: true }).setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await page.getByRole('button', { name: 'Subir foto' }).click();
  await expect(page.getByText('Foto agregada a la galería.').first()).toBeVisible();
  await expect(page.locator('textarea[name="gallery"]').first()).toHaveValue(
    /\/api\/v1\/tourism\/photos\//,
  );
});

test('a company reviews its payment methods and saves a collection account (ADR-272)', async ({
  page,
}) => {
  const s = seed();
  const url = `/portal/organizations/${s.tourismOrganizationId}/payments`;
  await page.goto(`/login?next=${url}`);
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.tourismOwnerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Métodos de pago y cuentas de cobro' }),
  ).toBeVisible();

  // One compact row per method; the account form opens in place and is checked by format.
  const row = page.getByRole('listitem').filter({ hasText: 'Pago móvil' }).first();
  await row.getByText(/Registrar la cuenta|Editar la cuenta/).click();
  await row.getByLabel('Banco').fill('Banco de Venezuela');
  await row.getByLabel('Teléfono').fill('0414-1234567');
  await row.getByLabel('RIF o cédula').fill('J-12345678-9');
  await row.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/código de 4 dígitos/).first()).toBeVisible();
  await row.getByLabel('Banco').fill('0102 – Banco de Venezuela');
  await row.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cuenta guardada.').first()).toBeVisible();

  // Deleting asks first (ADR-333): «Cancelar» and Esc keep the account, «Sí, eliminar» removes it.
  const rowAgain = page.getByRole('listitem').filter({ hasText: 'Pago móvil' }).first();
  await rowAgain.locator('details').evaluate((el) => el.setAttribute('open', ''));
  await rowAgain.getByRole('button', { name: 'Eliminar la cuenta' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByText('¿Eliminar la cuenta?')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  await rowAgain.getByRole('button', { name: 'Eliminar la cuenta' }).click();
  await expect(dialog).toBeVisible();
  // Esc only counts once the dialog has taken the focus (it starts on «Cancelar»).
  await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(rowAgain.getByText(/Editar la cuenta/)).toBeVisible();
  await rowAgain.getByRole('button', { name: 'Eliminar la cuenta' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Sí, eliminar' }).click();
  // The account is gone: the row offers to register it again.
  await expect(rowAgain.getByText('Registrar la cuenta')).toBeVisible();
});

test('a company reads the exchange rates and their history but cannot edit them (ADR-277)', async ({
  page,
}) => {
  const s = seed();
  const url = `/portal/organizations/${s.tourismOrganizationId}/exchange-rates`;
  await page.goto(`/login?next=${url}`);
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(s.tourismOwnerEmail);
  await page.getByLabel('Contraseña').fill(s.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Histórico y variación' })).toBeVisible();
  await expect(page.getByText('Día anterior').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar tasas' })).toHaveCount(0);
  await expect(page.getByRole('textbox')).toHaveCount(0);
});
