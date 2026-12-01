'use client';

import { AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Cart } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { useCart } from '@/lib/state/cart';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { errorMessage } from '@/lib/errors';
import { Spinner } from '../ui/Spinner';

/**
 * Says why "Place order" is greyed out. On a phone only the bottom bar is in view, so a silent disabled button
 * looks like a broken shop. Price changes can be accepted right here; anything else points to the cart.
 */
export function CheckoutHint({ cart, refresh, buyToken, missing }: { cart: Cart; refresh: () => Promise<unknown>; buyToken: string | null; missing?: 'address' | 'method' | null }) {
  const t = useT();
  const { acknowledgePrices } = useCart();
  const toast = useToast();
  const [acking, setAcking] = useState(false);
  if (cart.canCheckout && !missing) return null;

  const lines = cart.groups.flatMap((g) => g.items);
  const blocked = lines.some((i) => i.issues.some((x) => x !== 'PRICE_CHANGED'));
  const priceOnly = !blocked && lines.some((i) => i.issues.includes('PRICE_CHANGED'));

  let text: string;
  let action: React.ReactNode = null;
  if (!cart.canCheckout) {
    text = blocked ? t('cart.attention') : priceOnly ? t('cart.pricesChanged') : t('cart.attention');
    action = priceOnly && !buyToken
      ? (
        <button type="button" disabled={acking} className="btn-secondary shrink-0 px-3 py-1.5 text-xs" data-testid="checkout-accept-prices"
          onClick={async () => { setAcking(true); try { await acknowledgePrices(); await refresh(); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); } finally { setAcking(false); } }}>
          {acking && <Spinner className="size-3.5" />}{t('cart.acceptPrices')}
        </button>
      )
      : <Link href={paths.cart(t.locale)} className="link shrink-0 text-xs font-semibold">{t('checkout.reviewCart')}</Link>;
  } else {
    text = missing === 'address' ? t('checkout.chooseAddress') : t('checkout.chooseMethod');
  }
  return (
    <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-warning-50 px-3 py-2 text-xs font-medium text-warning-600" role="status" data-testid="checkout-hint">
      <span className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{text}</span>
      {action}
    </div>
  );
}
