/**
 * "Buy 2, save 10%" — the same rule as the cart: from `minQty` units every unit costs `percent` less than the regular
 * price; a deal that is cheaper still wins (they never stack). Returns the unit price for `qty` (minor units).
 */
export function multiBuyUnit(nowMinor: string, listMinor: string, qty: number, offer: { minQty: number; percent: number } | null | undefined): { unit: bigint; applied: boolean } {
  const now = BigInt(nowMinor);
  if (!offer || qty < offer.minQty) return { unit: now, applied: false };
  const list = BigInt(listMinor);
  const offered = list - (list * BigInt(Math.round(offer.percent * 100))) / 10_000n;
  return offered < now ? { unit: offered, applied: true } : { unit: now, applied: false };
}
