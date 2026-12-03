import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, SellerContext } from '../auth-user';
import { ALLOW_PENDING_SELLER_KEY, SELLER_AREA_KEY, SELLER_AREAS } from '../decorators/auth.decorators';

/**
 * Put on every seller controller: @UseGuards(SellerGuard)
 * Loads the seller that belongs to the logged-in user and attaches it as req.seller.
 * Seller id is NEVER taken from the URL or body, so seller A can never act as seller B.
 */
@Injectable()
export class SellerGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{ user?: AuthUser; seller?: SellerContext }>();
    const user = req.user;
    if (!user) throw new UnauthorizedException('Authentication required');
    const owned = await this.prisma.seller.findUnique({
      where: { ownerUserId: user.id },
      select: { id: true, status: true, countryCode: true },
    });
    const area = this.reflector.getAllAndOverride<string | undefined>(SELLER_AREA_KEY, [ctx.getHandler(), ctx.getClass()]);
    let seller: SellerContext;
    if (owned) {
      if (!user.roles.includes('SELLER')) throw new ForbiddenException('Seller account required');
      seller = { ...owned, role: 'owner', areas: [...SELLER_AREAS] };
    } else {
      // someone working in a shop with their own login (Seller Central → Team)
      const m = await this.prisma.sellerMember.findFirst({
        where: { userId: user.id, status: 'ACTIVE', seller: { status: { not: 'SUSPENDED' } } },
        orderBy: { acceptedAt: 'desc' },
        select: { id: true, areas: true, lastSeenAt: true, seller: { select: { id: true, status: true, countryCode: true } } },
      });
      if (!m) throw new ForbiddenException(user.roles.includes('SELLER') ? 'Seller profile not found' : 'Seller account required');
      if (!area || area === 'owner') throw new ForbiddenException({ message: 'Only the shop owner can do this', reason: 'SELLER_OWNER_ONLY' });
      if (area !== 'any' && !m.areas.includes(area)) throw new ForbiddenException({ message: 'Your shop owner has not given you access to this part of Seller Central', reason: 'SELLER_AREA' });
      seller = { ...m.seller, role: 'member', memberId: m.id, areas: m.areas };
      if (!m.lastSeenAt || Date.now() - m.lastSeenAt.getTime() > 10 * 60_000) {
        void this.prisma.sellerMember.update({ where: { id: m.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
      }
    }
    if (seller.status === 'SUSPENDED') throw new ForbiddenException('Seller account is suspended');

    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_SELLER_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    // PENDING / UNDER_REVIEW / REJECTED sellers can only reach onboarding routes (to fix and resubmit)
    if (seller.status !== 'APPROVED' && !allowPending) {
      throw new ForbiddenException(
        seller.status === 'REJECTED' ? 'Seller application was rejected. Update it and resubmit.' : 'Seller account is awaiting approval',
      );
    }

    req.seller = seller;
    return true;
  }
}
