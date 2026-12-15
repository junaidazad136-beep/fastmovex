/**
 * Barcodes FastMoveX does not know yet, looked up in free open product databases: Open Food Facts (food and drink)
 * and Open Beauty Facts (cosmetics, soap, shampoo). Both are community data under the Open Database License, so we
 * take only the name, brand and size, never their photos. Their rules ask for a User-Agent naming the app.
 */
export interface OpenBarcodeMatch {
  source: 'Open Food Facts' | 'Open Beauty Facts';
  title: string;
  titleAr: string | null;
  brandName: string | null;
  quantity: string | null;
}

const SOURCES = [
  { name: 'Open Food Facts', base: 'https://world.openfoodfacts.org' },
  { name: 'Open Beauty Facts', base: 'https://world.openbeautyfacts.org' },
] as const;
const FIELDS = 'product_name,product_name_en,product_name_ar,brands,quantity';
const TIMEOUT_MS = 4_000;
export const OPEN_BARCODE_UA = 'FastMoveX/1.0 (seller product lookup; https://fastmovex.qa)';

/** EAN-8, UPC-A, EAN-13 and GTIN-14: the codes these databases use. */
export const isRetailBarcode = (code: string) => /^(\d{8}|\d{12,14})$/.test(code);

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null);

export async function lookupOpenBarcode(code: string, fetchFn: typeof fetch = fetch): Promise<OpenBarcodeMatch | null> {
  if (!isRetailBarcode(code)) return null;
  for (const s of SOURCES) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetchFn(`${s.base}/api/v2/product/${code}.json?fields=${FIELDS}`, { headers: { 'User-Agent': OPEN_BARCODE_UA, Accept: 'application/json' }, signal: ctl.signal });
      if (!res.ok) continue; // 404 = not in this database
      const body = (await res.json()) as { status?: number; product?: Record<string, unknown> };
      const p = body.product;
      if (body.status !== 1 || !p) continue;
      const name = text(p.product_name_en, 150) ?? text(p.product_name, 150);
      if (!name) continue;
      const brand = text(String(p.brands ?? '').split(',')[0], 80);
      const quantity = text(p.quantity, 40);
      const title = [brand && !name.toLowerCase().includes(brand.toLowerCase()) ? brand : null, name, quantity].filter(Boolean).join(' ').slice(0, 200);
      return { source: s.name, title, titleAr: text(p.product_name_ar, 200), brandName: brand, quantity };
    } catch {
      // slow or unreachable: try the next one, the seller can still type it in
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
