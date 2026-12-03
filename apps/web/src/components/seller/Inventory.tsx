'use client';

import { AlertTriangle, Boxes, ExternalLink, Plus, Search, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { decimalToMinor, formatMoney, minorToDecimalString } from '@/lib/money';
import { useShop } from '@/lib/state/shop';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { Empty, Tabs } from './kit';
import { useSeller } from './SellerShell';
import { ScanButton } from './Scan';

const FILTERS = ['all', 'low', 'out', 'inactive'] as const;
type Filter = (typeof FILTERS)[number];
const SORTS = ['stock', 'cover', 'sold', 'title'] as const;
type Sort = (typeof SORTS)[number];

interface Row {
  variantId: string; productId: string; title: string; status: string; sku: string; barcode: string | null; options: string; active: boolean;
  priceMinor: string; compareAtMinor: string | null; currencyCode: string; onHand: number; reserved: number; available: number; threshold: number;
  sold30: number; daysLeft: number | null; restock: number; imageUrl: string | null; tracksExpiry: boolean;
}
interface Page { items: Row[]; counts: Record<Filter, number>; nextOffset: number | null }
interface Edit { onHand?: string; price?: string; threshold?: string }

/**
 * Seller Central → Inventory (Amazon's "Manage inventory"): every product option in one table, stock and price edited
 * in place and saved together, with what sold in 30 days, how long the stock lasts at that pace, and how much to add.
 */
export function SellerInventory() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { market } = useShop();
  const mu = market.currency.minorUnits;
  const { reloadSummary } = useSeller();
  const filter = (FILTERS as readonly string[]).includes(params.get('filter') ?? '') ? (params.get('filter') as Filter) : 'all';
  const [sort, setSort] = useState<Sort>('stock');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [term, setTerm] = useState(q);
  const [data, setData] = useState<Page | null>(null);
  const [more, setMore] = useState(false);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const dirty = Object.keys(edits).length;
  const dirtyRef = useRef(0);
  dirtyRef.current = dirty;

  useEffect(() => { const id = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(id); }, [q]);
  const load = useCallback(async (offset = 0) => {
    const qs = new URLSearchParams({ filter, sort, ...(term && { q: term }), ...(offset && { offset: String(offset) }) });
    try {
      const r = await api<Page>(`/seller/inventory?${qs}`);
      setData((x) => (offset && x ? { ...r, items: [...x.items, ...r.items] } : r));
    } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); setData((x) => x ?? { items: [], counts: { all: 0, low: 0, out: 0, inactive: 0 }, nextOffset: null }); }
  }, [filter, sort, term, toast, t]);
  useEffect(() => { setData(null); void load(); }, [load]);

  // unsaved edits: ask before the tab closes
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const setFilter = (f: Filter) => {
    if (dirty && !window.confirm(t('sc.inv.leave'))) return;
    setEdits({}); setErrors({});
    const next = new URLSearchParams(params.toString());
    if (f === 'all') next.delete('filter'); else next.set('filter', f);
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  const edit = (id: string, patch: Edit, row: Row) => {
    setErrors(({ [id]: _, ...rest }) => rest);
    setEdits((x) => {
      const e = { ...x[id], ...patch };
      // back to what is saved: not a change any more
      if (e.onHand !== undefined && Number(e.onHand) === row.onHand) delete e.onHand;
      if (e.price !== undefined && decimalToMinor(e.price, mu) === row.priceMinor) delete e.price;
      if (e.threshold !== undefined && Number(e.threshold) === row.threshold) delete e.threshold;
      const { [id]: _, ...rest } = x;
      return Object.keys(e).length ? { ...rest, [id]: e } : rest;
    });
  };

  async function save() {
    if (!data) return;
    const rows = new Map(data.items.map((r) => [r.variantId, r]));
    const bad: Record<string, string> = {};
    const changes = Object.entries(edits).map(([variantId, e]) => {
      const r = rows.get(variantId)!;
      const price = e.price !== undefined ? decimalToMinor(e.price, mu) : undefined;
      if (e.price !== undefined && (!price || BigInt(price) <= 0n)) bad[variantId] = t('sc.inv.invalidPrice');
      return {
        variantId,
        ...(e.onHand !== undefined && { onHand: Math.max(0, Math.round(Number(e.onHand) || 0)), onHandWas: r.onHand }),
        ...(price && { priceMinor: price }),
        ...(e.threshold !== undefined && { lowStockThreshold: Math.max(0, Math.round(Number(e.threshold) || 0)) }),
      };
    });
    if (Object.keys(bad).length) { setErrors(bad); return; }
    setSaving(true);
    try {
      const r = await api<{ saved: number; failed: number; results: { variantId: string; ok: boolean; error?: string }[] }>('/seller/inventory', { method: 'POST', body: { changes } });
      const failed = Object.fromEntries(r.results.filter((x) => !x.ok).map((x) => [x.variantId, x.error ?? '']));
      setErrors(failed);
      setEdits((x) => Object.fromEntries(Object.entries(x).filter(([id]) => failed[id] !== undefined)));
      toast(r.failed ? { tone: 'error', message: t('sc.inv.partly', { saved: r.saved, failed: r.failed }) } : { tone: 'success', message: t('sc.inv.saved') });
      await load();
      void reloadSummary();
    } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); } finally { setSaving(false); }
  }

  const money = (m: string, c: string) => formatMoney(m, c, l);
  const counts = data?.counts;

  return (
    <div className={`space-y-4 ${dirty ? 'pb-24' : ''}`} data-testid="seller-inventory">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.inv.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.inv.lead')}</p>
        </div>
        <Link href={paths.sellerNewProduct(l)} className="btn-secondary"><Plus className="size-4" aria-hidden />{t('sc.inv.addProduct')}</Link>
      </div>

      <Tabs tabs={FILTERS} value={filter} onChange={setFilter} label={(k) => `${t(`sc.inv.tabs.${k}`)}${counts && k === 'all' ? ` · ${counts.all}` : ''}`} counts={counts ? { low: counts.low, out: counts.out, inactive: counts.inactive } : {}} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input type="search" className="input ps-9 pe-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sc.inv.search')} aria-label={t('sc.inv.search')} data-testid="inv-search" />
          {q && <button type="button" onClick={() => setQ('')} className="absolute end-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-400 hover:bg-ink-100" aria-label={t('common.clear')}><X className="size-4" aria-hidden /></button>}
        </div>
        <ScanButton onCode={(code) => setQ(code)} />
        <label className="flex items-center gap-2 text-sm text-ink-600">
          <span className="max-sm:sr-only">{t('sc.inv.sortLabel')}</span>
          <select className="input w-auto py-2" value={sort} onChange={(e) => setSort(e.target.value as Sort)} data-testid="inv-sort">
            {SORTS.map((s) => <option key={s} value={s}>{t(`sc.inv.sort.${s}`)}</option>)}
          </select>
        </label>
      </div>

      {!data ? <div className="space-y-2" aria-busy="true">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-16 rounded-xl" />)}</div> : data.items.length === 0 ? (
        <Empty icon={<Boxes className="size-6" aria-hidden />} title={t(`sc.inv.empty.${filter}`)} text={filter === 'all' ? t('sc.inv.emptyText') : undefined} />
      ) : (
        <>
          {/* desktop: a table */}
          <div className="card hidden overflow-x-auto p-0 lg:block">
            <table className="w-full text-sm">
              <thead className="bg-ink-25 text-start text-xs font-semibold text-ink-500">
                <tr>
                  <th className="px-4 py-2.5 text-start">{t('sc.inv.cols.product')}</th>
                  <th className="px-3 py-2.5 text-start">{t('sc.inv.cols.stock')}</th>
                  <th className="px-3 py-2.5 text-start">{t('sc.inv.cols.price')}</th>
                  <th className="px-3 py-2.5 text-end">{t('sc.inv.cols.sold')}</th>
                  <th className="px-3 py-2.5 text-start">{t('sc.inv.cols.left')}</th>
                  <th className="px-3 py-2.5 text-start" title={t('sc.inv.alertHint')}>{t('sc.inv.cols.alert')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.items.map((r) => <RowView key={r.variantId} r={r} e={edits[r.variantId]} err={errors[r.variantId]} onEdit={(p) => edit(r.variantId, p, r)} money={money} mu={mu} layout="table" />)}
              </tbody>
            </table>
          </div>
          {/* phone: one card per option */}
          <ul className="space-y-2 lg:hidden">
            {data.items.map((r) => <RowView key={r.variantId} r={r} e={edits[r.variantId]} err={errors[r.variantId]} onEdit={(p) => edit(r.variantId, p, r)} money={money} mu={mu} layout="card" />)}
          </ul>
          {data.nextOffset !== null && (
            <div className="flex justify-center">
              <button type="button" className="btn-secondary" disabled={more} onClick={async () => { setMore(true); await load(data.nextOffset!); setMore(false); }}>{more && <Spinner className="size-4" />}{t('seller.more')}</button>
            </div>
          )}
        </>
      )}

      {dirty > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgb(0_0_0/0.08)] backdrop-blur pb-[calc(0.75rem+env(safe-area-inset-bottom))]" data-testid="inv-savebar">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink-800">{t('sc.inv.changes', { count: dirty })}</p>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost" disabled={saving} onClick={() => { setEdits({}); setErrors({}); }}>{t('sc.inv.discard')}</button>
              <button type="button" className="btn-primary" disabled={saving} onClick={() => void save()} data-testid="inv-save">{saving && <Spinner />}{t('sc.inv.save')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RowView({ r, e, err, onEdit, money, mu, layout }: {
  r: Row; e?: Edit; err?: string; onEdit: (p: Edit) => void; money: (m: string, c: string) => string; mu: number; layout: 'table' | 'card';
}) {
  const t = useT();
  const l = t.locale;
  const onHand = e?.onHand ?? String(r.onHand);
  const price = e?.price ?? minorToDecimalString(r.priceMinor, mu);
  const threshold = e?.threshold ?? String(r.threshold);
  const out = r.active && r.available <= 0;
  const low = r.active && !out && r.available <= r.threshold;
  const live = r.status === 'ACTIVE';
  const changed = (k: keyof Edit) => (e?.[k] !== undefined ? 'border-brand-500 bg-brand-50/40 ring-1 ring-brand-500' : '');

  const product = (
    <div className="flex min-w-0 items-center gap-3">
      <span className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-ink-100 bg-ink-50">
        {r.imageUrl && <Image src={r.imageUrl} alt="" fill sizes="48px" className="object-contain" />}
      </span>
      <div className="min-w-0">
        <Link href={paths.sellerProduct(l, r.productId)} className="line-clamp-2 font-medium text-ink-900 hover:text-brand-700">{r.title}</Link>
        <p className="truncate text-xs text-ink-500"><span className="font-mono" dir="ltr">{r.sku}</span>{r.options ? ` · ${r.options}` : ''}</p>
        <div className="mt-0.5 flex flex-wrap gap-1">
          {!r.active && <span className="rounded bg-ink-100 px-1.5 text-[11px] font-semibold text-ink-600">{t('sc.inv.off')}</span>}
          {r.active && !live && <span className="rounded bg-ink-100 px-1.5 text-[11px] font-semibold text-ink-600">{t('sc.inv.notLive')}</span>}
          {out && <span className="rounded bg-danger-50 px-1.5 text-[11px] font-semibold text-danger-600">{t('sc.inv.tabs.out')}</span>}
          {low && <span className="rounded bg-warning-50 px-1.5 text-[11px] font-semibold text-warning-600">{t('sc.inv.tabs.low')}</span>}
        </div>
      </div>
    </div>
  );
  const stock = r.tracksExpiry ? (
    <div>
      <p className="tabular font-semibold">{r.onHand}</p>
      <Link href={paths.sellerProduct(l, r.productId)} className="text-xs text-brand-700 hover:underline">{t('sc.inv.expiry')}</Link>
    </div>
  ) : (
    <div>
      <input className={`input w-24 py-1.5 tabular ${changed('onHand')}`} inputMode="numeric" dir="ltr" value={onHand} aria-label={`${t('sc.inv.cols.stock')}: ${r.title} ${r.options}`}
        onChange={(ev) => onEdit({ onHand: ev.target.value.replace(/[^\d]/g, '') })} data-testid="inv-stock" />
      {r.reserved > 0 && <p className="mt-0.5 text-[11px] text-ink-500">{t('sc.inv.reserved', { count: r.reserved })}</p>}
    </div>
  );
  const priceBox = (
    <div className="relative">
      <input className={`input w-28 py-1.5 tabular ${changed('price')}`} inputMode="decimal" dir="ltr" value={price} aria-label={`${t('sc.inv.cols.price')} (${r.currencyCode}): ${r.title} ${r.options}`}
        onChange={(ev) => onEdit({ price: ev.target.value.replace(/[^\d.]/g, '') })} data-testid="inv-price" />
      {r.compareAtMinor && <p className="mt-0.5 text-[11px] text-ink-400 line-through">{money(r.compareAtMinor, r.currencyCode)}</p>}
    </div>
  );
  const lasts = r.daysLeft === null ? <span className="text-xs text-ink-400">{t('sc.inv.noSales')}</span> : (
    <div>
      <p className={`tabular text-sm font-medium ${r.daysLeft <= 7 ? 'text-danger-600' : r.daysLeft <= 14 ? 'text-warning-600' : 'text-ink-700'}`}>{t('sc.inv.days', { count: r.daysLeft })}</p>
      {r.restock > 0 && !r.tracksExpiry && (
        <button type="button" className="mt-0.5 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100" title={t('sc.inv.restockHint')}
          onClick={() => onEdit({ onHand: String(Number(onHand || 0) + r.restock) })} data-testid="inv-restock">{t('sc.inv.restock', { count: r.restock })}</button>
      )}
    </div>
  );
  const alert = <input className={`input w-20 py-1.5 tabular ${changed('threshold')}`} inputMode="numeric" dir="ltr" value={threshold} title={t('sc.inv.alertHint')} aria-label={`${t('sc.inv.cols.alert')}: ${r.title}`} onChange={(ev) => onEdit({ threshold: ev.target.value.replace(/[^\d]/g, '') })} />;
  const errLine = err && <p className="flex items-start gap-1.5 text-xs font-medium text-danger-600" role="alert"><AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />{err}</p>;

  if (layout === 'table') {
    return (
      <>
        <tr className={err ? 'bg-danger-50/40' : e ? 'bg-brand-50/30' : ''} data-testid="inv-row">
          <td className="max-w-80 px-4 py-2.5">{product}</td>
          <td className="px-3 py-2.5 align-top">{stock}</td>
          <td className="px-3 py-2.5 align-top">{priceBox}</td>
          <td className="tabular px-3 py-2.5 text-end align-top font-medium">{r.sold30}</td>
          <td className="px-3 py-2.5 align-top">{lasts}</td>
          <td className="px-3 py-2.5 align-top">{alert}</td>
        </tr>
        {err && <tr><td colSpan={6} className="bg-danger-50/40 px-4 pb-2.5">{errLine}</td></tr>}
      </>
    );
  }
  return (
    <li className={`card space-y-3 p-3 ${err ? 'ring-1 ring-danger-600' : e ? 'ring-1 ring-brand-500' : ''}`} data-testid="inv-row">
      <div className="flex items-start justify-between gap-2">{product}<Link href={paths.sellerProduct(l, r.productId)} className="shrink-0 p-1 text-ink-400 hover:text-brand-700" aria-label={t('sc.inv.edit')}><ExternalLink className="size-4" aria-hidden /></Link></div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1 text-[11px] font-semibold text-ink-500">{t('sc.inv.cols.stock')}</p>{stock}</div>
        <div><p className="mb-1 text-[11px] font-semibold text-ink-500">{t('sc.inv.cols.price')} ({r.currencyCode})</p>{priceBox}</div>
        <div><p className="mb-1 text-[11px] font-semibold text-ink-500">{t('sc.inv.cols.sold')}</p><p className="tabular font-medium">{r.sold30}</p></div>
        <div><p className="mb-1 text-[11px] font-semibold text-ink-500">{t('sc.inv.cols.left')}</p>{lasts}</div>
      </div>
      {errLine}
    </li>
  );
}

