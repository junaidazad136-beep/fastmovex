'use client';

import { Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { useT } from '@/lib/i18n/client';
import { decimalToMinor, formatMoney } from '@/lib/money';
import { useShop } from '@/lib/state/shop';

interface Fees { priceMinor: string; commissionMinor: string; youGetMinor: string; rule: { type?: string; rateBps: number | null; fixedMinor: string | null } | null }

/**
 * "You get QAR 134.10" under a price box: what the seller earns per unit after FastMoveX's commission, by the rule
 * that applies to this category (or this seller / product) today. Updates as the price is typed.
 */
export function EarningsHint({ categoryId, price, productId }: { categoryId: string; price: string; productId?: string }) {
  const t = useT();
  const { market } = useShop();
  const mu = market.currency.minorUnits;
  const cur = market.currency.code;
  const [fees, setFees] = useState<Fees | null>(null);
  const minor = decimalToMinor(price, mu);
  const valid = !!categoryId && !!minor && BigInt(minor) > 0n;

  useEffect(() => {
    if (!valid) { setFees(null); return; }
    let live = true;
    const id = setTimeout(() => {
      const qs = new URLSearchParams({ categoryId, priceMinor: minor!, ...(productId && { productId }) });
      api<Fees>(`/seller/fees?${qs}`).then((f) => { if (live) setFees(f); }).catch(() => { if (live) setFees(null); });
    }, 350);
    return () => { live = false; clearTimeout(id); };
  }, [valid, categoryId, minor, productId]);

  if (!valid || !fees || fees.priceMinor !== minor) return null;
  const money = (m: string) => formatMoney(m, cur, t.locale);
  const how = !fees.rule ? null : fees.rule.type === 'FIXED' ? t('sc.fees.fixed', { amount: money(fees.rule.fixedMinor ?? '0') }) : t('sc.fees.rate', { rate: ((fees.rule.rateBps ?? 0) / 100).toLocaleString(t.locale === 'ar' ? 'ar-QA-u-nu-latn' : 'en', { maximumFractionDigits: 2 }) });
  return (
    <div className="col-span-full flex items-start gap-2.5 rounded-xl bg-success-50 px-3 py-2.5 text-sm" data-testid="earnings-hint" aria-live="polite">
      <Wallet className="mt-0.5 size-4 shrink-0 text-success-700" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold text-success-700"><span className="tabular">{t('sc.fees.youGet', { amount: money(fees.youGetMinor) })}</span> <span className="font-normal text-ink-600">{t('sc.fees.perSale')}</span></p>
        <p className="text-xs text-ink-600">{fees.rule ? `${t('sc.fees.detail', { fee: money(fees.commissionMinor) })}${how ? ` (${how})` : ''}` : t('sc.fees.none')} · {t('sc.fees.note')}</p>
      </div>
    </div>
  );
}
