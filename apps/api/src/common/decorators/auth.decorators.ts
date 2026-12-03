import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { AuthUser, SellerContext } from '../auth-user';

export const IS_PUBLIC_KEY = 'fmx:isPublic';
export const PERMISSIONS_KEY = 'fmx:permissions';
export const ROLES_KEY = 'fmx:roles';
export const ALLOW_PENDING_SELLER_KEY = 'fmx:allowPendingSeller';
export const ALLOW_WITHOUT_2FA_KEY = 'fmx:allowWithout2fa';
export const SELLER_AREA_KEY = 'fmx:sellerArea';

/** Parts of Seller Central a team member can be given. The owner always has all of them. */
export const SELLER_AREAS = ['orders', 'products', 'messages', 'marketing', 'finance'] as const;
export type SellerArea = (typeof SELLER_AREAS)[number];

/** Route needs no login. If a valid token is sent anyway, req.user is still filled (for personalization). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** User must have ALL listed permissions, e.g. @RequirePermissions('payouts.approve') */
export const RequirePermissions = (...perms: string[]) => SetMetadata(PERMISSIONS_KEY, perms);

/** User must have AT LEAST ONE listed role, e.g. @Roles('SELLER') */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

/** Reachable by staff who still have to set up two-step sign-in (setting it up, signing out, who am I). */
export const AllowWithoutTwoFactor = () => SetMetadata(ALLOW_WITHOUT_2FA_KEY, true);

/**
 * Which team members may use a seller route: an area ('orders', 'products', …), 'any' (every member: the shell, the
 * bell, help) or 'owner'. A seller route WITHOUT this is owner-only, so a new route is never opened to staff by accident.
 */
export const SellerAccess = (area: SellerArea | 'any' | 'owner') => SetMetadata(SELLER_AREA_KEY, area);

/** Lets a PENDING / UNDER_REVIEW seller reach onboarding routes (upload docs, edit profile). */
export const AllowPendingSeller = () => SetMetadata(ALLOW_PENDING_SELLER_KEY, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined => {
  return ctx.switchToHttp().getRequest().user;
});

/** Filled by SellerGuard. ALWAYS scope seller queries with this id, never with an id from the URL/body. */
export const CurrentSeller = createParamDecorator((_: unknown, ctx: ExecutionContext): SellerContext => {
  return ctx.switchToHttp().getRequest().seller;
});
