'use client';

import { Check, Copy, Truck } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api/client';
import { formatDate } from '@/lib/format';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { useMoney } from '@/lib/state/shop';
import { pick } from '@/lib/urls';

export interface AvailableCoupon {
  code: string; type: 'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY'; valueBps: number | null; valueMinor: string | null;
  maxDiscountMinor: string | null; minOrderMinor: string; endsAt: string; firstOrderOnly: boolean; newCustomersOnly: boolean;
  store: { slug: string; name: string; nameAr: string | null } | null;
  category: { slug: string; name: string; nameAr: string | null } | null;
}

/** Public coupons this shopper can use now (everyone's, for guests). `null` while loading. */
export function useAvailableCoupons(): AvailableCoupon[] | null {
  const { status } = useSession();
  const [items, setItems] = useState<AvailableCoupon[] | null>(null);
  useEffect(() => {
    if (status === 'loading') return;
    let alive = true;
    api<{ items: AvailableCoupon[] }>('/coupons/available', { auth: 'optional' })
      .then((r) => { if (alive) setItems(r.items); })
      .catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [status]);
  return items;
}

/**
 * A coupon as a ticket (Noon style): the value big on a coloured stub, the conditions on the right, and one action.
 * `shortBy` (minor units): how much more the cart needs before this coupon works.
 */
export function CouponTicket({ c, action, shortBy, compact = false }: { c: AvailableCoupon; action?: ReactNode; shortBy?: bigint; compact?: boolean }) {
  const t = useT();
  const money = useMoney();
  const value = c.type === 'PERCENTAGE' ? t('coupons.percentOff', { p: (c.valueBps ?? 0) / 100 })
    : c.type === 'FIXED' ? t('coupons.amountOff', { amount: money(c.valueMinor ?? '0') })
    : t('coupons.freeDelivery');
  const ends = new Date(c.endsAt);
  const today = ends.toDateString() === new Date().toDateString();
  const lines = [
    c.minOrderMinor !== '0' ? t('coupons.minOrder', { amount: money(c.minOrderMinor) }) : t('coupons.anyOrder'),
    c.maxDiscountMinor ? t('coupons.upTo', { amount: money(c.maxDiscountMinor) }) : null,
  ].filter(Boolean).join(' · ');
  const scope = c.store ? t('coupons.onlyStore', { store: pick(t.locale, c.store.name, c.store.nameAr) })
    : c.category ? t('coupons.onlyCategory', { category: pick(t.locale, c.category.name, c.category.nameAr) }) : null;
  const tags = [scope, c.firstOrderOnly ? t('coupons.firstOrder') : c.newCustomersOnly ? t('coupons.newCustomers') : null].filter(Boolean);
  return (
    <div className={`relative flex overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-ink-50 ${compact ? 'w-[268px] shrink-0' : ''}`} data-testid="coupon-ticket">
      {/* the stub with the value */}
      <div className="relative flex w-[92px] shrink-0 flex-col items-center justify-center bg-gradient-to-b from-brand-600 to-brand-700 px-2 py-3 text-center text-white">
        {c.type === 'FREE_DELIVERY' && <Truck className="mb-1 size-5" aria-hidden />}
        <p className="text-[15px] font-extrabold leading-tight">{value}</p>
      </div>
      <div className="min-w-0 flex-1 border-s border-dashed border-brand-200 p-3">
        <p className="flex items-center gap-2">
          <span className="rounded-md bg-brand-50 px-1.5 py-0.5 font-mono text-[12px] font-bold tracking-wide text-brand-700" dir="ltr">{c.code}</span>
          <span className={`text-[11px] font-semibold ${today ? 'text-danger-600' : 'text-ink-500'}`}>{today ? t('coupons.endsToday') : t('coupons.endsOn', { date: formatDate(ends, t.locale, { day: 'numeric', month: 'short' }) })}</span>
        </p>
        <p className="mt-1 text-[13px] leading-5 text-ink-700">{lines}</p>
        {tags.length > 0 && <p className="text-[12px] leading-5 text-ink-500">{tags.join(' · ')}</p>}
        {shortBy && shortBy > 0n ? <p className="mt-0.5 text-[12px] font-semibold text-warning-600">{t('coupons.moreFor', { amount: money(shortBy.toString()) })}</p> : null}
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  );
}

/** "Copy code" with a tick for a moment. */
export function CopyCode({ code }: { code: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => { void navigator.clipboard?.writeText(code).catch(() => {}); setDone(true); window.setTimeout(() => setDone(false), 1500); }}
      className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline"
    >
      {done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}{done ? t('coupons.copied') : t('coupons.copy')}
    </button>
  );
}
