'use client';

import { Compass, Heart, Home, ShoppingCart, User } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { POLICY_ROUTE } from './HideOnPolicy';
import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { useCart } from '@/lib/state/cart';
import { useSession } from '@/lib/state/session';
import { paths } from '@/lib/urls';

/** App-style bottom navigation on phones: Home, Explore (categories), Cart, Wishlist, Account. */
export function MobileTabBar() {
  const t = useT();
  const l = t.locale;
  const pathname = usePathname();
  const { count } = useCart();
  const { status } = useSession();
  // the tapped tab lights up at once, before its page has arrived
  const [tapped, setTapped] = useState<string | null>(null);
  useEffect(() => { setTapped(null); }, [pathname]);
  const tabs = [
    { href: paths.home(l), label: t('common.home'), Icon: Home, active: pathname === `/${l}` },
    { href: `/${l}/categories`, label: t('nav.explore'), Icon: Compass, active: pathname.startsWith(`/${l}/categories`) || pathname.startsWith(`/${l}/c/`) },
    { href: paths.cart(l), label: t('nav.cart'), Icon: ShoppingCart, active: pathname.startsWith(`/${l}/cart`), badge: count },
    { href: paths.wishlist(l), label: t('nav.wishlist'), Icon: Heart, active: pathname.startsWith(paths.wishlist(l)) },
    { href: paths.account(l), label: t('nav.account'), Icon: User, active: (pathname.startsWith(`/${l}/account`) && !pathname.startsWith(paths.wishlist(l))) || pathname.startsWith(`/${l}/login`) },
  ];
  // Checkout has its own pay button; Seller Center has its own menu. Product pages keep it (their buy bar sits just above).
  if (POLICY_ROUTE.test(pathname) || pathname.startsWith(`/${l}/checkout`) || pathname.startsWith(`/${l}/seller`)) return null;
  return (
    <nav aria-label={t('nav.menu')} className="fixed inset-x-0 bottom-0 z-40 h-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))] border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="grid grid-cols-5">
        {tabs.map(({ href, label, Icon, active: here, badge }) => {
          const active = tapped ? tapped === href : here;
          return (
          <li key={label}>
            <Link href={href} onClick={() => { if (!here) setTapped(href); }} aria-current={active ? 'page' : undefined} className={`flex flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] font-medium ${active ? 'text-brand-600' : 'text-ink-600'}`}>
              <span className="relative" data-cart-icon={href === paths.cart(l) ? '' : undefined}>
                <Icon className={`size-[23px] ${active ? (href.endsWith('/categories') ? 'text-brand-600' : 'fill-brand-600 text-brand-600') : ''}`} strokeWidth={active ? 2 : 1.8} aria-hidden />
                {!!badge && badge > 0 && (
                  <span className="tabular absolute -end-2.5 -top-1.5 min-w-[18px] rounded-full bg-brand-600 px-1 text-center text-[11px] font-bold leading-[18px] text-white ring-2 ring-white">{badge > 99 ? '99+' : badge}</span>
                )}
              </span>
              {label}
            </Link>
          </li>
          );
        })}
      </ul>
    </nav>
  );
}
