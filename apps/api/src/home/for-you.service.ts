import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { ProductCard, ProductCardService } from '../catalog/product-card.service';
import { CountryInfo } from '../common/country/country.service';
import { PrismaService } from '../prisma/prisma.service';

const { sql } = Prisma;
/** How many products the feed can show in total (pages are slices of this list). */
const POOL = 240;
export const FOR_YOU_PAGE = 20;

/** Why a product is in the feed; the website turns it into a short label on the photo. */
export type ForYouReason =
  | { kind: 'viewed' | 'wishlist' | 'bought'; category: { name: string; nameAr: string | null } }
  | { kind: 'deal' | 'popular' | 'new' | 'category' };
export type ForYouItem = ProductCard & { reason: ForYouReason };
export interface ForYouChip { slug: string; name: string; nameAr: string | null }
export interface ForYouPage { items: ForYouItem[]; page: number; hasMore: boolean; personal: boolean; chips?: ForYouChip[] }

type Entry = { id: string; reason: ForYouReason };
type Signal = 'viewed' | 'wishlist' | 'bought';

/**
 * "For you": an endless list for the home page.
 * Signed in: products from the categories the shopper looks at, saves and buys (most recent counts most), mixed with
 * deals and what is popular, never something they already bought or just looked at.
 * Guests (or a shopper with no history yet): popular products mixed with deals and new arrivals.
 * A category chip narrows the list to that category. The list is worked out once per request and sliced into pages.
 */
@Injectable()
export class ForYouService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly cards: ProductCardService,
  ) {}

  async page(country: CountryInfo, userId: string | undefined, opts: { page?: number; limit?: number; category?: string; exclude?: string }): Promise<ForYouPage> {
    const page = Math.max(1, Math.min(opts.page ?? 1, 50));
    const limit = Math.max(4, Math.min(opts.limit ?? FOR_YOU_PAGE, 40));
    const signals = userId ? await this.signals(country.code, userId) : null;
    const personal = !!signals && signals.categories.length > 0;

    let list: Entry[];
    if (opts.category) list = await this.inCategory(country.code, opts.category, signals?.skip ?? []);
    else if (personal) list = await this.personalList(country.code, signals!);
    else list = await this.cache.wrap(`for-you:${country.code}`, 120, () => this.guestList(country.code));
    // bought / just seen, and what the page already shows above the feed (Hot / New / Deals)
    const skip = new Set([...(signals?.skip ?? []), ...(opts.exclude ? opts.exclude.split(',') : [])]);
    if (skip.size) list = list.filter((e) => !skip.has(e.id));

    const slice = list.slice((page - 1) * limit, page * limit);
    const cards = await this.cards.hydrate(slice.map((e) => e.id));
    const why = new Map(slice.map((e) => [e.id, e.reason]));
    const items = cards.filter((c) => c.inStock).map((c) => ({ ...c, reason: why.get(c.id)! }));
    const out: ForYouPage = { items, page, hasMore: page * limit < list.length, personal };
    if (page === 1 && !opts.category) out.chips = await this.chips(country.code, signals?.categories ?? []);
    return out;
  }

  // ------------------------------------------------------------------ signals

  /** Categories this shopper cares about (weighted, most recent first) and products to leave out. */
  private async signals(countryCode: string, userId: string) {
    const [viewed, saved, bought] = await Promise.all([
      this.prisma.recentlyViewed.findMany({ where: { userId, product: { countryCode } }, orderBy: { viewedAt: 'desc' }, take: 40, select: { productId: true, product: { select: { categoryId: true } } } }),
      this.prisma.wishlistItem.findMany({ where: { wishlist: { userId }, product: { countryCode } }, orderBy: { addedAt: 'desc' }, take: 40, select: { productId: true, product: { select: { categoryId: true } } } }),
      this.prisma.orderItem.findMany({
        where: { order: { userId, placedAt: { gt: new Date(Date.now() - 180 * 86_400_000) } }, variant: { product: { countryCode } } },
        orderBy: { order: { placedAt: 'desc' } }, take: 40,
        select: { variant: { select: { productId: true, product: { select: { categoryId: true } } } } },
      }),
    ]);
    const score = new Map<string, { score: number; why: Signal }>();
    const add = (categoryId: string, points: number, why: Signal) => {
      const s = score.get(categoryId);
      if (!s) score.set(categoryId, { score: points, why });
      else { s.score += points; }
    };
    // recent looks count most; each older one a little less
    viewed.forEach((v, i) => add(v.product.categoryId, 3 * Math.max(0.3, 1 - i / 40), 'viewed'));
    saved.forEach((w) => add(w.product.categoryId, 2, 'wishlist'));
    bought.forEach((b) => add(b.variant.product.categoryId, 2, 'bought'));
    const categories = [...score.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 6).map(([id, s]) => ({ id, why: s.why }));
    // bought: never again; looked at in the last few views: show something new instead
    const skip = [...new Set([...bought.map((b) => b.variant.productId), ...viewed.slice(0, 12).map((v) => v.productId)])];
    return { categories, skip };
  }

  // ------------------------------------------------------------------ lists

  private live(countryCode: string): Prisma.ProductWhereInput {
    return { countryCode, status: 'ACTIVE', deletedAt: null, store: { isActive: true, seller: { status: 'APPROVED' } } };
  }

  private async personalList(countryCode: string, s: { categories: { id: string; why: Signal }[] }): Promise<Entry[]> {
    const cats = await this.prisma.category.findMany({ where: { id: { in: s.categories.map((c) => c.id) } }, select: { id: true, name: true, nameAr: true } });
    const catName = new Map(cats.map((c) => [c.id, { name: c.name, nameAr: c.nameAr }]));
    const why = new Map(s.categories.map((c) => [c.id, c.why]));
    const mine = await this.prisma.product.findMany({
      where: { ...this.live(countryCode), categoryId: { in: s.categories.map((c) => c.id) } },
      orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }, { createdAt: 'desc' }],
      take: POOL, select: { id: true, categoryId: true },
    });
    // take turns between the shopper's categories, so one category does not fill the screen
    const byCat = new Map<string, Entry[]>();
    for (const p of mine) {
      const list = byCat.get(p.categoryId) ?? [];
      list.push({ id: p.id, reason: { kind: why.get(p.categoryId) ?? 'viewed', category: catName.get(p.categoryId) ?? { name: '', nameAr: null } } as ForYouReason });
      byCat.set(p.categoryId, list);
    }
    const order = s.categories.map((c) => byCat.get(c.id) ?? []);
    const personal: Entry[] = [];
    for (let i = 0; personal.length < mine.length; i++) for (const l of order) if (l[i]) personal.push(l[i]);
    const [deals, popular] = await Promise.all([this.dealIds(countryCode, 80), this.popularIds(countryCode, POOL)]);
    // 3 of yours, then a deal, then something popular (Temu / Amazon style mix)
    return mix([
      { list: personal, take: 3 },
      { list: deals.map((id) => ({ id, reason: { kind: 'deal' } as ForYouReason })), take: 1 },
      { list: popular.map((id) => ({ id, reason: { kind: 'popular' } as ForYouReason })), take: 1 },
    ]);
  }

  private async guestList(countryCode: string): Promise<Entry[]> {
    const [popular, deals, fresh] = await Promise.all([
      this.popularIds(countryCode, POOL),
      this.dealIds(countryCode, 80),
      this.prisma.product.findMany({ where: { ...this.live(countryCode), createdAt: { gt: new Date(Date.now() - 45 * 86_400_000) } }, orderBy: { createdAt: 'desc' }, take: 60, select: { id: true } }),
    ]);
    return mix([
      { list: popular.map((id) => ({ id, reason: { kind: 'popular' } as ForYouReason })), take: 2 },
      { list: deals.map((id) => ({ id, reason: { kind: 'deal' } as ForYouReason })), take: 1 },
      { list: fresh.map((p) => ({ id: p.id, reason: { kind: 'new' } as ForYouReason })), take: 1 },
    ]);
  }

  private async inCategory(countryCode: string, slug: string, skip: string[]): Promise<Entry[]> {
    const cat = await this.prisma.category.findFirst({ where: { slug, isActive: true }, select: { path: true } });
    if (!cat) return [];
    const rows = await this.prisma.product.findMany({
      where: { ...this.live(countryCode), category: { path: { startsWith: cat.path } }, ...(skip.length && { id: { notIn: skip } }) },
      orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }, { createdAt: 'desc' }],
      take: POOL, select: { id: true },
    });
    return rows.map((r) => ({ id: r.id, reason: { kind: 'category' } }));
  }

  /** Sales and views, newer products helped a little. */
  private async popularIds(countryCode: string, limit: number): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(sql`
      SELECT p."id" FROM "Product" p
      JOIN "Store" s ON s."id" = p."storeId" JOIN "Seller" se ON se."id" = s."sellerId"
      WHERE p."status" = 'ACTIVE' AND p."deletedAt" IS NULL AND s."isActive" AND se."status" = 'APPROVED' AND p."countryCode" = ${countryCode}
      ORDER BY (p."soldCount" * 5 + p."viewCount" + p."ratingAvg" * 2) DESC, p."createdAt" DESC
      LIMIT ${limit}`);
    return rows.map((r) => r.id);
  }

  /** Biggest discount first. */
  private async dealIds(countryCode: string, limit: number): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(sql`
      SELECT p."id" FROM "Product" p
      JOIN "ProductVariant" v ON v."productId" = p."id" AND v."isActive" AND v."compareAtMinor" > v."priceMinor"
      JOIN "Store" s ON s."id" = p."storeId" JOIN "Seller" se ON se."id" = s."sellerId"
      WHERE p."status" = 'ACTIVE' AND p."deletedAt" IS NULL AND s."isActive" AND se."status" = 'APPROVED' AND p."countryCode" = ${countryCode}
      GROUP BY p."id"
      ORDER BY max((v."compareAtMinor" - v."priceMinor")::float8 / v."compareAtMinor") DESC, p."soldCount" DESC
      LIMIT ${limit}`);
    return rows.map((r) => r.id);
  }

  /** Category chips over the feed: the shopper's own categories first, then the main shop categories. */
  private async chips(countryCode: string, mine: { id: string }[]): Promise<ForYouChip[]> {
    const own = mine.length ? await this.prisma.category.findMany({ where: { id: { in: mine.map((c) => c.id) }, isActive: true }, select: { id: true, slug: true, name: true, nameAr: true } }) : [];
    const ownSorted = mine.map((m) => own.find((o) => o.id === m.id)).filter((c): c is (typeof own)[number] => !!c);
    const top = await this.cache.wrap(`for-you-cats:${countryCode}`, 600, () =>
      this.prisma.category.findMany({ where: { parentId: null, isActive: true }, orderBy: { sortOrder: 'asc' }, take: 10, select: { id: true, slug: true, name: true, nameAr: true } }));
    const seen = new Set<string>();
    return [...ownSorted, ...top].filter((c) => !seen.has(c.slug) && seen.add(c.slug)).slice(0, 8).map(({ slug, name, nameAr }) => ({ slug, name, nameAr }));
  }
}

/** Take turns from several lists (n from each in order), skipping repeats, until all are used up. */
export function mix(sources: { list: Entry[]; take: number }[]): Entry[] {
  const out: Entry[] = [];
  const seen = new Set<string>();
  const at = sources.map(() => 0);
  let added = true;
  while (added && out.length < POOL) {
    added = false;
    sources.forEach((s, i) => {
      let n = 0;
      while (n < s.take && at[i] < s.list.length) {
        const e = s.list[at[i]++];
        if (seen.has(e.id)) continue;
        seen.add(e.id); out.push(e); n++; added = true;
      }
    });
  }
  return out;
}
