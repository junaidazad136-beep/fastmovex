'use client';

import { ArrowLeft, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useT } from '@/lib/i18n/client';
import { paths } from '@/lib/urls';

/** Product pages on phones: the header row trades the logo for a back arrow and a search button, so the photo gets the room. */
export const PRODUCT_ROUTE = /^\/(en|ar)\/p\//;

export function useProductRoute() {
  return PRODUCT_ROUTE.test(usePathname());
}

/** The logo: hidden on phones while a product is open (the back arrow takes its place). */
export function LogoSlot({ children }: { children: React.ReactNode }) {
  return <div className={`shrink-0 ${useProductRoute() ? 'max-md:hidden' : ''}`}>{children}</div>;
}

export function PhoneProductNav() {
  const t = useT();
  const router = useRouter();
  if (!useProductRoute()) return null;
  const back = () => {
    // came from inside the shop: go back; opened from a link elsewhere: go to the home page
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) router.back();
    else router.push(paths.home(t.locale));
  };
  return (
    <div className="flex items-center gap-1 md:hidden" data-testid="phone-product-nav">
      <button type="button" onClick={back} aria-label={t('product.back')} className="flex size-11 items-center justify-center rounded-full text-ink-900 active:bg-ink-100">
        <ArrowLeft className="size-6 rtl:rotate-180" aria-hidden />
      </button>
      <Link href={paths.search(t.locale)} aria-label={t('search.placeholder')} className="flex size-11 items-center justify-center rounded-full text-ink-900 active:bg-ink-100" data-testid="phone-product-search">
        <Search className="size-[22px]" aria-hidden />
      </Link>
    </div>
  );
}
