'use client';

import { BadgeCheck, Banknote, Building2, Check, ChevronDown, CreditCard, FileText, IdCard, Landmark, MapPin, ShieldCheck, Tag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { policy } from '@/lib/policies';
import { useMoney } from '@/lib/state/shop';
import { paths } from '@/lib/urls';
import { PolicyBody } from '../content/PolicyBody';

/** The standard marketplace commission in Qatar (admin can set other rates per category, so the calculator says "example"). */
export const STANDARD_COMMISSION_PCT = 10;

/**
 * Seller Central's front page for visitors (like sell.amazon): why sell here, what it costs (with a calculator),
 * the four steps, the documents needed, the rules and common questions. Every button leads to registering.
 */
export function SellerLanding() {
  const t = useT();
  const l = t.locale;
  const sp = policy('seller', l);
  const steps = [1, 2, 3, 4].map((n) => ({ n, title: t(`sellerSite.step${n}` as 'sellerSite.step1'), text: t(`sellerSite.step${n}Text` as 'sellerSite.step1Text') }));
  const need = [
    { Icon: Building2, title: t('sellerSite.needCr'), text: t('sellerSite.needCrText') },
    { Icon: IdCard, title: t('sellerSite.needQid'), text: t('sellerSite.needQidText') },
    { Icon: CreditCard, title: t('sellerSite.needEst'), text: t('sellerSite.needEstText') },
    { Icon: Landmark, title: t('sellerSite.needBank'), text: t('sellerSite.needBankText') },
    { Icon: MapPin, title: t('sellerSite.needPickup'), text: t('sellerSite.needPickupText') },
    { Icon: Tag, title: t('sellerSite.needBrand'), text: t('sellerSite.needBrandText') },
  ];
  const rules = [1, 2, 3, 4, 5, 6].map((n) => t(`sellerSite.rule${n}` as 'sellerSite.rule1'));
  const faq = [1, 2, 3, 4, 5].map((n) => ({ q: t(`sellerSite.faq${n}q` as 'sellerSite.faq1q'), a: t(`sellerSite.faq${n}a` as 'sellerSite.faq1a') }));
  return (
    <div data-testid="seller-landing">
      <section className="bg-gradient-to-br from-[#22094f] to-brand-600 text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12 lg:py-16">
          <div className="min-w-0">
            <h1 className="text-[34px] font-extrabold leading-[1.05] tracking-tight sm:text-5xl">{t('sellerSite.heroTitle')}</h1>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-white/85">{t('sellerSite.heroText')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href={paths.sellerRegister(l)} className="btn-lg inline-flex items-center justify-center rounded-xl bg-white px-6 font-bold text-brand-800 hover:bg-brand-50" data-testid="landing-start">{t('sellerSite.start')}</Link>
              <Link href={paths.sellerLogin(l)} className="btn-lg inline-flex items-center justify-center rounded-xl border border-white/40 px-6 font-semibold text-white hover:bg-white/10">{t('sellerSite.haveAccount')}</Link>
            </div>
            <ul className="mt-8 grid grid-cols-3 gap-2.5 sm:gap-3">
              {[
                { big: `${STANDARD_COMMISSION_PCT}%`, small: t('sellerSite.kpiCommission') },
                { big: t('sellerSite.kpiPayoutBig'), small: t('sellerSite.kpiPayout') },
                { big: t('sellerSite.kpiFreeBig'), small: t('sellerSite.kpiFree') },
              ].map((k) => (
                <li key={k.small} className="rounded-xl bg-white/12 p-3 sm:p-3.5">
                  <b className="tabular block text-xl font-extrabold sm:text-2xl">{k.big}</b>
                  <span className="text-xs leading-tight text-white/85 sm:text-[13px]">{k.small}</span>
                </li>
              ))}
            </ul>
          </div>
          <Calculator />
        </div>
      </section>

      <section id="how" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('sellerSite.howTitle')}</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s) => (
            <li key={s.n} className="rounded-2xl border border-ink-100 bg-white p-5">
              <span className="flex size-9 items-center justify-center rounded-full bg-brand-50 font-extrabold text-brand-700">{s.n}</span>
              <h3 className="mt-3 font-bold text-ink-900">{s.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="need" className="scroll-mt-20 bg-ink-50/60">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('sellerSite.needTitle')}</h2>
          <p className="mt-2 max-w-2xl text-ink-600">{t('sellerSite.needText')}</p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {need.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-3.5 rounded-2xl border border-ink-100 bg-white p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon className="size-5" aria-hidden /></span>
                <div className="min-w-0"><h3 className="font-semibold text-ink-900">{title}</h3><p className="mt-0.5 text-sm text-ink-600">{text}</p></div>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-xl border border-warning-600/25 bg-warning-50 p-3.5 text-sm text-ink-800"><b>{t('sellerSite.noteLabel')}</b> {t('sellerSite.needNote')}</p>
        </div>
      </section>

      <section id="rules" className="mx-auto grid max-w-7xl scroll-mt-20 gap-8 px-4 py-12 sm:px-6 lg:grid-cols-2">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl"><ShieldCheck className="size-7 text-brand-600" aria-hidden />{t('sellerSite.rulesTitle')}</h2>
          <ul className="mt-5 space-y-3">
            {rules.map((r) => <li key={r} className="flex items-start gap-2.5 text-[15px] text-ink-700"><Check className="mt-1 size-4 shrink-0 text-success-600" aria-hidden />{r}</li>)}
          </ul>
          <details className="group mt-5 rounded-xl border border-ink-200 bg-white" data-testid="landing-policy">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold text-brand-700">
              {t('seller.join.readAll')}<ChevronDown className="size-5 transition group-open:rotate-180" aria-hidden />
            </summary>
            <div className="max-h-[60vh] overflow-y-auto border-t border-ink-100 px-4 py-5">
              <p className="mb-6 text-sm text-ink-500">{sp.intro}</p>
              <PolicyBody sections={sp.sections} locale={l} headingLevel={3} />
            </div>
          </details>
        </div>
        <div id="faq" className="scroll-mt-20">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('sellerSite.faqTitle')}</h2>
          <div className="mt-5 divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
            {faq.map((f) => (
              <details key={f.q} className="group px-4 py-3.5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-ink-900">{f.q}<ChevronDown className="size-5 shrink-0 text-ink-400 transition group-open:rotate-180" aria-hidden /></summary>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-ink-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-10 sm:px-6">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">{t('sellerSite.ctaTitle')}</h2>
            <p className="mt-1 text-white/75">{t('sellerSite.ctaText')}</p>
          </div>
          <Link href={paths.sellerRegister(l)} className="btn-primary btn-lg">{t('sellerSite.start')}</Link>
        </div>
      </section>
      <footer className="mx-auto flex max-w-7xl flex-wrap gap-x-5 gap-y-2 px-4 py-6 text-sm text-ink-500 sm:px-6">
        <span>© {new Date().getFullYear()} FastMoveX</span>
        <Link href={paths.sellerPolicy(l)} className="hover:text-brand-700"><FileText className="me-1 inline size-4" aria-hidden />{t('footer.sellerPolicy')}</Link>
        <Link href={paths.terms(l)} className="hover:text-brand-700">{t('footer.terms')}</Link>
        <Link href={paths.privacy(l)} className="hover:text-brand-700">{t('footer.privacy')}</Link>
      </footer>
    </div>
  );
}

/** "How much will I earn?": price minus the standard commission. An example — some categories have their own rate. */
function Calculator() {
  const t = useT();
  const money = useMoney();
  const [price, setPrice] = useState('200');
  const minor = Math.max(0, Math.round((Number(price.replace(/[^\d.]/g, '')) || 0) * 100));
  const fee = Math.round(minor * STANDARD_COMMISSION_PCT / 100);
  return (
    <section id="fees" className="scroll-mt-20 self-start rounded-2xl bg-white p-5 text-ink-900 shadow-[0_20px_60px_rgb(0_0_0/0.25)] sm:p-6" aria-labelledby="calc-h" data-testid="seller-calculator">
      <h2 id="calc-h" className="text-lg font-bold">{t('sellerSite.calcTitle')}</h2>
      <label htmlFor="calc-price" className="label mt-3">{t('sellerSite.calcPrice')}</label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-sm font-semibold text-ink-500">QAR</span>
        <input id="calc-price" inputMode="decimal" className="input ps-14 text-lg font-bold" value={price} onChange={(e) => setPrice(e.target.value.slice(0, 9))} dir="ltr" data-testid="calc-price" />
      </div>
      <dl className="mt-3 divide-y divide-ink-100 text-sm">
        <div className="flex justify-between py-2.5"><dt className="text-ink-600">{t('sellerSite.calcCustomer')}</dt><dd className="tabular font-semibold">{money(String(minor))}</dd></div>
        <div className="flex justify-between py-2.5"><dt className="text-ink-600">{t('sellerSite.calcFee', { pct: STANDARD_COMMISSION_PCT })}</dt><dd className="tabular font-semibold">− {money(String(fee))}</dd></div>
        <div className="flex items-baseline justify-between pt-3"><dt className="font-semibold">{t('sellerSite.calcYou')}</dt><dd className="tabular text-2xl font-extrabold text-success-700" data-testid="calc-you">{money(String(minor - fee))}</dd></div>
      </dl>
      <p className="mt-3 flex items-start gap-1.5 text-xs text-ink-500"><Banknote className="mt-px size-3.5 shrink-0" aria-hidden />{t('sellerSite.calcNote')}</p>
      <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-500"><BadgeCheck className="mt-px size-3.5 shrink-0" aria-hidden />{t('sellerSite.calcNoMonthly')}</p>
    </section>
  );
}
