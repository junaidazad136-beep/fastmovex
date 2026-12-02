import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

const FINANCE = 'finance@demo.fastmovex.test';

test.describe('Finance: commission and seller payouts', () => {
  test('finance sets a category commission, sees what the seller keeps, and can turn it off', async ({ page }) => {
    await signIn(page, FINANCE);
    await page.getByRole('link', { name: 'Commission' }).click();
    await expect(page).toHaveURL(/\/commission$/);
    await expect(page.getByTestId('commission-default')).not.toHaveText('…');

    await page.getByTestId('commission-add').click();
    const cat = page.getByTestId('commission-category');
    await expect(cat.locator('option').nth(1)).toBeAttached();
    await cat.selectOption({ index: 1 });
    const name = `E2E ${Date.now()}`;
    await page.getByLabel('Name (optional)').fill(name);
    await page.getByTestId('commission-percent').fill('7.5');
    await expect(page.getByTestId('commission-example')).toContainText('FastMoveX keeps QAR 7.50 · seller gets QAR 92.50');
    await page.getByTestId('commission-save').click();

    const row = page.getByTestId('commission-row').filter({ hasText: name });
    await expect(row).toContainText('7.5%');
    await row.getByRole('switch').click();
    await expect(page.getByText('Rule turned off')).toBeVisible();
  });

  test('the payouts page lists requests by stage', async ({ page }) => {
    await signIn(page, FINANCE);
    await page.getByRole('link', { name: 'Seller payouts' }).click();
    await expect(page.getByRole('heading', { name: 'Seller payouts' })).toBeVisible();
    for (const tab of ['To approve', 'To pay', 'Paid', 'Rejected']) await expect(page.getByRole('tab', { name: new RegExp(tab) })).toBeVisible();
    await page.getByRole('tab', { name: 'Paid' }).click();
    await expect(page).toHaveURL(/status=PAID/);
  });
});
