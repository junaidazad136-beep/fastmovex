import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser, SellerContext } from '../common/auth-user';
import { CurrentSeller, CurrentUser, RequirePermissions, SellerAccess } from '../common/decorators/auth.decorators';
import { SellerGuard } from '../common/guards/seller.guard';
import { LedgerModule } from '../ledger/ledger.module';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsModule } from '../products/products.module';
import { SellerProductsService } from '../products/seller-products.service';
import { StorageService } from '../storage/storage.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** What FastMoveX charges per unit it takes in (checked, stored, packed and shipped). Set FBF_FEE_PER_UNIT_MINOR to change. */
export const fbfFee = () => BigInt(process.env.FBF_FEE_PER_UNIT_MINOR ?? '500');
/** FastMoveX's warehouse address shown to sellers on the shipment (set FBF_WAREHOUSE_ADDRESS). */
const fbfAddress = () => process.env.FBF_WAREHOUSE_ADDRESS ?? 'FastMoveX warehouse, Doha (exact address and receiving hours are sent with your shipment number)';

class LineDto {
  @ApiProperty() @IsUUID() variantId: string;
  @ApiProperty() @IsInt() @Min(1) @Max(10_000) quantity: number;
}
class ShipmentDto {
  @ApiProperty({ type: [LineDto] }) @ValidateNested({ each: true }) @Type(() => LineDto) @ArrayMinSize(1) @ArrayMaxSize(200) lines: LineDto[];
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}
class ReceiveLine {
  @ApiProperty() @IsUUID() variantId: string;
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) received: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(10_000) damaged?: number;
  @ApiPropertyOptional({ example: '2027-06-30' }) @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiresOn?: string;
}
class ReceiveDto {
  @ApiProperty({ type: [ReceiveLine] }) @ValidateNested({ each: true }) @Type(() => ReceiveLine) @ArrayMinSize(1) @ArrayMaxSize(200) lines: ReceiveLine[];
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}
class AdminListQuery { @ApiPropertyOptional({ enum: ['SENT', 'RECEIVED', 'all'] }) @IsOptional() @IsIn(['SENT', 'RECEIVED', 'all']) status?: string }

/**
 * Fulfilled by FastMoveX (Amazon's FBA): the seller sends stock to FastMoveX's warehouse. FastMoveX counts it in, keeps
 * it, and packs and ships every order for it. Under the hood the stock sits in a warehouse of the seller's marked
 * "run by FastMoveX": checkout sends orders there first, and the seller cannot pack or cancel those shipments.
 */
@Injectable()
export class FbfService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: SellerProductsService,
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  private warehouse(sellerId: string) {
    return this.prisma.warehouse.findFirst({ where: { sellerId, fmxRun: true }, select: { id: true, name: true, isActive: true } });
  }

  async overview(seller: SellerContext) {
    const w = await this.warehouse(seller.id);
    const [shipments, stock, open] = await Promise.all([
      this.prisma.fbfShipment.findMany({
        where: { sellerId: seller.id }, orderBy: { createdAt: 'desc' }, take: 50,
        select: { id: true, number: true, status: true, note: true, staffNote: true, sentAt: true, receivedAt: true, feeMinor: true, createdAt: true, lines: { select: { variantId: true, quantity: true, received: true, damaged: true } } },
      }),
      w ? this.prisma.$queryRaw<{ variantId: string; title: string; sku: string; onHand: number; image: string | null }[]>(Prisma.sql`
        SELECT ws."variantId", p.title, v.sku, ws."onHand",
          (SELECT img."fileKey" FROM "ProductImage" img WHERE img."productId" = p.id ORDER BY img."sortOrder" LIMIT 1) AS image
        FROM "WarehouseStock" ws JOIN "ProductVariant" v ON v.id = ws."variantId" JOIN "Product" p ON p.id = v."productId"
        WHERE ws."warehouseId" = ${w.id}::uuid AND ws."onHand" > 0 ORDER BY p.title LIMIT 500`) : Promise.resolve([]),
      w ? this.prisma.sellerOrder.count({ where: { warehouseId: w.id, status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'] } } }) : Promise.resolve(0),
    ]);
    const titles = await this.titles(shipments.flatMap((s) => s.lines.map((l) => l.variantId)));
    return {
      enrolled: !!w?.isActive, feePerUnitMinor: fbfFee().toString(), address: fbfAddress(), ordersInProgress: open,
      stock: stock.map(({ image, ...r }) => ({ ...r, imageUrl: this.storage.publicUrl(image) })),
      shipments: shipments.map((s) => ({ ...s, feeMinor: s.feeMinor.toString(), units: s.lines.reduce((n, l) => n + l.quantity, 0), lines: s.lines.map((l) => ({ ...l, ...titles.get(l.variantId) })) })),
    };
  }

  private async titles(variantIds: string[]) {
    const rows = await this.prisma.productVariant.findMany({ where: { id: { in: [...new Set(variantIds)] } }, select: { id: true, sku: true, barcode: true, optionValues: true, product: { select: { title: true, tracksExpiry: true } } } });
    return new Map(rows.map((v) => [v.id, { title: v.product.title, sku: v.sku, barcode: v.barcode, options: Object.values((v.optionValues as Record<string, string>) ?? {}).join(' · '), tracksExpiry: v.product.tracksExpiry }]));
  }

  /** Turns Fulfilled by FastMoveX on: a warehouse "run by FastMoveX" is added, used first for orders once stock is there. */
  async enroll(seller: SellerContext, userId: string) {
    const w = await this.warehouse(seller.id);
    if (w) {
      // turned on again after a pause
      if (!w.isActive) await this.prisma.warehouse.update({ where: { id: w.id }, data: { isActive: true } });
      return this.overview(seller);
    }
    await this.prisma.warehouse.create({ data: { sellerId: seller.id, code: 'FMX', name: 'FastMoveX warehouse', nameAr: 'مستودع FastMoveX', city: 'Doha', address: 'Run by FastMoveX', priority: 0, fmxRun: true, isActive: true } })
      .catch((e) => { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new BadRequestException('You already have a warehouse with the code FMX. Rename it first.'); throw e; });
    await this.audit.log({ actorId: userId, action: 'fbf.enroll', entityType: 'Seller', entityId: seller.id });
    return this.overview(seller);
  }

  async create(seller: SellerContext, userId: string, dto: ShipmentDto) {
    if (!(await this.warehouse(seller.id))) throw new BadRequestException('Turn on Fulfilled by FastMoveX first');
    const ids = dto.lines.map((l) => l.variantId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each product option once per shipment');
    const own = await this.prisma.productVariant.count({ where: { id: { in: ids }, product: { deletedAt: null, store: { sellerId: seller.id } } } });
    if (own !== ids.length) throw new BadRequestException('Choose your own products');
    const s = await this.prisma.fbfShipment.create({
      data: { number: `FBF-${randomBytes(3).toString('hex').toUpperCase()}`, sellerId: seller.id, note: dto.note, createdById: userId, lines: { create: dto.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) } },
      select: { id: true },
    });
    await this.audit.log({ actorId: userId, action: 'fbf.shipment_create', entityType: 'FbfShipment', entityId: s.id, after: { lines: dto.lines.length } });
    return this.overview(seller);
  }

  async send(seller: SellerContext, userId: string, id: string) {
    const r = await this.prisma.fbfShipment.updateMany({ where: { id, sellerId: seller.id, status: 'DRAFT' }, data: { status: 'SENT', sentAt: new Date() } });
    if (!r.count) throw new NotFoundException('Shipment not found or already sent');
    await this.audit.log({ actorId: userId, action: 'fbf.shipment_sent', entityType: 'FbfShipment', entityId: id });
    return this.overview(seller);
  }

  async cancel(seller: SellerContext, userId: string, id: string) {
    const r = await this.prisma.fbfShipment.updateMany({ where: { id, sellerId: seller.id, status: { in: ['DRAFT', 'SENT'] } }, data: { status: 'CANCELLED' } });
    if (!r.count) throw new NotFoundException('Shipment not found or already received');
    await this.audit.log({ actorId: userId, action: 'fbf.shipment_cancel', entityType: 'FbfShipment', entityId: id });
    return this.overview(seller);
  }

  // ------------------------------------------------------------------ FastMoveX staff

  async adminList(status = 'SENT') {
    const rows = await this.prisma.fbfShipment.findMany({
      where: status === 'all' ? { status: { not: 'DRAFT' } } : { status }, orderBy: { sentAt: 'asc' }, take: 100,
      select: { id: true, number: true, status: true, note: true, sentAt: true, receivedAt: true, feeMinor: true, seller: { select: { businessName: true } }, lines: { select: { quantity: true, received: true } } },
    });
    const toPack = await this.prisma.sellerOrder.findMany({
      where: { warehouse: { fmxRun: true }, status: { in: ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'] } }, orderBy: { createdAt: 'asc' }, take: 100,
      select: { id: true, status: true, createdAt: true, order: { select: { orderNumber: true } }, seller: { select: { businessName: true } }, _count: { select: { items: true } } },
    });
    return {
      shipments: rows.map(({ lines, ...s }) => ({ ...s, feeMinor: s.feeMinor.toString(), units: lines.reduce((n, l) => n + l.quantity, 0), received: lines.reduce((n, l) => n + (l.received ?? 0), 0) })),
      ordersToPack: toPack.map((o) => ({ id: o.id, status: o.status, createdAt: o.createdAt, orderNumber: o.order.orderNumber, seller: o.seller.businessName, items: o._count.items })),
    };
  }

  async adminDetail(id: string) {
    const s = await this.prisma.fbfShipment.findUnique({ where: { id }, include: { seller: { select: { businessName: true, contactPhone: true } }, lines: true } });
    if (!s) throw new NotFoundException('Shipment not found');
    const titles = await this.titles(s.lines.map((l) => l.variantId));
    return { ...s, feeMinor: s.feeMinor.toString(), lines: s.lines.map((l) => ({ ...l, ...titles.get(l.variantId) })) };
  }

  /**
   * Counting the shipment in: good units go on sale from FastMoveX's warehouse, damaged ones are recorded (and stay
   * the seller's problem). The handling fee is taken from the seller's balance for the units accepted.
   */
  async receive(id: string, staff: AuthUser, dto: ReceiveDto) {
    const s = await this.prisma.fbfShipment.findUnique({ where: { id }, include: { lines: true, seller: { select: { id: true, status: true, countryCode: true } } } });
    if (!s) throw new NotFoundException('Shipment not found');
    if (s.status !== 'SENT') throw new BadRequestException(`This shipment is ${s.status.toLowerCase()}, not waiting to be received`);
    const w = await this.warehouse(s.sellerId);
    if (!w) throw new BadRequestException('The seller is not set up for Fulfilled by FastMoveX');
    const byVariant = new Map(dto.lines.map((l) => [l.variantId, l]));
    for (const l of s.lines) if (!byVariant.has(l.variantId)) throw new BadRequestException('Enter what was received for every line (0 when nothing came)');
    const ctx: SellerContext = { id: s.seller.id, status: s.seller.status, countryCode: s.seller.countryCode };
    let units = 0;
    for (const l of s.lines) {
      const r = byVariant.get(l.variantId)!;
      if (r.received > 0) {
        await this.products.adjustStock(ctx, l.variantId, { delta: r.received, reason: 'RESTOCK', warehouseId: w.id, note: `FBF ${s.number}`, expiresOn: r.expiresOn }, staff.id);
        units += r.received;
      }
      await this.prisma.fbfLine.update({ where: { id: l.id }, data: { received: r.received, damaged: r.damaged ?? 0 } });
    }
    const fee = fbfFee() * BigInt(units);
    if (fee > 0n) {
      await this.ledger.post({
        type: 'ADJUSTMENT', refType: 'fbf_shipment', refId: s.id, idempotencyKey: `fbf_fee_${s.id}`, currencyCode: 'QAR', actorId: staff.id,
        description: `Fulfilled by FastMoveX: ${units} unit(s) received, shipment ${s.number}`,
        entries: [{ type: 'SELLER_AVAILABLE', sellerId: s.sellerId, amountMinor: -fee }, { type: 'PLATFORM_REVENUE', amountMinor: fee }],
      });
    }
    await this.prisma.fbfShipment.update({ where: { id }, data: { status: 'RECEIVED', receivedAt: new Date(), receivedById: staff.id, staffNote: dto.note, feeMinor: fee } });
    await this.audit.log({ actorId: staff.id, action: 'fbf.shipment_received', entityType: 'FbfShipment', entityId: id, after: { units, fee: fee.toString() } });
    const damaged = dto.lines.reduce((n, l) => n + (l.damaged ?? 0), 0);
    const short = s.lines.reduce((n, l) => n + Math.max(0, l.quantity - (byVariant.get(l.variantId)!.received + (byVariant.get(l.variantId)!.damaged ?? 0))), 0);
    const issue = [damaged ? `${damaged} damaged` : '', short ? `${short} missing` : ''].filter(Boolean).join(', ');
    await this.notifications.notifySeller({ sellerId: s.sellerId }, 'SELLER_FBF_RECEIVED', { number: s.number, received: units, issueLine: issue ? ` (${issue})` : '' }, { shipment: s.number }).catch(() => undefined);
    return this.adminDetail(id);
  }
}

@ApiTags('Seller / Fulfilled by FastMoveX') @ApiBearerAuth()
@UseGuards(SellerGuard) @SellerAccess('products')
@Controller({ path: 'seller/fbf', version: '1' })
export class SellerFbfController {
  constructor(private readonly svc: FbfService) {}
  @Get() overview(@CurrentSeller() s: SellerContext) { return this.svc.overview(s); }
  @SellerAccess('owner') @HttpCode(200) @Post('enroll') enroll(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser) { return this.svc.enroll(s, u.id); }
  @Post('shipments') create(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Body() d: ShipmentDto) { return this.svc.create(s, u.id, d); }
  @HttpCode(200) @Post('shipments/:id/send') send(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.svc.send(s, u.id, id); }
  @HttpCode(200) @Post('shipments/:id/cancel') cancel(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.svc.cancel(s, u.id, id); }
}

@ApiTags('Admin / Fulfilled by FastMoveX') @ApiBearerAuth()
@Controller({ path: 'admin/fbf', version: '1' })
export class AdminFbfController {
  constructor(private readonly svc: FbfService) {}
  @RequirePermissions('orders.read') @Get() list(@Query() q: AdminListQuery) { return this.svc.adminList(q.status); }
  @RequirePermissions('orders.read') @Get('shipments/:id') detail(@Param('id', ParseUUIDPipe) id: string) { return this.svc.adminDetail(id); }
  @RequirePermissions('inventory.manage') @HttpCode(200) @Post('shipments/:id/receive') receive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser, @Body() d: ReceiveDto) { return this.svc.receive(id, u, d); }
}

@Module({ imports: [ProductsModule, LedgerModule], controllers: [SellerFbfController, AdminFbfController], providers: [FbfService] })
export class FbfModule {}
