import { isRetailBarcode, lookupOpenBarcode, OPEN_BARCODE_UA } from '../src/sellers/open-barcode';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('open barcode lookup', () => {
  it('only asks about real retail barcodes', async () => {
    const f = jest.fn();
    expect(isRetailBarcode('6281007011234')).toBe(true);
    expect(isRetailBarcode('ABC-123')).toBe(false);
    expect(await lookupOpenBarcode('SKU-12345', f as never)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('builds a title from brand, name and size, with the app named in the User-Agent', async () => {
    const f = jest.fn(async (_url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>)['User-Agent']).toBe(OPEN_BARCODE_UA);
      return json({ status: 1, product: { product_name: 'Laban Up', brands: 'Almarai, PepsiCo', quantity: '180 ml', product_name_ar: 'لبن أب' } });
    });
    expect(await lookupOpenBarcode('6281007011234', f as never)).toEqual({ source: 'Open Food Facts', title: 'Almarai Laban Up 180 ml', titleAr: 'لبن أب', brandName: 'Almarai', quantity: '180 ml' });
  });

  it('falls through to Open Beauty Facts, and gives up quietly when nothing answers', async () => {
    const f = jest.fn()
      .mockResolvedValueOnce(json({ status: 0 }, 404))
      .mockResolvedValueOnce(json({ status: 1, product: { product_name_en: 'Dove Beauty Bar', brands: 'Dove' } }));
    expect((await lookupOpenBarcode('8710447123456', f as never))?.source).toBe('Open Beauty Facts');
    const down = jest.fn().mockRejectedValue(new Error('offline'));
    expect(await lookupOpenBarcode('8710447123456', down as never)).toBeNull();
    expect(down).toHaveBeenCalledTimes(2);
  });
});
