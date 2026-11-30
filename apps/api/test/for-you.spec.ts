import { ForYouService, mix } from '../src/home/for-you.service';

const e = (id: string, kind: 'popular' | 'deal' | 'new' = 'popular') => ({ id, reason: { kind } as const });

describe('For you feed', () => {
  it('mixes the lists in turns and never repeats a product', () => {
    const out = mix([
      { list: [e('a'), e('b'), e('c'), e('d')], take: 2 },
      { list: [e('b', 'deal'), e('x', 'deal')], take: 1 },
    ]);
    expect(out.map((x) => x.id)).toEqual(['a', 'b', 'x', 'c', 'd']);
    expect(out.find((x) => x.id === 'b')!.reason.kind).toBe('popular'); // first time it came up wins
  });

  it('a guest gets popular, deals and new products a page at a time, without sold-out cards', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValueOnce(ids.map((id) => ({ id }))).mockResolvedValueOnce([{ id: 'p29' }]),
      product: { findMany: jest.fn().mockResolvedValue([{ id: 'new1' }]) },
      category: { findMany: jest.fn().mockResolvedValue([{ id: 'c1', slug: 'electronics', name: 'Electronics', nameAr: 'إلكترونيات' }]) },
    };
    const cache = { wrap: jest.fn((_k: string, _t: number, fn: () => unknown) => fn()) };
    const cards = { hydrate: jest.fn(async (list: string[]) => list.map((id) => ({ id, inStock: id !== 'p1' }))) };
    const svc = new ForYouService(prisma as never, cache as never, cards as never);
    const first = await svc.page({ code: 'QA' } as never, undefined, { limit: 10 });
    expect(first.personal).toBe(false);
    expect(first.items.map((i) => i.id)).toEqual(['p0', 'p29', 'new1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']); // p1 sold out
    expect(first.items[1].reason.kind).toBe('deal');
    expect(first.hasMore).toBe(true);
    expect(first.chips).toEqual([{ slug: 'electronics', name: 'Electronics', nameAr: 'إلكترونيات' }]);
  });
});

describe('For you feed: what the page already shows', () => {
  it('leaves out the products listed in exclude', async () => {
    const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValueOnce(ids.map((id) => ({ id }))).mockResolvedValueOnce([]),
      product: { findMany: jest.fn().mockResolvedValue([]) },
      category: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const cache = { wrap: jest.fn((_k: string, _t: number, fn: () => unknown) => fn()) };
    const cards = { hydrate: jest.fn(async (list: string[]) => list.map((id) => ({ id, inStock: true }))) };
    const svc = new ForYouService(prisma as never, cache as never, cards as never);
    const r = await svc.page({ code: 'QA' } as never, undefined, { exclude: ids[0] });
    expect(r.items.map((i) => i.id)).toEqual([ids[1], ids[2]]);
  });
});
