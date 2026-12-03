import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { randomBytes } from 'crypto';
import { AuthUser, SellerContext } from '../common/auth-user';
import { CurrentSeller, CurrentUser, SellerAccess } from '../common/decorators/auth.decorators';
import { SellerGuard } from '../common/guards/seller.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const ORDER_MESSAGE = 'order_message';

class CustomerSendDto {
  @ApiProperty() @IsUUID() sellerOrderId: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 2000) message: string;
}
class ReplyDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 2000) message: string;
}
class SellerListQuery {
  @ApiPropertyOptional({ enum: ['waiting', 'all'] }) @IsOptional() @IsIn(['waiting', 'all']) status?: 'waiting' | 'all';
}

/**
 * Phone numbers, e-mail addresses and links are hidden in buyer–seller messages (as on Amazon): the sale, the
 * delivery and any refund stay inside FastMoveX, where both sides are protected. Exported for tests.
 */
export function redact(text: string): { text: string; hidden: boolean } {
  let hidden = false;
  const hide = (label: string) => () => { hidden = true; return label; };
  const out = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, hide('[email hidden]'))
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, hide('[link hidden]'))
    .replace(/\b(?:wa\.me|t\.me)\/\S+/gi, hide('[link hidden]'))
    // 7+ digits, with spaces, dashes, dots or a leading +: a phone number (order numbers have letters, prices are short)
    .replace(/(?<![\w-])\+?\d(?:[\s.-]?\d){6,}(?![\w-])/g, hide('[number hidden]'));
  return { text: out, hidden };
}

/** A customer and a shop talk about one order (one conversation per shipment), with FastMoveX able to read along. */
@Injectable()
export class OrderMessagesService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  private async teamIds(sellerId: string) {
    const s = await this.prisma.seller.findUniqueOrThrow({ where: { id: sellerId }, select: { ownerUserId: true, members: { where: { status: 'ACTIVE', userId: { not: null } }, select: { userId: true } } } });
    return new Set([s.ownerUserId, ...s.members.map((m) => m.userId!)]);
  }

  // ------------------------------------------------------------------ customer

  async customerThread(userId: string, sellerOrderId: string) {
    const so = await this.prisma.sellerOrder.findFirst({ where: { id: sellerOrderId, order: { userId } }, select: { orderId: true, sellerId: true, seller: { select: { store: { select: { name: true, nameAr: true } } } } } });
    if (!so) throw new NotFoundException('Order not found');
    const t = await this.prisma.supportTicket.findFirst({
      where: { orderId: so.orderId, sellerId: so.sellerId, userId, category: ORDER_MESSAGE },
      select: { number: true, status: true, messages: { where: { isInternal: false }, orderBy: { createdAt: 'asc' }, select: { id: true, body: true, createdAt: true, authorId: true } } },
    });
    return {
      store: so.seller.store, number: t?.number ?? null,
      messages: (t?.messages ?? []).map((m) => ({ id: m.id, body: m.body, createdAt: m.createdAt, fromYou: m.authorId === userId })),
    };
  }

  async customerSend(userId: string, dto: CustomerSendDto) {
    const so = await this.prisma.sellerOrder.findFirst({
      where: { id: dto.sellerOrderId, order: { userId } },
      select: { orderId: true, sellerId: true, order: { select: { orderNumber: true, user: { select: { isGuest: true } } } } },
    });
    if (!so) throw new NotFoundException('Order not found');
    const recent = await this.prisma.ticketMessage.count({ where: { authorId: userId, createdAt: { gt: new Date(Date.now() - 60_000) }, ticket: { category: ORDER_MESSAGE } } });
    if (recent >= 8) throw new BadRequestException('You are sending messages too fast. Please wait a moment.');
    const { text, hidden } = redact(dto.message);
    let t = await this.prisma.supportTicket.findFirst({ where: { orderId: so.orderId, sellerId: so.sellerId, userId, category: ORDER_MESSAGE }, select: { id: true, number: true } });
    if (!t) {
      t = await this.prisma.supportTicket.create({
        data: { number: `MSG-${randomBytes(4).toString('hex').toUpperCase()}`, userId, sellerId: so.sellerId, orderId: so.orderId, category: ORDER_MESSAGE, subject: `Order ${so.order.orderNumber}`, status: 'PENDING_SELLER' },
        select: { id: true, number: true },
      });
    }
    await this.prisma.$transaction([
      this.prisma.ticketMessage.create({ data: { ticketId: t.id, authorId: userId, body: text } }),
      this.prisma.supportTicket.update({ where: { id: t.id }, data: { status: 'PENDING_SELLER' } }),
    ]);
    await this.notifications.notifySeller({ sellerId: so.sellerId }, 'SELLER_MESSAGE_NEW', { orderNumber: so.order.orderNumber, message: text.slice(0, 120) }, { thread: t.number }).catch(() => undefined);
    return { ...(await this.customerThread(userId, dto.sellerOrderId)), hidden };
  }

  // ------------------------------------------------------------------ seller

  async sellerList(sellerId: string, status: 'waiting' | 'all' = 'all') {
    const rows = await this.prisma.supportTicket.findMany({
      where: { sellerId, category: ORDER_MESSAGE, ...(status === 'waiting' ? { status: 'PENDING_SELLER' } : {}) },
      orderBy: { updatedAt: 'desc' }, take: 100,
      select: {
        number: true, status: true, updatedAt: true, order: { select: { orderNumber: true } }, user: { select: { fullName: true } },
        messages: { where: { isInternal: false }, orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, createdAt: true, authorId: true } }, userId: true,
      },
    });
    return rows.map(({ messages, user, userId, ...t }) => ({
      ...t, customer: firstName(user.fullName), waiting: t.status === 'PENDING_SELLER',
      last: messages[0] ? { text: messages[0].body.slice(0, 160), at: messages[0].createdAt, fromCustomer: messages[0].authorId === userId } : null,
    }));
  }

  async sellerThread(sellerId: string, number: string) {
    const t = await this.prisma.supportTicket.findFirst({
      where: { number, sellerId, category: ORDER_MESSAGE },
      select: {
        number: true, status: true, userId: true, user: { select: { fullName: true } },
        order: { select: { orderNumber: true, placedAt: true, sellerOrders: { where: { sellerId }, select: { id: true, status: true } } } },
        messages: { where: { isInternal: false }, orderBy: { createdAt: 'asc' }, select: { id: true, body: true, createdAt: true, authorId: true, author: { select: { fullName: true } } } },
      },
    });
    if (!t) throw new NotFoundException('Conversation not found');
    const team = await this.teamIds(sellerId);
    return {
      number: t.number, status: t.status, customer: firstName(t.user.fullName),
      order: t.order && { orderNumber: t.order.orderNumber, placedAt: t.order.placedAt, sellerOrderId: t.order.sellerOrders[0]?.id ?? null, status: t.order.sellerOrders[0]?.status ?? null },
      messages: t.messages.map((m) => ({
        id: m.id, body: m.body, createdAt: m.createdAt,
        from: m.authorId === t.userId ? 'customer' : team.has(m.authorId) ? 'you' : 'fastmovex',
        by: team.has(m.authorId) ? m.author.fullName : null,
      })),
    };
  }

  async sellerReply(seller: SellerContext, userId: string, number: string, message: string) {
    const t = await this.prisma.supportTicket.findFirst({ where: { number, sellerId: seller.id, category: ORDER_MESSAGE }, select: { id: true, userId: true, order: { select: { orderNumber: true } } } });
    if (!t) throw new NotFoundException('Conversation not found');
    const { text, hidden } = redact(message);
    await this.prisma.$transaction([
      this.prisma.ticketMessage.create({ data: { ticketId: t.id, authorId: userId, body: text } }),
      this.prisma.supportTicket.update({ where: { id: t.id }, data: { status: 'PENDING_CUSTOMER' } }),
    ]);
    const store = await this.prisma.store.findUnique({ where: { sellerId: seller.id }, select: { name: true } });
    await this.notifications.notify(t.userId, 'ORDER_MESSAGE', { store: store?.name ?? 'The shop', orderNumber: t.order?.orderNumber ?? '', message: text.slice(0, 120) }, { orderNumber: t.order?.orderNumber, thread: number }).catch(() => undefined);
    return { ...(await this.sellerThread(seller.id, number)), hidden };
  }
}

/** Sellers see the customer's first name only. */
const firstName = (full: string) => full.trim().split(/\s+/)[0] || 'Customer';

@ApiTags('Account / Order messages') @ApiBearerAuth()
@Controller({ path: 'me/order-messages', version: '1' })
export class CustomerOrderMessagesController {
  constructor(private readonly svc: OrderMessagesService) {}
  @Get(':sellerOrderId') thread(@CurrentUser() u: AuthUser, @Param('sellerOrderId', ParseUUIDPipe) id: string) { return this.svc.customerThread(u.id, id); }
  @Throttle({ default: { limit: 60, ttl: 3_600_000 } })
  @Post() send(@CurrentUser() u: AuthUser, @Body() d: CustomerSendDto) { return this.svc.customerSend(u.id, d); }
}

@ApiTags('Seller / Messages') @ApiBearerAuth()
@UseGuards(SellerGuard) @SellerAccess('messages')
@Controller({ path: 'seller/messages', version: '1' })
export class SellerMessagesController {
  constructor(private readonly svc: OrderMessagesService) {}
  @Get() list(@CurrentSeller() s: SellerContext, @Query() q: SellerListQuery) { return this.svc.sellerList(s.id, q.status); }
  @Get(':number') thread(@CurrentSeller() s: SellerContext, @Param('number') n: string) { return this.svc.sellerThread(s.id, n); }
  @Throttle({ default: { limit: 200, ttl: 3_600_000 } })
  @Post(':number') reply(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('number') n: string, @Body() d: ReplyDto) { return this.svc.sellerReply(s, u.id, n, d.message); }
}

@Module({ controllers: [CustomerOrderMessagesController, SellerMessagesController], providers: [OrderMessagesService] })
export class OrderMessagesModule {}
