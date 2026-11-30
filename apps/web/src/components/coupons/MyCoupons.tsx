'use client';

import { TicketPercent } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { errorMessage } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n/client';
import { useCart } from '@/lib/state/cart';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { CopyCode, CouponTicket, useAvailableCoupons } from './CouponTicket';

/** Account → My coupons: every public coupon this shopper can use, with "Use in cart" (applies it) and "Copy code". */
export function MyCoupons() {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const { applyCoupon } = useCart();
  const items = useAvailableCoupons();
  const [busy, setBusy] = useState<string | null>(null);

  async function use(code: string) {
    setBusy(code);
    try {
      await applyCoupon(code);
      haptic('success');
      toast({ tone: 'success', message: t('coupons.appliedToast', { code }) });
      router.push(paths.cart(t.locale));
    } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); } finally { setBusy(null); }
  }

  return (
    <section aria-labelledby="coupons-title" data-testid="my-coupons">
      <h1 id="coupons-title" className="text-2xl font-bold text-ink-900">{t('coupons.title')}</h1>
      <p className="mt-1 text-sm text-ink-500">{t('coupons.lead')}</p>
      {items === null ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-28 rounded-2xl" />)}</div>
      ) : items.length === 0 ? (
        <div className="card mt-5 flex flex-col items-center p-8 text-center" data-testid="coupons-empty">
          <span className="flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-600"><TicketPercent className="size-7" aria-hidden /></span>
          <p className="mt-3 font-bold text-ink-900">{t('coupons.none')}</p>
          <p className="mt-1 text-sm text-ink-500">{t('coupons.noneHint')}</p>
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 md:grid-cols-2">
          {items.map((c) => (
            <li key={c.code}>
              <CouponTicket
                c={c}
                action={(
                  <div className="flex items-center gap-4">
                    <button type="button" disabled={busy !== null} onClick={() => void use(c.code)} className="btn-primary h-8 rounded-full px-3.5 text-[13px]" data-testid="coupon-use">{t('coupons.useInCart')}</button>
                    <CopyCode code={c.code} />
                  </div>
                )}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
