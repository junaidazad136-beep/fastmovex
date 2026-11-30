'use client';

import { BadgeCheck, Banknote, RotateCcw, Zap } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CopyCode, CouponTicket, useAvailableCoupons } from '../coupons/CouponTicket';
import { useDeliveryCountdown, useLeftText, useWhen } from '../product/DeliveryLine';
import { useT } from '@/lib/i18n/client';
import { paths } from '@/lib/urls';
import { SlideBody, type HeroSlide } from './PromoSlide';

/**
 * FMX's own promise, first thing on the page: a green "fast" strip with the live "Order within 2 h 10 min — get it
 * Today" from the real delivery windows, and the three trust points (cash on delivery, genuine, easy returns) under it.
 * Without delivery windows it is just the trust points: no made-up hurry.
 */
export function SpeedStrip() {
  const t = useT();
  const { details, left } = useDeliveryCountdown();
  const leftText = useLeftText();
  const whenOf = useWhen();
  const fast = details && left !== null && (details.promise.kind === 'today' || details.promise.kind === 'tomorrow');
  const trust = [
    { Icon: Banknote, text: t('home.valueCod') },
    { Icon: BadgeCheck, text: t('home.valueSellers') },
    { Icon: RotateCcw, text: t('home.easyReturns') },
  ];
  return (
    <section className="container-page mt-3 sm:mt-5" aria-label={t('home.whyUs')} data-testid="speed-strip">
      <div className="flex items-center gap-3 rounded-2xl bg-success-50 px-3 py-2.5 sm:px-4 sm:py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-success-600 text-white sm:size-10">
          <Zap className="size-[18px]" fill="currentColor" aria-hidden />
        </span>
        <div className="min-w-0 leading-tight">
          {fast ? (
            <p className="text-[13.5px] font-bold text-success-700 sm:text-[15px]" data-testid="speed-order-within">{t('cart.orderWithin', { time: leftText(left!), when: whenOf(details!) })}</p>
          ) : (
            <p className="text-[13.5px] font-bold text-success-700 sm:text-[15px]">{t('home.valueDelivery')}</p>
          )}
          <ul className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-ink-700 sm:text-[12.5px]">
            {trust.map(({ Icon, text }) => (
              <li key={text} className="inline-flex items-center gap-1 whitespace-nowrap"><Icon className="size-3.5 text-success-600" aria-hidden />{text}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/**
 * The home slider: short (products stay in sight), one campaign at a time with the next one peeking, dots under it.
 * Moves on every 6 s, stops when touched and for people who prefer less motion.
 */
export function HeroSlider({ slides, label }: { slides: HeroSlide[]; label: string }) {
  const track = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const w = el.firstElementChild ? (el.firstElementChild as HTMLElement).offsetWidth : el.clientWidth;
      setAt(Math.round(Math.abs(el.scrollLeft) / Math.max(1, w)));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (slides.length < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => go((at + 1) % slides.length), 6000);
    return () => window.clearInterval(id);
  });
  function go(i: number) {
    const el = track.current;
    const item = el?.children[i] as HTMLElement | undefined;
    if (!el || !item) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollTo({ left: rtl ? -(item.offsetLeft === 0 ? 0 : el.scrollWidth - item.offsetLeft - item.offsetWidth) : item.offsetLeft - el.offsetLeft, behavior: 'smooth' });
  }
  if (!slides.length) return null;
  return (
    <section className="container-page mt-3 sm:mt-5" aria-roledescription="carousel" aria-label={label} data-testid="hero-slider">
      <ul
        ref={track}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 sm:mx-0 sm:px-0"
        onPointerDown={() => setPaused(true)}
        onFocus={() => setPaused(true)}
      >
        {slides.map((s, i) => (
          <li key={s.id} className={`${slides.length > 1 ? 'w-[92%] sm:w-full' : 'w-full'} shrink-0 snap-start`} aria-roledescription="slide" aria-label={`${i + 1} / ${slides.length}`}>
            {s.link ? (
              s.link.external
                ? <a href={s.link.href} rel="noopener noreferrer" className="block overflow-hidden rounded-2xl shadow-[var(--shadow-soft)]"><SlideBody s={s} eager={i === 0} /></a>
                : <Link href={s.link.href} className="block overflow-hidden rounded-2xl shadow-[var(--shadow-soft)]"><SlideBody s={s} eager={i === 0} /></Link>
            ) : (
              <div className="overflow-hidden rounded-2xl"><SlideBody s={s} eager={i === 0} /></div>
            )}
          </li>
        ))}
      </ul>
      {slides.length > 1 ? (
        <div className="mt-2 flex justify-center gap-1.5">
          {slides.map((s, i) => (
            <button key={s.id} type="button" onClick={() => { setPaused(true); go(i); }} aria-label={`${i + 1} / ${slides.length}`} aria-current={i === at ? 'true' : undefined}
              className="grid h-6 min-w-6 place-items-center">
              <span className={`block h-1.5 rounded-full transition-all ${i === at ? 'w-5 bg-brand-600' : 'w-1.5 bg-ink-300'}`} />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** "Coupons for you" on the home page: the public coupons this shopper can use, as tickets to swipe, each with Copy code. */
export function HomeCoupons() {
  const t = useT();
  const items = useAvailableCoupons();
  if (!items?.length) return null;
  return (
    <section className="container-page mt-6" aria-labelledby="home-coupons" data-testid="home-coupons">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="home-coupons" className="text-[17px] font-bold tracking-tight text-ink-900 sm:text-xl">{t('coupons.forYou')}</h2>
        <Link href={paths.coupons(t.locale)} className="text-[12.5px] font-semibold text-brand-600 hover:text-brand-700 sm:text-[13.5px]">{t('common.seeAll')}</Link>
      </div>
      <ul className="no-scrollbar -mx-4 flex snap-x gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        {items.slice(0, 8).map((c) => (
          <li key={c.code} className="snap-start"><CouponTicket c={c} compact action={<CopyCode code={c.code} />} /></li>
        ))}
      </ul>
    </section>
  );
}
