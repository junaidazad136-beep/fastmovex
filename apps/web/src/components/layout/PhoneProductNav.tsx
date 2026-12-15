'use client';

import { ArrowLeft } from 'lucide-react';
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
  return <div className="shrink-0">{children}</div>;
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
    <div className="-ms-2 flex items-center md:hidden" data-testid="phone-product-nav">
      <button type="button" onClick={back} aria-label={t('product.back')} className="flex size-11 items-center justify-center rounded-full text-ink-900 active:bg-ink-100">
        <ArrowLeft className="size-6 rtl:rotate-180" aria-hidden />
      </button>
    </div>
  );
}
