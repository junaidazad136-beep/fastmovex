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

/** Things the product page's phone header has no room for (the country button): hidden there, shown everywhere else. */
export function NotOnPhoneProduct({ children }: { children: React.ReactNode }) {
  return <div className={useProductRoute() ? 'max-md:hidden' : 'contents'}>{children}</div>;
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
    // a back button and a search box filling the row, both filled (no outline) with the app's soft corners
    <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden" data-testid="phone-product-nav">
      <button type="button" onClick={back} aria-label={t('product.back')} className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink-100 text-ink-900 active:bg-ink-200">
        <ArrowLeft className="size-[22px] rtl:rotate-180" aria-hidden />
      </button>
      <Link href={paths.search(t.locale)} className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-ink-100 px-3.5 text-[15px] text-ink-500 active:bg-ink-200" data-testid="phone-product-search">
        <Search className="size-5 shrink-0 text-ink-700" aria-hidden />
        <span className="truncate">{t('search.placeholder')}</span>
      </Link>
    </div>
  );
}
