import { expect, test } from '@playwright/test';

test('settings persist, and preferences export and import round-trip', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('switch', { name: 'Allow lightning flashes' }).click();
  await expect(page.getByRole('switch', { name: 'Allow lightning flashes' })).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Allow lightning flashes' })).toHaveAttribute('aria-checked', 'true');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export preferences' }).click();
  const file = await (await download).path();

  await page.getByRole('button', { name: 'Reset' }).click();
  await page.getByRole('button', { name: 'Yes, reset' }).click();
  await expect(page.getByRole('switch', { name: 'Allow lightning flashes' })).toHaveAttribute('aria-checked', 'false');

  await page.getByTestId('import-preferences').setInputFiles(file);
  await expect(page.getByRole('switch', { name: 'Allow lightning flashes' })).toHaveAttribute('aria-checked', 'true');

  await page.getByTestId('import-preferences').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('nope') });
  await expect(page.getByText(/isn't valid JSON/)).toBeVisible();
});

test('lightning becomes available in the player once allowed', async ({ page }) => {
  await page.goto('/settings#accessibility');
  await page.getByRole('switch', { name: 'Allow lightning flashes' }).click();
  await expect(page.getByRole('switch', { name: 'Allow lightning flashes' })).toHaveAttribute('aria-checked', 'true');
  // Navigate in-app, the way a person would.
  await page.getByRole('link', { name: 'Player' }).first().click();
  await page.goto('/play/rainy-train-journey');
  await page.getByRole('button', { name: 'Weather and light' }).click();
  await expect(page.getByRole('dialog', { name: 'Atmosphere' }).getByLabel('Lightning')).toBeEnabled();
});
