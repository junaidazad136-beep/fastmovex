import {
  BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, Post, Query, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service';
import { CacheService } from '../cache/cache.service';
import type { Env } from '../config/env';
import { lookupOpenBarcode, OpenBarcodeMatch } from './open-barcode';
import { AuthUser, SellerContext } from '../common/auth-user';
import { CurrentSeller, CurrentUser, SellerAccess } from '../common/decorators/auth.decorators';
import { SellerGuard } from '../common/guards/seller.guard';
import { CommissionModule, CommissionService } from '../commission/commission.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsModule } from '../products/products.module';
import { SellerProductsService } from '../products/seller-products.service';
import { StorageService } from '../storage/storage.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** What a seller can open a case about. Stored as `seller:<topic>` on the support ticket. */
export const CASE_TOPICS = ['order', 'payment', 'listing', 'return', 'account', 'delivery', 'other'] as const;
export type CaseTopic = (typeof CASE_TOPICS)[number];
/** Payments and account locks hurt the seller's business most: they jump the queue. Exported for tests. */
export const casePriority = (topic: CaseTopic) => (topic === 'payment' || topic === 'account' ? 'HIGH' : 'NORMAL');

/** Seller notifications (the Seller Central bell): everything addressed to the seller, nothing from their own shopping. */
export const SELLER_NOTIFICATION_TYPES = [
  'SELLER_APPROVED', 'SELLER_REJECTED', 'SELLER_NEW_ORDER', 'PAYOUT_PAID', 'SELLER_BANK_CHANGED', 'SELLER_CANCEL_FEE', 'SELLER_WARRANTY_NEW',
  'SELLER_WARRANTY_OVERDUE', 'SELLER_LATE_PACKING', 'SELLER_CASE_REPLY', 'SELLER_LOW_STOCK', 'SELLER_QUESTION_NEW', 'SELLER_RETURN_NEW',
  'SELLER_PRODUCT_STATUS', 'SELLER_MESSAGE_NEW', 'SELLER_ADS_BUDGET', 'SELLER_FBF_RECEIVED', 'SELLER_TEAM_JOINED',
] as const;

class CreateCaseDto {
  @ApiProperty({ enum: CASE_TOPICS }) @IsIn(CASE_TOPICS) topic: CaseTopic;
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 150) subject: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 5000) message: string;
  @ApiPropertyOptional({ example: 'FMX-QA-260922-4F9A2C' }) @IsOptional() @Transform(trim) @IsString() @MaxLength(40) orderNumber?: string;
}
class CaseReplyDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 5000) message: string;
}
class CasesQuery {
  @ApiPropertyOptional({ enum: ['open', 'closed', 'all'] }) @IsOptional() @IsIn(['open', 'closed', 'all']) status?: 'open' | 'closed' | 'all';
}
class InventoryQuery {
  @ApiPropertyOptional({ enum: ['all', 'low', 'out', 'inactive'] }) @IsOptional() @IsIn(['all', 'low', 'out', 'inactive']) filter?: 'all' | 'low' | 'out' | 'inactive';
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional({ enum: ['stock', 'sold', 'title', 'cover'] }) @IsOptional() @IsIn(['stock', 'sold', 'title', 'cover']) sort?: 'stock' | 'sold' | 'title' | 'cover';
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000) offset?: number;
}
class InventoryChange {
  @ApiProperty() @IsUUID() variantId: string;
  @ApiPropertyOptional({ description: 'New stock on hand (absolute), with what the page showed when it was edited' }) @IsOptional() @IsInt() @Min(0) @Max(1_000_000) onHand?: number;
  @ApiPropertyOptional({ description: 'Stock on hand when the page loaded: a different number means someone else changed it' }) @IsOptional() @IsInt() @Min(0) onHandWas?: number;
  @ApiPropertyOptional({ example: '14900' }) @IsOptional() @Matches(/^\d{1,12}$/) priceMinor?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100_000) lowStockThreshold?: number;
}
class InventoryBulkDto {
  @ApiProperty({ type: [InventoryChange] }) @ValidateNested({ each: true }) @Type(() => InventoryChange) @ArrayMinSize(1) @ArrayMaxSize(200) changes: InventoryChange[];
}
class FeesQuery {
  @ApiProperty() @IsUUID() categoryId: string;
  @ApiProperty({ example: '14900' }) @Matches(/^\d{1,12}$/) priceMinor: string;
  @ApiPropertyOptional({ description: 'An existing product: its own rule (if any) counts' }) @IsOptional() @IsUUID() productId?: string;
}

const PAGE = 50;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
export const caseCategory = (topic: string) => `seller:${topic}`;
const topicOf = (category: string) => (category.startsWith('seller:') ? category.slice(7) : 'other');

/**
 * Seller Central's daily tools: cases with FastMoveX support, the notification bell, one inventory table to change
 * stock and prices in place, and what the seller earns at a given price.
 */
@Injectable()
export class SellerCentralService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commission: CommissionService,
    private readonly products: SellerProductsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // ------------------------------------------------------------------ cases (help)

  async cases(sellerId: string, status: 'open' | 'closed' | 'all' = 'all') {
    const rows = await this.prisma.supportTicket.findMany({
      where: { sellerId, category: { startsWith: 'seller' }, ...(status === 'open' ? { status: { not: 'CLOSED' } } : status === 'closed' ? { status: 'CLOSED' } : {}) },
      orderBy: { updatedAt: 'desc' }, take: 100,
      select: {
        number: true, subject: true, category: true, status: true, createdAt: true, updatedAt: true, order: { select: { orderNumber: true } }, userId: true,
        messages: { where: { isInternal: false }, orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, createdAt: true, authorId: true } },
        _count: { select: { messages: { where: { isInternal: false } } } },
      },
    });
    const members = await this.teamIds(sellerId);
    return rows.map(({ messages, category, userId: _u, _count, ...t }) => ({
      ...t, topic: topicOf(category), replies: _count.messages,
      last: messages[0] ? { text: messages[0].body.slice(0, 160), at: messages[0].createdAt, fromSupport: !members.has(messages[0].authorId) } : null,
      /** support answered and the seller has not replied yet */
      waitingForYou: t.status === 'PENDING_CUSTOMER',
    }));
  }

  /** The owner and every active team member: a message from any of them is "from the seller". */
  private async teamIds(sellerId: string) {
    const s = await this.prisma.seller.findUniqueOrThrow({ where: { id: sellerId }, select: { ownerUserId: true, members: { where: { status: 'ACTIVE', userId: { not: null } }, select: { userId: true } } } });
    return new Set([s.ownerUserId, ...s.members.map((m) => m.userId!)]);
  }

  async openCase(seller: SellerContext, userId: string, dto: CreateCaseDto) {
    const open = await this.prisma.supportTicket.count({ where: { sellerId: seller.id, category: { startsWith: 'seller' }, status: { not: 'CLOSED' } } });
    if (open >= 20) throw new BadRequestException('You have 20 open cases. Please reply to or close one first.');
    let orderId: string | undefined;
    if (dto.orderNumber) {
      // the seller's own shipment of that order only
      const o = await this.prisma.order.findFirst({ where: { orderNumber: dto.orderNumber.toUpperCase(), sellerOrders: { some: { sellerId: seller.id } } }, select: { id: true } });
      if (!o) throw new NotFoundException('No order with this number in your shop');
      orderId = o.id;
    }
    const number = `CASE-${randomBytes(4).toString('hex').toUpperCase()}`;
    await this.prisma.supportTicket.create({
      data: {
        number, userId, sellerId: seller.id, orderId, subject: dto.subject, category: caseCategory(dto.topic), priority: casePriority(dto.topic),
        messages: { create: { authorId: userId, body: dto.message } },
      },
    });
    await this.audit.log({ actorId: userId, action: 'seller.case_opened', entityType: 'SupportTicket', entityId: number, after: { topic: dto.topic } });
    return this.caseDetail(seller.id, number);
  }

  async caseDetail(sellerId: string, number: string) {
    const t = await this.prisma.supportTicket.findFirst({
      where: { number, sellerId, category: { startsWith: 'seller' } },
      select: {
        number: true, subject: true, category: true, status: true, createdAt: true, order: { select: { orderNumber: true } },
        messages: { where: { isInternal: false }, orderBy: { createdAt: 'asc' }, select: { id: true, body: true, createdAt: true, authorId: true, author: { select: { fullName: true } } } },
      },
    });
    if (!t) throw new NotFoundException('Case not found');
    const team = await this.teamIds(sellerId);
    const { category, ...rest } = t;
    return {
      ...rest, topic: topicOf(category),
      // staff names stay private: support signs as "FastMoveX Support"
      messages: t.messages.map((m) => ({ id: m.id, body: m.body, createdAt: m.createdAt, fromSupport: !team.has(m.authorId), by: team.has(m.authorId) ? m.author.fullName : null })),
    };
  }

  async replyCase(sellerId: string, userId: string, number: string, message: string) {
    const t = await this.prisma.supportTicket.findFirst({ where: { number, sellerId, category: { startsWith: 'seller' } }, select: { id: true, status: true } });
    if (!t) throw new NotFoundException('Case not found');
    // replying to a closed case reopens it: the seller should not lose the history by opening a new one
    await this.prisma.$transaction([
      this.prisma.ticketMessage.create({ data: { ticketId: t.id, authorId: userId, body: message } }),
      this.prisma.supportTicket.update({ where: { id: t.id }, data: { status: 'OPEN' } }),
    ]);
    return this.caseDetail(sellerId, number);
  }

  async closeCase(sellerId: string, number: string) {
    const r = await this.prisma.supportTicket.updateMany({ where: { number, sellerId, category: { startsWith: 'seller' }, status: { not: 'CLOSED' } }, data: { status: 'CLOSED' } });
    if (!r.count) throw new NotFoundException('Case not found or already closed');
    return this.caseDetail(sellerId, number);
  }

  // ------------------------------------------------------------------ bell

  private bellWhere(userId: string): Prisma.NotificationWhereInput {
    return { userId, channel: 'IN_APP', type: { in: [...SELLER_NOTIFICATION_TYPES] } };
  }

  async bell(userId: string, cursor?: string) {
    const rows = await this.prisma.notification.findMany({
      where: { ...this.bellWhere(userId), ...(cursor && { createdAt: { lt: new Date(cursor) } }) },
      orderBy: { createdAt: 'desc' }, take: 30,
      select: { id: true, type: true, title: true, body: true, data: true, readAt: true, createdAt: true },
    });
    return { items: rows, nextCursor: rows.length === 30 ? rows[rows.length - 1].createdAt.toISOString() : null, unread: await this.unread(userId) };
  }

  unread(userId: string) {
    return this.prisma.notification.count({ where: { ...this.bellWhere(userId), readAt: null } });
  }

  async markRead(userId: string, id?: string) {
    await this.prisma.notification.updateMany({ where: { ...this.bellWhere(userId), readAt: null, ...(id && { id }) }, data: { readAt: new Date() } });
    return { unread: await this.unread(userId) };
  }

  // ------------------------------------------------------------------ inventory

  /**
   * One row per product option: stock, price, what sold in 30 days and how many days the stock lasts at that pace.
   * Filters: running low, sold out, switched off. Search by name, SKU or barcode (a scanner types the barcode).
   */
  async inventory(sellerId: string, q: InventoryQuery) {
    const filter = q.filter ?? 'all';
    const term = q.q?.trim();
    const like = term ? `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%` : null;
    const where = Prisma.sql`s."sellerId" = ${sellerId}::uuid AND p."deletedAt" IS NULL
      ${filter === 'low' ? Prisma.sql`AND v."isActive" AND i."onHand" - i.reserved > 0 AND i."onHand" - i.reserved <= i."lowStockThreshold"` : Prisma.empty}
      ${filter === 'out' ? Prisma.sql`AND v."isActive" AND i."onHand" - i.reserved <= 0` : Prisma.empty}
      ${filter === 'inactive' ? Prisma.sql`AND (NOT v."isActive" OR p.status <> 'ACTIVE')` : Prisma.empty}
      ${like ? Prisma.sql`AND (p.title ILIKE ${like} OR v.sku ILIKE ${like} OR v.barcode = ${term})` : Prisma.empty}`;
    const order = {
      stock: Prisma.sql`(i."onHand" - i.reserved) ASC, p.title`,
      sold: Prisma.sql`COALESCE(sold.n, 0) DESC, p.title`,
      title: Prisma.sql`p.title, v.sku`,
      // days of cover: what runs out first (products that do not sell go last)
      cover: Prisma.sql`CASE WHEN COALESCE(sold.n, 0) = 0 THEN 1 ELSE 0 END, (i."onHand" - i.reserved)::float / NULLIF(sold.n, 0) ASC NULLS LAST, p.title`,
    }[q.sort ?? 'stock'];
    const rows = await this.prisma.$queryRaw<{
      variantId: string; productId: string; title: string; status: string; sku: string; barcode: string | null; optionValues: Prisma.JsonValue;
      active: boolean; priceMinor: bigint; compareAtMinor: bigint | null; currencyCode: string; onHand: number; reserved: number; available: number;
      threshold: number; sold30: number; image: string | null; tracksExpiry: boolean;
    }[]>(Prisma.sql`
      WITH sold AS (
        SELECT oi."variantId", SUM(oi.quantity - oi."refundedQty")::int AS n
        FROM "OrderItem" oi JOIN "SellerOrder" so ON so.id = oi."sellerOrderId"
        WHERE so."sellerId" = ${sellerId}::uuid AND so.status <> 'CANCELLED' AND so."createdAt" > ${daysAgo(30)}
        GROUP BY oi."variantId"
      )
      SELECT v.id AS "variantId", p.id AS "productId", p.title, p.status::text AS status, v.sku, v.barcode, v."optionValues", v."isActive" AS active,
        v."priceMinor", v."compareAtMinor", v."currencyCode", i."onHand", i.reserved, (i."onHand" - i.reserved)::int AS available,
        i."lowStockThreshold" AS threshold, COALESCE(sold.n, 0)::int AS sold30, p."tracksExpiry",
        (SELECT img."fileKey" FROM "ProductImage" img WHERE img."productId" = p.id ORDER BY (img."variantId" = v.id) DESC NULLS LAST, img."sortOrder" LIMIT 1) AS image
      FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId" JOIN "Store" s ON s.id = p."storeId"
      JOIN "Inventory" i ON i."variantId" = v.id LEFT JOIN sold ON sold."variantId" = v.id
      WHERE ${where}
      ORDER BY ${order}
      LIMIT ${PAGE + 1} OFFSET ${q.offset ?? 0}`);
    const [counts] = await this.prisma.$queryRaw<{ all: number; low: number; out: number; inactive: number }[]>(Prisma.sql`
      SELECT COUNT(*)::int AS all,
        COUNT(*) FILTER (WHERE v."isActive" AND i."onHand" - i.reserved > 0 AND i."onHand" - i.reserved <= i."lowStockThreshold")::int AS low,
        COUNT(*) FILTER (WHERE v."isActive" AND i."onHand" - i.reserved <= 0)::int AS out,
        COUNT(*) FILTER (WHERE NOT v."isActive" OR p.status <> 'ACTIVE')::int AS inactive
      FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId" JOIN "Store" s ON s.id = p."storeId" JOIN "Inventory" i ON i."variantId" = v.id
      WHERE s."sellerId" = ${sellerId}::uuid AND p."deletedAt" IS NULL`);
    const items = rows.slice(0, PAGE).map(({ image, priceMinor, compareAtMinor, optionValues, ...r }) => {
      const perDay = r.sold30 / 30;
      return {
        ...r, priceMinor: priceMinor.toString(), compareAtMinor: compareAtMinor?.toString() ?? null, imageUrl: this.storage.publicUrl(image),
        options: optionValues && typeof optionValues === 'object' ? Object.values(optionValues as Record<string, string>).join(' · ') : '',
        /** at the last 30 days' pace; null when it does not sell */
        daysLeft: perDay > 0 ? Math.floor(Math.max(r.available, 0) / perDay) : null,
        /** enough for 30 days at that pace, minus what is there */
        restock: perDay > 0 ? Math.max(0, Math.ceil(perDay * 30) - Math.max(r.available, 0)) : 0,
      };
    });
    return { items, counts, nextOffset: rows.length > PAGE ? (q.offset ?? 0) + PAGE : null };
  }

  /**
   * Saves several rows at once. Each row is applied on its own (one bad row does not undo the others); stock is
   * written as "the new count", checked against the count the page showed so two people cannot overwrite each other.
   */
  async saveInventory(seller: SellerContext, userId: string, dto: InventoryBulkDto) {
    const results: { variantId: string; ok: boolean; error?: string; available?: number }[] = [];
    for (const c of dto.changes) {
      try {
        let available: number | undefined;
        if (c.onHand !== undefined || c.lowStockThreshold !== undefined) {
          const inv = await this.prisma.inventory.findFirst({
            where: { variantId: c.variantId, variant: { product: { store: { sellerId: seller.id }, deletedAt: null } } },
            select: { onHand: true },
          });
          if (!inv) throw new NotFoundException('Product not found');
          if (c.onHand !== undefined && c.onHandWas !== undefined && inv.onHand !== c.onHandWas) {
            throw new ConflictException(`Stock changed to ${inv.onHand} since you opened the page (an order or another person). Check and save again.`);
          }
          const delta = c.onHand !== undefined ? c.onHand - inv.onHand : 0;
          if (delta !== 0 || c.lowStockThreshold !== undefined) {
            const r = await this.products.adjustStock(seller, c.variantId, { delta, reason: delta > 0 ? 'RESTOCK' : 'ADJUSTMENT', note: 'Inventory page', lowStockThreshold: c.lowStockThreshold }, userId);
            available = r.available;
          }
        }
        if (c.priceMinor !== undefined) await this.products.updateVariant(seller, c.variantId, { priceMinor: c.priceMinor }, userId);
        results.push({ variantId: c.variantId, ok: true, available });
      } catch (e) {
        const err = e as { message?: string; response?: { message?: string | string[] } };
        const msg = err.response?.message ?? err.message ?? 'Could not save';
        results.push({ variantId: c.variantId, ok: false, error: Array.isArray(msg) ? msg.join(', ') : msg });
      }
    }
    return { saved: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  }

  // ------------------------------------------------------------------ barcode

  /**
   * A scanned or typed barcode: is it already one of the seller's products, and does FastMoveX know the product from
   * another listing (name, brand, category and details to start from: never another seller's photos or price)?
   */
  async barcode(sellerId: string, raw: string) {
    const code = raw.replace(/\s+/g, '');
    if (!/^[0-9A-Za-z-]{6,32}$/.test(code)) throw new BadRequestException('That does not look like a barcode');
    const mine = await this.prisma.productVariant.findFirst({
      where: { barcode: code, product: { deletedAt: null, store: { sellerId } } },
      select: { id: true, sku: true, product: { select: { id: true, title: true } } },
    });
    const known = await this.prisma.product.findFirst({
      where: { deletedAt: null, status: 'ACTIVE', variants: { some: { barcode: code } }, store: { sellerId: { not: sellerId } } },
      orderBy: { soldCount: 'desc' },
      select: {
        title: true, titleAr: true, shortDescription: true, shortDescriptionAr: true, description: true, descriptionAr: true, specs: true,
        brandId: true, brand: { select: { name: true } }, categoryId: true, category: { select: { name: true } }, warrantyMonths: true,
      },
    });
    // not on FastMoveX yet: the free open databases (name, brand, size; the seller adds photos, category and price)
    let outside: (OpenBarcodeMatch & { brandId: string | null }) | null = null;
    if (!known && !mine && this.config.get('BARCODE_LOOKUP', { infer: true }) === 'open') {
      const found = await this.cache.wrap<OpenBarcodeMatch | { none: true }>(`open-barcode:${code}`, 7 * 86_400, async () => (await lookupOpenBarcode(code)) ?? { none: true });
      if (!('none' in found)) {
        const brand = found.brandName ? await this.prisma.brand.findFirst({ where: { name: { equals: found.brandName, mode: 'insensitive' } }, select: { id: true } }) : null;
        outside = { ...found, brandId: brand?.id ?? null };
      }
    }
    return {
      code,
      mine: mine ? { productId: mine.product.id, title: mine.product.title, sku: mine.sku, variantId: mine.id } : null,
      match: known ? { ...known, brandName: known.brand?.name ?? null, categoryName: known.category.name, brand: undefined, category: undefined } : null,
      outside,
    };
  }

  // ------------------------------------------------------------------ fees

  /** What FastMoveX keeps and what the seller gets for one unit at this price, by the rule that would apply today. */
  async fees(seller: SellerContext, q: FeesQuery) {
    const cat = await this.prisma.category.findUnique({ where: { id: q.categoryId }, select: { path: true } });
    if (!cat) throw new NotFoundException('Category not found');
    const price = BigInt(q.priceMinor);
    const rules = await this.commission.loadRules(seller.countryCode);
    const r = this.commission.compute(rules, {
      countryCode: seller.countryCode, categoryPath: cat.path, sellerId: seller.id, productId: q.productId ?? '00000000-0000-0000-0000-000000000000',
      campaignId: null, quantity: 1, netAmountMinor: price,
    });
    const s = r.snapshot as { rateBps?: number | null; type?: string; fixedMinor?: string | null; scope?: string };
    return {
      priceMinor: price.toString(), commissionMinor: r.commissionMinor.toString(), youGetMinor: (price - r.commissionMinor).toString(),
      rule: r.ruleId ? { type: s.type, rateBps: s.rateBps ?? null, fixedMinor: s.fixedMinor ?? null, scope: s.scope } : null,
    };
  }
}

@ApiTags('Seller / Central') @ApiBearerAuth()
@UseGuards(SellerGuard) @SellerAccess('any')
@Controller({ path: 'seller', version: '1' })
export class SellerCentralController {
  constructor(private readonly svc: SellerCentralService) {}

  @Get('cases') cases(@CurrentSeller() s: SellerContext, @Query() q: CasesQuery) { return this.svc.cases(s.id, q.status); }
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @Post('cases') openCase(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Body() d: CreateCaseDto) { return this.svc.openCase(s, u.id, d); }
  @Get('cases/:number') caseDetail(@CurrentSeller() s: SellerContext, @Param('number') n: string) { return this.svc.caseDetail(s.id, n); }
  @Throttle({ default: { limit: 60, ttl: 3_600_000 } })
  @Post('cases/:number/messages') reply(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('number') n: string, @Body() d: CaseReplyDto) { return this.svc.replyCase(s.id, u.id, n, d.message); }
  @HttpCode(200) @Post('cases/:number/close') close(@CurrentSeller() s: SellerContext, @Param('number') n: string) { return this.svc.closeCase(s.id, n); }

  @Get('notifications') bell(@CurrentUser() u: AuthUser, @Query('cursor') cursor?: string) { return this.svc.bell(u.id, cursor); }
  @HttpCode(200) @Post('notifications/read') read(@CurrentUser() u: AuthUser, @Body() d: { id?: string }) { return this.svc.markRead(u.id, typeof d?.id === 'string' ? d.id : undefined); }

  @SellerAccess('products') @Get('inventory') inventory(@CurrentSeller() s: SellerContext, @Query() q: InventoryQuery) { return this.svc.inventory(s.id, q); }
  @SellerAccess('products') @HttpCode(200) @Post('inventory') save(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Body() d: InventoryBulkDto) { return this.svc.saveInventory(s, u.id, d); }

  @SellerAccess('products') @Get('catalog/barcode/:code') barcode(@CurrentSeller() s: SellerContext, @Param('code') code: string) { return this.svc.barcode(s.id, code); }
  @SellerAccess('products') @Get('fees') fees(@CurrentSeller() s: SellerContext, @Query() q: FeesQuery) { return this.svc.fees(s, q); }
}

@Module({ imports: [CommissionModule, ProductsModule], controllers: [SellerCentralController], providers: [SellerCentralService], exports: [SellerCentralService] })
export class SellerCentralModule {}

