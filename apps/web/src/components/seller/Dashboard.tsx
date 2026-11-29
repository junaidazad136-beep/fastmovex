'use client';

import { AlertTriangle, ArrowRight, Bell, BellOff, CheckCircle2, ExternalLink, FileSpreadsheet, MessageCircleQuestion, Package, Plus, RotateCcw, ShoppingBag, Store, TicketPercent, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { useT } from '@/lib/i18n/client';
import { useMoney, useShop } from '@/lib/state/shop';
import { paths } from '@/lib/urls';
import { useSeller } from './SellerShell';

interface Balance { availableMinor: string; pendingMinor: string }
interface Overview { orders: number; gmvMinor: string }
interface Series { points: { t: string; orders: number; gmvMinor: string }[] }
interface Top { items: { id: string; name: string; units: number; gmvMinor: string }[] }
interface Health { status: 'good' | 'risk' | 'poor'; metrics: { key: string; value: number | null; state: 'good' | 'warn' | 'bad' | 'none' }[] }

const STATE_CLS = { good: 'bg-success-50 text-success-700', warn: 'bg-warning-50 text-warning-600', bad: 'bg-danger-50 text-danger-600', none: 'bg-ink-100 text-ink-500' } as const;

/**
 * Seller Central home, laid out like Amazon's: today at a glance, sales for 30 days, what to do now (most urgent first),
 * account health and this week's best sellers.
 */
export function SellerDashboard() {
  const t = useT();
  const l = t.locale;
  const money = useMoney();
  const { siteUrl } = useShop();
  const { me, summary, sound, toggleSound } = useSeller();
  const [d, setD] = useState<{ today?: Overview; yesterday?: Overview; series?: Series; top?: Top; health?: Health; balance?: Balance }>({});
  useEffect(() => {
    const get = <T,>(path: string, key: keyof typeof d) => api<T>(path).then((v) => setD((x) => ({ ...x, [key]: v }))).catch(() => undefined);
    void get<Overview>('/seller/analytics/overview?range=today', 'today');
    void get<Overview>('/seller/analytics/overview?range=yesterday', 'yesterday');
    void get<Series>('/seller/analytics/timeseries?range=30d', 'series');
    void get<Top>('/seller/analytics/top-products?range=7d&limit=3', 'top');
    void get<Health>('/seller/health', 'health');
    void get<Balance>('/seller/finance/balance', 'balance');
  }, []);

  const o = summary?.orders;
  const p = summary?.products;
  const todo = summary?.todo ?? { questions: 0, returns: 0 };
  const toShip = (o?.new ?? 0) + (o?.packing ?? 0);
  const salesToday = d.today ? BigInt(d.today.gmvMinor) : null;
  const salesYesterday = d.yesterday ? BigInt(d.yesterday.gmvMinor) : null;
  const change = salesToday !== null && salesYesterday !== null && salesYesterday > 0n ? Math.round(Number((salesToday - salesYesterday) * 100n / salesYesterday)) : null;
  const hour = new Date().getHours();
  const greet = hour < 12 ? t('sellerSite.goodMorning') : hour < 18 ? t('sellerSite.goodAfternoon') : t('sellerSite.goodEvening');
  const name = me.store?.name ?? me.businessName;

  const kpis = [
    { id: 'sales', label: t('sellerSite.kSalesToday'), value: salesToday !== null ? money(String(salesToday)) : '–', sub: change === null ? t('sellerSite.kToday') : `${change >= 0 ? '▲' : '▼'} ${Math.abs(change)}% ${t('sellerSite.kVsYesterday')}`, tone: change === null ? '' : change >= 0 ? 'text-success-700' : 'text-danger-600' },
    { id: 'orders', label: t('sellerSite.kOrdersToday'), value: d.today ? String(d.today.orders) : '–', sub: d.yesterday ? t('sellerSite.kYesterday', { n: d.yesterday.orders }) : '', tone: '' },
    { id: 'new', label: t('seller.home.newOrders'), value: o ? String(o.new) : '–', sub: t('sellerSite.kToShip', { n: toShip }), tone: (o?.new ?? 0) > 0 ? 'text-danger-600' : '', href: `${paths.sellerOrders(l)}?tab=new`, hot: (o?.new ?? 0) > 0 },
    { id: 'waiting', label: t('sellerSite.kWaiting'), value: String(todo.questions + todo.returns), sub: t('sellerSite.kWaitingSub', { q: todo.questions, r: todo.returns }), tone: '' },
    { id: 'live', label: t('seller.home.live'), value: p ? String(p.live) : '–', sub: p && p.lowStock > 0 ? t('sellerSite.kLow', { n: p.lowStock }) : t('seller.home.inReview') + `: ${p?.inReview ?? 0}`, tone: p && p.lowStock > 0 ? 'text-warning-600' : '' },
    { id: 'payout', label: t('seller.home.available'), value: d.balance ? money(d.balance.availableMinor) : '–', sub: d.balance ? `${t('seller.home.pending')}: ${money(d.balance.pendingMinor)}` : '', tone: '', href: paths.sellerPayments(l) },
  ];

  const tasks = [
    toShip > 0 && { key: 'ship', n: toShip, Icon: ShoppingBag, title: t('sellerSite.tShip'), sub: t('sellerSite.tShipSub'), href: `${paths.sellerOrders(l)}?tab=new`, cta: t('sellerSite.ctaShip'), cls: 'bg-danger-50 text-danger-600' },
    todo.returns > 0 && { key: 'returns', n: todo.returns, Icon: RotateCcw, title: t('sellerSite.tReturns'), sub: t('sellerSite.tReturnsSub'), href: paths.sellerReturns(l), cta: t('sellerSite.ctaOpen'), cls: 'bg-warning-50 text-warning-600' },
    todo.questions > 0 && { key: 'questions', n: todo.questions, Icon: MessageCircleQuestion, title: t('sellerSite.tQuestions'), sub: t('sellerSite.tQuestionsSub'), href: paths.sellerQuestions(l), cta: t('sellerSite.ctaReply'), cls: 'bg-brand-50 text-brand-700' },
    (p?.lowStock ?? 0) > 0 && { key: 'stock', n: p!.lowStock, Icon: Package, title: t('seller.home.lowStock'), sub: t('sellerSite.tStockSub'), href: paths.sellerProducts(l), cta: t('sellerSite.ctaRestock'), cls: 'bg-warning-50 text-warning-600' },
    (p?.rejected ?? 0) > 0 && { key: 'rejected', n: p!.rejected, Icon: XCircle, title: t('seller.products.status.REJECTED'), sub: t('sellerSite.tRejectedSub'), href: paths.sellerProducts(l), cta: t('sellerSite.ctaFix'), cls: 'bg-danger-50 text-danger-600' },
  ].filter(Boolean) as { key: string; n: number; Icon: typeof ShoppingBag; title: string; sub: string; href: string; cta: string; cls: string }[];

  return (
    <div className="space-y-5" data-testid="seller-dashboard">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{greet}, {name}</h1>
          <p className="mt-0.5 text-sm text-ink-500">{new Date().toLocaleDateString(l === 'ar' ? 'ar-QA-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {me.store && <a href={`${siteUrl}${paths.store(l, me.store.slug)}`} target="_blank" rel="noopener" className="btn-secondary px-3 py-2 text-sm"><ExternalLink className="size-4" aria-hidden />{t('seller.home.viewShop')}</a>}
          <Link href={paths.sellerNewProduct(l)} className="btn-primary px-3 py-2 text-sm"><Plus className="size-4" aria-hidden />{t('seller.home.addProduct')}</Link>
        </div>
      </div>

      {!sound && (
        <button type="button" onClick={toggleSound} className="flex w-full items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-3.5 text-start text-sm font-semibold text-brand-800 hover:bg-brand-100">
          <BellOff className="size-5 shrink-0" aria-hidden /><span className="flex-1">{t('seller.home.soundOff')}</span><Bell className="size-5" aria-hidden />
        </button>
      )}

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6" data-testid="seller-snapshot">
        {kpis.map((k) => {
          const inner = (
            <>
              <span className="text-[13px] text-ink-500">{k.label}</span>
              <span className="tabular mt-1 block truncate text-[22px] font-extrabold leading-tight tracking-tight text-ink-900">{k.value}</span>
              <span className={`mt-0.5 block truncate text-xs font-semibold ${k.tone || 'text-ink-500'}`}>{k.sub}</span>
            </>
          );
          const cls = `block h-full rounded-2xl border bg-white p-3.5 ${k.hot ? 'border-danger-600/40' : 'border-ink-100'}`;
          return <li key={k.id} data-testid={`tile-${k.id}`}>{k.href ? <Link href={k.href} className={`${cls} transition hover:shadow-sm`}>{inner}</Link> : <div className={cls}>{inner}</div>}</li>;
        })}
      </ul>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="sales-h">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="sales-h" className="font-bold">{t('sellerSite.sales30')}</h2>
            <Link href={paths.sellerReports(l)} className="link text-sm">{t('sellerSite.fullReport')}</Link>
          </div>
          <SalesChart series={d.series} />
        </section>
        <section className="card p-4 sm:p-5" aria-labelledby="todo-h" data-testid="seller-todo">
          <h2 id="todo-h" className="font-bold">{t('sellerSite.doNow')}</h2>
          {summary && tasks.length === 0 ? (
            <p className="mt-6 flex flex-col items-center gap-2 pb-4 text-center text-sm text-ink-500"><CheckCircle2 className="size-8 text-success-600" aria-hidden />{t('sellerSite.allDone')}</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink-100">
              {tasks.map(({ key, n, Icon, title, sub, href, cta, cls }) => (
                <li key={key}>
                  <Link href={href} className="flex items-center gap-3 py-3">
                    <span className={`tabular flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${cls}`} aria-hidden>{n}</span>
                    <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 text-sm font-semibold text-ink-900"><Icon className="size-4 shrink-0 text-ink-400" aria-hidden />{title}</span><span className="block text-xs text-ink-500">{sub}</span></span>
                    <span className="flex items-center gap-1 whitespace-nowrap text-sm font-bold text-brand-700">{cta}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="card p-4 sm:p-5" aria-labelledby="health-h">
          <div className="flex items-center justify-between gap-2">
            <h2 id="health-h" className="font-bold">{t('seller.nav.health')}</h2>
            {d.health && <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${d.health.status === 'good' ? STATE_CLS.good : d.health.status === 'risk' ? STATE_CLS.warn : STATE_CLS.bad}`}>{t(`seller.health.status.${d.health.status}`)}</span>}
          </div>
          <ul className="mt-2 divide-y divide-ink-100 text-sm">
            {(d.health?.metrics ?? []).slice(0, 4).map((m) => (
              <li key={m.key} className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-ink-700">{t(`seller.health.metric.${m.key}` as 'seller.health.metric.rating')}</span>
                <span className={`tabular rounded-full px-2 py-0.5 text-xs font-bold ${STATE_CLS[m.state]}`}>{m.value === null ? '–' : m.key === 'rating' ? m.value.toFixed(1) : `${(m.value * 100).toFixed(m.value < 0.1 && m.value > 0 ? 1 : 0)}%`}</span>
              </li>
            ))}
          </ul>
          <Link href={paths.sellerHealth(l)} className="link mt-2 inline-flex items-center gap-1 text-sm">{t('sellerSite.details')}<ArrowRight className="size-4 rtl:rotate-180" aria-hidden /></Link>
        </section>
        <section className="card p-4 sm:p-5" aria-labelledby="best-h">
          <h2 id="best-h" className="font-bold">{t('sellerSite.bestWeek')}</h2>
          {d.top && d.top.items.length === 0 && <p className="mt-4 text-sm text-ink-500">{t('sellerSite.noSalesWeek')}</p>}
          <ol className="mt-2 divide-y divide-ink-100">
            {(d.top?.items ?? []).map((x, i) => (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-xs font-bold text-ink-700">{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-ink-900">{x.name}</span><span className="tabular block text-xs text-ink-500">{t('sellerSite.soldLine', { n: x.units, total: money(x.gmvMinor) })}</span></span>
              </li>
            ))}
          </ol>
        </section>
        <section className="card p-4 sm:p-5" aria-labelledby="quick-h">
          <h2 id="quick-h" className="font-bold">{t('sellerSite.quick')}</h2>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {[
              { href: paths.sellerNewProduct(l), label: t('seller.home.addProduct'), Icon: Plus },
              { href: paths.sellerBulk(l), label: t('sellerSite.qBulk'), Icon: FileSpreadsheet },
              { href: paths.sellerCoupons(l), label: t('seller.nav.coupons'), Icon: TicketPercent },
              { href: paths.sellerStore(l), label: t('seller.nav.store'), Icon: Store },
            ].map(({ href, label, Icon }) => (
              <li key={href}><Link href={href} className="flex h-full flex-col gap-1.5 rounded-xl border border-ink-100 p-3 text-sm font-semibold text-ink-800 hover:border-brand-300 hover:bg-brand-50/50"><Icon className="size-5 text-brand-600" aria-hidden />{label}</Link></li>
            ))}
          </ul>
          {(p?.rejected ?? 0) > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs text-warning-600"><AlertTriangle className="size-3.5" aria-hidden />{t('sellerSite.tRejectedSub')}</p>}
        </section>
      </div>
    </div>
  );
}

/** Sales per day for 30 days as a filled line, drawn at the box's real size. */
function SalesChart({ series }: { series?: Series }) {
  const t = useT();
  const money = useMoney();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [series]); // the box exists only once the numbers are in
  if (!series) return <div className="skeleton mt-4 h-48" />;
  const pts = series.points.map((p) => Number(p.gmvMinor));
  const total = pts.reduce((a, b) => a + b, 0);
  const H = 180;
  const pad = { t: 10, b: 24 };
  const max = Math.max(1, ...pts);
  const x = (i: number) => (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * (w - 4) + 2);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(t.locale === 'ar' ? 'ar-QA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
  return (
    <div className="mt-2">
      <p className="tabular text-2xl font-extrabold tracking-tight" data-testid="sales-30">{money(String(total))}</p>
      <div ref={box} className="relative mt-2 h-[180px] w-full overflow-hidden" dir="ltr">
        {total === 0 ? (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-ink-500">{t('sellerSite.noSales')}</p>
        ) : (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="absolute inset-0" aria-hidden>
            <defs><linearGradient id="sales-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--color-brand-600)" stopOpacity="0.22" /><stop offset="1" stopColor="var(--color-brand-600)" stopOpacity="0" /></linearGradient></defs>
            {[0.5, 1].map((f) => <line key={f} x1="0" x2={w} y1={y(max * f)} y2={y(max * f)} stroke="var(--color-ink-100)" />)}
            <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="var(--color-ink-200)" />
            <path d={`${line} L${x(pts.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#sales-fill)" />
            <path d={line} fill="none" stroke="var(--color-brand-600)" strokeWidth="2.5" strokeLinejoin="round" />
            {series.points.length > 0 && [0, Math.floor((series.points.length - 1) / 2), series.points.length - 1].map((i, k) => (
              <text key={k} x={k === 0 ? 2 : k === 2 ? w - 2 : x(i)} y={H - 6} textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'} fontSize="12" fill="var(--color-ink-400)">{fmt(series.points[i].t)}</text>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
