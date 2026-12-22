import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

const run = promisify(execFile);

test('pending command survives reload, expires offline and stale readings recover', async ({ page, context }) => {
  const simulator = process.env.SGR_E2E_SIMULATOR;
  if (!simulator || !/^[a-f0-9]{12,64}$/.test(simulator)) throw new Error('Missing isolated simulator ID');

  await page.goto('/admin/devices/sgr-03');
  const article = page.getByRole('article');
  const freeze = article.getByRole('button', { name: 'Suspendă colectarea', exact: true });
  await expect(freeze).toBeEnabled();

  const map = await context.newPage();
  await map.route('https://tile.openstreetmap.org/**', route => route.abort());
  await map.goto('/');
  const row = map.getByRole('list').getByRole('button', { name: /sgr-03/ });
  await expect(row.locator('time')).toBeVisible();
  await expect(row).not.toContainText('Date vechi');

  await run('docker', ['stop', simulator]);
  try {
    await freeze.click();
    await expect(article.getByRole('status')).toHaveText('În așteptare');
    await page.reload();
    await expect(article.getByRole('status')).toHaveText('În așteptare');
    await expect(freeze).toBeDisabled();
    // A restored command shows its own result, not the generic last-command summary.
    await expect(article.getByRole('status')).toHaveText('Expirată', { timeout: 18_000 });
    await expect(freeze).toBeEnabled();
    await expect(row).toContainText('Date vechi', { timeout: 25_000 });
  } finally {
    await run('docker', ['start', simulator]);
  }
  await expect(row.getByText('Date vechi')).toHaveCount(0);
  await expect(row.locator('time')).toBeVisible();
  await expect(article.getByRole('status')).toHaveText('Expirată');
  await expect(freeze).toBeEnabled();
});
