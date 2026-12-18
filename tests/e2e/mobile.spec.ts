import { expect, test } from '@playwright/test';

test('mobile: bottom navigation and player sheets', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).last();
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'Collection' }).click();
  await expect(page).toHaveURL(/\/collection/);
  await nav.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings/);
  await nav.getByRole('link', { name: 'Player' }).click();
  await expect(page).toHaveURL(/\/play\//);

  await page.getByRole('button', { name: 'Play (Space)' }).click();
  await page.getByRole('button', { name: 'Sound mixer' }).click();
  const sheet = page.getByRole('dialog', { name: 'Sound' });
  await expect(sheet).toBeVisible();
  const box = await sheet.boundingBox();
  const vp = page.viewportSize()!;
  // A bottom sheet: full width, anchored to the bottom of the screen.
  expect(box!.width).toBeGreaterThan(vp.width * 0.9);
  expect(Math.round(box!.y + box!.height)).toBeGreaterThanOrEqual(vp.height - 4);
});
