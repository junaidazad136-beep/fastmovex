'use client';

import { Megaphone, Pause, Pencil, Play, Plus, Search, X } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { decimalToMinor, formatMoney, minorToDecimalString } from '@/lib/money';
import { useToast } from '@/lib/state/toast';
import { Spinner } from '../ui/Spinner';
import { Empty, ListSkeleton } from './kit';

type Status = 'ACTIVE' | 'PAUSED' | 'ENDED' | 'STOPPED';
interface Stats { impressions: number; clicks: number; spendMinor: string; orders: number; salesMinor: string; haloOrders?: number; haloSalesMinor?: string }
interface Campaign {
  id: string; name: string; status: Status; stopReason: string | null; dailyBudgetMinor: string; bidMinor: string; currencyCode: string; keywords: string[];
  endsAt: string | null; products: { id: string; title: string }[]; today: Stats; last30: Stats; budgetUsedToday: boolean;
}
interface Page { balanceMinor: string; currencyCode: string; rules: { minBidMinor: string; maxBidMinor: string; minBudgetMinor: string; suggestedBidMinor: string[] }; items: Campaign[] }
interface Pick { id: string; title: string; imageUrl?: string | null; status?: string }

const TONE: Record<Status, string> = { ACTIVE: 'bg-success-50 text-success-700', PAUSED: 'bg-ink-100 text-ink-600', ENDED: 'bg-ink-100 text-ink-500', STOPPED: 'bg-danger-50 text-danger-600' };

/** Seller Central → Ads: sponsored products paid per click, from the shop's balance. */
export function SellerAds() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const [data, setData] = useState<Page | null>(null);
  const [form, setForm] = useState<Campaign | 'new' | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try { setData(await api<Page>('/seller/ads')); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); }
  }, [toast, t]);
  useEffect(() => { void load(); }, [load]);

  const cur = data?.currencyCode ?? 'QAR';
  const money = (m: string) => formatMoney(m, cur, l);
  async function setStatus(c: Campaign, status: 'ACTIVE' | 'PAUSED') {
    setBusy(c.id);
    try { setData(await api<Page>(`/seller/ads/${c.id}`, { method: 'PATCH', body: { status } })); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); } finally { setBusy(''); }
  }

  return (
    <div className="space-y-5" data-testid="seller-ads">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.ads.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.ads.lead')}</p>
          {data && <p className="mt-2 text-sm font-medium text-ink-700">{t('sc.ads.balance', { amount: money(data.balanceMinor) })}</p>}
        </div>
        {!form && <button type="button" className="btn-primary" onClick={() => setForm('new')} data-testid="ads-new"><Plus className="size-4" aria-hidden />{t('sc.ads.create')}</button>}
      </div>

      {form && data && <CampaignForm page={data} campaign={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={(p) => { setData(p); setForm(null); toast({ tone: 'success', message: t('sc.ads.saved') }); }} />}

      {!data ? <ListSkeleton /> : data.items.length === 0 && !form ? (
        <Empty icon={<Megaphone className="size-6" aria-hidden />} title={t('sc.ads.empty')} text={t('sc.ads.emptyText')} />
      ) : (
        <ul className="space-y-3">
          {data.items.map((c) => {
            const s = c.last30;
            const ctr = s.impressions ? `${((s.clicks / s.impressions) * 100).toFixed(1)}%` : '—';
            const acos = BigInt(s.salesMinor) > 0n ? `${((Number(s.spendMinor) / Number(s.salesMinor)) * 100).toFixed(0)}%` : '—';
            return (
              <li key={c.id} className="card space-y-3 p-4" data-testid="ads-row">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-ink-900">{c.name}<span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[c.status]}`}>{t(`sc.ads.status.${c.status}`)}</span></p>
                    <p className="mt-0.5 text-xs text-ink-500">{t('sc.ads.perDay', { amount: money(c.dailyBudgetMinor) })} · {t('sc.ads.perClick', { amount: money(c.bidMinor) })} · {c.products.map((p) => p.title).join(', ')}</p>
                    {c.status === 'STOPPED' && c.stopReason && <p className="mt-1 text-xs text-danger-600">{c.stopReason}</p>}
                    {c.status === 'ACTIVE' && c.budgetUsedToday && <p className="mt-1 text-xs font-medium text-warning-600">{t('sc.ads.budgetHit')}</p>}
                  </div>
                  <div className="flex gap-1.5">
                    {c.status === 'ACTIVE' && <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={!!busy} onClick={() => void setStatus(c, 'PAUSED')} data-testid="ads-pause">{busy === c.id ? <Spinner /> : <Pause className="size-4" aria-hidden />}{t('sc.ads.pause')}</button>}
                    {c.status === 'PAUSED' && <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={!!busy} onClick={() => void setStatus(c, 'ACTIVE')}>{busy === c.id ? <Spinner /> : <Play className="size-4" aria-hidden />}{t('sc.ads.resume')}</button>}
                    {c.status !== 'STOPPED' && <button type="button" className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setForm(c)}><Pencil className="size-4" aria-hidden />{t('sc.ads.edit')}</button>}
                  </div>
                </div>
                <dl className="grid grid-cols-3 gap-2 rounded-xl bg-ink-25 p-3 text-center sm:grid-cols-7">
                  {([['impressions', s.impressions], ['clicks', s.clicks], ['ctr', ctr], ['spend', money(s.spendMinor)], ['orders', s.orders], ['sales', money(s.salesMinor)], ['acos', acos]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-[11px] font-medium text-ink-500">{t(`sc.ads.stats.${k}`)}</dt><dd className="tabular text-sm font-bold text-ink-900">{v}</dd></div>
                  ))}
                </dl>
                {BigInt(s.haloSalesMinor ?? '0') > 0n && <p className="text-xs font-medium text-success-700" data-testid="ads-halo">{t.plural('sc.ads.halo', s.haloOrders ?? 0, { amount: money(s.haloSalesMinor!) })}</p>}
                <p className="text-[11px] text-ink-400">{t('sc.ads.last30')} · {t('sc.ads.today')}: {c.today.clicks} {t('sc.ads.stats.clicks').toLowerCase()}, {money(c.today.spendMinor)}</p>
              </li>
            );
          })}
        </ul>
      )}

      {data && (
        <section className="card space-y-2 p-4 text-sm text-ink-600" aria-labelledby="ads-how">
          <h2 id="ads-how" className="font-semibold text-ink-900">{t('sc.ads.how')}</h2>
          <p>1. {t('sc.ads.how1')}</p>
          <p>2. {t('sc.ads.how2', { min: money(data.rules.minBidMinor) })}</p>
          <p>3. {t('sc.ads.how3')}</p>
          <p className="text-xs text-ink-400">{t('sc.ads.salesNote')}</p>
        </section>
      )}
    </div>
  );
}

function CampaignForm({ page, campaign, onClose, onSaved }: { page: Page; campaign: Campaign | null; onClose: () => void; onSaved: (p: Page) => void }) {
  const t = useT();
  const l = t.locale;
  const cur = page.currencyCode;
  const money = (m: string) => formatMoney(m, cur, l);
  const [name, setName] = useState(campaign?.name ?? '');
  const [picked, setPicked] = useState<Pick[]>(campaign?.products ?? []);
  const [budget, setBudget] = useState(minorToDecimalString(campaign?.dailyBudgetMinor ?? '2000', 2));
  const [bid, setBid] = useState(minorToDecimalString(campaign?.bidMinor ?? page.rules.suggestedBidMinor[0], 2));
  const [keywords, setKeywords] = useState((campaign?.keywords ?? []).join(', '));
  const [ends, setEnds] = useState(campaign?.endsAt ? campaign.endsAt.slice(0, 10) : '');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Pick[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const id = setTimeout(() => {
      api<{ items: Pick[] }>(`/seller/products?${new URLSearchParams({ status: 'ACTIVE', limit: '8', ...(q.trim() && { q: q.trim() }) })}`).then((r) => setFound(r.items)).catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(id);
  }, [q]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const b = decimalToMinor(budget, 2);
    const c = decimalToMinor(bid, 2);
    if (!b || !c) { setError(t('seller.form.invalidPrice')); return; }
    setBusy(true); setError('');
    const body = {
      name: name.trim(), productIds: picked.map((p) => p.id), dailyBudgetMinor: b, bidMinor: c,
      keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
      ...(ends ? { endsAt: new Date(`${ends}T23:59:00`).toISOString() } : campaign ? { endsAt: null } : {}),
    };
    try { onSaved(await api<Page>(campaign ? `/seller/ads/${campaign.id}` : '/seller/ads', { method: campaign ? 'PATCH' : 'POST', body })); }
    catch (err) { setError(errorMessage(err, t)); setBusy(false); }
  }

  const ready = name.trim().length >= 2 && picked.length > 0 && !!budget && !!bid;
  return (
    <form onSubmit={save} className="card space-y-4 p-4 sm:p-5" data-testid="ads-form">
      <div>
        <label htmlFor="ad-name" className="label">{t('sc.ads.name')}</label>
        <input id="ad-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('sc.ads.namePh')} required />
      </div>
      <div>
        <p className="label">{t('sc.ads.products')}</p>
        {picked.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {picked.map((p) => (
              <li key={p.id} className="flex items-center gap-1 rounded-full bg-brand-50 py-1 pe-1 ps-3 text-sm text-brand-700">
                <span className="max-w-56 truncate">{p.title}</span>
                <button type="button" onClick={() => setPicked((x) => x.filter((y) => y.id !== p.id))} className="flex size-6 items-center justify-center rounded-full hover:bg-brand-100" aria-label={`${t('common.remove')} ${p.title}`}><X className="size-3.5" aria-hidden /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input className="input ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sc.ads.pick')} aria-label={t('sc.ads.pick')} data-testid="ads-pick" />
        </div>
        <ul className="mt-2 max-h-56 divide-y divide-ink-100 overflow-y-auto rounded-xl border border-ink-100">
          {found.filter((f) => !picked.some((p) => p.id === f.id)).map((f) => (
            <li key={f.id}>
              <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-ink-25" onClick={() => setPicked((x) => [...x, { id: f.id, title: f.title }])} data-testid="ads-pick-item">
                <span className="relative size-9 shrink-0 overflow-hidden rounded-md bg-ink-50">{f.imageUrl && <Image src={f.imageUrl} alt="" fill sizes="36px" className="object-contain" />}</span>
                <span className="line-clamp-1 flex-1">{f.title}</span><Plus className="size-4 text-brand-600" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">{t('sc.ads.productsHint')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="ad-budget" className="label">{t('sc.ads.budget', { currency: cur })}</label>
          <input id="ad-budget" className="input tabular" inputMode="decimal" dir="ltr" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ''))} data-testid="ads-budget" />
          <p className="hint">{t('sc.ads.budgetHint', { min: money(page.rules.minBudgetMinor) })}</p>
        </div>
        <div>
          <label htmlFor="ad-bid" className="label">{t('sc.ads.bid', { currency: cur })}</label>
          <input id="ad-bid" className="input tabular" inputMode="decimal" dir="ltr" value={bid} onChange={(e) => setBid(e.target.value.replace(/[^\d.]/g, ''))} data-testid="ads-bid" />
          <p className="hint">{t('sc.ads.bidHint', { low: money(page.rules.suggestedBidMinor[0]), high: money(page.rules.suggestedBidMinor[1]) })}</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <div>
          <label htmlFor="ad-words" className="label">{t('sc.ads.keywords')}</label>
          <input id="ad-words" className="input" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="iphone case, cover" />
          <p className="hint">{t('sc.ads.keywordsHint')}</p>
        </div>
        <div>
          <label htmlFor="ad-ends" className="label">{t('sc.ads.ends')}</label>
          <input id="ad-ends" type="date" className="input" value={ends} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setEnds(e.target.value)} />
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>{t('sc.ads.cancel')}</button>
        <button type="submit" className="btn-primary" disabled={busy || !ready} data-testid="ads-save">{busy && <Spinner />}{t('sc.ads.save')}</button>
      </div>
    </form>
  );
}
