'use client';

import { AlertCircle, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, FileText, Send, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { Field } from './BecomeSeller';
import { BankForm, LogoBlock, UploadButton } from './StoreForms';
import type { SellerMe } from './types';

/** The documents a business sends to sell in Qatar (the API checks the same list before "Send for review"). */
export const REQUIRED_DOCS = ['COMMERCIAL_REGISTRATION', 'QID', 'ESTABLISHMENT_CARD', 'BANK_LETTER'] as const;
const DOC_ROWS = [...REQUIRED_DOCS, 'OTHER'] as const;
type Step = 'docs' | 'bank' | 'pickup' | 'review';
const STEPS: Step[] = ['docs', 'bank', 'pickup', 'review'];

/** The 4 steps of registering, shown on top of every step: Business → Documents → Bank → Pickup address. */
export function RegProgress({ at }: { at: 1 | 2 | 3 | 4 | 5 }) {
  const t = useT();
  const names = [t('sellerSite.regBusiness'), t('sellerSite.regDocs'), t('sellerSite.regBank'), t('sellerSite.regPickup')];
  return (
    <div className="mb-6" data-testid="reg-progress">
      <div className="flex gap-1.5">{names.map((n, i) => <span key={n} className={`h-1.5 flex-1 rounded-full ${i < at - 1 || at === 5 ? 'bg-brand-600' : i === at - 1 ? 'bg-brand-300' : 'bg-ink-200'}`} />)}</div>
      <p className="mt-2 text-xs text-ink-500 sm:text-sm">
        {at <= 4 && <>{t('sellerSite.stepOf', { n: at, total: 4 })} · </>}
        {names.map((n, i) => <span key={n} className={i === at - 1 ? 'font-semibold text-ink-900' : ''}>{i > 0 && ' → '}{n}</span>)}
      </p>
    </div>
  );
}

/** After the business details: documents, bank, pickup address, then "Send for review"; afterwards the review status. */
export function Onboarding({ me, reload }: { me: SellerMe; reload: () => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const editable = me.status === 'PENDING' || me.status === 'REJECTED';
  const latest = (type: string) => me.documents.find((d) => d.type === type);
  const docsDone = !!me.commercialRegNo && REQUIRED_DOCS.every((d) => { const x = latest(d); return x && x.status !== 'REJECTED'; });
  const done: Record<Step, boolean> = { docs: docsDone, bank: !!me.ibanLast4, pickup: !!me.pickup, review: false };
  const firstOpen = STEPS.find((s) => !done[s]) ?? 'review';
  const [step, setStep] = useState<Step>(firstOpen);
  const [sending, setSending] = useState(false);
  const ready = done.docs && done.bank && done.pickup;

  async function send() {
    setSending(true);
    try {
      await api('/seller/me/submit', { method: 'POST' });
      toast({ tone: 'success', message: t('seller.onboarding.sent') });
      await reload();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setSending(false); }
  }

  if (me.status === 'UNDER_REVIEW' || me.status === 'SUSPENDED') {
    return <div className="mx-auto max-w-2xl"><StatusTimeline me={me} /></div>;
  }

  const i = STEPS.indexOf(step);
  const next = () => setStep(STEPS[Math.min(i + 1, STEPS.length - 1)]);
  const back = () => setStep(STEPS[Math.max(i - 1, 0)]);
  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]" data-testid="seller-onboarding">
      <div className="min-w-0">
        <RegProgress at={step === 'review' ? 5 : ((i + 2) as 2 | 3 | 4)} />
        {me.status === 'REJECTED' && <div className="mb-5"><FixNotice me={me} /></div>}
        <div className="card p-5 sm:p-6">
          {step === 'docs' && <DocsStep me={me} reload={reload} editable={editable} />}
          {step === 'bank' && (
            <section data-testid="reg-bank">
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sellerSite.bankTitle')}</h1>
              <p className="mt-1 text-sm text-ink-500">{t('sellerSite.bankText')}</p>
              <div className="mt-5"><BankForm me={me} onSaved={reload} /></div>
            </section>
          )}
          {step === 'pickup' && <PickupStep me={me} reload={reload} onSaved={next} />}
          {step === 'review' && (
            <section data-testid="reg-review">
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sellerSite.reviewTitle')}</h1>
              <p className="mt-1 text-sm text-ink-500">{t('sellerSite.reviewText')}</p>
              <ul className="mt-5 divide-y divide-ink-100 rounded-xl border border-ink-100">
                {(['docs', 'bank', 'pickup'] as const).map((s) => (
                  <li key={s} className="flex items-center gap-3 px-4 py-3 text-sm">
                    {done[s] ? <CheckCircle2 className="size-5 text-success-600" aria-hidden /> : <AlertCircle className="size-5 text-warning-600" aria-hidden />}
                    <span className="flex-1 font-medium">{t(`sellerSite.reg${s === 'docs' ? 'Docs' : s === 'bank' ? 'Bank' : 'Pickup'}`)}</span>
                    <button type="button" className="link text-sm" onClick={() => setStep(s)}>{done[s] ? t('sellerSite.change') : t('sellerSite.finish')}</button>
                  </li>
                ))}
              </ul>
              <div className="mt-5 rounded-xl border border-ink-100 p-4">
                <p className="mb-3 text-sm font-semibold">{t('seller.onboarding.stepLogo')}</p>
                <LogoBlock me={me} onDone={reload} />
              </div>
              {editable && (
                <button type="button" onClick={send} className="btn-primary btn-lg mt-6 w-full sm:w-auto" disabled={!ready || sending} data-testid="seller-submit">
                  {sending ? <Spinner /> : <Send className="size-5 rtl:rotate-180" aria-hidden />}{t('seller.onboarding.send')}
                </button>
              )}
            </section>
          )}
          {step !== 'review' && (
            <div className="mt-6 flex items-center justify-between gap-3 border-t border-ink-100 pt-4">
              <button type="button" onClick={back} className="btn-ghost px-3" disabled={i === 0}><ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />{t('common.back')}</button>
              <button type="button" onClick={next} className="btn-primary" disabled={!done[step]} data-testid="reg-continue">{t('sellerSite.continue')}<ChevronRight className="size-4 rtl:rotate-180" aria-hidden /></button>
            </div>
          )}
        </div>
      </div>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="card p-5">
          <p className="text-sm font-semibold text-ink-900">{me.store?.name ?? me.businessName}</p>
          <p className="mt-0.5 text-xs text-ink-500">{t(`seller.onboarding.status.${me.status}`)}</p>
          <ol className="mt-4 space-y-2 text-sm">
            <li className="flex items-center gap-2"><Check className="size-4 text-success-600" aria-hidden />{t('sellerSite.regBusiness')}</li>
            {(['docs', 'bank', 'pickup'] as const).map((s) => (
              <li key={s}>
                <button type="button" onClick={() => setStep(s)} className={`flex items-center gap-2 ${step === s ? 'font-semibold text-brand-700' : 'text-ink-700'}`}>
                  {done[s] ? <Check className="size-4 text-success-600" aria-hidden /> : <span className="size-4 rounded-full border-2 border-ink-300" aria-hidden />}
                  {t(`sellerSite.reg${s === 'docs' ? 'Docs' : s === 'bank' ? 'Bank' : 'Pickup'}`)}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <p className="rounded-xl border border-warning-600/25 bg-warning-50 p-3.5 text-sm text-ink-800"><b>{t('sellerSite.noteLabel')}</b> {t('sellerSite.needNote')}</p>
        <Link href={paths.sellerPolicy(t.locale)} target="_blank" className="link inline-flex items-center gap-1.5 text-sm" data-testid="onboarding-policy"><FileText className="size-4" aria-hidden />{t('seller.nav.policy')}</Link>
      </aside>
    </div>
  );
}

function DocsStep({ me, reload, editable }: { me: SellerMe; reload: () => Promise<void>; editable: boolean }) {
  const t = useT();
  const toast = useToast();
  const [cr, setCr] = useState(me.commercialRegNo ?? '');
  const [busy, setBusy] = useState(false);
  async function saveCr(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/seller/me', { method: 'PATCH', body: { commercialRegNo: cr.trim() } });
      toast({ tone: 'success', message: t('seller.onboarding.saved') });
      await reload();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(false); }
  }
  return (
    <section data-testid="reg-docs">
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sellerSite.docsTitle')}</h1>
      <p className="mt-1 text-sm text-ink-500">{t('sellerSite.docsText')}</p>
      <form onSubmit={saveCr} className="mt-5 flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Field id="ob-cr" label={t('seller.onboarding.stepCr')}><input id="ob-cr" className="input" dir="ltr" value={cr} onChange={(e) => setCr(e.target.value)} disabled={!editable} minLength={3} maxLength={40} /></Field>
        </div>
        {editable && <button type="submit" className="btn-secondary" disabled={busy || cr.trim().length < 3 || cr.trim() === me.commercialRegNo}>{busy && <Spinner />}{t('seller.onboarding.save')}</button>}
      </form>
      <ul className="mt-4 space-y-2.5">
        {DOC_ROWS.map((type) => {
          const d = me.documents.find((x) => x.type === type);
          const optional = type === 'OTHER';
          return (
            <li key={type} className={`rounded-xl border border-dashed p-3.5 ${d?.status === 'REJECTED' ? 'border-danger-600/50 bg-danger-50/50' : 'border-brand-200 bg-brand-50/40'}`} data-testid={`doc-${type}`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-semibold text-ink-900">{t(`sellerSite.doc.${type}`)}</p>
                  <p className="text-xs text-ink-500">{t(`sellerSite.docHint.${type}`)}</p>
                </div>
                {d && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${d.status === 'APPROVED' ? 'bg-success-50 text-success-700' : d.status === 'REJECTED' ? 'bg-danger-50 text-danger-600' : 'bg-white text-success-700 ring-1 ring-success-600/20'}`}>{d.status === 'PENDING' ? `✓ ${t('seller.onboarding.uploaded')}` : t(`seller.onboarding.docStatus.${d.status}`)}</span>}
                {!d && optional && <span className="text-xs font-semibold text-ink-500">{t('sellerSite.optional')}</span>}
                {editable && <UploadButton path="/seller/me/documents" extra={{ type }} accept="image/jpeg,image/png,image/webp,application/pdf" label={d ? t('sellerSite.replace') : t('seller.onboarding.upload')} onDone={reload} testId={type === 'COMMERCIAL_REGISTRATION' ? 'cr-upload' : `upload-${type}`} />}
              </div>
              {d?.status === 'REJECTED' && d.note && <p className="mt-2 text-sm text-danger-600">{d.note}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const CITIES = ['Doha', 'Al Rayyan', 'Al Wakrah', 'Lusail', 'Al Khor', 'Umm Salal', 'Al Daayen', 'Al Shamal', 'Mesaieed', 'Dukhan'];

function PickupStep({ me, reload, onSaved }: { me: SellerMe; reload: () => Promise<void>; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [f, setF] = useState({ city: me.pickup?.city || 'Doha', zone: me.pickup?.zone ?? '', street: me.pickup?.street ?? '', building: me.pickup?.building ?? '', details: me.pickup?.details ?? '' });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/seller/me/pickup', { method: 'PUT', body: { ...f, details: f.details.trim() || undefined } });
      toast({ tone: 'success', message: t('seller.onboarding.saved') });
      await reload();
      onSaved();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(false); }
  }
  return (
    <section data-testid="reg-pickup">
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sellerSite.pickupTitle')}</h1>
      <p className="mt-1 text-sm text-ink-500">{t('sellerSite.pickupText')}</p>
      <form onSubmit={save} className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field id="pk-city" label={t('address.city')}>
          <select id="pk-city" className="input" value={f.city} onChange={set('city')}>{CITIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </Field>
        <Field id="pk-zone" label={t('address.zone')}><input id="pk-zone" className="input" inputMode="numeric" dir="ltr" required maxLength={10} value={f.zone} onChange={set('zone')} /></Field>
        <Field id="pk-street" label={t('address.street')}><input id="pk-street" className="input" dir="ltr" required maxLength={20} value={f.street} onChange={set('street')} /></Field>
        <Field id="pk-building" label={t('address.building')}><input id="pk-building" className="input" dir="ltr" required maxLength={20} value={f.building} onChange={set('building')} /></Field>
        <div className="sm:col-span-2"><Field id="pk-details" label={t('sellerSite.pickupDetails')}><input id="pk-details" className="input" maxLength={120} value={f.details} onChange={set('details')} placeholder={t('sellerSite.pickupDetailsHint')} /></Field></div>
        <div className="sm:col-span-2"><button type="submit" className="btn-primary" disabled={busy || !f.zone.trim() || !f.street.trim() || !f.building.trim()} data-testid="pickup-save">{busy && <Spinner />}{t('seller.onboarding.save')}</button></div>
      </form>
    </section>
  );
}

/** "Please fix this": the admin's reason and the documents that were not accepted. */
function FixNotice({ me }: { me: SellerMe }) {
  const t = useT();
  const bad = me.documents.filter((d) => d.status === 'REJECTED');
  return (
    <div className="rounded-2xl border border-danger-600/30 bg-danger-50 p-4" role="alert" data-testid="seller-fix">
      <p className="flex items-center gap-2 font-bold text-danger-600"><ShieldAlert className="size-5" aria-hidden />{t('sellerSite.fixTitle')}</p>
      {me.rejectionReason && <p className="mt-1.5 text-sm text-ink-800">{me.rejectionReason}</p>}
      {bad.length > 0 && <ul className="mt-2 list-disc ps-5 text-sm text-ink-800">{bad.map((d) => <li key={d.id}>{t(`sellerSite.doc.${d.type as 'QID'}`)}{d.note ? `: ${d.note}` : ''}</li>)}</ul>}
      <p className="mt-2 text-sm text-ink-600">{t('sellerSite.fixText')}</p>
    </div>
  );
}

/** Registered → Documents sent → Review → Approved → Live, with dates where known. */
export function StatusTimeline({ me }: { me: SellerMe }) {
  const t = useT();
  const date = (iso: string) => new Date(iso).toLocaleString(t.locale === 'ar' ? 'ar-QA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const firstDoc = [...me.documents].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  const suspended = me.status === 'SUSPENDED';
  const rows = [
    { key: 'reg', title: t('sellerSite.tlRegistered'), sub: date(me.createdAt), state: 'done' },
    { key: 'docs', title: t('sellerSite.tlDocs'), sub: firstDoc ? date(firstDoc.createdAt) : '', state: 'done' },
    { key: 'review', title: t('sellerSite.tlReview'), sub: suspended ? '' : t('sellerSite.tlReviewText'), state: suspended ? 'done' : 'now' },
    { key: 'ok', title: t('sellerSite.tlApproved'), sub: t('sellerSite.tlApprovedText'), state: suspended ? 'done' : 'todo' },
    { key: 'live', title: suspended ? t('sellerSite.tlPaused') : t('sellerSite.tlLive'), sub: suspended ? (me.rejectionReason ?? t('seller.onboarding.status.SUSPENDED')) : t('sellerSite.tlLiveText'), state: suspended ? 'bad' : 'todo' },
  ] as const;
  return (
    <section className="card p-5 sm:p-6" data-testid="seller-status">
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{me.store?.name ?? me.businessName}</h1>
      <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${suspended ? 'bg-danger-50 text-danger-600' : 'bg-sky-50 text-sky-800'}`}>{t(`sellerSite.badge.${me.status}`)}</span>
      <p className="mt-3 text-sm text-ink-600">{t(`seller.onboarding.status.${me.status}`)}</p>
      <ol className="mt-5">
        {rows.map((r, i) => (
          <li key={r.key} className="relative flex gap-3.5 pb-5 last:pb-0">
            {i < rows.length - 1 && <span aria-hidden className="absolute start-[13px] top-7 bottom-0 w-0.5 bg-ink-100" />}
            <span className={`relative flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${r.state === 'done' ? 'bg-success-600' : r.state === 'now' ? 'bg-sky-600' : r.state === 'bad' ? 'bg-danger-600' : 'bg-ink-200 text-ink-600'}`}>
              {r.state === 'done' ? <Check className="size-4" strokeWidth={3} aria-hidden /> : r.state === 'now' ? <Clock className="size-4" aria-hidden /> : r.state === 'bad' ? '!' : i + 1}
            </span>
            <div className="min-w-0 pt-0.5"><p className="font-semibold text-ink-900">{r.title}</p>{r.sub && <p className="text-sm text-ink-500">{r.sub}</p>}</div>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm text-ink-500">{t('sellerSite.supportLine')}</p>
    </section>
  );
}
