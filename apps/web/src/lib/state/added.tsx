'use client';

import { useCallback } from 'react';
import type { Cart } from '../api/types';
import { useT } from '../i18n/client';
import { paths, pick } from '../urls';
import { useMoney, useShop } from './shop';
import { useToast } from './toast';

/**
 * "Added to cart" with the product photo and, when delivery is not free yet, how much more from that store makes it
 * free, with a small bar (Noon style). Reaching it says so. One place for the card, the product page and the options sheet.
 */
export function useAddedToast() {
  const t = useT();
  const toast = useToast();
  const money = useMoney();
  const { market } = useShop();
  return useCallback((cart: Cart | null, variantId: string, message = t('product.added')) => {
    const group = cart?.groups.find((g) => g.items.some((i) => i.variantId === variantId));
    const item = group?.items.find((i) => i.variantId === variantId);
    const flat = BigInt(market.delivery.flatFeeMinor ?? '0');
    const freeOver = market.delivery.freeOverMinor ? BigInt(market.delivery.freeOverMinor) : null;
    let detail = null;
    if (group && freeOver && flat > 0n && !group.deliveryWaived) {
      const goods = BigInt(group.subtotalMinor) - BigInt(group.discountMinor);
      const done = goods >= freeOver;
      const pct = done ? 100 : Math.max(4, Math.min(100, Number((goods * 100n) / freeOver)));
      const store = pick(t.locale, group.store.name, group.store.nameAr);
      detail = (
        <div className="mt-1" data-testid="added-free">
          <p className={`text-xs ${done ? 'font-semibold text-emerald-300' : 'text-white/75'}`}>
            {done ? t('cart.freeDone', { store }) : t('cart.freeLeftShort', { amount: money(freeOver - goods) })}
          </p>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/15"><div className={`fmx-bar h-full rounded-full ${done ? 'bg-emerald-400' : 'bg-brand-400'}`} style={{ width: `${pct}%` }} /></div>
        </div>
      );
    }
    toast({ tone: 'success', message, image: item?.imageUrl ?? null, detail, action: { label: t('product.viewCart'), href: paths.cart(t.locale) } });
  }, [t, toast, money, market]);
}
