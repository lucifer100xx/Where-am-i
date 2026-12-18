import { expect, test } from '@playwright/test';

test('a downloaded scene is verified, then plays from the cache with the network off', async ({ page, context }) => {
  await page.goto('/play/forest-cabin');
  // Wait for the service worker to take control, so the app shell works offline.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });

  await page.getByRole('button', { name: 'Quality and offline' }).click();
  await page.getByRole('button', { name: /Download for offline ·/ }).click();
  await expect(page.getByText(/Downloaded and verified/)).toBeVisible({ timeout: 20000 });

  await page.goto('/settings#storage');
  await expect(page.getByText('verified', { exact: false }).first()).toBeVisible();

  await context.setOffline(true);
  await page.goto('/play/forest-cabin');
  await expect(page.getByTestId('player')).toHaveAttribute('data-source', 'video');
  await expect(page.getByText(/Video loop · \d+p · offline/)).toBeVisible();
  const ready = await page.getByTestId('scene-video').evaluate(
    (v: HTMLVideoElement) => new Promise<number>((r) => (v.readyState >= 2 ? r(v.readyState) : v.addEventListener('loadeddata', () => r(v.readyState), { once: true }))),
  );
  expect(ready).toBeGreaterThanOrEqual(2);

  // A scene that isn't downloaded falls back to the live render rather than breaking.
  await page.goto('/play/midnight-tokyo');
  await expect(page.getByTestId('player')).toHaveAttribute('data-source', 'live', { timeout: 15000 });
  await context.setOffline(false);
});

test('removing a download clears it everywhere', async ({ page }) => {
  await page.goto('/play/ocean-retreat');
  await page.getByRole('button', { name: 'Quality and offline' }).click();
  await page.getByRole('button', { name: /Download for offline ·/ }).click();
  await expect(page.getByText(/Downloaded and verified/)).toBeVisible({ timeout: 20000 });
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: /Download for offline ·/ })).toBeVisible();
  const cached = await page.evaluate(async () => (await (await caches.open('we-media-v1')).keys()).length);
  expect(cached).toBe(0);
});
