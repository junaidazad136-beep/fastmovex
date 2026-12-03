'use client';

import { ArrowLeft, ChevronDown, LifeBuoy, Plus, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { Empty, ListSkeleton, Tabs, useAgo } from './kit';
import { useSeller } from './SellerShell';

const TOPICS = ['order', 'payment', 'listing', 'return', 'delivery', 'account', 'other'] as const;
type Topic = (typeof TOPICS)[number];
type Status = 'OPEN' | 'PENDING_CUSTOMER' | 'PENDING_SELLER' | 'RESOLVED' | 'CLOSED';
interface CaseRow {
  number: string; subject: string; topic: Topic; status: Status; createdAt: string; updatedAt: string; replies: number; waitingForYou: boolean;
  order: { orderNumber: string } | null; last: { text: string; at: string; fromSupport: boolean } | null;
}
interface CaseDetail {
  number: string; subject: string; topic: Topic; status: Status; createdAt: string; order: { orderNumber: string } | null;
  messages: { id: string; body: string; createdAt: string; fromSupport: boolean; by: string | null }[];
}

const TONE: Record<Status, string> = {
  PENDING_CUSTOMER: 'bg-warning-50 text-warning-600', OPEN: 'bg-brand-50 text-brand-700', PENDING_SELLER: 'bg-brand-50 text-brand-700',
  RESOLVED: 'bg-success-50 text-success-700', CLOSED: 'bg-ink-100 text-ink-600',
};

function StatusPill({ status }: { status: Status }) {
  const t = useT();
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[status]}`} data-testid="case-status">{t(`sc.help.status.${status}`)}</span>;
}

/** Seller Central → Help & cases: talk to FastMoveX's seller team in cases that keep their history. */
export function SellerHelp() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const ago = useAgo();
  const { summary } = useSeller();
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const [items, setItems] = useState<CaseRow[] | null>(null);
  const [form, setForm] = useState(false);

  const load = useCallback(async () => {
    try { setItems(await api<CaseRow[]>(`/seller/cases?status=${tab}`)); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); setItems([]); }
  }, [tab, toast, t]);
  useEffect(() => { setItems(null); void load(); }, [load]);

  return (
    <div className="space-y-5" data-testid="seller-help">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.help.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.help.lead')}</p>
        </div>
        {!form && <button type="button" className="btn-primary" onClick={() => setForm(true)} data-testid="case-new"><Plus className="size-4" aria-hidden />{t('sc.help.newCase')}</button>}
      </div>

      {form && <NewCase onClose={() => setForm(false)} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <Tabs tabs={['open', 'closed'] as const} value={tab} onChange={setTab} label={(k) => t(`sc.help.tabs.${k}`)} counts={{ open: summary?.todo?.cases }} />
          {!items ? <ListSkeleton /> : items.length === 0 ? (
            <Empty icon={<LifeBuoy className="size-6" aria-hidden />} title={t(`sc.help.empty.${tab}`)} text={t('sc.help.emptyText')} />
          ) : (
            <ul className="card divide-y divide-ink-100 overflow-hidden" data-testid="case-list">
              {items.map((c) => (
                <li key={c.number}>
                  <Link href={paths.sellerCase(l, c.number)} className={`flex gap-3 px-4 py-3.5 transition hover:bg-ink-25 ${c.waitingForYou ? 'bg-warning-50/40' : ''}`} data-testid="case-row">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className={`truncate ${c.waitingForYou ? 'font-bold text-ink-900' : 'font-semibold text-ink-800'}`}>{c.subject}</p>
                        <StatusPill status={c.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-ink-500">
                        <span dir="ltr">{c.number}</span> · {t(`sc.help.topic.${c.topic}`)}{c.order ? <> · <span dir="ltr">{c.order.orderNumber}</span></> : null} · {ago(c.updatedAt)}
                      </p>
                      {c.last && <p className="mt-1 line-clamp-1 text-sm text-ink-600">{c.last.fromSupport ? `${t('sc.help.support')}: ` : `${t('sc.help.you')}: `}{c.last.text}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className="space-y-2" aria-labelledby="quick-h">
          <h2 id="quick-h" className="text-sm font-bold text-ink-900">{t('sc.help.quickTitle')}</h2>
          {([1, 2, 3, 4] as const).map((n) => (
            <details key={n} className="card group p-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-ink-800 [&::-webkit-details-marker]:hidden">
                {t(`sc.help.q${n}`)}<ChevronDown className="size-4 shrink-0 text-ink-400 transition group-open:rotate-180" aria-hidden />
              </summary>
              <p className="px-4 pb-3 text-sm text-ink-600">{t(`sc.help.a${n}`)}</p>
            </details>
          ))}
          <Link href={paths.sellerPolicy(l)} target="_blank" className="link block px-1 pt-1 text-sm">{t('sc.help.policy')}</Link>
        </aside>
      </div>
    </div>
  );
}

function NewCase({ onClose }: { onClose: () => void }) {
  const t = useT();
  const l = t.locale;
  const router = useRouter();
  const toast = useToast();
  const [topic, setTopic] = useState<Topic | ''>('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const withOrder = topic === 'order' || topic === 'return' || topic === 'delivery' || topic === 'payment';
  const ready = !!topic && subject.trim().length >= 5 && message.trim().length >= 10;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); setError('');
    try {
      const c = await api<CaseDetail>('/seller/cases', { method: 'POST', body: { topic, subject: subject.trim(), message: message.trim(), ...(withOrder && orderNumber.trim() && { orderNumber: orderNumber.trim() }) } });
      toast({ tone: 'success', message: t('sc.help.sent') });
      router.push(paths.sellerCase(l, c.number));
    } catch (err) { setError(errorMessage(err, t)); setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-4 sm:p-5" data-testid="case-form">
      <fieldset>
        <legend className="label">{t('sc.help.topicLabel')}</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {TOPICS.map((k) => (
            <button key={k} type="button" onClick={() => setTopic(k)} aria-pressed={topic === k} className={`chip ${topic === k ? 'chip-active' : ''}`} data-testid={`case-topic-${k}`}>{t(`sc.help.topic.${k}`)}</button>
          ))}
        </div>
      </fieldset>
      {withOrder && (
        <div>
          <label htmlFor="case-order" className="label">{t('sc.help.orderNumber')}</label>
          <input id="case-order" className="input font-mono" dir="ltr" maxLength={40} value={orderNumber} onChange={(e) => setOrderNumber(e.target.value.toUpperCase())} placeholder="FMX-QA-…" />
          <p className="hint">{t('sc.help.orderHint')}</p>
        </div>
      )}
      <div>
        <label htmlFor="case-subject" className="label">{t('sc.help.subject')}</label>
        <input id="case-subject" className="input" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} required />
        <p className="hint">{t('sc.help.subjectHint')}</p>
      </div>
      <div>
        <label htmlFor="case-message" className="label">{t('sc.help.message')}</label>
        <textarea id="case-message" className="input min-h-32" maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} required />
        <p className="hint">{t('sc.help.messageHint')}</p>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>{t('sc.help.cancel')}</button>
        <button type="submit" className="btn-primary" disabled={busy || !ready} data-testid="case-send">{busy ? <Spinner /> : <Send className="size-4 rtl:-scale-x-100" aria-hidden />}{t('sc.help.send')}</button>
      </div>
    </form>
  );
}

/** One case: the conversation with support, a reply box, and "close". */
export function SellerCase({ number }: { number: string }) {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const ago = useAgo();
  const { reloadSummary } = useSeller();
  const [c, setC] = useState<CaseDetail | null>(null);
  const [failed, setFailed] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const end = useRef<HTMLLIElement>(null);

  const load = useCallback(async () => {
    try { setC(await api<CaseDetail>(`/seller/cases/${encodeURIComponent(number)}`)); setFailed(''); } catch (e) { setFailed(errorMessage(e, t)); }
  }, [number, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [c?.messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy('send');
    try {
      setC(await api<CaseDetail>(`/seller/cases/${encodeURIComponent(number)}/messages`, { method: 'POST', body: { message: text.trim() } }));
      setText('');
      toast({ tone: 'success', message: t('sc.help.replied') });
      void reloadSummary();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  async function close() {
    setBusy('close');
    try {
      setC(await api<CaseDetail>(`/seller/cases/${encodeURIComponent(number)}/close`, { method: 'POST' }));
      toast({ tone: 'success', message: t('sc.help.closedToast') });
      void reloadSummary();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }

  if (failed) return <div className="card p-6 text-center"><p className="text-danger-600" role="alert">{failed}</p><Link href={paths.sellerHelp(l)} className="btn-secondary mt-4">{t('sc.help.back')}</Link></div>;
  if (!c) return <ListSkeleton rows={2} />;
  const closed = c.status === 'CLOSED';
  return (
    <div className="mx-auto max-w-3xl space-y-4" data-testid="seller-case">
      <Link href={paths.sellerHelp(l)} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-600 hover:text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />{t('sc.help.back')}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">{c.subject}</h1>
          <p className="mt-1 text-sm text-ink-500"><span dir="ltr">{c.number}</span> · {t(`sc.help.topic.${c.topic}`)}{c.order && <> · {t('sc.help.order', { number: c.order.orderNumber })}</>}</p>
        </div>
        <StatusPill status={c.status} />
      </div>
      <ol className="card space-y-4 p-4 sm:p-5" aria-live="polite">
        {c.messages.map((m) => (
          <li key={m.id} className={`flex ${m.fromSupport ? 'justify-start' : 'justify-end'}`} data-testid="case-message">
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${m.fromSupport ? 'rounded-ss-md bg-ink-100 text-ink-900' : 'rounded-se-md bg-brand-600 text-white'}`}>
              <p className={`mb-0.5 text-xs font-semibold ${m.fromSupport ? 'text-brand-700' : 'text-white/80'}`}>{m.fromSupport ? t('sc.help.support') : (m.by ?? t('sc.help.you'))} · <span className="font-normal">{ago(m.createdAt)}</span></p>
              <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
            </div>
          </li>
        ))}
        <li ref={end} aria-hidden />
      </ol>
      {closed && <p className="rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">{t('sc.help.closedNote')}</p>}
      <form onSubmit={send} className="card space-y-3 p-3 sm:p-4">
        <label htmlFor="case-reply" className="sr-only">{t('sc.help.replyPlaceholder')}</label>
        <textarea id="case-reply" className="input min-h-24" maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('sc.help.replyPlaceholder')} data-testid="case-reply" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!closed ? <button type="button" className="btn-ghost text-sm" onClick={() => void close()} disabled={!!busy} data-testid="case-close">{busy === 'close' && <Spinner />}{t('sc.help.close')}</button> : <span />}
          <button type="submit" className="btn-primary" disabled={!!busy || !text.trim()} data-testid="case-reply-send">{busy === 'send' ? <Spinner /> : <Send className="size-4 rtl:-scale-x-100" aria-hidden />}{t('sc.help.reply')}</button>
        </div>
      </form>
    </div>
  );
}
