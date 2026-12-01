import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { bestDeal, liveDealsSelect, ProductCardService } from '../catalog/product-card.service';
import { RelatedProducts } from './related-products';
import { pickSizeChart, toSizeChart } from '../size-charts/size-chart';
import { validGtin } from '../seo/seo-rules';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { isAway } from '../stores/away';

/** A product is visible to customers only if product, store and seller are all live. Single definition used everywhere. */
export const VISIBLE_PRODUCT = {
  status: 'ACTIVE',
  deletedAt: null,
  store: { isActive: true, seller: { status: 'APPROVED' } },
} as const;

const SIZE_CHART_SELECT = { id: true, name: true, nameAr: true, kind: true, columns: true, rows: true, note: true, noteAr: true } as const;

@Injectable()
export class PublicProductsService {
  private readonly logger = new Logger(PublicProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly cache: CacheService,
    private readonly cards: ProductCardService,
  ) {}

  /** "Frequently bought together" and "Customers also viewed" for the product page. */
  async related(slug: string) {
    const p = await this.prisma.product.findFirst({ where: { slug, ...VISIBLE_PRODUCT }, select: { id: true, countryCode: true, category: { select: { path: true } } } });
    if (!p) throw new NotFoundException('Product not found');
    return new RelatedProducts(this.prisma, this.cards, this.cache).forProduct({ id: p.id, countryCode: p.countryCode, categoryPath: p.category.path });
  }

  /**
   * "More like this": an endless list under the product page. Same category first, then its neighbours (best sellers
   * and best rated first), never the product itself or anything the page already shows. The ranked list is worked
   * out once per product (cached 5 min) and handed out in pages.
   */
  async similar(slug: string, opts: { page?: number; limit?: number; exclude?: string[] }) {
    const p = await this.prisma.product.findFirst({ where: { slug, ...VISIBLE_PRODUCT }, select: { id: true, countryCode: true, categoryId: true, category: { select: { path: true } } } });
    if (!p) throw new NotFoundException('Product not found');
    const page = Math.max(1, Math.min(opts.page ?? 1, 20));
    const limit = Math.max(1, Math.min(opts.limit ?? 12, 24));
    const segs = p.category.path.split('/').filter(Boolean);
    // the parent's branch, so a leaf category also shows its sister categories
    const branch = segs.length > 1 ? segs.slice(0, -1).join('/') : segs.join('/');
    const pool = await this.cache.wrap(`product:similar:v2:${p.id}`, 300, async () => {
      const rows = await this.prisma.product.findMany({
        where: { ...VISIBLE_PRODUCT, countryCode: p.countryCode, id: { not: p.id }, category: { path: { startsWith: branch } } },
        orderBy: [{ soldCount: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }],
        take: 160,
        select: { id: true, categoryId: true },
      });
      const ranked = [...rows.filter((r) => r.categoryId === p.categoryId), ...rows.filter((r) => r.categoryId !== p.categoryId)].map((r) => r.id);
      // a small shelf must not run dry: fill with what sells best elsewhere in the market
      if (ranked.length < 60) {
        const more = await this.prisma.product.findMany({
          where: { ...VISIBLE_PRODUCT, countryCode: p.countryCode, id: { notIn: [p.id, ...ranked] } },
          orderBy: [{ soldCount: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }],
          take: 60 - ranked.length,
          select: { id: true },
        });
        ranked.push(...more.map((m) => m.id));
      }
      // only what can be bought: a page must never come back empty because the best sellers happen to be sold out
      const cards = await this.cards.hydrate(ranked.slice(0, 100));
      const inStock = new Set(cards.filter((c) => c.inStock).map((c) => c.id));
      return ranked.filter((id) => inStock.has(id));
    });
    const skip = new Set(opts.exclude ?? []);
    const ids = pool.filter((id) => !skip.has(id));
    const slice = ids.slice((page - 1) * limit, page * limit);
    const items = slice.length ? (await this.cards.hydrate(slice)).filter((c) => c.id !== p.id && c.inStock) : [];
    return { items, page, hasMore: ids.length > page * limit };
  }

  /**
   * Counts a view at most once per visitor per 30 min (stops refresh-spam inflating "trending"),
   * and remembers it in "Recently viewed" for logged-in users. Never blocks or fails the page.
   */
  async recordView(productId: string, visitorKey: string, userId?: string): Promise<void> {
    try {
      const key = `view:${productId}:${visitorKey}`;
      if (!(await this.cache.get(key))) {
        await this.cache.set(key, 1, 1800);
        await this.prisma.product.update({ where: { id: productId }, data: { viewCount: { increment: 1 } } });
      }
      if (userId) {
        await this.prisma.recentlyViewed.upsert({
          where: { userId_productId: { userId, productId } },
          update: { viewedAt: new Date() },
          create: { userId, productId },
        });
      }
    } catch (e) {
      this.logger.warn(`recordView failed: ${(e as Error).message}`);
    }
  }

  /**
   * Product page data, micro-cached for 10 s: a popular product during a sale is read thousands of times a minute.
   * Stock and price shown can be up to 10 s old; the cart and checkout always use live values.
   */
  bySlug(slug: string) {
    return this.cache.wrap(`product:v1:${slug}`, 10, () => this.load(slug));
  }

  private async load(slug: string) {
    const p = await this.prisma.product.findFirst({
      where: { slug, ...VISIBLE_PRODUCT },
      select: {
        id: true, slug: true, title: true, titleAr: true, description: true, descriptionAr: true, specs: true,
        shortDescription: true, shortDescriptionAr: true, seoTitle: true, seoDescription: true, seoTitleAr: true, seoDescriptionAr: true, tags: true, optionsAr: true,
        sizeChart: { select: SIZE_CHART_SELECT },
        returnPolicyDays: true, warrantyMonths: true, ratingAvg: true, ratingCount: true, soldCount: true, minPriceMinor: true, countryCode: true, multiBuyMinQty: true, multiBuyBps: true,
        category: { select: { slug: true, name: true, nameAr: true, path: true } },
        brand: { select: { name: true, nameAr: true, slug: true, logoKey: true } },
        store: { select: { slug: true, name: true, nameAr: true, logoKey: true, ratingAvg: true, ratingCount: true, awayUntil: true, awayMessage: true, seller: { select: { returnWindowDays: true, isHouse: true } } } },
        images: { select: { id: true, fileKey: true, kind: true, altText: true, variantId: true }, orderBy: { sortOrder: 'asc' } },
        variants: {
          where: { isActive: true },
          orderBy: { priceMinor: 'asc' },
          select: {
            id: true, sku: true, optionValues: true, priceMinor: true, compareAtMinor: true, currencyCode: true, barcode: true,
            inventory: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
            campaignProducts: liveDealsSelect(new Date()),
          },
        },
      },
    });
    if (!p) throw new NotFoundException('Product not found');

    const slugs = p.category.path.split('/');
    const crumbs = await this.prisma.category.findMany({ where: { slug: { in: slugs } }, select: { slug: true, name: true, nameAr: true, sizeChart: { select: SIZE_CHART_SELECT } } });

    const { store, images, variants, category, brand, sizeChart: ownChart, ...rest } = p;
    // the product's own size guide, or the nearest category's default when the product comes in sizes
    const optionNames = [...new Set(variants.flatMap((v) => Object.keys((v.optionValues ?? {}) as Record<string, unknown>)))];
    const chartRow = pickSizeChart(ownChart, [...slugs].reverse().map((s) => crumbs.find((c) => c.slug === s)?.sizeChart ?? null), optionNames);
    const boughtLastMonth = await this.cache.wrap(`product:bought:${p.id}`, 900, () => this.boughtLastMonth(p.id));
    return {
      ...rest,
      boughtLastMonth,
      multiBuy: rest.multiBuyMinQty && rest.multiBuyBps ? { minQty: rest.multiBuyMinQty, percent: rest.multiBuyBps / 100 } : null,
      brand: brand ? { name: brand.name, nameAr: brand.nameAr, slug: brand.slug, logoUrl: this.storage.publicUrl(brand.logoKey) } : null,
      category: { slug: category.slug, name: category.name, nameAr: category.nameAr },
      breadcrumbs: slugs.map((s) => crumbs.find((c) => c.slug === s)).filter((c) => !!c).map(({ sizeChart: _c, ...c }) => c),
      sizeChart: chartRow ? toSizeChart(chartRow) : null,
      // 0 = not returnable; otherwise the product's own window or the seller's default (same rule as return requests)
      returnWindowDays: rest.returnPolicyDays ?? store.seller.returnWindowDays,
      store: {
        slug: store.slug, name: store.name, nameAr: store.nameAr, ratingAvg: store.ratingAvg, ratingCount: store.ratingCount, logoUrl: this.storage.publicUrl(store.logoKey), isHouse: store.seller.isHouse,
        // on holiday: the page stays, but nothing can be bought until this date
        ...(isAway(store.awayUntil) ? { awayUntil: store.awayUntil, awayMessage: store.awayMessage } : { awayUntil: null, awayMessage: null }),
      },
      images: images.map(({ fileKey, ...i }) => ({ ...i, url: this.storage.publicUrl(fileKey) })),
      variants: variants.map(({ inventory, campaignProducts, barcode, ...v }) => {
        const available = Math.max(0, (inventory?.onHand ?? 0) - (inventory?.reserved ?? 0));
        const discountPercent = v.compareAtMinor ? Number(((v.compareAtMinor - v.priceMinor) * 100n) / v.compareAtMinor) : 0;
        // Exact stock is only shown when low ("Only 3 left"), otherwise just in/out of stock
        const deal = available > 0 ? bestDeal(v.priceMinor, p.countryCode, campaignProducts) : null;
        return {
          ...v, gtin: validGtin(barcode), discountPercent, inStock: available > 0, lowStockCount: available > 0 && available <= (inventory?.lowStockThreshold ?? 5) ? available : null,
          dealPriceMinor: deal?.priceMinor ?? null, dealEndsAt: deal?.endsAt ?? null, dealStockLeft: deal?.stockLeft ?? null, dealSoldPercent: deal?.soldPercent ?? null,
        };
      }),
    };
  }

  /**
   * "300+ bought in past month": units ordered in the last 30 days (paid or cash-on-delivery orders, minus refunds),
   * rounded down to a round number so the exact sales stay private. Below 10 it is 0 and nothing is shown.
   */
  private async boughtLastMonth(productId: string): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT COALESCE(SUM(oi."quantity" - oi."refundedQty"), 0)::int AS n
      FROM "OrderItem" oi
      JOIN "ProductVariant" v ON v."id" = oi."variantId"
      JOIN "Order" o ON o."id" = oi."orderId"
      WHERE v."productId" = ${productId}::uuid
        AND o."placedAt" > now() - interval '30 days'
        AND oi."status" NOT IN ('PENDING', 'CANCELLED')`);
    return roundBought(row?.n ?? 0);
  }
}

/** 7 → 0, 12 → 10, 37 → 20, 64 → 50, 340 → 300, 2750 → 2000. Exported for tests. */
export function roundBought(n: number): number {
  if (n >= 1000) return Math.floor(n / 1000) * 1000;
  if (n >= 100) return Math.floor(n / 100) * 100;
  if (n >= 50) return 50;
  if (n >= 20) return 20;
  if (n >= 10) return 10;
  return 0;
}
