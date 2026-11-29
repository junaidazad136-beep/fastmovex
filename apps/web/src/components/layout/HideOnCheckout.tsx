'use client';

import { usePathname } from 'next/navigation';

/** Checkout is a focused page (like big shops do): no footer links pulling the customer away from paying. */
export function HideOnCheckout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (/^\/(en|ar)\/checkout(\/|$)/.test(pathname)) return null;
  return <>{children}</>;
}

/** Seller Central has its own header and menu: the shop's header, footer and tab bar stay out of it. */
export function HideOnSeller({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (/^\/(en|ar)\/seller(\/|$)/.test(pathname)) return null;
  return <>{children}</>;
}
