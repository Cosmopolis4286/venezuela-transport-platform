import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('register with e-mail and password, sign out and sign in again', async ({ page }) => {
  const email = `pw-${randomUUID().slice(0, 8)}@example.test`;
  const password = 'una frase larga de prueba';

  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  // The terms checkbox is required: the form does not submit without it.
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/register/);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  // A new account is a passenger, not an operator: /portal is their own panel (next trip,
  // searches, account), never the operator portal, and offers no way to register a company.
  await expect(page).toHaveURL(/\/portal$/);
  await expect(page.getByRole('heading', { name: 'Hola, Rosa' })).toBeVisible();
  await expect(page.getByText('Mis organizaciones')).toHaveCount(0);
  await expect(page.getByText(/Registrar (mi )?(empresa|organización)/)).toHaveCount(0);

  // The bell of the top bar opens the inbox, and the sidebar has no submenu to open.
  await page.getByRole('button', { name: /^Avisos/ }).click();
  await expect(page.getByRole('dialog').getByText('Avisos', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('aside button[aria-expanded]')).toHaveCount(0);

  // The public header shows the account menu (and the bell) instead of "Iniciar sesión".
  await page.goto('/es');
  // On a phone the header's links live behind the menu button.
  const menuButton = page.getByRole('button', { name: 'Abrir menú' });
  const header = page.getByRole('banner');
  const accountButton = header.getByRole('button', { name: 'Menú de la cuenta' });
  const panelLink = header.getByRole('link', { name: 'Mi panel' });
  // The click can land before the page hydrates, so retry until the menu is open.
  await expect(async () => {
    if (await menuButton.isVisible()) await menuButton.click();
    await expect(accountButton.or(panelLink)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(header.getByRole('link', { name: 'Iniciar sesión' })).toHaveCount(0);
  // Wide screens: the dropdown shows the name and goes to the person's panel.
  if (await accountButton.isVisible()) {
    await expect(accountButton).toContainText('Rosa');
    await accountButton.click();
  }
  await expect(panelLink).toBeVisible();
  await expect(header.getByRole('link', { name: 'Mis viajes' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Salir' })).toBeVisible();

  // A booking opens inside the portal (the URL stays under /portal), not on the public site.
  await page.goto(`/portal/bookings/${randomUUID()}`);
  await expect(page).toHaveURL(/\/portal\/bookings\//);
  await expect(page.getByText('No encontramos esta reserva en este navegador.')).toBeVisible();
  await page.goto('/portal');

  // Sign-out lives in the account menu of the top bar (ADR-122).
  await page.getByRole('button', { name: 'Menú de la cuenta' }).click();
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill('una contraseña equivocada');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();

  // The e-mail stays after a wrong password; only the password is typed again.
  await expect(page.getByLabel('Correo')).toHaveValue(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/portal/);
});

test('my account: the name is fixed; change the password, then sign in with the new one', async ({
  page,
}) => {
  const email = `pw-${randomUUID().slice(0, 8)}@example.test`;
  const password = 'una frase larga de prueba';
  const next = 'otra frase larga y distinta';

  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Rosa');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page).toHaveURL(/\/portal$/);

  // Profile: the name is shown but not editable, and the contact starts unverified.
  await page.goto('/portal/account');
  await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible();
  await expect(page.getByText('Sin verificar')).toBeVisible();
  await expect(page.getByText('Tu nombre no se puede cambiar')).toBeVisible();
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveCount(0);
  // A passenger has no position in VTP: no access card at all.
  await expect(page.getByText('Tu acceso en VTP')).toHaveCount(0);
  await expect(page.getByText('Tus cargos y organizaciones')).toHaveCount(0);

  // Security: a wrong current password is refused; the right one changes it.
  await page
    .getByRole('navigation', { name: 'Secciones de mi cuenta' })
    .getByRole('link', { name: 'Seguridad' })
    .click();
  await expect(page).toHaveURL(/\/portal\/account\/security/);
  await expect(page.getByText('Este dispositivo', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Seguridad de tu cuenta' })).toBeVisible();
  await expect(page.getByText('Protección básica')).toBeVisible();
  await page.getByLabel('Contraseña actual', { exact: true }).fill('no es la contraseña');
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(next);
  await page.getByLabel('Repite la contraseña nueva', { exact: true }).fill(next);
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByText('La contraseña actual no es correcta.')).toBeVisible();
  await page.getByLabel('Contraseña actual', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByText('Contraseña actualizada.').first()).toBeVisible();

  // Notices: quiet hours are saved and can be removed; privacy shows the terms status.
  const tabs = page.getByRole('navigation', { name: 'Secciones de mi cuenta' });
  await tabs.getByRole('link', { name: 'Avisos' }).click();
  await expect(page.getByRole('heading', { name: 'Tus avisos' })).toBeVisible();
  await page.getByLabel('Desde').fill('23:00');
  await page.getByLabel('Hasta').fill('05:30');
  await page.getByRole('button', { name: 'Activar' }).click();
  await expect(page.getByText('Guardamos tus horas de silencio.').first()).toBeVisible();
  await expect(page.getByLabel('Desde')).toHaveValue('23:00');
  await page.getByRole('button', { name: 'Quitar las horas de silencio' }).click();
  await expect(page.getByRole('button', { name: 'Activar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar las horas de silencio' })).toHaveCount(0);
  await tabs.getByRole('link', { name: 'Privacidad' }).click();
  await expect(page.getByRole('heading', { name: 'Tu privacidad' })).toBeVisible();
  await expect(page.getByText('Términos al día').first()).toBeVisible();

  await page.getByRole('button', { name: 'Menú de la cuenta' }).click();
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(next);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/portal/);
});
