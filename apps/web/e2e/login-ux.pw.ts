import { expect, test } from '@playwright/test';

test('the sign-in screen remembers the method and fixes e-mail typos (ADR-280)', async ({
  page,
}) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();
  await page.getByRole('tab', { name: 'Con contraseña' }).click();
  await page.getByLabel('Correo').fill('ana@gmial.com');
  await page.getByLabel('Correo').blur();
  await page.getByRole('button', { name: '¿Quisiste decir ana@gmail.com?' }).click();
  await expect(page.getByLabel('Correo')).toHaveValue('ana@gmail.com');

  // On the next visit to this device the password tab is the one that opens.
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Con contraseña' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});
