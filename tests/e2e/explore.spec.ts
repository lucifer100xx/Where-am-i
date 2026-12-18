import { expect, test } from '@playwright/test';
import { seriousViolations } from './a11y';

test('explore shows a featured scene, searches and filters by category', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /Step inside/ })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search scenes' }).or(page.getByLabel('Search scenes')).fill('padma');
  await expect(page.getByRole('heading', { name: '1 scene' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Padma River/ }).first()).toBeVisible();

  await page.getByLabel('Clear search').click();
  await page.getByRole('tab', { name: 'Explore Bengal' }).click();
  await expect(page.getByRole('heading', { name: '8 scenes' })).toBeVisible();
});

test('every thumbnail is a real image, not a placeholder', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'All' }).click();
  const broken = await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll<HTMLImageElement>('img[src^="/thumbs/"]')];
    await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
    return imgs.filter((i) => i.naturalWidth === 0).map((i) => i.src);
  });
  expect(broken).toEqual([]);
});

for (const path of ['/', '/collection', '/settings', '/create']) {
  test(`no serious accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await seriousViolations(page)).toEqual([]);
  });
}
