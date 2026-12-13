import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures';
import { signIn } from './helpers';

const SELLER = 'seller.gadgets@demo.fastmovex.test';

/** Seller Central tools: help cases, the bell, inventory edits, earnings while listing, team invitations. */
test.describe('Seller Central tools', () => {
  test('open a case with support and see it in the list', async ({ page }) => {
    await signIn(page, SELLER);
    await page.goto('/en/seller/help');
    await page.getByTestId('case-new').click();
    await page.getByTestId('case-topic-listing').click();
    await page.locator('#case-subject').fill(`Photo rejected ${Date.now()}`);
    await page.locator('#case-message').fill('My product photo was rejected but it is my own photo. What should I change?');
    await page.getByTestId('case-send').click();
    await expect(page.getByTestId('seller-case')).toBeVisible();
    await expect(page.getByTestId('case-message')).toHaveCount(1);
    await page.getByTestId('case-reply').fill('Adding one more detail.');
    await page.getByTestId('case-reply-send').click();
    await expect(page.getByTestId('case-message')).toHaveCount(2);
  });

  test('barcode: a photo of the barcode is read (works without a built-in barcode reader, e.g. iPhone Safari)', async ({ page }) => {
    await signIn(page, SELLER);
    await page.goto('/en/seller/inventory?filter=all');
    await page.getByTestId('scan-open').click();
    await expect(page.getByTestId('scan-dialog')).toBeVisible();
    await page.getByTestId('scan-photo').setInputFiles(fileURLToPath(new URL('./assets/ean13-6291041500213.png', import.meta.url)));
    await expect(page.getByTestId('scan-dialog')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('inv-search')).toHaveValue('6291041500213');
  });

  test('category picker: go down Shoes › Men › Sneakers, or search by name', async ({ page }) => {
    await signIn(page, SELLER);
    await page.goto('/en/seller/products/new');
    await page.locator('#pf-cat').click();
    const list = page.getByTestId('category-picker-list');
    await list.getByRole('button', { name: 'Shoes', exact: true }).click();
    await list.getByRole('button', { name: 'Men', exact: true }).click();
    await list.getByRole('button', { name: 'Sneakers', exact: true }).click();
    await expect(page.locator('#pf-cat')).toHaveText(/Shoes › Men's shoes › Men's sneakers/);
    await expect(page.getByTestId('category-picker-deeper')).toHaveCount(0);
    await page.locator('#pf-cat').click();
    await page.getByTestId('category-picker-search').fill('abaya');
    await page.getByRole('button', { name: /^Abayas/ }).click();
    await expect(page.locator('#pf-cat')).toHaveText(/Fashion › Women's fashion › Abayas/);
  });

  test('inventory: change a price, save once, and it stays', async ({ page }) => {
    await signIn(page, SELLER);
    await page.goto('/en/seller/inventory?filter=all');
    const row = page.locator('tr[data-testid="inv-row"]').first();
    const price = row.getByTestId('inv-price');
    const was = await price.inputValue();
    const next = (Number(was) + 1).toFixed(2);
    await price.fill(next);
    await expect(page.getByTestId('inv-savebar')).toBeVisible();
    await page.getByTestId('inv-save').click();
    await expect(page.getByTestId('inv-savebar')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('tr[data-testid="inv-row"]').first().getByTestId('inv-price')).toHaveValue(next);
    // put it back
    await page.locator('tr[data-testid="inv-row"]').first().getByTestId('inv-price').fill(was);
    await page.getByTestId('inv-save').click();
    await expect(page.getByTestId('inv-savebar')).toHaveCount(0);
  });

  test('listing a product shows what the shop earns at that price', async ({ page }) => {
    await signIn(page, SELLER);
    await page.goto('/en/seller/products/new');
    await page.locator('#pf-cat').click();
    await page.getByTestId('category-picker-list').getByRole('button', { name: 'Electronics', exact: true }).click();
    await expect(page.locator('#pf-cat')).toContainText('Electronics');
    await page.locator('#pf-price').fill('100');
    await expect(page.getByTestId('earnings-hint')).toContainText('You get QAR');
  });

  test('the bell lists seller notifications; a team invitation gives a link', async ({ page }) => {
    await signIn(page, SELLER);
    await page.goto('/en/seller');
    await page.getByTestId('seller-bell').click();
    await expect(page.getByTestId('seller-bell-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.goto('/en/seller/team');
    await page.getByTestId('team-invite').click();
    await page.locator('#tm-name').fill(`E2E helper ${Date.now()}`);
    await page.getByTestId('team-create').click();
    await expect(page.getByTestId('team-link-url')).toContainText('/en/seller/join/');
  });
});
