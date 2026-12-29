import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Avoid external tile requests. Leaflet still renders the markers and popups.
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
});

test('select a map device and navigate to its operator page', async ({ page }) => {
  const catalogRequests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/devices') catalogRequests.push('REST');
    if (path === '/api/graphql' && request.postDataJSON().operationName === 'DeviceCatalog') catalogRequests.push('DeviceCatalog');
  });
  await page.goto('/');
  const list = page.getByRole('list');
  const device = list.getByRole('button', { name: /sgr-01/ });
  await device.click();
  await expect(device).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Harta punctelor de returnare' })).toContainText('sgr-01');
  await page.getByRole('link', { name: 'Administrare' }).click();
  await page.getByRole('link', { name: /sgr-01/ }).click();
  await expect(page).toHaveURL('/admin/devices/sgr-01');
  await page.reload();
  await expect(page.getByRole('article')).toContainText('sgr-01');
  await page.getByRole('link', { name: /Toate aparatele/ }).click();
  await expect(page).toHaveURL('/admin');
  await expect(page.getByRole('link', { name: /sgr-01/ })).toBeVisible();
  expect(catalogRequests.length).toBeGreaterThanOrEqual(3);
  expect([...new Set(catalogRequests)]).toEqual(['DeviceCatalog']);
});

test('freeze and unfreeze a simulator through the legacy device link', async ({ page }) => {
  await page.goto('/admin?device=sgr-03');
  await expect(page).toHaveURL('/admin/devices/sgr-03');
  const article = page.getByRole('article');
  await expect(article).toContainText('Disponibil');
  const freeze = article.getByRole('button', { name: 'Suspendă colectarea', exact: true });
  const unfreeze = article.getByRole('button', { name: 'Reia colectarea' });
  await freeze.click();
  await expect(unfreeze).toBeEnabled();
  await expect(article.getByRole('status')).toContainText('Aplicată');
  await expect(article).toContainText('Colectare oprită');
  await unfreeze.click();
  await expect(freeze).toBeEnabled();
  await expect(article.getByRole('status')).toContainText('Aplicată');
  await expect(article).toContainText('Disponibil');
});
