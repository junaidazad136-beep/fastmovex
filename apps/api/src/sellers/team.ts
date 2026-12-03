import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsString, Length } from 'class-validator';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser, SellerContext } from '../common/auth-user';
import { CurrentSeller, CurrentUser, SELLER_AREAS, SellerAccess } from '../common/decorators/auth.decorators';
import { SellerGuard } from '../common/guards/seller.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_MEMBERS = 15;
const INVITE_DAYS = 7;

class InviteDto {
  @ApiProperty({ example: 'Ahmed (packing)' }) @Transform(trim) @IsString() @Length(2, 80) name: string;
  @ApiProperty({ enum: SELLER_AREAS, isArray: true }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(SELLER_AREAS.length) @IsIn(SELLER_AREAS, { each: true }) areas: string[];
}
class AreasDto {
  @ApiProperty({ enum: SELLER_AREAS, isArray: true }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(SELLER_AREAS.length) @IsIn(SELLER_AREAS, { each: true }) areas: string[];
}

/** Only the hash of an invitation code is stored: the link itself is shown once, to the owner. Exported for tests. */
export const hashInvite = (code: string) => createHash('sha256').update(code).digest('hex');

/**
 * Seller Central → Team (Amazon's "User permissions"). The owner invites a person by a one-time link (sent on WhatsApp,
 * no email needed); the person signs in or creates an account and accepts. Each member gets only the areas the owner
 * ticks: orders, products, messages, marketing, finance. Team management, bank and store settings stay with the owner.
 */
@Injectable()
export class SellerTeamService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notifications: NotificationsService) {}

  async list(sellerId: string) {
    const rows = await this.prisma.sellerMember.findMany({
      where: { sellerId, status: { not: 'REMOVED' } }, orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, areas: true, status: true, inviteExpiresAt: true, acceptedAt: true, lastSeenAt: true, createdAt: true, user: { select: { fullName: true, email: true, phone: true } } },
    });
    return rows.map(({ user, ...m }) => ({
      ...m, expired: m.status === 'INVITED' && !!m.inviteExpiresAt && m.inviteExpiresAt < new Date(),
      account: user ? { name: user.fullName, contact: maskContact(user.email ?? user.phone ?? '') } : null,
    }));
  }

  async invite(seller: SellerContext, ownerId: string, dto: InviteDto) {
    const n = await this.prisma.sellerMember.count({ where: { sellerId: seller.id, status: { not: 'REMOVED' } } });
    if (n >= MAX_MEMBERS) throw new BadRequestException(`A shop can have up to ${MAX_MEMBERS} team members. Remove someone first.`);
    const code = randomBytes(18).toString('base64url');
    const m = await this.prisma.sellerMember.create({
      data: { sellerId: seller.id, name: dto.name, areas: [...new Set(dto.areas)], inviteHash: hashInvite(code), inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000), invitedById: ownerId },
      select: { id: true },
    });
    await this.audit.log({ actorId: ownerId, action: 'seller.team_invite', entityType: 'SellerMember', entityId: m.id, after: { name: dto.name, areas: dto.areas } });
    return { id: m.id, code, expiresInDays: INVITE_DAYS };
  }

  /** A new link for an invitation that expired or was lost (the old link stops working). */
  async reinvite(sellerId: string, ownerId: string, id: string) {
    const m = await this.prisma.sellerMember.findFirst({ where: { id, sellerId, status: 'INVITED' }, select: { id: true } });
    if (!m) throw new NotFoundException('Invitation not found (already accepted or removed)');
    const code = randomBytes(18).toString('base64url');
    await this.prisma.sellerMember.update({ where: { id }, data: { inviteHash: hashInvite(code), inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) } });
    await this.audit.log({ actorId: ownerId, action: 'seller.team_reinvite', entityType: 'SellerMember', entityId: id });
    return { id, code, expiresInDays: INVITE_DAYS };
  }

  async setAreas(sellerId: string, ownerId: string, id: string, areas: string[]) {
    const m = await this.prisma.sellerMember.findFirst({ where: { id, sellerId, status: { not: 'REMOVED' } }, select: { areas: true } });
    if (!m) throw new NotFoundException('Team member not found');
    await this.prisma.sellerMember.update({ where: { id }, data: { areas: [...new Set(areas)] } });
    await this.audit.log({ actorId: ownerId, action: 'seller.team_access', entityType: 'SellerMember', entityId: id, before: { areas: m.areas }, after: { areas } });
    return this.list(sellerId);
  }

  /** Access ends at once: the guard checks the member on every request. */
  async remove(sellerId: string, ownerId: string, id: string) {
    const r = await this.prisma.sellerMember.updateMany({ where: { id, sellerId, status: { not: 'REMOVED' } }, data: { status: 'REMOVED', inviteHash: null } });
    if (!r.count) throw new NotFoundException('Team member not found');
    await this.audit.log({ actorId: ownerId, action: 'seller.team_remove', entityType: 'SellerMember', entityId: id });
  }

  private async pending(code: string) {
    const m = await this.prisma.sellerMember.findUnique({
      where: { inviteHash: hashInvite(code) },
      select: { id: true, name: true, areas: true, status: true, inviteExpiresAt: true, sellerId: true, seller: { select: { ownerUserId: true, status: true, store: { select: { name: true, nameAr: true } }, businessName: true } } },
    });
    if (!m || m.status !== 'INVITED') throw new NotFoundException({ message: 'This invitation link is not valid any more. Ask the shop owner for a new one.', reason: 'INVITE_INVALID' });
    if (m.inviteExpiresAt && m.inviteExpiresAt < new Date()) throw new NotFoundException({ message: 'This invitation has expired. Ask the shop owner for a new link.', reason: 'INVITE_EXPIRED' });
    return m;
  }

  async preview(code: string) {
    const m = await this.pending(code);
    return { shop: m.seller.store?.name ?? m.seller.businessName, shopAr: m.seller.store?.nameAr ?? null, name: m.name, areas: m.areas };
  }

  async accept(code: string, user: AuthUser) {
    const m = await this.pending(code);
    if (m.seller.ownerUserId === user.id) throw new BadRequestException('You own this shop already.');
    if (await this.prisma.seller.findUnique({ where: { ownerUserId: user.id }, select: { id: true } })) {
      throw new ConflictException({ message: 'This account has its own seller shop. Sign in with another account to join a team.', reason: 'HAS_OWN_SHOP' });
    }
    const other = await this.prisma.sellerMember.findFirst({ where: { userId: user.id, status: 'ACTIVE', sellerId: { not: m.sellerId } }, select: { id: true } });
    if (other) throw new ConflictException({ message: 'This account already works in another shop. Leave that team first.', reason: 'IN_OTHER_TEAM' });
    const again = await this.prisma.sellerMember.findFirst({ where: { userId: user.id, sellerId: m.sellerId, status: { not: 'REMOVED' } }, select: { id: true } });
    if (again) throw new ConflictException({ message: 'You are already in this team.', reason: 'ALREADY_MEMBER' });
    if (user.permissions.length) throw new ForbiddenException('FastMoveX staff accounts cannot join a seller team.');
    // a removed member who is invited again gets a fresh row: the old one keeps its history
    await this.prisma.sellerMember.deleteMany({ where: { userId: user.id, sellerId: m.sellerId, status: 'REMOVED' } });
    await this.prisma.sellerMember.update({ where: { id: m.id }, data: { userId: user.id, status: 'ACTIVE', inviteHash: null, inviteExpiresAt: null, acceptedAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: 'seller.team_join', entityType: 'SellerMember', entityId: m.id });
    const who = await this.prisma.user.findUnique({ where: { id: user.id }, select: { fullName: true } });
    await this.notifications.notifySeller({ sellerId: m.sellerId }, 'SELLER_TEAM_JOINED', { member: `${m.name} (${who?.fullName ?? ''})` }, {}).catch(() => undefined);
    return { joined: true, shop: m.seller.store?.name ?? m.seller.businessName };
  }

  /** A member leaves a team themselves. */
  async leave(userId: string) {
    const r = await this.prisma.sellerMember.updateMany({ where: { userId, status: 'ACTIVE' }, data: { status: 'REMOVED' } });
    if (!r.count) throw new NotFoundException('You are not in a seller team');
  }
}

/** "name@example.com" → "na…@example.com", "+97455551234" → "+974 ••••1234": enough to recognise, not to copy. */
export function maskContact(v: string) {
  if (v.includes('@')) { const [u, d] = v.split('@'); return `${u.slice(0, 2)}…@${d}`; }
  return v.length > 4 ? `${v.slice(0, 4)} ••••${v.slice(-4)}` : v;
}

@ApiTags('Seller / Team') @ApiBearerAuth()
@UseGuards(SellerGuard) @SellerAccess('owner')
@Controller({ path: 'seller/team', version: '1' })
export class SellerTeamController {
  constructor(private readonly svc: SellerTeamService) {}
  @Get() list(@CurrentSeller() s: SellerContext) { return this.svc.list(s.id); }
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @Post() invite(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Body() d: InviteDto) { return this.svc.invite(s, u.id, d); }
  @Post(':id/link') relink(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.svc.reinvite(s.id, u.id, id); }
  @Patch(':id') areas(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: AreasDto) { return this.svc.setAreas(s.id, u.id, id, d.areas); }
  @HttpCode(204) @Delete(':id') remove(@CurrentSeller() s: SellerContext, @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.svc.remove(s.id, u.id, id); }
}

/** The invited person: no seller guard (they are not in the team yet). */
@ApiTags('Seller / Team') @ApiBearerAuth()
@Controller({ path: 'seller-invites', version: '1' })
export class SellerInviteController {
  constructor(private readonly svc: SellerTeamService) {}
  @Throttle({ default: { limit: 30, ttl: 3_600_000 } })
  @Get(':code') preview(@Param('code') code: string) { return this.svc.preview(code); }
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @HttpCode(200) @Post(':code/accept') accept(@Param('code') code: string, @CurrentUser() u: AuthUser) { return this.svc.accept(code, u); }
  @HttpCode(204) @Post('leave') leave(@CurrentUser() u: AuthUser) { return this.svc.leave(u.id); }
}

@Module({ controllers: [SellerTeamController, SellerInviteController], providers: [SellerTeamService] })
export class SellerTeamModule {}
