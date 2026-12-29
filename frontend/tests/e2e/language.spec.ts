import { expect, test } from '@playwright/test';
import { createDevice, createReading } from '../support/devices';

test('keeps the selection when switching languages and restores English after reload', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
  await page.route('**/api/graphql', route => {
    const { operationName, variables } = route.request().postDataJSON();
    if (operationName !== 'DeviceCatalog' || Object.keys(variables).length) return route.fallback();
    const device = createDevice({ latestReading: createReading({ fillPercent: 42.5 }) });
    return route.fulfill({ json: { data: { devicesConnection: { nodes: [device], pageInfo: { hasNextPage: false, endCursor: device.id } } } } });
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'RO', pressed: true })).toBeVisible();
  const device = page.getByRole('button', { name: /sgr-01/ });
  await device.click();
  await page.getByRole('button', { name: 'EN' }).click();
  await expect(device).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Map of return points' })).toContainText('Fill level 42.5%');
  await expect(page.getByTitle('Zoom in')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'EN', pressed: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Return points' })).toBeVisible();

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const header = page.getByRole('banner');
    await expect(header.getByRole('button', { name: 'EN' })).toBeInViewport();
    expect(await header.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
