'use client';

import { RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import type { ProductCard as Card } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { useShop } from '@/lib/state/shop';
import { paths } from '@/lib/urls';
import { ProductCard } from '../product/ProductCard';
import { Rail } from '../ui/Rail';

/**
 * "Buy it again" (Amazon): what this shopper ordered before, last bought first, only what is in stock today, with the
 * same one-tap "Add to cart". Signed-in shoppers with orders only; everyone else sees nothing.
 */
export function BuyItAgain({ className = 'container-page mt-10' }: { className?: string }) {
  const t = useT();
  const { status } = useSession();
  const { market } = useShop();
  const [items, setItems] = useState<Card[]>([]);
  useEffect(() => {
    if (status !== 'user') { setItems([]); return; }
    api<{ items: Card[] }>('/orders/bought').then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [status]);
  if (!items.length) return null;
  const title = t('home.buyAgain');
  return (
    <section className={className} aria-label={title} data-testid="buy-it-again">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="section-title flex items-center gap-2"><RotateCcw className="size-5 text-brand-600" strokeWidth={2.2} aria-hidden />{title}</h2>
        <Link href={paths.orders(t.locale)} className="text-sm font-semibold text-brand-700 hover:underline">{t('home.yourOrders')}</Link>
      </div>
      <Rail label={title} prevLabel={t('common.previous')} nextLabel={t('common.next')}>
        {items.map((p) => (
          <li key={p.id} className="rail-item">
            <ProductCard p={p} t={t} minorUnits={market.currency.minorUnits} compact sizes="(min-width: 1280px) 200px, (min-width: 768px) 22vw, 32vw" />
          </li>
        ))}
      </Rail>
    </section>
  );
}
