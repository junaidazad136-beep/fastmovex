import { expect, test } from './fixtures';
import { API, DEMO_PASSWORD } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

/** A sneaker in Men's sneakers, size 46 in stock (a size the demo shoes do not use), so "your size" has something to show. */
async function sneaker(tag: string) {
  const login = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' }, body: JSON.stringify({ identifier: 'admin@demo.fastmovex.test', password: DEMO_PASSWORD }) });
  const auth = { authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}` };
  const cats = (await (await fetch(`${API}/admin/categories`, { headers: auth })).json()) as { id: string; slug: string }[];
  const categoryId = cats.find((c) => c.slug === 'men-sneakers')!.id;
  const p = (await (await fetch(`${API}/admin/products`, {
    method: 'POST', headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ title: `Trail runner ${tag}`, titleAr: 'حذاء جري', categoryId, variants: [{ sku: `E2E-SNK-${tag}`, priceMinor: '15900', initialStock: 4, optionValues: { Size: '46', Colour: 'Black' } }] }),
  })).json()) as { id: string };
  const form = new FormData();
  form.append('file', new Blob([PNG], { type: 'image/png' }), 'p.png');
  await fetch(`${API}/admin/products/${p.id}/images`, { method: 'POST', headers: auth, body: form });
  await fetch(`${API}/admin/products/${p.id}/status`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'ACTIVE' }) });
  return { remove: () => fetch(`${API}/admin/products/${p.id}/status`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'ARCHIVED' }) }) };
}

test.describe('Shoes › Men › Sneakers', () => {
  test('tabs and type circles take the shopper down one level at a time, in English and Arabic', async ({ page }) => {
    await page.goto('/en/c/shoes');
    const tabs = page.getByTestId('category-tabs');
    await expect(tabs.getByRole('link')).toHaveText(['All', 'Men', 'Women', 'Kids', 'Baby']);
    await expect(tabs.getByRole('link', { name: 'All', exact: true })).toHaveAttribute('aria-current', 'page');
    await tabs.getByRole('link', { name: 'Men', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/c\/men-shoes/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("Men's shoes");
    await expect(page.getByTestId('category-tabs').getByRole('link', { name: 'Men', exact: true })).toHaveAttribute('aria-current', 'page');
    await page.getByTestId('subcategory-circles').getByRole('link', { name: 'Sneakers' }).click();
    await expect(page).toHaveURL(/\/en\/c\/men-sneakers/);
    const siblings = page.getByTestId('category-siblings');
    await expect(siblings.getByRole('link', { name: 'Sneakers' })).toHaveAttribute('aria-current', 'page');
    await siblings.getByRole('link', { name: "All Men's shoes" }).click();
    await expect(page).toHaveURL(/\/en\/c\/men-shoes/);

    await page.goto('/ar/c/bags');
    await expect(page.getByTestId('category-tabs').getByRole('link')).toHaveText(['الكل', 'حقائب يد', 'حقائب ظهر', 'سفر', 'محافظ']);
  });

  test('your size is remembered in the department and forgotten with one tap', async ({ page, context }) => {
    const tag = Math.random().toString(36).slice(2, 8);
    const p = await sneaker(tag);
    try {
      await page.goto('/en/c/men-sneakers?size=46');
      await expect(page.locator(`a[href*="trail-runner-${tag}"]`).first()).toBeAttached();
      await expect.poll(async () => (await context.cookies()).find((c) => c.name === 'fmx_sizes')?.value ?? '').toContain('46');
      await page.goto('/en/c/men-shoes');
      await expect(page.getByTestId('your-size')).toContainText('46');
      await expect(page.locator(`a[href*="trail-runner-${tag}"]`).first()).toBeAttached();
      await page.getByTestId('your-size-clear').click();
      await expect(page).toHaveURL(/size=all/);
      await expect(page.getByTestId('your-size')).toHaveCount(0);
      await page.goto('/en/c/men-shoes');
      await expect(page.getByTestId('your-size')).toHaveCount(0);
      // other departments never borrow a men's size
      await page.goto('/en/c/men-sneakers?size=46');
      await page.goto('/en/c/women-shoes');
      await expect(page.getByTestId('your-size')).toHaveCount(0);
    } finally {
      await p.remove();
    }
  });
});
