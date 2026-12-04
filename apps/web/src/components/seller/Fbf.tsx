'use client';

import { MapPin, PackageCheck, Plus, Printer, Search, Send, Trash2, Truck, Warehouse } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { formatMoney } from '@/lib/money';
import { useToast } from '@/lib/state/toast';
import { Spinner } from '../ui/Spinner';
import { ListSkeleton, useDate } from './kit';
import { useSeller } from './SellerShell';

type Status = 'DRAFT' | 'SENT' | 'RECEIVED' | 'CANCELLED';
interface Line { variantId: string; quantity: number; received: number | null; damaged: number | null; title?: string; sku?: string; options?: string }
interface Shipment { id: string; number: string; status: Status; note: string | null; staffNote: string | null; sentAt: string | null; receivedAt: string | null; feeMinor: string; createdAt: string; units: number; lines: Line[] }
interface Overview { enrolled: boolean; feePerUnitMinor: string; address: string; ordersInProgress: number; stock: { variantId: string; title: string; sku: string; onHand: number; imageUrl: string | null }[]; shipments: Shipment[] }
interface Row { variantId: string; title: string; sku: string; options: string; imageUrl: string | null }

const TONE: Record<Status, string> = { DRAFT: 'bg-ink-100 text-ink-600', SENT: 'bg-brand-50 text-brand-700', RECEIVED: 'bg-success-50 text-success-700', CANCELLED: 'bg-ink-100 text-ink-500' };

/** Seller Central → Fulfilled by FastMoveX: send stock to FastMoveX; FastMoveX keeps it and ships the orders. */
export function SellerFbf() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const date = useDate();
  const { me } = useSeller();
  const owner = (me.access?.role ?? 'owner') === 'owner';
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState(false);
  const [label, setLabel] = useState<Shipment | null>(null);
  const load = useCallback(async () => {
    try { setData(await api<Overview>('/seller/fbf')); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); }
  }, [toast, t]);
  useEffect(() => { void load(); }, [load]);

  const money = (m: string) => formatMoney(m, 'QAR', l);
  async function act(path: string, key: string, done?: string) {
    setBusy(key);
    try { setData(await api<Overview>(path, { method: 'POST' })); if (done) toast({ tone: 'success', message: done }); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); } finally { setBusy(''); }
  }

  if (!data) return <ListSkeleton />;
  return (
    <div className="space-y-5" data-testid="seller-fbf">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.fbf.title')}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.fbf.lead')}</p>
      </div>

      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(['s1', 's2', 's3', 's4'] as const).map((k, i) => (
          <li key={k} className="card flex gap-3 p-4">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
            <p className="text-sm text-ink-700">{t(`sc.fbf.steps.${k}`)}</p>
          </li>
        ))}
      </ol>

      <div className="card flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="space-y-1 text-sm">
          <p className="flex items-center gap-2 text-ink-700"><MapPin className="size-4 text-ink-400" aria-hidden /><b>{t('sc.fbf.address')}:</b> {data.address}</p>
          <p className="flex items-center gap-2 text-ink-700"><Warehouse className="size-4 text-ink-400" aria-hidden /><b>{t('sc.fbf.feeLabel')}:</b> {t('sc.fbf.fee', { amount: money(data.feePerUnitMinor) })}</p>
        </div>
        {!data.enrolled && (owner
          ? <button type="button" className="btn-primary" disabled={!!busy} onClick={() => void act('/seller/fbf/enroll', 'enroll')} data-testid="fbf-join">{busy === 'enroll' && <Spinner />}{t('sc.fbf.join')}</button>
          : <p className="text-sm text-ink-500">{t('sc.fbf.joinOwner')}</p>)}
      </div>

      {data.enrolled && (
        <>
          {data.ordersInProgress > 0 && <p className="flex items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-sm font-medium text-brand-700"><Truck className="size-4" aria-hidden />{t('sc.fbf.inProgress', { count: data.ordersInProgress })}</p>}
          <section className="space-y-3" aria-labelledby="fbf-ship">
            <div className="flex items-center justify-between gap-3">
              <h2 id="fbf-ship" className="font-bold text-ink-900">{t('sc.fbf.shipments')}</h2>
              {!form && <button type="button" className="btn-primary" onClick={() => setForm(true)} data-testid="fbf-new"><Plus className="size-4" aria-hidden />{t('sc.fbf.newShipment')}</button>}
            </div>
            {form && <ShipmentForm onClose={() => setForm(false)} onCreated={(o) => { setData(o); setForm(false); toast({ tone: 'success', message: t('sc.fbf.created') }); }} />}
            {data.shipments.length === 0 ? <p className="card p-6 text-center text-sm text-ink-500">{t('sc.fbf.empty')}</p> : (
              <ul className="space-y-2">
                {data.shipments.map((s) => {
                  const received = s.lines.reduce((n, x) => n + (x.received ?? 0), 0);
                  const damaged = s.lines.reduce((n, x) => n + (x.damaged ?? 0), 0);
                  return (
                    <li key={s.id} className="card space-y-2 p-4" data-testid="fbf-shipment">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="flex flex-wrap items-center gap-2 font-semibold"><span dir="ltr">{s.number}</span><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[s.status]}`}>{t(`sc.fbf.status.${s.status}`)}</span></p>
                        <div className="flex flex-wrap gap-1.5">
                          {(s.status === 'DRAFT' || s.status === 'SENT') && <button type="button" className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setLabel(s)}><Printer className="size-4" aria-hidden />{t('sc.fbf.print')}</button>}
                          {s.status === 'DRAFT' && <button type="button" className="btn-primary px-3 py-1.5 text-sm" disabled={!!busy} onClick={() => void act(`/seller/fbf/shipments/${s.id}/send`, s.id, t('sc.fbf.sent'))} data-testid="fbf-send">{busy === s.id ? <Spinner /> : <Send className="size-4 rtl:-scale-x-100" aria-hidden />}{t('sc.fbf.send')}</button>}
                          {(s.status === 'DRAFT' || s.status === 'SENT') && <button type="button" className="btn-ghost px-2.5 py-1.5 text-sm text-danger-600" disabled={!!busy} onClick={() => void act(`/seller/fbf/shipments/${s.id}/cancel`, `c${s.id}`)} aria-label={t('sc.fbf.cancel')}><Trash2 className="size-4" aria-hidden /></button>}
                        </div>
                      </div>
                      <p className="text-xs text-ink-500">
                        {date(s.createdAt)} · {s.status === 'RECEIVED' ? t('sc.fbf.received', { received, units: s.units }) : t('sc.fbf.units', { count: s.units })}
                        {damaged > 0 && <span className="text-danger-600"> · {t('sc.fbf.damaged', { count: damaged })}</span>}
                        {s.status === 'RECEIVED' && BigInt(s.feeMinor) > 0n && <> · {t('sc.fbf.feeLabel')} {money(s.feeMinor)}</>}
                      </p>
                      {s.status === 'SENT' && <p className="text-xs text-ink-500">{t('sc.fbf.sentHint')}</p>}
                      {s.staffNote && <p className="rounded-lg bg-ink-25 px-3 py-2 text-xs text-ink-600">{s.staffNote}</p>}
                      <ul className="text-sm text-ink-700">{s.lines.map((x) => <li key={x.variantId} className="flex justify-between gap-2"><span className="truncate">{x.title}{x.options ? ` · ${x.options}` : ''}</span><span className="tabular shrink-0">{x.received ?? x.quantity}{x.received != null && x.received !== x.quantity ? ` / ${x.quantity}` : ''}</span></li>)}</ul>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="space-y-2" aria-labelledby="fbf-stock">
            <h2 id="fbf-stock" className="font-bold text-ink-900">{t('sc.fbf.stock')}</h2>
            {data.stock.length === 0 ? <p className="card p-6 text-center text-sm text-ink-500">{t('sc.fbf.stockEmpty')}</p> : (
              <ul className="card divide-y divide-ink-100">
                {data.stock.map((s) => (
                  <li key={s.variantId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="relative size-10 shrink-0 overflow-hidden rounded-md bg-ink-50">{s.imageUrl && <Image src={s.imageUrl} alt="" fill sizes="40px" className="object-contain" />}</span>
                    <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{s.title}</span><span className="text-xs text-ink-500" dir="ltr">{s.sku}</span></span>
                    <span className="tabular font-bold">{s.onHand}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {label && <BoxLabel s={label} shop={me.store?.name ?? me.businessName} address={data.address} onClose={() => setLabel(null)} />}
    </div>
  );
}

function ShipmentForm({ onClose, onCreated }: { onClose: () => void; onCreated: (o: Overview) => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Row[]>([]);
  const [lines, setLines] = useState<(Row & { quantity: string })[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const id = setTimeout(() => {
      api<{ items: Row[] }>(`/seller/inventory?${new URLSearchParams({ sort: 'sold', ...(q.trim() && { q: q.trim() }) })}`).then((r) => setFound(r.items.slice(0, 8))).catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(id);
  }, [q]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { lines: lines.map((x) => ({ variantId: x.variantId, quantity: Math.max(1, Math.round(Number(x.quantity) || 0)) })), ...(note.trim() && { note: note.trim() }) };
    setBusy(true); setError('');
    try { onCreated(await api<Overview>('/seller/fbf/shipments', { method: 'POST', body })); } catch (err) { setError(errorMessage(err, t)); setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-4 sm:p-5" data-testid="fbf-form">
      {lines.length > 0 && (
        <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
          {lines.map((x, i) => (
            <li key={x.variantId} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-1 font-medium">{x.title}</span><span className="text-xs text-ink-500" dir="ltr">{x.sku}{x.options ? ` · ${x.options}` : ''}</span></span>
              <label className="sr-only" htmlFor={`fq-${i}`}>{t('sc.fbf.qty')}</label>
              <input id={`fq-${i}`} className="input w-20 py-1.5 tabular" inputMode="numeric" dir="ltr" value={x.quantity} onChange={(e) => setLines((ls) => ls.map((y) => (y.variantId === x.variantId ? { ...y, quantity: e.target.value.replace(/[^\d]/g, '') } : y)))} data-testid="fbf-qty" />
              <button type="button" className="p-1.5 text-ink-400 hover:text-danger-600" onClick={() => setLines((ls) => ls.filter((y) => y.variantId !== x.variantId))} aria-label={t('common.remove')}><Trash2 className="size-4" aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
        <input className="input ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('sc.inv.search')} aria-label={t('sc.fbf.add')} data-testid="fbf-search" />
      </div>
      <ul className="max-h-52 divide-y divide-ink-100 overflow-y-auto rounded-xl border border-ink-100">
        {found.filter((f) => !lines.some((x) => x.variantId === f.variantId)).map((f) => (
          <li key={f.variantId}>
            <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-ink-25" onClick={() => setLines((ls) => [...ls, { ...f, quantity: '10' }])} data-testid="fbf-add">
              <span className="relative size-9 shrink-0 overflow-hidden rounded-md bg-ink-50">{f.imageUrl && <Image src={f.imageUrl} alt="" fill sizes="36px" className="object-contain" />}</span>
              <span className="min-w-0 flex-1"><span className="line-clamp-1">{f.title}</span><span className="text-xs text-ink-500" dir="ltr">{f.sku}{f.options ? ` · ${f.options}` : ''}</span></span>
              <Plus className="size-4 text-brand-600" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div>
        <label htmlFor="fbf-note" className="label">{t('sc.fbf.note')}</label>
        <input id="fbf-note" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>{t('sc.ads.cancel')}</button>
        <button type="submit" className="btn-primary" disabled={busy || !lines.length} data-testid="fbf-create">{busy ? <Spinner /> : <PackageCheck className="size-4" aria-hidden />}{t('sc.fbf.create')}</button>
      </div>
    </form>
  );
}

/** A box label to print and stick on each box: the shipment number large, the shop, the units. */
function BoxLabel({ s, shop, address, onClose }: { s: Shipment; shop: string; address: string; onClose: () => void }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:static print:bg-white print:p-0" role="dialog" aria-modal="true" aria-label={t('sc.fbf.print')}>
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 print:max-w-none print:rounded-none" id="fbf-label">
        <p className="text-sm font-semibold uppercase tracking-wide text-ink-500">{t('sc.fbf.labelTitle')}</p>
        <p className="text-4xl font-black tracking-wider" dir="ltr">{s.number}</p>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-ink-500">{t('sc.fbf.labelShop')}</dt><dd className="font-semibold">{shop}</dd>
          <dt className="text-ink-500">{t('sc.fbf.labelUnits')}</dt><dd className="font-semibold tabular">{s.units}</dd>
        </dl>
        <p className="text-xs text-ink-500">{address}</p>
        <div className="flex justify-end gap-2 print:hidden">
          <button type="button" className="btn-ghost" onClick={onClose}>{t('common.close')}</button>
          <button type="button" className="btn-primary" onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('sc.fbf.print')}</button>
        </div>
      </div>
    </div>
  );
}
