'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LocaleSwitch } from '@/components/layout/LocaleSwitch';
import { Logo } from '@/components/ui/Logo';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { paths } from '@/lib/urls';
import { SellerBell } from './Bell';

/** Seller Central's own header (never the shop's): logo with "SELLER CENTRAL", and sign in / register or the account. */
export function SellerTopBar({ storeName }: { storeName?: string | null }) {
  const t = useT();
  const l = t.locale;
  const { status, user, logout } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const landing = status === 'guest' && pathname === paths.seller(l);
  const signOut = async () => { await logout(); router.replace(paths.seller(l)); };
  return (
    <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85" data-testid="seller-topbar">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Link href={paths.seller(l)} className="flex shrink-0 items-center gap-2.5" aria-label={t('sellerSite.brand')}>
          <Logo label={t('meta.siteName')} className="!w-[104px] sm:!w-[116px]" />
          <span className="rounded-md bg-ink-900 px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-white sm:text-[11px]" data-testid="seller-pill">{t('sellerSite.pill')}</span>
        </Link>
        {landing && (
          <nav aria-label={t('sellerSite.brand')} className="ms-6 hidden items-center gap-6 text-sm font-semibold text-ink-700 lg:flex">
            <a href="#how" className="hover:text-brand-700">{t('sellerSite.navHow')}</a>
            <a href="#fees" className="hover:text-brand-700">{t('sellerSite.navFees')}</a>
            <a href="#need" className="hover:text-brand-700">{t('sellerSite.navNeed')}</a>
            <a href="#rules" className="hover:text-brand-700">{t('sellerSite.navRules')}</a>
            <a href="#faq" className="hover:text-brand-700">{t('sellerSite.navHelp')}</a>
          </nav>
        )}
        <div className="ms-auto flex items-center gap-2">
          <LocaleSwitch className="max-sm:hidden" />
          {status === 'guest' && (
            <>
              <Link href={paths.sellerLogin(l)} className="btn-secondary px-3 py-2 text-sm" data-testid="seller-signin">{t('auth.signIn')}</Link>
              <Link href={paths.sellerRegister(l)} className="btn-primary px-3 py-2 text-sm max-sm:hidden" data-testid="seller-register">{t('sellerSite.register')}</Link>
            </>
          )}
          {status === 'user' && user && (
            <>
              {storeName && <span className="hidden max-w-48 truncate text-sm font-medium text-ink-700 md:block">{storeName}</span>}
              <SellerBell />
              <span className="flex size-9 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white" aria-hidden>{user.fullName.trim().charAt(0).toUpperCase()}</span>
              <button type="button" onClick={() => void signOut()} className="flex size-9 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100" aria-label={t('nav.signOut')} title={t('nav.signOut')} data-testid="seller-signout">
                <LogOut className="size-5 rtl:rotate-180" aria-hidden />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

/** On Seller Central's address, pages outside /seller (password reset, terms, privacy) get the seller header too. */
export function SellerSiteBar() {
  const pathname = usePathname();
  if (/^\/(en|ar)\/seller(\/|$)/.test(pathname)) return null; // Seller Central draws its own
  return <SellerTopBar />;
}
