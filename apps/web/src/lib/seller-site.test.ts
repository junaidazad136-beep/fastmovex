import { describe, expect, it } from 'vitest';
import { isSellerSite, SELLER_PATH, sellerHost, sellerSiteRedirect } from './seller-site';

describe('Seller Central on its own address', () => {
  const env = { SELLER_HOST: 'https://Sell.FastMoveX.qa/' };
  it('reads the host from SELLER_HOST, whatever its form', () => {
    expect(sellerHost(env)).toBe('sell.fastmovex.qa');
    expect(sellerHost({})).toBeNull();
  });
  it('knows its own address only', () => {
    expect(isSellerSite('sell.fastmovex.qa', env)).toBe(true);
    expect(isSellerSite('fastmovex.qa', env)).toBe(false);
    expect(isSellerSite('sell.fastmovex.qa', {})).toBe(false); // not configured: one site, as before
  });
  it('sends shop pages to Seller Central, and sign-in to its own sign-in page', () => {
    expect(sellerSiteRedirect('/en', '')).toBe('/en/seller');
    expect(sellerSiteRedirect('/ar/cart', '')).toBe('/ar/seller');
    expect(sellerSiteRedirect('/en/p/some-product', '')).toBe('/en/seller');
    expect(sellerSiteRedirect('/en/login', '?next=%2Fen%2Fseller%2Forders')).toBe('/en/seller/login?next=%2Fen%2Fseller%2Forders');
    expect(sellerSiteRedirect('/en/register', '')).toBe('/en/seller/register');
  });
  it('serves Seller Central and the shared pages behind its links', () => {
    for (const p of ['/en/seller', '/en/seller/orders/1', '/ar/seller-policy', '/en/forgot-password', '/en/terms', '/ar/privacy']) expect(sellerSiteRedirect(p, '')).toBeNull();
  });
  it('marks the paths the shop answers with "not found"', () => {
    expect(SELLER_PATH.test('/en/seller')).toBe(true);
    expect(SELLER_PATH.test('/ar/seller/products')).toBe(true);
    expect(SELLER_PATH.test('/en/seller-policy')).toBe(true);
    expect(SELLER_PATH.test('/en/sellers-guide')).toBe(false);
    expect(SELLER_PATH.test('/en/store/doha')).toBe(false);
  });
});
