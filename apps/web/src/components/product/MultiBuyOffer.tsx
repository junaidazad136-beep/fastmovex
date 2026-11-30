'use client';

import { BadgePercent, Check } from 'lucide-react';
import { useT } from '@/lib/i18n/client';
import { useMoney } from '@/lib/state/shop';

/**
 * "Buy 2, save 10%" on the product page: the offer, what each unit costs with it, and one tap to pick that quantity.
 * Once the quantity reaches it, the box says it is applied (the cart charges the same).
 */
export function MultiBuyOffer({ offer, qty, maxQty, unit, applied, onPick }: {
  offer: { minQty: number; percent: number }; qty: number; maxQty: number; unit: bigint; applied: boolean; onPick: () => void;
}) {
  const t = useT();
  const money = useMoney();
  const canPick = maxQty >= offer.minQty;
  return (
    <div className={`mt-3 flex items-center gap-3 rounded-xl border p-3 text-sm ${applied ? 'border-success-600/25 bg-success-50' : 'border-dashed border-success-600/40 bg-white dark:bg-transparent'}`} data-testid="multibuy-offer">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-600 text-white">
        {applied ? <Check className="pop size-4" aria-hidden /> : <BadgePercent className="size-4" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 leading-5">
        <p className="font-bold text-success-700">{t('card.multiBuy', { n: offer.minQty, p: offer.percent })}</p>
        <p className="text-[13px] text-ink-600">
          {applied ? t('product.multiBuyApplied', { each: money(unit.toString()) }) : t('product.multiBuyHow', { n: offer.minQty })}
        </p>
      </div>
      {!applied && canPick && qty < offer.minQty && (
        <button type="button" onClick={onPick} className="btn-secondary h-9 shrink-0 rounded-full px-3.5 text-[13px]" data-testid="multibuy-pick">
          {t('product.multiBuyPick', { n: offer.minQty })}
        </button>
      )}
    </div>
  );
}
