'use client';

import { Banknote, CalendarClock, MapPin, RotateCcw, ShieldCheck, Truck, Zap } from 'lucide-react';
import Link from 'next/link';
import { paths } from '@/lib/urls';
import { useEffect, useState } from 'react';
import { dayLabel, useDeliveryDetails, type DeliveryDetails } from '@/lib/delivery-promise';
import { useT } from '@/lib/i18n/client';
import { PAYLATER_MAX_MINOR, PAYLATER_MIN_MINOR } from '@/lib/state/checkout-cart';
import { useMoney, useShop } from '@/lib/state/shop';

/** Minutes left until `iso`, refreshed every 15 seconds (null once it has passed). */
function useMinutesLeft(iso: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  const m = Math.ceil((new Date(iso).getTime() - now) / 60_000);
  return m > 0 ? m : null;
}

/**
 * The delivery promise, live: the first day with a free window and how long an order still gets it. When the cut-off
 * passes, the server is asked again, so "Today" moves on to the next window by itself.
 */
export function useDeliveryCountdown() {
  const [again, setAgain] = useState(0);
  const details = useDeliveryDetails(again);
  const cutoff = details?.cutoff ?? null;
  const left = useMinutesLeft(cutoff);
  useEffect(() => {
    if (!cutoff) return;
    const ms = new Date(cutoff).getTime() - Date.now();
    if (ms > 24 * 3_600_000) return;
    const id = window.setTimeout(() => setAgain((n) => n + 1), Math.max(1_000, ms + 1_000));
    return () => window.clearTimeout(id);
  }, [cutoff]);
  return { details, left: left !== null && left < 24 * 60 ? left : null };
}

/** "2 h 10 min" / "25 min", never broken across lines. */
export function useLeftText() {
  const t = useT();
  return (left: number) => (left >= 60 ? t('product.hoursMinutes', { h: Math.floor(left / 60), m: left % 60 }) : t('product.minutes', { m: left })).replace(/ /g, ' ');
}

/** "Today, 30 Nov" / "Tomorrow, 1 Dec" / "Thursday, 3 Dec" / "in 1–2 days". */
export function useWhen() {
  const t = useT();
  const comma = t.locale === 'ar' ? '، ' : ', ';
  return (d: DeliveryDetails) => {
    const p = d.promise;
    return p.kind === 'days' || !d.date ? t('product.deliveryInDays')
      : p.kind === 'today' ? `${t('product.deliveryToday')}${comma}${dayLabel(d.date, t.locale)}`
      : p.kind === 'tomorrow' ? `${t('product.deliveryTomorrow')}${comma}${dayLabel(d.date, t.locale)}`
      : dayLabel(d.date, t.locale, true);
  };
}

/**
 * Amazon's delivery promise under the price, in FMX's own way: a green "fast" card with the day in bold and a live
 * "Order within 2 h 10 min" from the real delivery windows, plus the store's free-delivery threshold when this order
 * would still pay a fee. Without windows (or days away) it stays a quiet line: no made-up hurry.
 * `goodsMinor` is what these items cost (price × quantity) — delivery is free per store above the market's threshold.
 */
export function DeliveryLine({ goodsMinor }: { goodsMinor: bigint }) {
  const t = useT();
  const money = useMoney();
  const { market } = useShop();
  const { details, left } = useDeliveryCountdown();
  const leftText = useLeftText();
  const whenOf = useWhen();

  const flat = BigInt(market.delivery.flatFeeMinor ?? '0');
  const freeOver = market.delivery.freeOverMinor ? BigInt(market.delivery.freeOverMinor) : null;
  const free = flat === 0n || (freeOver !== null && goodsMinor >= freeOver);

  if (!details) return <div className="mt-3 h-14 w-full rounded-xl skeleton" aria-hidden />;

  const when = whenOf(details);
  const fast = left !== null && (details.promise.kind === 'today' || details.promise.kind === 'tomorrow');
  const fee = free ? t('product.freeDelivery') : t('product.deliveryFee', { fee: money(flat) });

  return (
    <div className="mt-3 text-sm leading-5" data-testid="delivery-line">
      {fast ? (
        <div className="flex items-start gap-3 rounded-xl border border-success-600/20 bg-success-50 p-3" data-testid="delivery-fast">
          <span className="relative mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-success-600 text-white">
            <span className="fmx-ping absolute inset-0 rounded-full bg-success-600" aria-hidden />
            <Zap className="relative size-4" fill="currentColor" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-ink-900">{fee} <strong className="font-extrabold" data-testid="delivery-date">{when}</strong></p>
            <p className="mt-0.5 text-[13px] text-success-700" data-testid="order-within">
              {t('product.orderWithinLead')}{' '}
              <span className="tabular inline-block rounded-md bg-white px-1.5 py-px font-bold text-success-700 shadow-[0_1px_0_rgb(0_0_0/0.06)] dark:bg-black/30">{leftText(left!)}</span>
            </p>
          </div>
        </div>
      ) : (
        <p className="text-ink-900">
          <span className={free ? 'text-ink-900' : 'text-ink-700'}>{fee}</span>{' '}
          <strong className="font-bold" data-testid="delivery-date">{when}</strong>
        </p>
      )}
      {!free && freeOver !== null && (
        <p className="mt-1.5 text-[13px] text-ink-500">{t('product.freeOver', { amount: money(freeOver) })}</p>
      )}
      <p className="mt-1 flex items-center gap-1 text-[13px] text-ink-500">
        <MapPin className="size-3.5 shrink-0" aria-hidden />
        <span>{t('product.deliverTo', { country: t.locale === 'ar' ? market.nameAr : market.name })}</span>
      </p>
    </div>
  );
}

interface Tile { key: string; icon: React.ReactNode; label: string; value: string; tone?: 'ok'; href?: string; testId?: string }

/**
 * Product page, under the title: four small cards in two rows — the delivery day, "Order within" while today's or
 * tomorrow's cut-off is near (otherwise cash on delivery), returns, then cash on delivery or the warranty — and one line
 * with where it goes. Filled, no outlines, the app's soft corners. The day comes from the real delivery windows.
 */
export function DeliveryTiles({ goodsMinor, returnDays, cod, warrantyMonths }: { goodsMinor: bigint; returnDays: number; cod: boolean; warrantyMonths: number }) {
  const t = useT();
  const money = useMoney();
  const { market } = useShop();
  const { details, left } = useDeliveryCountdown();
  const leftText = useLeftText();
  const whenOf = useWhen();
  const flat = BigInt(market.delivery.flatFeeMinor ?? '0');
  const freeOver = market.delivery.freeOverMinor ? BigInt(market.delivery.freeOverMinor) : null;
  const free = flat === 0n || (freeOver !== null && goodsMinor >= freeOver);

  if (!details) return <div className="mt-3 grid grid-cols-2 gap-2" aria-hidden>{[0, 1, 2, 3].map((i) => <div key={i} className="h-[62px] rounded-xl skeleton" />)}</div>;

  const fast = left !== null && (details.promise.kind === 'today' || details.promise.kind === 'tomorrow');
  const codTile: Tile = { key: 'cod', icon: <Banknote className="size-3.5" aria-hidden />, label: t('product.tileCod'), value: t('product.tileCodValue') };
  const extra: Tile = warrantyMonths > 0
    ? { key: 'warranty', icon: <ShieldCheck className="size-3.5" aria-hidden />, label: t('product.tileWarranty'), value: t('product.tileWarrantyValue', { n: warrantyMonths }) }
    : { key: 'pay', icon: <ShieldCheck className="size-3.5" aria-hidden />, label: t('product.tilePay'), value: t('product.tilePayValue') };
  const tiles: Tile[] = [
    { key: 'day', icon: <Truck className="size-3.5" aria-hidden />, label: free ? t('product.freeDelivery') : t('product.deliveryFee', { fee: money(flat) }), value: whenOf(details), testId: 'delivery-date' },
    fast ? { key: 'fast', icon: <Zap className="size-3.5" aria-hidden />, label: t('product.orderWithinLead'), value: leftText(left!), tone: 'ok' as const, testId: 'order-within' } : cod ? codTile : extra,
    { key: 'returns', icon: <RotateCcw className="size-3.5" aria-hidden />, label: returnDays > 0 ? t('product.tileReturns') : t('product.tileNoReturns'), value: returnDays > 0 ? t('product.tileReturnsValue', { n: returnDays }) : t('product.tileNoReturnsValue'), href: paths.returnsPolicy(t.locale) },
    fast && cod ? codTile : extra,
  ].filter((x, i, all) => all.findIndex((y) => y.key === x.key) === i);
  const box = 'flex h-full min-w-0 flex-col gap-1 rounded-xl bg-ink-0 px-3 py-2.5';
  const inner = (x: Tile) => (
    <>
      <span className="flex items-center gap-1.5 text-[12px] leading-4 text-ink-500"><span className={x.tone ? 'text-success-600' : 'text-ink-600'}>{x.icon}</span><span className="truncate">{x.label}</span></span>
      <strong className={`truncate text-[14px] font-bold leading-5 ${x.tone ? 'tabular text-success-700' : 'text-ink-900'}`} data-testid={x.testId}>{x.value}</strong>
    </>
  );
  return (
    <div className="mt-3" data-testid="delivery-line">
      <ul className="grid grid-cols-2 gap-2" data-testid="trust-chips">
        {tiles.map((x) => <li key={x.key}>{x.href ? <Link href={x.href} className={box}>{inner(x)}</Link> : <div className={box}>{inner(x)}</div>}</li>)}
      </ul>
      <p className="mt-2 flex items-center gap-2 rounded-xl bg-ink-0 px-3 py-2.5 text-[13px] text-ink-700">
        <MapPin className="size-4 shrink-0 text-ink-600" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{t('product.deliverTo', { country: t.locale === 'ar' ? market.nameAr : market.name })}</span>
        {!free && freeOver !== null && <span className="shrink-0 text-[12px] text-ink-500">{t('product.freeOver', { amount: money(freeOver) })}</span>}
      </p>
    </div>
  );
}

/** In the cart, above checkout: "Order within 1 h 20 min to get it Today, 30 Nov" (only while that is true). */
export function CartDeliveryNote() {
  const t = useT();
  const { details, left } = useDeliveryCountdown();
  const leftText = useLeftText();
  const whenOf = useWhen();
  if (!details || left === null || (details.promise.kind !== 'today' && details.promise.kind !== 'tomorrow')) return null;
  return (
    <p className="flex items-center gap-2 rounded-xl bg-success-50 px-3 py-2.5 text-[13px] leading-5 text-success-700" data-testid="cart-order-within">
      <Zap className="size-4 shrink-0" fill="currentColor" aria-hidden />
      <span>{t('cart.orderWithin', { time: leftText(left), when: whenOf(details) })}</span>
    </p>
  );
}

/** "Or pay in up to 4 interest-free payments of QAR 87.50 with PayLater" — when PayLater is on and the amount fits. */
export function PayLaterLine({ totalMinor }: { totalMinor: bigint }) {
  const t = useT();
  const money = useMoney();
  const { market } = useShop();
  if (!market.paymentMethods.includes('PAYLATER') || totalMinor < PAYLATER_MIN_MINOR || totalMinor > PAYLATER_MAX_MINOR) return null;
  const part = (totalMinor + 3n) / 4n;
  return (
    <p className="mt-2 flex items-start gap-1.5 text-[13px] leading-5 text-ink-700" data-testid="paylater-line">
      <CalendarClock className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
      <span>{t('product.paylater', { amount: money(part) })}</span>
    </p>
  );
}
