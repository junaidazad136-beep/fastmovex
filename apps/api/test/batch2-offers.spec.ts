import { bestDeal } from '../src/catalog/product-card.service';
import { multiBuyUnit } from '../src/cart/cart.service';
import { multiBuyData } from '../src/products/seller-products.service';

describe('Buy more, save more (multi-buy)', () => {
  const offer = { multiBuyMinQty: 2, multiBuyBps: 1000 };

  it('below the quantity the price stays as it is', () => {
    expect(multiBuyUnit(6900n, 6900n, 1, offer)).toEqual({ unit: 6900n, multiBuy: false });
  });

  it('from the quantity every unit costs the percent less than the regular price', () => {
    expect(multiBuyUnit(6900n, 6900n, 2, offer)).toEqual({ unit: 6210n, multiBuy: true });
    expect(multiBuyUnit(5900n, 5900n, 3, { multiBuyMinQty: 3, multiBuyBps: 1500 })).toEqual({ unit: 5015n, multiBuy: true });
  });

  it('never stacks on a deal: the cheaper of the two wins', () => {
    // deal 50.00 is cheaper than 10% off 69.00 → the deal stays
    expect(multiBuyUnit(5000n, 6900n, 2, offer)).toEqual({ unit: 5000n, multiBuy: false });
    // deal 66.00 is dearer than 62.10 → the offer applies, counted from the regular price
    expect(multiBuyUnit(6600n, 6900n, 2, offer)).toEqual({ unit: 6210n, multiBuy: true });
  });

  it('no offer, no change', () => {
    expect(multiBuyUnit(6900n, 6900n, 5, { multiBuyMinQty: null, multiBuyBps: null })).toEqual({ unit: 6900n, multiBuy: false });
  });

  it('the product form sends both fields or neither', () => {
    expect(multiBuyData({})).toEqual({});
    expect(multiBuyData({ multiBuyMinQty: 2, multiBuyPercent: 10 })).toEqual({ multiBuyMinQty: 2, multiBuyBps: 1000 });
    expect(multiBuyData({ multiBuyMinQty: null, multiBuyPercent: null })).toEqual({ multiBuyMinQty: null, multiBuyBps: null });
    expect(() => multiBuyData({ multiBuyMinQty: 3 })).toThrow(/both/);
    expect(() => multiBuyData({ multiBuyMinQty: 3, multiBuyPercent: null })).toThrow(/both/);
  });
});

describe('Flash deal sold share', () => {
  const row = (sold: number, limit: number | null) => ({ dealPriceMinor: 7900n, stockLimit: limit, soldCount: sold, campaign: { endsAt: new Date(Date.now() + 86_400_000), countryCode: 'QA' } });

  it('reports how much of a limited deal is sold, never 100 while it is still on', () => {
    expect(bestDeal(9900n, 'QA', [row(36, 50)])?.soldPercent).toBe(72);
    expect(bestDeal(9900n, 'QA', [row(49, 50)])?.soldPercent).toBe(98);
    expect(bestDeal(9900n, 'QA', [row(0, 50)])?.soldPercent).toBe(0);
  });

  it('no limit, no share; a sold-out deal is no deal', () => {
    expect(bestDeal(9900n, 'QA', [row(10, null)])?.soldPercent).toBeNull();
    expect(bestDeal(9900n, 'QA', [row(50, 50)])).toBeNull();
  });
});
