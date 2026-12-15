'use client';

import { ImagePlus, Languages, Minus, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import type { CategoryNode } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { decimalToMinor, minorToDecimalString } from '@/lib/money';
import { useShop } from '@/lib/state/shop';
import { useToast } from '@/lib/state/toast';
import { paths, pick } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { Field } from './BecomeSeller';
import { BarcodeLookup } from './BarcodeLookup';
import { CategoryPicker } from './CategoryPicker';
import { EarningsHint } from './Earnings';
import { SizeChartPicker } from './SizeChartPicker';
import { PRODUCT_TONE } from './Products';
import type { SellerProductDetail } from './types';

/** "PowerCore 20000" → "POWERCORE-20000-7K2Q": a readable code the seller can keep or change. */
export function suggestSku(title: string, rand = Math.random): string {
  const words = title.toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const tail = Array.from({ length: 4 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(rand() * 32)]).join('');
  return [...words.map((w) => w.slice(0, 10)), tail].join('-').slice(0, 64);
}

interface Basics { title: string; titleAr: string; shortDescription: string; shortDescriptionAr: string; brandId: string; categoryId: string; description: string; descriptionAr: string; warrantyMonths: string; returnPolicyDays: string; sizeChartId: string; multiBuyMinQty: string; multiBuyPercent: string }

/** Brands a seller can pick (FastMoveX adds new ones on request). */
function useBrands() {
  const [list, setList] = useState<{ id: string; label: string }[]>([]);
  const t = useT();
  useEffect(() => {
    api<{ id: string; name: string; nameAr: string | null }[]>('/brands')
      .then((rows) => setList(rows.map((b) => ({ id: b.id, label: pick(t.locale, b.name, b.nameAr) }))))
      .catch(() => setList([]));
  }, [t.locale]);
  return list;
}
const intOrUndefined = (v: string) => (v.trim() === '' ? undefined : Math.max(0, Math.round(Number(v))));

/** The small "Auto-translated" mark next to a field the machine wrote. */
function AutoBadge() {
  const t = useT();
  return (
    <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 align-middle text-[11px] font-semibold text-brand-700" data-testid="auto-badge">
      <Languages className="size-3" aria-hidden />{t('seller.form.autoBadge')}
    </span>
  );
}

/**
 * Sellers may write in either language: the API writes the other one (see the API's translation module) and remembers
 * which fields it wrote (`auto`). Those fields show a mark; editing one makes it the seller's own.
 */
function BasicsFields({ f, setF, auto = [] }: { f: Basics; setF: (f: Basics) => void; auto?: string[] }) {
  const t = useT();
  const brands = useBrands();
  const set = (k: keyof Basics) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const label = (k: keyof Basics, text: string) => <>{text}{auto.includes(k) && <AutoBadge />}</>;
  /** under an Arabic box: "we write it for you" while empty, "your words are kept" once the machine wrote it */
  const arHint = (k: keyof Basics) => (auto.includes(k) ? t('seller.form.autoKept') : f[k].trim() ? undefined : t('seller.form.autoEmpty'));
  const enHint = (k: keyof Basics) => (auto.includes(k) ? t('seller.form.autoKept') : undefined);
  return (
    <div className="space-y-3">
      <Field id="pf-title" label={label('title', t('seller.form.titleEn'))} hint={enHint('title') ?? t('seller.form.anyLanguage')}><input id="pf-title" className="input" required minLength={3} maxLength={200} value={f.title} onChange={set('title')} /></Field>
      <Field id="pf-title-ar" label={label('titleAr', t('seller.form.titleAr'))} hint={arHint('titleAr')}><input id="pf-title-ar" className="input" dir="rtl" maxLength={200} value={f.titleAr} onChange={set('titleAr')} /></Field>
      <Field id="pf-short" label={label('shortDescription', t('seller.form.shortLine'))} hint={enHint('shortDescription') ?? t('seller.form.shortLineHint')}><input id="pf-short" className="input" maxLength={300} value={f.shortDescription} onChange={set('shortDescription')} /></Field>
      <Field id="pf-short-ar" label={label('shortDescriptionAr', t('seller.form.shortLineAr'))} hint={arHint('shortDescriptionAr')}><input id="pf-short-ar" className="input" dir="rtl" maxLength={300} value={f.shortDescriptionAr} onChange={set('shortDescriptionAr')} /></Field>
      <Field id="pf-brand" label={t('seller.form.brand')} hint={t('seller.form.brandHint')}>
        <select id="pf-brand" className="input" value={f.brandId} onChange={set('brandId')}>
          <option value="">{t('seller.form.noBrand')}</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </Field>
      <Field id="pf-cat" label={t('seller.form.category')}>
        <CategoryPicker id="pf-cat" value={f.categoryId} onChange={(categoryId) => setF({ ...f, categoryId })} />
      </Field>
      <Field id="pf-desc" label={label('description', t('seller.form.description'))} hint={enHint('description')}><textarea id="pf-desc" className="input min-h-28" maxLength={10000} value={f.description} onChange={set('description')} /></Field>
      <Field id="pf-desc-ar" label={label('descriptionAr', t('seller.form.descriptionAr'))} hint={arHint('descriptionAr')}><textarea id="pf-desc-ar" className="input min-h-28" dir="rtl" maxLength={10000} value={f.descriptionAr} onChange={set('descriptionAr')} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="pf-warranty" label={t('seller.form.warranty')}><input id="pf-warranty" className="input" inputMode="numeric" value={f.warrantyMonths} onChange={set('warrantyMonths')} /></Field>
        <Field id="pf-return" label={t('seller.form.returnDays')}><input id="pf-return" className="input" inputMode="numeric" value={f.returnPolicyDays} onChange={set('returnPolicyDays')} /></Field>
      </div>
      <SizeChartPicker value={f.sizeChartId} onChange={(sizeChartId) => setF({ ...f, sizeChartId })} />
      {/* "Buy 2, save 10%": seller-funded, shown on the card, the product page and the cart */}
      <fieldset className="rounded-xl border border-ink-100 p-3" data-testid="pf-multibuy">
        <legend className="px-1 text-sm font-semibold text-ink-800">{t('seller.form.multiBuy')}</legend>
        <p className="mb-2 text-xs text-ink-500">{t('seller.form.multiBuyHint')}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field id="pf-mb-qty" label={t('seller.form.multiBuyQty')}>
            <select id="pf-mb-qty" className="input" value={f.multiBuyMinQty} onChange={(e) => setF({ ...f, multiBuyMinQty: e.target.value, multiBuyPercent: e.target.value ? f.multiBuyPercent || '10' : '' })}>
              <option value="">{t('seller.form.multiBuyOff')}</option>
              {[2, 3, 4, 5, 6, 10].map((n) => <option key={n} value={n}>{n}+</option>)}
            </select>
          </Field>
          <Field id="pf-mb-pct" label={t('seller.form.multiBuyPercent')}>
            <input id="pf-mb-pct" className="input" inputMode="numeric" disabled={!f.multiBuyMinQty} value={f.multiBuyPercent} onChange={(e) => setF({ ...f, multiBuyPercent: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder="10" />
          </Field>
        </div>
      </fieldset>
    </div>
  );
}

const basicsBody = (f: Basics) => ({
  title: f.title.trim(), categoryId: f.categoryId,
  ...(f.titleAr.trim() && { titleAr: f.titleAr.trim() }),
  shortDescription: f.shortDescription.trim(), shortDescriptionAr: f.shortDescriptionAr.trim(),
  brandId: f.brandId || null,
  sizeChartId: f.sizeChartId || null,
  description: f.description, descriptionAr: f.descriptionAr,
  ...(intOrUndefined(f.warrantyMonths) !== undefined && { warrantyMonths: Math.min(120, intOrUndefined(f.warrantyMonths)!) }),
  ...(intOrUndefined(f.returnPolicyDays) !== undefined && { returnPolicyDays: Math.min(90, intOrUndefined(f.returnPolicyDays)!) }),
  // both or neither (off = remove the offer)
  ...(f.multiBuyMinQty && intOrUndefined(f.multiBuyPercent)
    ? { multiBuyMinQty: Number(f.multiBuyMinQty), multiBuyPercent: Math.min(50, Math.max(1, intOrUndefined(f.multiBuyPercent)!)) }
    : { multiBuyMinQty: null, multiBuyPercent: null }),
});

interface AiDraft { title: string; titleAr: string; shortDescription: string; shortDescriptionAr: string; description: string; descriptionAr: string; categoryId: string | null; brandId: string | null; unclear: boolean }

/**
 * "Fill from photos": 1–3 photos go to the API, which asks the AI for a title, description and category. Nothing is saved
 * here and the price is never guessed; the seller checks the form. The photos are kept and added when the product is saved.
 */
function AiFill({ files, setFiles, onDraft }: { files: File[]; setFiles: (f: File[]) => void; onDraft: (d: AiDraft) => void }) {
  const t = useT();
  const [status, setStatus] = useState<{ enabled: boolean; maxPhotos: number; usedToday: number; dailyLimit: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  useEffect(() => { api<typeof status>('/seller/products/ai-draft/status').then(setStatus).catch(() => setStatus(null)); }, []);
  if (!status?.enabled) return null;
  const max = status.maxPhotos;
  const left = Math.max(0, status.dailyLimit - status.usedToday);

  async function run() {
    if (!files.length) return;
    setBusy(true); setNote(null);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      const d = await api<AiDraft>('/seller/products/ai-draft', { method: 'POST', body: fd });
      setStatus((x) => (x ? { ...x, usedToday: x.usedToday + 1 } : x));
      if (d.unclear) { setNote({ tone: 'warn', text: t('seller.form.ai.unclear') }); return; }
      onDraft(d);
      setNote({ tone: 'ok', text: d.categoryId ? t('seller.form.ai.done') : `${t('seller.form.ai.done')} ${t('seller.form.ai.noCategory')}` });
    } catch (err) { setNote({ tone: 'error', text: errorMessage(err, t) }); } finally { setBusy(false); }
  }

  return (
    <section className="card space-y-3 p-4 sm:p-5" data-testid="ai-fill">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Sparkles className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t('seller.form.ai.title')}</h2>
          <p className="hint">{t('seller.form.ai.hint')}</p>
        </div>
      </div>
      {files.length > 0 && (
        <ul className="grid grid-cols-3 gap-2">
          {previews.map((u, i) => (
            <li key={u} className="relative aspect-square overflow-hidden rounded-xl bg-ink-50">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={u} alt="" className="size-full object-cover" />
              <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute end-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/55 text-white" aria-label={t('seller.form.ai.remove')}><X className="size-4" aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-secondary flex-1" disabled={busy} onClick={() => input.current?.click()} data-testid="ai-pick"><ImagePlus className="size-4" aria-hidden />{files.length ? t('seller.form.ai.retake') : t('seller.form.ai.pick')}</button>
        <button type="button" className="btn-primary flex-1" disabled={busy || !files.length || left <= 0} onClick={() => void run()} data-testid="ai-run">{busy ? <Spinner /> : <Sparkles className="size-4" aria-hidden />}{busy ? t('seller.form.ai.working') : t('seller.form.ai.run')}</button>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-hidden data-testid="ai-input"
        onChange={(e) => { const picked = [...(e.target.files ?? [])].slice(0, max); e.target.value = ''; if (picked.length) { setFiles(picked); setNote(null); } }} />
      {note && <p role="status" className={`rounded-xl p-3 text-sm ${note.tone === 'ok' ? 'bg-success-50 text-success-700' : note.tone === 'warn' ? 'bg-warning-50 text-warning-600' : 'bg-danger-50 text-danger-600'}`} data-testid="ai-note">{note.text}</p>}
      <p className="hint">{files.length ? `${t('seller.form.ai.photosKept')} · ` : ''}{t('seller.form.ai.left', { count: left })}</p>
    </section>
  );
}

/** New product: the basics plus one price and stock. Photos come next (on the product's own page). */
export function NewProductForm() {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const { market } = useShop();
  const mu = market.currency.minorUnits;
  const [f, setF] = useState<Basics>({ title: '', titleAr: '', shortDescription: '', shortDescriptionAr: '', brandId: '', categoryId: '', description: '', descriptionAr: '', warrantyMonths: '', returnPolicyDays: '', sizeChartId: '', multiBuyMinQty: '', multiBuyPercent: '' });
  const [v, setV] = useState({ price: '', oldPrice: '', stock: '1', sku: '', barcode: '' });
  const [skuTouched, setSkuTouched] = useState(false);
  const [aiFiles, setAiFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!skuTouched && f.title.trim().length >= 3) setV((x) => ({ ...x, sku: suggestSku(f.title) })); }, [f.title, skuTouched]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const price = decimalToMinor(v.price, mu);
    const old = v.oldPrice.trim() ? decimalToMinor(v.oldPrice, mu) : null;
    if (!price || BigInt(price) <= 0n || (v.oldPrice.trim() && !old)) { setError(t('seller.form.invalidPrice')); return; }
    setBusy(true); setError('');
    try {
      const p = await api<SellerProductDetail>('/seller/products', {
        method: 'POST',
        body: {
          ...basicsBody(f),
          variants: [{
            sku: v.sku.trim() || suggestSku(f.title), priceMinor: price, initialStock: Math.max(0, Math.round(Number(v.stock) || 0)),
            ...(old && BigInt(old) > BigInt(price) && { compareAtMinor: old }), ...(v.barcode.trim() && { barcode: v.barcode.trim() }),
          }],
        },
      });
      // the photos used for "Fill from photos" become the product's first photos (a failed one can be added again on the next page)
      for (const file of aiFiles) {
        const fd = new FormData();
        fd.append('file', file);
        await api(`/seller/products/${p.id}/images`, { method: 'POST', body: fd }).catch(() => {});
      }
      toast({ tone: 'success', message: t('seller.form.created') });
      router.replace(paths.sellerProduct(t.locale, p.id));
    } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4" data-testid="new-product">
      <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{t('seller.form.newTitle')}</h1>
      <AiFill files={aiFiles} setFiles={setAiFiles} onDraft={(d) => setF((x) => ({
        ...x, title: d.title || x.title, titleAr: d.titleAr || x.titleAr, shortDescription: d.shortDescription || x.shortDescription, shortDescriptionAr: d.shortDescriptionAr || x.shortDescriptionAr,
        description: d.description || x.description, descriptionAr: d.descriptionAr || x.descriptionAr, categoryId: d.categoryId ?? x.categoryId, brandId: d.brandId ?? x.brandId,
      }))} />
      <section className="card p-4 sm:p-5"><BasicsFields f={f} setF={setF} /></section>
      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="font-semibold">{t('seller.form.priceStock')}</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field id="pf-price" label={t('seller.form.price', { currency: market.currency.code })}><input id="pf-price" className="input" inputMode="decimal" required dir="ltr" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} placeholder="49.00" /></Field>
          <EarningsHint categoryId={f.categoryId} price={v.price} />
          <Field id="pf-old" label={t('seller.form.oldPrice')} hint={t('seller.form.oldPriceHint')}><input id="pf-old" className="input" inputMode="decimal" dir="ltr" value={v.oldPrice} onChange={(e) => setV({ ...v, oldPrice: e.target.value })} /></Field>
          <Field id="pf-stock" label={t('seller.form.stock')}><input id="pf-stock" className="input" inputMode="numeric" dir="ltr" value={v.stock} onChange={(e) => setV({ ...v, stock: e.target.value.replace(/[^\d]/g, '') })} /></Field>
          <Field id="pf-barcode" label={t('seller.form.barcode')}><input id="pf-barcode" className="input" inputMode="numeric" dir="ltr" value={v.barcode} onChange={(e) => setV({ ...v, barcode: e.target.value })} /></Field>
          <BarcodeLookup code={v.barcode} onCode={(c) => setV((x) => ({ ...x, barcode: c }))} onUse={(m) => setF((x) => ({
            ...x, title: x.title || m.title, titleAr: x.titleAr || (m.titleAr ?? ''), shortDescription: x.shortDescription || (m.shortDescription ?? ''), shortDescriptionAr: x.shortDescriptionAr || (m.shortDescriptionAr ?? ''),
            description: x.description || (m.description ?? ''), descriptionAr: x.descriptionAr || (m.descriptionAr ?? ''), brandId: x.brandId || (m.brandId ?? ''), categoryId: x.categoryId || m.categoryId,
            warrantyMonths: x.warrantyMonths || (m.warrantyMonths != null ? String(m.warrantyMonths) : ''),
          }))} />
        </div>
        <Field id="pf-sku" label={t('seller.form.sku')} hint={t('seller.form.skuHint')}><input id="pf-sku" className="input font-mono" dir="ltr" maxLength={64} value={v.sku} onChange={(e) => { setSkuTouched(true); setV({ ...v, sku: e.target.value.toUpperCase().replace(/[^A-Z0-9._-]/g, '') }); }} /></Field>
      </section>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="btn-primary btn-lg w-full" disabled={busy || f.title.trim().length < 3 || !f.categoryId || !v.price.trim()} data-testid="create-product">{busy && <Spinner />}{t('seller.form.saveDraft')}</button>
    </form>
  );
}

/** One product: status, photos, the basics, price and stock — and "Send for review". */
export function EditProduct({ id }: { id: string }) {
  const t = useT();
  const toast = useToast();
  const { market } = useShop();
  const mu = market.currency.minorUnits;
  const [p, setP] = useState<SellerProductDetail | null>(null);
  const [f, setF] = useState<Basics | null>(null);
  const [busy, setBusy] = useState<'' | 'save' | 'send' | 'photo'>('');
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  /** `fresh`: after a save the form shows what was saved, including the Arabic the shop just wrote */
  const load = useCallback(async (fresh = false) => {
    try {
      const d = await api<SellerProductDetail>(`/seller/products/${id}`);
      setP(d);
      setF((x) => (x && !fresh ? x : {
        title: d.title, titleAr: d.titleAr ?? '', shortDescription: d.shortDescription ?? '', shortDescriptionAr: d.shortDescriptionAr ?? '', brandId: d.brandId ?? '', categoryId: d.categoryId, description: d.description ?? '', descriptionAr: d.descriptionAr ?? '',
        warrantyMonths: d.warrantyMonths?.toString() ?? '', returnPolicyDays: d.returnPolicyDays?.toString() ?? '', sizeChartId: d.sizeChartId ?? '',
        multiBuyMinQty: d.multiBuyMinQty?.toString() ?? '', multiBuyPercent: d.multiBuyBps ? String(d.multiBuyBps / 100) : '',
      }));
    } catch (e) { setError(errorMessage(e, t)); }
  }, [id, t]);
  useEffect(() => { void load(); }, [load]);

  async function save(submitForReview: boolean) {
    if (!f) return;
    setBusy(submitForReview ? 'send' : 'save');
    try {
      await api(`/seller/products/${id}`, { method: 'PATCH', body: { ...basicsBody(f), ...(submitForReview && { submitForReview: true }) } });
      toast({ tone: 'success', message: submitForReview ? t('seller.form.sent') : t('seller.form.saved') });
      await load(true);
    } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); } finally { setBusy(''); }
  }
  async function addPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy('photo');
    try {
      for (const file of files.slice(0, 8)) {
        const fd = new FormData();
        fd.append('file', file);
        await api(`/seller/products/${id}/images`, { method: 'POST', body: fd });
      }
      await load();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  /** which colour (first option value) a photo shows; the shop puts it on that colour's card */
  async function linkPhoto(imageId: string, variantId: string | null, label: string) {
    try {
      await api(`/seller/images/${imageId}`, { method: 'PATCH', body: { variantId } });
      toast({ tone: 'success', message: label });
      await load();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); }
  }
  async function removePhoto(imageId: string) {
    try { await api(`/seller/images/${imageId}`, { method: 'DELETE' }); await load(); } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); }
  }

  if (error) return <p className="card p-6 text-danger-600" role="alert">{error}</p>;
  if (!p || !f) return <div className="space-y-3"><div className="skeleton h-8 w-64" /><div className="skeleton h-40" /><div className="skeleton h-64" /></div>;
  const canSend = p.status === 'DRAFT' || p.status === 'REJECTED';
  const optName = Object.keys(p.variants.find((v) => v.optionValues && Object.keys(v.optionValues).length)?.optionValues ?? {})[0];
  const choices = optName ? [...new Map(p.variants.filter((v) => v.optionValues?.[optName]).map((v) => [v.optionValues![optName], v.id])).entries()] : [];

  return (
    <div className="mx-auto max-w-2xl space-y-4" data-testid="edit-product">
      <Link href={paths.sellerProducts(t.locale)} className="link text-sm">{t('seller.nav.products')}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-bold tracking-tight">{p.title}</h1>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${PRODUCT_TONE[p.status]}`} data-testid="product-status">{t(`seller.products.status.${p.status}`)}</span>
      </div>
      {p.moderationNote && (p.status === 'REJECTED' || p.status === 'DRAFT') && <p className="rounded-2xl bg-danger-50 p-3 text-sm text-danger-600">{t('seller.form.reviewNote', { note: p.moderationNote })}</p>}
      {p.status === 'ACTIVE' && <p className="rounded-2xl bg-success-50 p-3 text-sm text-success-700">{t('seller.form.liveHint')} <Link href={paths.product(t.locale, p.slug)} className="link">↗</Link></p>}

      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="font-semibold">{t('seller.form.photos')}</h2>
        <p className="hint">{t('seller.form.photoHint')}</p>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {p.images.map((img) => (
            <li key={img.id} className="relative aspect-square overflow-hidden rounded-xl bg-ink-50 ring-1 ring-ink-100">
              {img.url && <Image src={img.url} alt="" fill sizes="160px" className="object-cover" unoptimized />}
              <button type="button" onClick={() => void removePhoto(img.id)} className="absolute end-1 top-1 flex size-8 items-center justify-center rounded-full bg-white/90 text-danger-600 shadow" aria-label={t('seller.form.removePhoto')}><Trash2 className="size-4" aria-hidden /></button>
              {choices.length > 1 && (
                <select
                  className="absolute inset-x-1 bottom-1 rounded-lg border border-ink-200 bg-white/95 px-1.5 py-1 text-xs"
                  value={p.variants.find((v) => v.id === img.variantId)?.optionValues?.[optName!] ?? ''}
                  onChange={(e) => { const c = choices.find(([value]) => value === e.target.value); void linkPhoto(img.id, c?.[1] ?? null, c ? t('seller.form.photoLinked', { value: c[0] }) : t('seller.form.photoAll')); }}
                  aria-label={optName}
                  data-testid="photo-option"
                >
                  <option value="">{t('seller.form.photoAll')}</option>
                  {choices.map(([value]) => <option key={value} value={value}>{value}</option>)}
                </select>
              )}
            </li>
          ))}
          <li>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy === 'photo'} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink-200 text-sm font-medium text-ink-600 hover:border-brand-400 hover:text-brand-700" data-testid="add-photo">
              {busy === 'photo' ? <Spinner /> : <ImagePlus className="size-6" aria-hidden />}{t('seller.form.addPhoto')}
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={addPhoto} tabIndex={-1} aria-hidden data-testid="add-photo-input" />
          </li>
        </ul>
      </section>

      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="font-semibold">{t('seller.form.priceStock')}</h2>
        {p.variants.filter((v) => v.isActive).map((v) => <VariantRow key={v.id} v={v} mu={mu} currency={market.currency.code} onChanged={load} categoryId={p.categoryId} productId={p.id} />)}
      </section>

      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="font-semibold">{t('seller.form.basics')}</h2>
        <BasicsFields f={f} setF={setF} auto={Object.keys(p?.autoText ?? {})} />
      </section>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className="btn-secondary btn-lg flex-1" disabled={!!busy} onClick={() => void save(false)} data-testid="save-product">{busy === 'save' && <Spinner />}{t('seller.form.saveDraft')}</button>
        {canSend && (
          <button type="button" className="btn-primary btn-lg flex-1" disabled={!!busy || p.images.length === 0} onClick={() => void save(true)} data-testid="send-review" title={p.images.length === 0 ? t('seller.form.needPhoto') : undefined}>
            {busy === 'send' ? <Spinner /> : <Send className="size-5 rtl:rotate-180" aria-hidden />}{t('seller.form.sendReview')}
          </button>
        )}
      </div>
      {canSend && p.images.length === 0 && <p className="hint text-center">{t('seller.form.needPhoto')}</p>}
    </div>
  );
}

function VariantRow({ v, mu, currency, onChanged, categoryId, productId }: { v: SellerProductDetail['variants'][number]; mu: number; currency: string; onChanged: () => Promise<void>; categoryId: string; productId: string }) {
  const t = useT();
  const toast = useToast();
  const [price, setPrice] = useState(minorToDecimalString(v.priceMinor, mu));
  const [old, setOld] = useState(v.compareAtMinor ? minorToDecimalString(v.compareAtMinor, mu) : '');
  const [qty, setQty] = useState('1');
  const [busy, setBusy] = useState('');
  const available = useMemo(() => (v.inventory ? v.inventory.onHand - v.inventory.reserved : 0), [v.inventory]);

  async function savePrice(e: React.FormEvent) {
    e.preventDefault();
    const p = decimalToMinor(price, mu);
    const o = old.trim() ? decimalToMinor(old, mu) : null;
    if (!p || BigInt(p) <= 0n || (old.trim() && !o)) { toast({ tone: 'error', message: t('seller.form.invalidPrice') }); return; }
    setBusy('price');
    try {
      await api(`/seller/variants/${v.id}`, { method: 'PATCH', body: { priceMinor: p, compareAtMinor: o && BigInt(o) > BigInt(p) ? o : null } });
      toast({ tone: 'success', message: t('seller.form.saved') });
      await onChanged();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  async function stock(sign: 1 | -1) {
    const n = Math.round(Number(qty));
    if (!n || n < 1) return;
    setBusy(sign > 0 ? 'add' : 'remove');
    try {
      await api(`/seller/variants/${v.id}/stock`, { method: 'POST', body: { delta: sign * n, reason: sign > 0 ? 'RESTOCK' : 'ADJUSTMENT' } });
      toast({ tone: 'success', message: t('seller.form.saved') });
      await onChanged();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }

  const opts = v.optionValues ? Object.values(v.optionValues).filter(Boolean).join(' / ') : '';
  return (
    <div className="space-y-3 rounded-xl border border-ink-100 p-3">
      <p className="text-sm text-ink-600"><span className="font-mono" dir="ltr">{v.sku}</span>{opts ? ` · ${opts}` : ''}</p>
      <form onSubmit={savePrice} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field id={`vp-${v.id}`} label={t('seller.form.price', { currency })}><input id={`vp-${v.id}`} className="input" inputMode="decimal" dir="ltr" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field id={`vo-${v.id}`} label={t('seller.form.oldPrice')}><input id={`vo-${v.id}`} className="input" inputMode="decimal" dir="ltr" value={old} onChange={(e) => setOld(e.target.value)} /></Field>
        <button type="submit" className="btn-secondary col-span-2 sm:col-span-1" disabled={busy === 'price'}>{busy === 'price' && <Spinner />}{t('seller.form.updatePrice')}</button>
        <EarningsHint categoryId={categoryId} price={price} productId={productId} />
      </form>
      <div className="flex flex-wrap items-end gap-3">
        <p className={`tabular w-full text-sm font-semibold ${available <= 0 ? 'text-danger-600' : 'text-ink-800'}`} data-testid="stock-now">{t('seller.form.stockNow', { count: available })}</p>
        <div className="w-24">
          <Field id={`vq-${v.id}`} label={t('seller.form.quantity')}><input id={`vq-${v.id}`} className="input" inputMode="numeric" dir="ltr" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ''))} /></Field>
        </div>
        <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => void stock(1)} data-testid="stock-add">{busy === 'add' ? <Spinner /> : <Plus className="size-4" aria-hidden />}{t('seller.form.addStock')}</button>
        <button type="button" className="btn-ghost" disabled={!!busy || available <= 0} onClick={() => void stock(-1)}>{busy === 'remove' ? <Spinner /> : <Minus className="size-4" aria-hidden />}{t('seller.form.removeStock')}</button>
      </div>
    </div>
  );
}
