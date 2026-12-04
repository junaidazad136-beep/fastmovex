'use client';

import { ArrowRight, Boxes, CheckCircle2, Megaphone, Search, Sparkles, Tag, TicketPercent, TrendingDown } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { formatMoney } from '@/lib/money';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { ListSkeleton } from './kit';

type Issue = 'noArabic' | 'fewPhotos' | 'shortText' | 'noBarcode' | 'noBrand';
interface Tips {
  listingScore: number | null; listingCounts: Record<Issue, number>;
  listings: { id: string; title: string; status: string; imageUrl: string | null; issues: Issue[] }[];
  searchGaps: { query: string; searches: number; results: number }[];
  cheaperElsewhere: { productId: string; title: string; sku: string; mine: string; best: string; currencyCode: string }[];
  restockSoon: { productId: string; title: string; sku: string; available: number; sold30: number }[];
  slowMovers: number;
}
const ISSUES: Issue[] = ['fewPhotos', 'shortText', 'noArabic', 'noBarcode', 'noBrand'];

function Card({ icon, title, text, children, testid }: { icon: React.ReactNode; title: string; text?: string; children: React.ReactNode; testid?: string }) {
  return (
    <section className="card space-y-3 p-4 sm:p-5" data-testid={testid}>
      <div className="flex gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">{icon}</span>
        <div className="min-w-0"><h2 className="font-bold text-ink-900">{title}</h2>{text && <p className="text-sm text-ink-500">{text}</p>}</div>
      </div>
      {children}
    </section>
  );
}

/** Seller Central → Grow: tips from the shop's numbers and Qatar's searches, each with the page that fixes it. */
export function SellerGrow() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const [d, setD] = useState<Tips | null>(null);
  useEffect(() => { api<Tips>('/seller/grow').then(setD).catch((e) => toast({ tone: 'error', message: errorMessage(e, t) })); }, [toast, t]);
  if (!d) return <ListSkeleton rows={4} />;
  const money = (m: string, c: string) => formatMoney(m, c, l);

  return (
    <div className="space-y-4" data-testid="seller-grow">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.grow.title')}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.grow.lead')}</p>
      </div>

      <Card icon={<Sparkles className="size-5" aria-hidden />} title={t('sc.grow.score')} text={t('sc.grow.issuesWhy')} testid="grow-listing">
        {d.listingScore !== null && (
          <div>
            <div className="flex items-baseline justify-between"><p className="text-sm text-ink-700">{t('sc.grow.scoreText', { score: d.listingScore })}</p><p className="tabular text-2xl font-black text-ink-900">{d.listingScore}%</p></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink-100"><div className={`h-full rounded-full ${d.listingScore >= 80 ? 'bg-success-600' : d.listingScore >= 50 ? 'bg-warning-600' : 'bg-danger-600'}`} style={{ width: `${d.listingScore}%` }} /></div>
          </div>
        )}
        {d.listings.length === 0 ? <p className="flex items-center gap-2 text-sm text-success-700"><CheckCircle2 className="size-4" aria-hidden />{t('sc.grow.allGood')}</p> : (
          <>
            <div className="flex flex-wrap gap-1.5">{ISSUES.filter((k) => d.listingCounts[k]).map((k) => <span key={k} className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-medium text-ink-700">{t(`sc.grow.issues.${k}`)} · {d.listingCounts[k]}</span>)}</div>
            <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
              {d.listings.slice(0, 8).map((p) => (
                <li key={p.id}>
                  <Link href={paths.sellerProduct(l, p.id)} className="flex items-center gap-3 px-3 py-2.5 hover:bg-ink-25">
                    <span className="relative size-10 shrink-0 overflow-hidden rounded-md bg-ink-50">{p.imageUrl && <Image src={p.imageUrl} alt="" fill sizes="40px" className="object-contain" />}</span>
                    <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{p.title}</span><span className="line-clamp-1 text-xs text-danger-600">{p.issues.map((i) => t(`sc.grow.issues.${i}`)).join(' · ')}</span></span>
                    <span className="shrink-0 text-sm font-semibold text-brand-700">{t('sc.grow.fix')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={<Search className="size-5" aria-hidden />} title={t('sc.grow.gaps')} text={t('sc.grow.gapsText')} testid="grow-gaps">
          {d.searchGaps.length === 0 ? <p className="text-sm text-ink-500">{t('sc.grow.nothing')}</p> : (
            <ul className="flex flex-wrap gap-2">
              {d.searchGaps.map((g) => (
                <li key={g.query} className="rounded-xl border border-ink-200 px-3 py-1.5 text-sm"><b className="text-ink-900"><bdi>{g.query}</bdi></b> <span className="text-xs text-ink-500">· {t('sc.grow.searches', { count: g.searches })} · {g.results ? t('sc.grow.fewResults', { count: g.results }) : t('sc.grow.noResults')}</span></li>
              ))}
            </ul>
          )}
          <Link href={paths.sellerNewProduct(l)} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">{t('sc.inv.addProduct')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></Link>
        </Card>

        <Card icon={<Boxes className="size-5" aria-hidden />} title={t('sc.grow.restock')} text={t('sc.grow.restockText')} testid="grow-restock">
          {d.restockSoon.length === 0 ? <p className="text-sm text-ink-500">{t('sc.grow.nothing')}</p> : (
            <ul className="space-y-1.5">{d.restockSoon.map((r) => <li key={`${r.productId}${r.sku}`} className="flex justify-between gap-2 text-sm"><span className="truncate">{r.title}</span><span className="shrink-0 text-xs text-ink-500">{t('sc.grow.left', { available: r.available, sold: r.sold30 })}</span></li>)}</ul>
          )}
          <Link href={paths.sellerInventory(l, 'low')} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">{t('sc.grow.addStock')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></Link>
        </Card>

        <Card icon={<Tag className="size-5" aria-hidden />} title={t('sc.grow.cheaper')} text={t('sc.grow.cheaperText')} testid="grow-cheaper">
          {d.cheaperElsewhere.length === 0 ? <p className="text-sm text-ink-500">{t('sc.grow.nothing')}</p> : (
            <ul className="space-y-2">{d.cheaperElsewhere.map((c) => (
              <li key={`${c.productId}${c.sku}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0"><span className="line-clamp-1">{c.title}</span><span className="text-xs text-ink-500">{t('sc.grow.yours', { mine: money(c.mine, c.currencyCode), best: money(c.best, c.currencyCode) })}</span></span>
                <Link href={paths.sellerProduct(l, c.productId)} className="shrink-0 text-sm font-semibold text-brand-700">{t('sc.grow.change')}</Link>
              </li>
            ))}</ul>
          )}
        </Card>

        <Card icon={<TrendingDown className="size-5" aria-hidden />} title={d.slowMovers ? t('sc.grow.slow', { count: d.slowMovers }) : t('sc.grow.nothing')} text={d.slowMovers ? t('sc.grow.slowText') : undefined} testid="grow-slow">
          {d.slowMovers > 0 && (
            <div className="flex flex-wrap gap-2">
              <Link href={paths.sellerCoupons(l)} className="btn-secondary px-3 py-1.5 text-sm"><TicketPercent className="size-4" aria-hidden />{t('sc.grow.coupon')}</Link>
              <Link href={paths.sellerAds(l)} className="btn-secondary px-3 py-1.5 text-sm"><Megaphone className="size-4" aria-hidden />{t('sc.grow.ad')}</Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
