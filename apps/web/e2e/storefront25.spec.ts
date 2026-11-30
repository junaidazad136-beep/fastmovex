import { expect, test } from './fixtures';

/** The FastMoveX app-style home: header, chips, slider, cards with "Add", barcode search, five tabs on phones. */
test.describe('Storefront look (FastMoveX)', () => {
  test('phone: logo with tagline, Qatar, shortcuts, Hot / New / Deals with three cards across, five tabs', async ({ page }) => {
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto('/en');
    await expect(page.getByRole('img', { name: 'FastMoveX' }).first()).toBeVisible();
    await expect(page.getByTestId('logo-tagline').first()).toHaveText(/SHOP SMART\s*LIVE BETTER/);
    await expect(page.getByTestId('location-button')).toContainText('Qatar');
    // popular searches live in the search box on phones (rotating hint), not in a row of chips
    await expect(page.getByTestId('popular-chip').first()).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Shortcuts' }).getByRole('link')).toHaveCount(4);
    const tabs = page.getByRole('navigation', { name: 'Menu' }).getByRole('link');
    await expect(tabs).toHaveCount(5);
    await expect(tabs.nth(1)).toHaveText('Explore');
    await expect(tabs.nth(3)).toHaveText('Wishlist');
    // the speed strip and the short slider come first
    await expect(page.getByTestId('speed-strip')).toBeVisible();
    await expect(page.getByTestId('hero-slider')).toBeVisible();
    // Flash deals panel: countdown, three product cards side by side, each with an "Add to cart" button
    const deals = page.getByTestId('rail-flash_deals');
    await expect(deals.getByTestId('deal-countdown')).toHaveText(/\d\d:\d\d$/);
    const cards = deals.getByTestId('product-card');
    const boxes = await Promise.all([0, 1, 2].map(async (i) => (await cards.nth(i).boundingBox())!));
    expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
    expect(boxes[2].x + boxes[2].width).toBeLessThanOrEqual(431);
    await expect(deals.getByTestId('scroll-track')).toBeVisible();
    // the location sheet holds the language switch
    await page.getByTestId('location-button').click();
    await expect(page.getByRole('dialog', { name: 'Where should we deliver?' })).toBeVisible();
    await expect(page.getByRole('dialog').getByTestId('locale-switch')).toBeVisible();
  });

  test('"Add" on a card puts a one-option product in the cart', async ({ page }) => {
    await page.goto('/en');
    // a product without options (one with colours/sizes opens the options sheet instead)
    const add = page.locator('button[data-testid="card-add"]:not([aria-haspopup])').filter({ visible: true }).first();
    await add.scrollIntoViewIfNeeded();
    await add.click();
    await expect(page.getByTestId('cart-count').first()).toHaveText('1');
    await expect(page.getByRole('status').or(page.getByText('Added to cart')).first()).toBeVisible();
  });

  test('camera search: the number under the barcode (or a SKU) opens the product', async ({ page }) => {
    await page.goto('/en');
    await page.getByTestId('barcode-search').first().click();
    const dialog = page.getByRole('dialog', { name: 'Scan the barcode on the pack' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Number under the barcode').fill('NPC20K');
    await dialog.getByRole('button', { name: 'Find' }).click();
    await expect(page).toHaveURL(/\/en\/p\/nova-powercore-20000-power-bank/);
  });
});
