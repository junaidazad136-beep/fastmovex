'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import type { ProductCard as Card, SearchResult } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { useShop } from '@/lib/state/shop';
import { ProductCard } from '../product/ProductCard';
import { Rail } from '../ui/Rail';

/** "You may also like": popular products that are not in the cart yet (under the cart, and in an empty cart). */
export function CartSuggestions({ exclude = [] }: { exclude?: string[] }) {
  const t = useT();
  const { market } = useShop();
  const [items, setItems] = useState<Card[] | null>(null);
  useEffect(() => {
    let live = true;
    api<SearchResult>('/search?sort=popular&inStock=true&limit=16', { auth: 'none' })
      .then((r) => { if (live) setItems(r.items); })
      .catch(() => { if (live) setItems([]); });
    return () => { live = false; };
  }, []);
  const skip = new Set(exclude);
  const list = (items ?? []).filter((p) => !skip.has(p.slug)).slice(0, 12);
  if (!list.length) return null;
  return (
    <section className="mt-8" aria-labelledby="cart-suggest" data-testid="cart-suggestions">
      <h2 id="cart-suggest" className="mb-3 text-lg font-bold tracking-tight text-ink-900">{t('cart.suggest')}</h2>
      <Rail label={t('cart.suggest')} prevLabel={t('common.previous')} nextLabel={t('common.next')}>
        {list.map((p) => (
          <li key={p.id} className="rail-item max-sm:!w-[40%] max-sm:!min-w-[136px]">
            <ProductCard p={p} t={t} minorUnits={market.currency.minorUnits} compact sizes="(min-width: 640px) 200px, 40vw" />
          </li>
        ))}
      </Rail>
    </section>
  );
}
