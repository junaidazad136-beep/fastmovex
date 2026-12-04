import {
  BadRequestException, Body, Controller, Get, HttpCode, Injectable, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { tzFor } from '../analytics/range';
import { deviceKey } from '../analytics/traffic';
import { AuditService } from '../audit/audit.service';
import { CatalogModule } from '../catalog/catalog.module';
import { ProductCardService } from '../catalog/product-card.service';
import { AuthUser, SellerContext } from '../common/auth-user';
import { CurrentSeller, CurrentUser, Public, RequirePermissions, SellerAccess } from '../common/decorators/auth.decorators';
import { SellerGuard } from '../common/guards/seller.guard';
import { LedgerModule } from '../ledger/ledger.module';
import { LedgerService } from '../ledger/ledger.service';
import { EVENTS, OrderEvent } from '../notifications/notification.events';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Pay-per-click limits, in minor units (QAR fils). */
export const ADS = { minBid: 50n, maxBid: 2000n, minBudget: 1000n, maxBudget: 500_000n, suggestedBid: [100n, 250n] as const, attributionDays: 7 };
const MINOR = /^\d{1,9}$/;

class CampaignDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 80) name: string;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('4', { each: true }) productIds: string[];
  @ApiProperty({ example: '2000', description: 'Most to spend per day (minor units)' }) @Matches(MINOR) dailyBudgetMinor: string;
  @ApiProperty({ example: '100', description: 'Most to pay for one click (minor units)' }) @Matches(MINOR) bidMinor: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(40, { each: true }) keywords?: string[];
  @ApiPropertyOptional() @IsOptional() @IsDateString() endsAt?: string;
}
class CampaignPatch {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 80) name?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'PAUSED'] }) @IsOptional() @IsIn(['ACTIVE', 'PAUSED']) status?: 'ACTIVE' | 'PAUSED';
  @ApiPropertyOptional() @IsOptional() @Matches(MINOR) dailyBudgetMinor?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(MINOR) bidMinor?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('4', { each: true }) productIds?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(40, { each: true }) keywords?: string[];
  @ApiPropertyOptional({ nullable: true }) @IsOptional() endsAt?: string | null;
}
class ClickDto {
  @ApiProperty() @IsString() @MaxLength(400) token: string;
  @ApiPropertyOptional({ description: 'Random id the browser keeps (one paid click per shopper, product and day)' }) @IsOptional() @IsString() @MaxLength(64) visitor?: string;
}
class ClaimDto { @ApiProperty({ description: 'The random id this browser keeps' }) @IsString() @MaxLength(64) visitor: string }
class StopDto { @ApiProperty() @Transform(trim) @IsString() @Length(3, 300) reason: string }
class SearchAdsQuery { @ApiProperty() @Transform(trim) @IsString() @Length(2, 100) q: string }

/** "2026-12-04" in Qatar time (ads days follow the shop's day, not UTC). Exported for tests. */
export function adDay(now = new Date(), country = 'QA'): string {
  const { offsetMin } = tzFor(country);
  return new Date(now.getTime() + offsetMin * 60_000).toISOString().slice(0, 10);
}

/**
 * Second-price auction, as on Amazon: each winner pays one fils more than the next bid below (or the minimum), never
 * more than their own bid. Exported for tests.
 */
export function clickPrices(bids: bigint[]): bigint[] {
  return bids.map((b, i) => {
    const next = bids[i + 1] ?? ADS.minBid - 1n;
    const p = next + 1n;
    return p > b ? b : p < ADS.minBid ? ADS.minBid : p;
  });
}

/** Ad words of a search: lower-case words of 2+ letters (Arabic too). Exported for tests. */
export function adTerms(q: string): string[] {
  return [...new Set(q.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2))].slice(0, 6);
}

@Injectable()
export class AdsService {
  private readonly logger = new Logger(AdsService.name);
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cards: ProductCardService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.secret = `ads:${config.get<string>('JWT_ACCESS_SECRET') ?? 'dev'}`;
  }

  // ------------------------------------------------------------------ click tokens

  private sign(body: string) { return createHmac('sha256', this.secret).update(body).digest('base64url').slice(0, 22); }
  /** campaign.product.day.price, signed: the price of a click is fixed when the ad is shown. */
  token(campaignId: string, productId: string, day: string, price: bigint) {
    const body = `${campaignId}.${productId}.${day}.${price}`;
    return Buffer.from(`${body}.${this.sign(body)}`).toString('base64url');
  }
  private read(token: string) {
    let raw: string;
    try { raw = Buffer.from(token, 'base64url').toString('utf8'); } catch { return null; }
    const parts = raw.split('.');
    if (parts.length !== 5) return null;
    const [campaignId, productId, day, price, sig] = parts;
    const want = Buffer.from(this.sign(`${campaignId}.${productId}.${day}.${price}`));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got) || !/^\d+$/.test(price)) return null;
    return { campaignId, productId, day, price: BigInt(price) };
  }

  // ------------------------------------------------------------------ serving

  /** Live campaigns that may still spend today, with their products, for a set of product ids. */
  private async eligible(where: Prisma.Sql) {
    const today = adDay();
    return this.prisma.$queryRaw<{ campaignId: string; productId: string; sellerId: string; bid: bigint; spend: bigint; budget: bigint; balance: bigint }[]>(Prisma.sql`
      SELECT c.id AS "campaignId", ap."productId", c."sellerId", c."bidMinor" AS bid, COALESCE(d."spendMinor", 0) AS spend, c."dailyBudgetMinor" AS budget,
        COALESCE((SELECT SUM(e."amountMinor") FROM "LedgerEntry" e JOIN "LedgerAccount" a ON a.id = e."accountId" WHERE a.type = 'SELLER_AVAILABLE' AND a."sellerId" = c."sellerId"), 0)::bigint AS balance
      FROM "AdCampaign" c
      JOIN "AdProduct" ap ON ap."campaignId" = c.id
      JOIN "Product" p ON p.id = ap."productId"
      LEFT JOIN "AdDay" d ON d."campaignId" = c.id AND d.day = ${today}::date
      WHERE c.status = 'ACTIVE' AND c."startsAt" <= now() AND (c."endsAt" IS NULL OR c."endsAt" > now())
        AND COALESCE(d."spendMinor", 0) + c."bidMinor" <= c."dailyBudgetMinor"
        AND p.status = 'ACTIVE' AND p."deletedAt" IS NULL AND ${where}
      LIMIT 200`);
  }

  /** Picks the winners (best bid first, one product per shop), counts the impressions and signs their clicks. */
  private async serve(rows: Awaited<ReturnType<AdsService['eligible']>>, slots: number, exclude: Set<string> = new Set()) {
    // the shop must be able to pay for today's spend so far plus one click
    const ok = rows.filter((r) => r.balance >= r.spend + r.bid && !exclude.has(r.productId));
    const best = new Map<string, (typeof ok)[number]>();
    for (const r of ok.sort((a, b) => (b.bid > a.bid ? 1 : b.bid < a.bid ? -1 : 0))) if (!best.has(r.sellerId)) best.set(r.sellerId, r);
    const ranked = [...best.values()];
    const cards = await this.cards.hydrate(ranked.map((r) => r.productId));
    const live = new Map(cards.filter((c) => c.inStock).map((c) => [c.id, c]));
    const winners = ranked.filter((r) => live.has(r.productId)).slice(0, slots);
    const prices = clickPrices(winners.map((w) => w.bid));
    const today = adDay();
    if (winners.length) {
      void this.prisma.$executeRaw`
        INSERT INTO "AdDay" ("campaignId", day, impressions) SELECT unnest(${winners.map((w) => w.campaignId)}::uuid[]), ${today}::date, 1
        ON CONFLICT ("campaignId", day) DO UPDATE SET impressions = "AdDay".impressions + 1`.catch((e) => this.logger.warn(`impressions: ${(e as Error).message}`));
    }
    return winners.map((w, i) => ({ ...live.get(w.productId)!, isSponsored: true, adToken: this.token(w.campaignId, w.productId, today, prices[i]) }));
  }

  /** Up to 2 sponsored products for a search: the product names, its tags or the campaign's extra words match. */
  async forSearch(q: string) {
    const terms = adTerms(q);
    if (!terms.length) return { items: [] };
    const likes = terms.map((t) => `%${t.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    const rows = await this.eligible(Prisma.sql`(p.title ILIKE ANY(${likes}) OR COALESCE(p."titleAr", '') ILIKE ANY(${likes}) OR p.tags && ${terms}::text[] OR c.keywords && ${terms}::text[])`);
    return { items: await this.serve(rows, 2) };
  }

  /** Up to 4 sponsored products on a product page: the same branch of categories, never the product itself. */
  async forProduct(slug: string) {
    const p = await this.prisma.product.findFirst({ where: { slug, status: 'ACTIVE', deletedAt: null }, select: { id: true, category: { select: { path: true } } } });
    if (!p) return { items: [] };
    const segs = p.category.path.split('/').filter(Boolean);
    const branch = (segs.length > 1 ? segs.slice(0, -1) : segs).join('/');
    const rows = await this.eligible(Prisma.sql`p.id <> ${p.id}::uuid AND EXISTS (SELECT 1 FROM "Category" cat WHERE cat.id = p."categoryId" AND cat.path LIKE ${`${branch}%`})`);
    return { items: await this.serve(rows, 4, new Set([p.id])) };
  }

  /**
   * A shopper opened a sponsored product. Charged once per shopper, product and day, at the price fixed when the ad was
   * shown, and never past the daily budget. Bad or old tokens are ignored quietly (the page must never break).
   */
  async click(dto: ClickDto, req: Request, user?: AuthUser) {
    const t = this.read(dto.token);
    if (!t) return { ok: false };
    const today = adDay();
    if (t.day !== today) return { ok: false }; // yesterday's page: no charge
    const visitor = createHash('sha256').update(user?.id ?? dto.visitor ?? `${req.ip}|${req.headers['user-agent'] ?? ''}`).digest('hex').slice(0, 48);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await tx.adCampaign.findUnique({ where: { id: t.campaignId }, select: { status: true, dailyBudgetMinor: true, sellerId: true, name: true, budgetHitAt: true, currencyCode: true } });
        if (!c || c.status !== 'ACTIVE') return { ok: false };
        await tx.$executeRaw`INSERT INTO "AdDay" ("campaignId", day) VALUES (${t.campaignId}::uuid, ${today}::date) ON CONFLICT DO NOTHING`;
        const [d] = await tx.$queryRaw<{ spendMinor: bigint }[]>`SELECT "spendMinor" FROM "AdDay" WHERE "campaignId" = ${t.campaignId}::uuid AND day = ${today}::date FOR UPDATE`;
        if (d.spendMinor + t.price > c.dailyBudgetMinor) return { ok: false };
        await tx.adClick.create({ data: { campaignId: t.campaignId, productId: t.productId, visitor, userId: user?.id, device: deviceKey(dto.visitor), day: new Date(`${today}T00:00:00Z`), costMinor: t.price } });
        const after = d.spendMinor + t.price;
        await tx.$executeRaw`UPDATE "AdDay" SET clicks = clicks + 1, "spendMinor" = ${after} WHERE "campaignId" = ${t.campaignId}::uuid AND day = ${today}::date`;
        // the budget is (nearly) used up: tell the seller once a day
        if (after + ADS.minBid > c.dailyBudgetMinor && (!c.budgetHitAt || adDay(c.budgetHitAt) !== today)) {
          await tx.adCampaign.update({ where: { id: t.campaignId }, data: { budgetHitAt: new Date() } });
          void this.notifications.notifySeller({ sellerId: c.sellerId }, 'SELLER_ADS_BUDGET', { campaign: c.name, budget: money(c.dailyBudgetMinor, c.currencyCode) }, { campaignId: t.campaignId }).catch(() => undefined);
        }
        return { ok: true };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { ok: true, repeat: true }; // already paid today
      throw e;
    }
  }

  /**
   * After sign-in: this browser's clicks of the last 7 days (made as a guest) join the account, so an order placed later
   * on another device still counts. Only clicks with no account yet are touched.
   */
  async claim(userId: string, visitor: string) {
    const device = deviceKey(visitor);
    if (!device) return { linked: 0 };
    const since = new Date(Date.now() - ADS.attributionDays * 86_400_000);
    const r = await this.prisma.adClick.updateMany({ where: { device, userId: null, orderId: null, createdAt: { gte: since } }, data: { userId } });
    return { linked: r.count };
  }

  /**
   * An order within 7 days of a click counts for the ad (Amazon's 7-day click attribution): matched by the shopper's
   * account or by the browser it came from, so guests count too. The clicked product itself is a sale of the ad; other
   * products of the same shop in that order are "other sales from your shop" (halo), at most once per campaign.
   * Seller charges do not change: clicks are paid either way; this only makes the report complete.
   */
  @OnEvent(EVENTS.ORDER_PLACED, { async: true })
  async attribute(e: OrderEvent) {
    try {
      const o = await this.prisma.order.findUnique({
        where: { id: e.orderId },
        select: { userId: true, adDevice: true, items: { select: { lineTotalMinor: true, sellerOrder: { select: { sellerId: true } }, variant: { select: { productId: true } } } } },
      });
      if (!o) return;
      const since = new Date(Date.now() - ADS.attributionDays * 86_400_000);
      const who: Prisma.AdClickWhereInput[] = [{ userId: o.userId }, ...(o.adDevice ? [{ device: o.adDevice }] : [])];
      // the guest's clicks from this browser now belong to the account the order was placed with
      if (o.adDevice) await this.prisma.adClick.updateMany({ where: { device: o.adDevice, userId: null, createdAt: { gte: since } }, data: { userId: o.userId } });

      const direct = new Set<number>();
      for (const [i, it] of o.items.entries()) {
        const click = await this.prisma.adClick.findFirst({ where: { OR: who, productId: it.variant.productId, orderId: null, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, select: { id: true, campaignId: true, day: true } });
        if (!click) continue;
        direct.add(i);
        await this.prisma.adClick.update({ where: { id: click.id }, data: { orderId: e.orderId } });
        await this.prisma.adDay.update({ where: { campaignId_day: { campaignId: click.campaignId, day: click.day } }, data: { orders: { increment: 1 }, salesMinor: { increment: it.lineTotalMinor } } });
      }

      // halo: the rest of the order, per shop, credited to that shop's latest clicked campaign
      const bySeller = new Map<string, bigint>();
      for (const [i, it] of o.items.entries()) {
        if (direct.has(i)) continue;
        const sid = it.sellerOrder.sellerId;
        bySeller.set(sid, (bySeller.get(sid) ?? 0n) + it.lineTotalMinor);
      }
      for (const [sellerId, amount] of bySeller) {
        const click = await this.prisma.adClick.findFirst({ where: { OR: who, campaign: { sellerId }, createdAt: { gte: since } }, orderBy: { createdAt: 'desc' }, select: { campaignId: true, day: true } });
        if (!click) continue;
        await this.prisma.adDay.update({ where: { campaignId_day: { campaignId: click.campaignId, day: click.day } }, data: { haloOrders: { increment: 1 }, haloSalesMinor: { increment: amount } } });
      }
    } catch (err) { this.logger.warn(`attribution failed: ${(err as Error).message}`); }
  }

  /** Every hour: yesterday's (and older) ad spend is taken from each shop's balance, once per campaign and day. */
  @Cron('7 * * * *')
  async settle() {
    const today = adDay();
    const due = await this.prisma.adDay.findMany({ where: { chargedAt: null, spendMinor: { gt: 0 }, day: { lt: new Date(`${today}T00:00:00Z`) } }, take: 500, include: { campaign: { select: { sellerId: true, name: true, currencyCode: true } } } });
    for (const d of due) {
      const day = d.day.toISOString().slice(0, 10);
      try {
        await this.ledger.post({
          type: 'ADS_FEE', refType: 'ad_day', refId: d.campaignId, idempotencyKey: `ads_${d.campaignId}_${day}`, currencyCode: d.campaign.currencyCode,
          description: `Ads: ${d.campaign.name}, ${day} (${d.clicks} clicks)`,
          entries: [{ type: 'SELLER_AVAILABLE', sellerId: d.campaign.sellerId, amountMinor: -d.spendMinor }, { type: 'PLATFORM_REVENUE', amountMinor: d.spendMinor }],
        });
        await this.prisma.adDay.update({ where: { campaignId_day: { campaignId: d.campaignId, day: d.day } }, data: { chargedAt: new Date() } });
      } catch (err) { this.logger.error(`ads charge ${d.campaignId} ${day}: ${(err as Error).message}`); }
    }
    await this.prisma.adCampaign.updateMany({ where: { status: { in: ['ACTIVE', 'PAUSED'] }, endsAt: { lte: new Date() } }, data: { status: 'ENDED' } });
    return { charged: due.length };
  }

  // ------------------------------------------------------------------ seller

  private async available(sellerId: string, currency: string) {
    return this.ledger.balance('SELLER_AVAILABLE', currency, sellerId);
  }

  private check(budget: bigint, bid: bigint) {
    if (bid < ADS.minBid || bid > ADS.maxBid) throw new BadRequestException(`The most you pay per click must be between ${money(ADS.minBid)} and ${money(ADS.maxBid)}`);
    if (budget < ADS.minBudget || budget > ADS.maxBudget) throw new BadRequestException(`The daily budget must be between ${money(ADS.minBudget)} and ${money(ADS.maxBudget)}`);
    if (bid > budget) throw new BadRequestException('One click cannot cost more than the daily budget');
  }

  private async ownProducts(sellerId: string, ids: string[]) {
    const n = await this.prisma.product.count({ where: { id: { in: ids }, deletedAt: null, store: { sellerId } } });
    if (n !== new Set(ids).size) throw new BadRequestException('Choose your own products');
  }

  async list(seller: SellerContext) {
    const today = adDay();
    const from = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.prisma.adCampaign.findMany({
      where: { sellerId: seller.id }, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: { products: { select: { productId: true } }, days: { where: { day: { gte: from } }, orderBy: { day: 'asc' } } },
    });
    const currency = rows[0]?.currencyCode ?? 'QAR';
    const titles = new Map((await this.prisma.product.findMany({ where: { id: { in: rows.flatMap((r) => r.products.map((p) => p.productId)) } }, select: { id: true, title: true } })).map((p) => [p.id, p.title]));
    const sum = (days: typeof rows[number]['days']) => days.reduce((a, d) => ({
      impressions: a.impressions + d.impressions, clicks: a.clicks + d.clicks, spend: a.spend + d.spendMinor, orders: a.orders + d.orders, sales: a.sales + d.salesMinor,
      haloOrders: a.haloOrders + d.haloOrders, halo: a.halo + d.haloSalesMinor,
    }), { impressions: 0, clicks: 0, spend: 0n, orders: 0, sales: 0n, haloOrders: 0, halo: 0n });
    const out = (s: ReturnType<typeof sum>) => ({
      impressions: s.impressions, clicks: s.clicks, spendMinor: s.spend.toString(), orders: s.orders, salesMinor: s.sales.toString(),
      haloOrders: s.haloOrders, haloSalesMinor: s.halo.toString(),
    });
    return {
      balanceMinor: (await this.available(seller.id, currency)).toString(), currencyCode: currency,
      rules: { minBidMinor: ADS.minBid.toString(), maxBidMinor: ADS.maxBid.toString(), minBudgetMinor: ADS.minBudget.toString(), suggestedBidMinor: ADS.suggestedBid.map(String) },
      items: rows.map((r) => ({
        id: r.id, name: r.name, status: r.status, stopReason: r.stopReason, dailyBudgetMinor: r.dailyBudgetMinor.toString(), bidMinor: r.bidMinor.toString(), currencyCode: r.currencyCode,
        keywords: r.keywords, startsAt: r.startsAt, endsAt: r.endsAt, createdAt: r.createdAt,
        products: r.products.map((p) => ({ id: p.productId, title: titles.get(p.productId) ?? '' })),
        today: out(sum(r.days.filter((d) => d.day.toISOString().slice(0, 10) === today))),
        last30: out(sum(r.days)),
        budgetUsedToday: r.days.some((d) => d.day.toISOString().slice(0, 10) === today && d.spendMinor + ADS.minBid > r.dailyBudgetMinor),
        series: r.days.map((d) => ({ day: d.day.toISOString().slice(0, 10), clicks: d.clicks, spendMinor: d.spendMinor.toString(), salesMinor: d.salesMinor.toString() })),
      })),
    };
  }

  async create(seller: SellerContext, userId: string, dto: CampaignDto) {
    const budget = BigInt(dto.dailyBudgetMinor);
    const bid = BigInt(dto.bidMinor);
    this.check(budget, bid);
    await this.ownProducts(seller.id, dto.productIds);
    const live = await this.prisma.adCampaign.count({ where: { sellerId: seller.id, status: { in: ['ACTIVE', 'PAUSED'] } } });
    if (live >= 20) throw new BadRequestException('You can run up to 20 campaigns. End one first.');
    const currency = 'QAR';
    // ads are paid from the shop's balance: it must cover at least one day
    if ((await this.available(seller.id, currency)) < budget) throw new BadRequestException({ message: `Your available balance must cover one day's budget (${money(budget)}). Sell a little more first, or choose a smaller budget.`, reason: 'ADS_BALANCE' });
    const c = await this.prisma.adCampaign.create({
      data: {
        sellerId: seller.id, name: dto.name, dailyBudgetMinor: budget, bidMinor: bid, currencyCode: currency, keywords: cleanWords(dto.keywords),
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null, products: { create: [...new Set(dto.productIds)].map((productId) => ({ productId })) },
      },
      select: { id: true },
    });
    await this.audit.log({ actorId: userId, action: 'ads.campaign_create', entityType: 'AdCampaign', entityId: c.id, after: { budget: dto.dailyBudgetMinor, bid: dto.bidMinor, products: dto.productIds.length } });
    return this.list(seller);
  }

  async update(seller: SellerContext, userId: string, id: string, dto: CampaignPatch) {
    const c = await this.prisma.adCampaign.findFirst({ where: { id, sellerId: seller.id } });
    if (!c) throw new NotFoundException('Campaign not found');
    if (c.status === 'STOPPED') throw new BadRequestException({ message: `FastMoveX stopped this campaign: ${c.stopReason ?? ''}. Open a case in Help if you think this is wrong.`, reason: 'ADS_STOPPED' });
    if (c.status === 'ENDED' && dto.status === 'ACTIVE' && (!dto.endsAt || new Date(dto.endsAt) <= new Date())) throw new BadRequestException('This campaign has ended. Set a new end date or create a new campaign.');
    const budget = dto.dailyBudgetMinor ? BigInt(dto.dailyBudgetMinor) : c.dailyBudgetMinor;
    const bid = dto.bidMinor ? BigInt(dto.bidMinor) : c.bidMinor;
    this.check(budget, bid);
    if (dto.productIds) await this.ownProducts(seller.id, dto.productIds);
    if (dto.status === 'ACTIVE' && c.status !== 'ACTIVE' && (await this.available(seller.id, c.currencyCode)) < budget) {
      throw new BadRequestException({ message: `Your available balance must cover one day's budget (${money(budget)}).`, reason: 'ADS_BALANCE' });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.adCampaign.update({
        where: { id },
        data: {
          name: dto.name, dailyBudgetMinor: budget, bidMinor: bid, keywords: dto.keywords ? cleanWords(dto.keywords) : undefined,
          endsAt: dto.endsAt === null ? null : dto.endsAt ? new Date(dto.endsAt) : undefined,
          status: dto.status ?? (c.status === 'ENDED' && dto.endsAt ? 'PAUSED' : undefined),
        },
      });
      if (dto.productIds) {
        await tx.adProduct.deleteMany({ where: { campaignId: id } });
        await tx.adProduct.createMany({ data: [...new Set(dto.productIds)].map((productId) => ({ campaignId: id, productId })) });
      }
    });
    await this.audit.log({ actorId: userId, action: 'ads.campaign_update', entityType: 'AdCampaign', entityId: id, after: { ...dto } });
    return this.list(seller);
  }

  // ------------------------------------------------------------------ admin

  async adminList() {
    const today = adDay();
    const from = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.prisma.adCampaign.findMany({
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }], take: 200,
      include: { seller: { select: { businessName: true } }, _count: { select: { products: true } }, days: { where: { day: { gte: from } } } },
    });
    return rows.map(({ days, seller, _count, ...r }) => ({
      id: r.id, name: r.name, status: r.status, stopReason: r.stopReason, seller: seller.businessName, products: _count.products,
      bidMinor: r.bidMinor.toString(), dailyBudgetMinor: r.dailyBudgetMinor.toString(), currencyCode: r.currencyCode,
      todaySpendMinor: days.filter((d) => d.day.toISOString().slice(0, 10) === today).reduce((a, d) => a + d.spendMinor, 0n).toString(),
      spend30Minor: days.reduce((a, d) => a + d.spendMinor, 0n).toString(), clicks30: days.reduce((a, d) => a + d.clicks, 0), impressions30: days.reduce((a, d) => a + d.impressions, 0),
      sales30Minor: days.reduce((a, d) => a + d.salesMinor, 0n).toString(),
    }));
  }

  async adminStop(id: string, reason: string, adminId: string) {
    const c = await this.prisma.adCampaign.update({ where: { id }, data: { status: 'STOPPED', stopReason: reason } }).catch(() => { throw new NotFoundException('Campaign not found'); });
    await this.audit.log({ actorId: adminId, action: 'ads.campaign_stop', entityType: 'AdCampaign', entityId: id, after: { reason } });
    return { id: c.id, status: c.status };
  }
}

const cleanWords = (w?: string[]) => [...new Set((w ?? []).flatMap((x) => adTerms(x)))].slice(0, 30);
function money(minor: bigint, currency = 'QAR') { return `${currency} ${(Number(minor) / 100).toFixed(2)}`; }

@ApiTags('Ads') @Controller({ path: 'ads', version: '1' })
export class AdsController {
  constructor(private readonly svc: AdsService) {}
  @Public() @Get('search') search(@Query() q: SearchAdsQuery) { return this.svc.forSearch(q.q); }
  @Public() @Get('product/:slug') product(@Param('slug') slug: string) { return this.svc.forProduct(slug); }
  @Public() @Throttle({ default: { limit: 120, ttl: 3_600_000 } })
  @HttpCode(200) @Post('click') click(@Body() d: ClickDto, @Req() req: Request, @CurrentUser() u?: AuthUser) { return this.svc.click(d, req, u); }
  /** Signed in: link this browser's recent ad clicks to the account. */
  @Throttle({ default: { limit: 30, ttl: 3_600_000 } })
  @HttpCode(200) @Post('claim') claim(@Body() d: ClaimDto, @CurrentUser() u: AuthUser) { return this.svc.claim(u.id, d.visitor); }
}

@ApiTags('Seller / Ads') @ApiBearerAuth()
@UseGuards(SellerGuard) @SellerAccess('marketing')
@Controller({ path: 'seller/ads', version: '1' })
export class SellerAdsController {
  constructor(private readonly svc: AdsService) {}
  @Get() list(@CurrentSeller() s: SellerContext) { return this.svc.list(s); }
  @Post() create(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Body() d: CampaignDto) { return this.svc.create(s, u.id, d); }
  @Patch(':id') update(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: CampaignPatch) { return this.svc.update(s, u.id, id, d); }
}

@ApiTags('Admin / Ads') @ApiBearerAuth() @RequirePermissions('campaigns.manage')
@Controller({ path: 'admin/ads', version: '1' })
export class AdminAdsController {
  constructor(private readonly svc: AdsService) {}
  @Get() list() { return this.svc.adminList(); }
  @HttpCode(200) @Post(':id/stop') stop(@Param('id', ParseUUIDPipe) id: string, @Body() d: StopDto, @CurrentUser() u: AuthUser) { return this.svc.adminStop(id, d.reason, u.id); }
  @HttpCode(200) @Post('settle') settle() { return this.svc.settle(); }
}

@Module({ imports: [CatalogModule, LedgerModule], controllers: [AdsController, SellerAdsController, AdminAdsController], providers: [AdsService] })
export class AdsModule {}

