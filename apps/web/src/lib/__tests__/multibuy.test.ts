import { describe, expect, it } from 'vitest';
import { multiBuyUnit } from '../multibuy';

describe('multiBuyUnit (same rule as the cart)', () => {
  const offer = { minQty: 3, percent: 15 };
  it('stays at the shown price below the quantity', () => expect(multiBuyUnit('5900', '5900', 2, offer)).toEqual({ unit: 5900n, applied: false }));
  it('drops every unit from the quantity', () => expect(multiBuyUnit('5900', '5900', 3, offer)).toEqual({ unit: 5015n, applied: true }));
  it('keeps a cheaper deal', () => expect(multiBuyUnit('4000', '5900', 3, offer)).toEqual({ unit: 4000n, applied: false }));
  it('no offer', () => expect(multiBuyUnit('5900', '5900', 9, null)).toEqual({ unit: 5900n, applied: false }));
});
