import { expect, test, type Page } from '@playwright/test';

async function waitForFullDevice(page: Page, id: string) {
  // The default simulator fills the first two bags in about 30 and 40 seconds.
  test.setTimeout(100_000);
  await page.goto('/admin/devices/' + id);
  const article = page.getByRole('article');
  await expect(article.getByText('Plin', { exact: true })).toBeVisible({ timeout: 65_000 });
  await expect(page.getByText(/^Aparat plin ·/)).toBeVisible();
  return article;
}

test('replacing a full bag resumes collection and records the event', async ({ page }) => {
  const article = await waitForFullDevice(page, 'sgr-01');
  const replace = article.getByRole('button', { name: 'Sac schimbat' });
  await replace.click();
  await expect(article.getByRole('status')).toHaveText('Aplicată');
  await expect(article).toContainText('Disponibil');
  await expect(replace).toHaveCount(0);
  await expect(page.getByText(/^Sac schimbat ·/)).toBeVisible();
});

test('bag replacement preserves the RetuRO freeze until the operator unfreezes', async ({ page }) => {
  const article = await waitForFullDevice(page, 'sgr-02');
  await article.getByRole('button', { name: 'Suspendă colectarea · Așteaptă RetuRO' }).click();
  const frozen = article.getByText('Așteaptă RetuRO', { exact: true });
  await expect(frozen).toBeVisible();
  await article.getByRole('button', { name: 'Sac schimbat' }).click();
  await expect(article).toContainText(/Umplere\s+0\s*%/);
  await expect(frozen).toBeVisible();
  await expect(article).toContainText('Colectare oprită');
  await article.getByRole('button', { name: 'Reia colectarea' }).click();
  await expect(article).toContainText('Disponibil');
  await expect(frozen).toHaveCount(0);
});
