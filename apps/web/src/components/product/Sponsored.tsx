'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import type { ProductCard as Card } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { useShop } from '@/lib/state/shop';
import { paths } from '@/lib/urls';
import { ProductCard } from './ProductCard';

type Ad = Card & { adToken: string };

/** A random id this browser keeps, so one shopper is charged as one click per product and day. */
function visitorId() {
  try {
    let v = localStorage.getItem('fmx_vid');
    if (!v) { v = crypto.randomUUID(); localStorage.setItem('fmx_vid', v); }
    return v;
  } catch { return undefined; }
}

function useAds(path: string | null) {
  const [items, setItems] = useState<Ad[]>([]);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<{ items: Ad[] }>(path, { auth: 'optional' }).then((r) => { if (live) setItems(r.items); }).catch(() => {});
    return () => { live = false; };
  }, [path]);
  return items;
}

/** Up to two sponsored products above the search results, clearly labelled. */
export function SponsoredSearch({ q }: { q?: string | null }) {
  const t = useT();
  const { market } = useShop();
  const items = useAds(q && q.trim().length >= 2 ? `/ads/search?q=${encodeURIComponent(q.trim())}` : null);
  if (!items.length) return null;
  return (
    <section className="mt-3" aria-label={t('product.sponsored')} data-testid="sponsored-search">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
        {items.map((p) => (
          <li key={p.id} className="min-w-0">
            <ProductCard p={p} t={t} minorUnits={market.currency.minorUnits} compact href={`${paths.product(t.locale, p.slug)}?sp=${encodeURIComponent(p.adToken)}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Sponsored products related to this item" under a product page. */
export function SponsoredRail({ slug }: { slug: string }) {
  const t = useT();
  const { market } = useShop();
  const items = useAds(`/ads/product/${encodeURIComponent(slug)}`);
  if (!items.length) return null;
  return (
    <section className="container-page mt-8" aria-labelledby="sp-rail" data-testid="sponsored-rail">
      <h2 id="sp-rail" className="section-title">{t('product.sponsoredRelated')}</h2>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {items.map((p) => (
          <li key={p.id} className="min-w-0"><ProductCard p={p} t={t} minorUnits={market.currency.minorUnits} compact href={`${paths.product(t.locale, p.slug)}?sp=${encodeURIComponent(p.adToken)}`} /></li>
        ))}
      </ul>
    </section>
  );
}

/** On a product page opened from an ad: records the click once, then drops "?sp=" from the address. */
export function AdClick() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const token = sp.get('sp');
  useEffect(() => {
    if (!token) return;
    void api('/ads/click', { method: 'POST', auth: 'optional', body: { token, visitor: visitorId() } }).catch(() => {});
    const next = new URLSearchParams(sp.toString());
    next.delete('sp');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  }, [token, sp, router, pathname]);
  return null;
}
