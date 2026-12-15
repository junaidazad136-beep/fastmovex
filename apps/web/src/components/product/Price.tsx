import type { Locale } from '@/lib/i18n/config';
import { formatMoney, percentOff } from '@/lib/money';

export interface PriceInput {
  priceMinor: string;
  compareAtMinor: string | null;
  dealPriceMinor?: string | null;
}

/**
 * What the shopper pays now, and what it is compared with.
 * A live deal wins over the regular price; the struck-through price is the higher of the regular and "compare at" prices.
 */
export function effectivePrice(p: PriceInput): { now: string; was: string | null; percent: number; onDeal: boolean } {
  const onDeal = !!p.dealPriceMinor && BigInt(p.dealPriceMinor) < BigInt(p.priceMinor);
  const now = onDeal ? p.dealPriceMinor! : p.priceMinor;
  const candidates = [onDeal ? p.priceMinor : null, p.compareAtMinor].filter((x): x is string => !!x && BigInt(x) > BigInt(now));
  const was = candidates.length ? candidates.reduce((a, b) => (BigInt(a) > BigInt(b) ? a : b)) : null;
  return { now, was, percent: percentOff(now, was), onDeal };
}

export function Price({
  input, currency, minorUnits = 2, locale, size = 'md', showPercent = false, percentLabel, stacked = false,
}: {
  input: PriceInput;
  currency: string;
  minorUnits?: number;
  locale: Locale;
  size?: 'sm' | 'md' | 'lg';
  showPercent?: boolean;
  percentLabel?: (n: number) => string;
  /** the old price and the percentage on their own line under the price (the product page's price card) */
  stacked?: boolean;
}) {
  const { now, was, percent, onDeal } = effectivePrice(input);
  const nowCls = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-[15px]' : 'text-lg';
  const text = formatMoney(now, currency, locale, { minorUnits, compact: size === 'sm' });
  // the big price on a product page: small currency, big whole number, raised small decimals ("QAR 149⁰⁰")
  const parts = size === 'lg' ? /^(\D*?)\s?([\d,]+)([.٫]\d+)?\s?(\D*)$/.exec(text) : null;
  return (
    <div className={stacked ? 'flex flex-col gap-1' : 'flex flex-wrap items-baseline gap-x-2 gap-y-0.5'}>
      <span className={`tabular font-bold ${nowCls} ${onDeal ? 'text-deal-600' : 'text-ink-900'}`} data-testid="price-now">
        {parts ? (
          <span className="inline-flex items-start leading-none">
            {parts[1] && <span className="me-1 mt-1 text-base font-semibold">{parts[1].trim()}<span className="sr-only"> </span></span>}
            <span className="text-[34px] font-extrabold tracking-tight">{parts[2]}</span>
            {parts[3] && <span className="mt-0.5 text-base font-semibold"><span className="sr-only">{parts[3][0]}</span>{parts[3].slice(1)}</span>}
            {parts[4] && <span className="ms-1 mt-1 text-base font-semibold">{parts[4].trim()}</span>}
          </span>
        ) : text}
      </span>
      {stacked && (was || (showPercent && percent > 0)) ? (
        <span className="flex items-center gap-2">
          {was && <span className="tabular text-[13px] text-ink-400 line-through" data-testid="price-was">{formatMoney(was, currency, locale, { minorUnits })}</span>}
          {showPercent && percent > 0 && percentLabel && <span className="rounded-md bg-deal-500/10 px-1.5 py-0.5 text-xs font-bold text-deal-600">{percentLabel(percent)}</span>}
        </span>
      ) : null}
      {!stacked && was && (
        <span className="tabular text-[13px] text-ink-400 line-through" data-testid="price-was">
          {formatMoney(was, currency, locale, { minorUnits, compact: size === 'sm' })}
        </span>
      )}
      {!stacked && showPercent && percent > 0 && percentLabel && (
        <span className="rounded-md bg-deal-500/10 px-1.5 py-0.5 text-xs font-bold text-deal-600">{percentLabel(percent)}</span>
      )}
    </div>
  );
}
