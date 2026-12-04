import { Controller, Get, Injectable, Module, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { SellerContext } from '../common/auth-user';
import { CurrentSeller, SellerAccess } from '../common/decorators/auth.decorators';
import { SellerGuard } from '../common/guards/seller.guard';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

export type ListingIssue = 'noArabic' | 'fewPhotos' | 'shortText' | 'noBarcode' | 'noBrand';
/** What a product page is missing to sell well. Exported for tests. */
export function listingIssues(p: { titleAr: string | null; description: string | null; images: number; barcodes: number; brandId: string | null }): ListingIssue[] {
  const out: ListingIssue[] = [];
  if (!p.titleAr?.trim()) out.push('noArabic');
  if (p.images < 3) out.push('fewPhotos');
  if ((p.description?.trim().length ?? 0) < 80) out.push('shortText');
  if (!p.barcodes) out.push('noBarcode');
  if (!p.brandId) out.push('noBrand');
  return out;
}

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

/**
 * Seller Central → Grow (Amazon's "Growth opportunities"): concrete, checkable tips from the shop's own numbers and
 * from what shoppers search for in Qatar. Every tip says why and links to the page that fixes it.
 */
@Injectable()
export class GrowService {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async tips(seller: SellerContext) {
    const [products, gaps, cheaper, restock, slow] = await Promise.all([
      this.prisma.product.findMany({
        where: { deletedAt: null, status: { in: ['ACTIVE', 'PENDING_REVIEW', 'DRAFT'] }, store: { sellerId: seller.id } },
        orderBy: [{ status: 'asc' }, { soldCount: 'desc' }], take: 500,
        select: {
          id: true, title: true, titleAr: true, description: true, brandId: true, status: true, soldCount: true,
          images: { select: { fileKey: true }, orderBy: { sortOrder: 'asc' } },
          variants: { where: { isActive: true }, select: { barcode: true } },
        },
      }),
      // searched in this country in the last 30 days and found nothing (or almost nothing)
      this.prisma.$queryRaw<{ query: string; searches: number; zero: number; total: number }[]>(Prisma.sql`
        SELECT query, SUM(searches)::int AS searches, SUM("zeroResults")::int AS zero, MAX("lastTotal")::int AS total
        FROM "SearchLog" WHERE "countryCode" = ${seller.countryCode} AND day >= ${daysAgo(30)}::date AND length(query) >= 3
        GROUP BY query HAVING SUM("zeroResults") > 0 OR MAX("lastTotal") BETWEEN 1 AND 3
        ORDER BY SUM(searches) DESC LIMIT 12`),
      // the same barcode sold cheaper by another shop
      this.prisma.$queryRaw<{ productId: string; title: string; sku: string; mine: bigint; best: bigint; currencyCode: string }[]>(Prisma.sql`
        SELECT p.id AS "productId", p.title, v.sku, v."priceMinor" AS mine, MIN(o."priceMinor") AS best, v."currencyCode"
        FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId" JOIN "Store" s ON s.id = p."storeId"
        JOIN "ProductVariant" o ON o.barcode = v.barcode AND o.id <> v.id AND o."isActive"
        JOIN "Product" op ON op.id = o."productId" AND op.status = 'ACTIVE' AND op."deletedAt" IS NULL
        JOIN "Store" os ON os.id = op."storeId" AND os."sellerId" <> s."sellerId"
        WHERE s."sellerId" = ${seller.id}::uuid AND v.barcode IS NOT NULL AND v."isActive" AND p."deletedAt" IS NULL AND p.status = 'ACTIVE'
        GROUP BY p.id, p.title, v.sku, v."priceMinor", v."currencyCode" HAVING MIN(o."priceMinor") < v."priceMinor"
        ORDER BY (v."priceMinor" - MIN(o."priceMinor")) DESC LIMIT 10`),
      // selling well and running out within two weeks at the last 30 days' pace
      this.prisma.$queryRaw<{ productId: string; title: string; sku: string; available: number; sold30: number }[]>(Prisma.sql`
        WITH sold AS (
          SELECT oi."variantId", SUM(oi.quantity - oi."refundedQty")::int AS n FROM "OrderItem" oi JOIN "SellerOrder" so ON so.id = oi."sellerOrderId"
          WHERE so."sellerId" = ${seller.id}::uuid AND so.status <> 'CANCELLED' AND so."createdAt" > ${daysAgo(30)} GROUP BY oi."variantId"
        )
        SELECT p.id AS "productId", p.title, v.sku, (i."onHand" - i.reserved)::int AS available, sold.n AS sold30
        FROM sold JOIN "ProductVariant" v ON v.id = sold."variantId" JOIN "Product" p ON p.id = v."productId" JOIN "Inventory" i ON i."variantId" = v.id
        WHERE sold.n > 0 AND v."isActive" AND p."deletedAt" IS NULL AND (i."onHand" - i.reserved) < sold.n / 2.0
        ORDER BY (i."onHand" - i.reserved)::float / sold.n LIMIT 8`),
      // on sale, in stock, and nobody bought them in 30 days
      this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
        SELECT COUNT(DISTINCT p.id)::int AS n FROM "Product" p JOIN "Store" s ON s.id = p."storeId" JOIN "ProductVariant" v ON v."productId" = p.id AND v."isActive"
        JOIN "Inventory" i ON i."variantId" = v.id
        WHERE s."sellerId" = ${seller.id}::uuid AND p.status = 'ACTIVE' AND p."deletedAt" IS NULL AND i."onHand" - i.reserved > 0
          AND NOT EXISTS (SELECT 1 FROM "OrderItem" oi JOIN "SellerOrder" so ON so.id = oi."sellerOrderId" JOIN "ProductVariant" v2 ON v2.id = oi."variantId"
                          WHERE v2."productId" = p.id AND so.status <> 'CANCELLED' AND so."createdAt" > ${daysAgo(30)})`),
    ]);

    const listings = products.map((p) => ({
      id: p.id, title: p.title, status: p.status, imageUrl: this.storage.publicUrl(p.images[0]?.fileKey),
      issues: listingIssues({ titleAr: p.titleAr, description: p.description, images: p.images.length, barcodes: p.variants.filter((v) => v.barcode).length, brandId: p.brandId }),
    }));
    const withIssues = listings.filter((l) => l.issues.length);
    const count = (k: ListingIssue) => withIssues.filter((l) => l.issues.includes(k)).length;
    return {
      /** share of products with nothing missing (0–100) */
      listingScore: listings.length ? Math.round(((listings.length - withIssues.length) / listings.length) * 100) : null,
      listingCounts: { noArabic: count('noArabic'), fewPhotos: count('fewPhotos'), shortText: count('shortText'), noBarcode: count('noBarcode'), noBrand: count('noBrand') },
      listings: withIssues.slice(0, 15),
      searchGaps: gaps.map((g) => ({ query: g.query, searches: g.searches, results: g.zero > 0 ? 0 : g.total })),
      cheaperElsewhere: cheaper.map((c) => ({ ...c, mine: c.mine.toString(), best: c.best.toString() })),
      restockSoon: restock,
      slowMovers: slow[0]?.n ?? 0,
    };
  }
}

@ApiTags('Seller / Grow') @ApiBearerAuth()
@UseGuards(SellerGuard) @SellerAccess('products')
@Controller({ path: 'seller/grow', version: '1' })
export class SellerGrowController {
  constructor(private readonly svc: GrowService) {}
  @Get() tips(@CurrentSeller() s: SellerContext) { return this.svc.tips(s); }
}

@Module({ controllers: [SellerGrowController], providers: [GrowService] })
export class GrowModule {}
