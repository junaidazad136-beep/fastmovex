'use client';

import { ArrowLeft, ExternalLink, MessagesSquare, Send, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { Empty, ListSkeleton, Tabs, useAgo } from './kit';
import { useSeller } from './SellerShell';

interface Row { number: string; status: string; updatedAt: string; customer: string; waiting: boolean; order: { orderNumber: string } | null; last: { text: string; at: string; fromCustomer: boolean } | null }
interface Thread {
  number: string; status: string; customer: string; order: { orderNumber: string; placedAt: string; sellerOrderId: string | null; status: string | null } | null;
  messages: { id: string; body: string; createdAt: string; from: 'customer' | 'you' | 'fastmovex'; by: string | null }[];
  hidden?: boolean;
}

/** Seller Central → Messages: customers' questions about their orders, the ones waiting for an answer first. */
export function SellerMessages() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const ago = useAgo();
  const { summary } = useSeller();
  const [tab, setTab] = useState<'waiting' | 'all'>('waiting');
  const [items, setItems] = useState<Row[] | null>(null);
  const load = useCallback(async () => {
    try { setItems(await api<Row[]>(`/seller/messages?status=${tab}`)); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); setItems([]); }
  }, [tab, toast, t]);
  useEffect(() => { setItems(null); void load(); }, [load]);

  return (
    <div className="space-y-5" data-testid="seller-messages">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.msg.title')}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.msg.lead')}</p>
      </div>
      <Tabs tabs={['waiting', 'all'] as const} value={tab} onChange={setTab} label={(k) => t(`sc.msg.tabs.${k}`)} counts={{ waiting: summary?.todo?.messages }} />
      {!items ? <ListSkeleton /> : items.length === 0 ? (
        <Empty icon={<MessagesSquare className="size-6" aria-hidden />} title={t(`sc.msg.empty.${tab}`)} text={t('sc.msg.emptyText')} />
      ) : (
        <ul className="card divide-y divide-ink-100 overflow-hidden">
          {items.map((m) => (
            <li key={m.number}>
              <Link href={paths.sellerMessage(l, m.number)} className={`flex gap-3 px-4 py-3.5 hover:bg-ink-25 ${m.waiting ? 'bg-brand-50/40' : ''}`} data-testid="msg-row">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">{m.customer.charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className={m.waiting ? 'font-bold text-ink-900' : 'font-semibold text-ink-800'}>{m.customer}{m.order && <span className="ms-2 text-xs font-normal text-ink-500" dir="ltr">{m.order.orderNumber}</span>}</p>
                    <span className="shrink-0 text-xs text-ink-400">{ago(m.updatedAt)}</span>
                  </div>
                  {m.last && <p className={`mt-0.5 line-clamp-1 text-sm ${m.waiting ? 'text-ink-800' : 'text-ink-500'}`}>{m.last.fromCustomer ? '' : `${t('sc.msg.you')}: `}{m.last.text}</p>}
                  {m.waiting && <span className="mt-1 inline-block rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold text-white">{t('sc.msg.waiting')}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SellerMessageThread({ number }: { number: string }) {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const ago = useAgo();
  const { reloadSummary } = useSeller();
  const [th, setTh] = useState<Thread | null>(null);
  const [failed, setFailed] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  const load = useCallback(async () => {
    try { setTh(await api<Thread>(`/seller/messages/${encodeURIComponent(number)}`)); } catch (e) { setFailed(errorMessage(e, t)); }
  }, [number, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [th?.messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api<Thread>(`/seller/messages/${encodeURIComponent(number)}`, { method: 'POST', body: { message: text.trim() } });
      setTh(r); setText('');
      if (r.hidden) toast({ tone: 'info', message: t('sc.msg.hidden') });
      void reloadSummary();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(false); }
  }

  if (failed) return <div className="card p-6 text-center"><p className="text-danger-600" role="alert">{failed}</p><Link href={paths.sellerMessages(l)} className="btn-secondary mt-4">{t('sc.msg.back')}</Link></div>;
  if (!th) return <ListSkeleton rows={2} />;
  return (
    <div className="mx-auto max-w-3xl space-y-4" data-testid="seller-thread">
      <Link href={paths.sellerMessages(l)} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-600 hover:text-brand-700"><ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />{t('sc.msg.back')}</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{th.customer}</h1>
          {th.order && <p className="text-sm text-ink-500">{t('sc.msg.order', { number: th.order.orderNumber })}</p>}
        </div>
        {th.order?.sellerOrderId && <Link href={paths.sellerOrder(l, th.order.sellerOrderId)} className="btn-secondary"><ExternalLink className="size-4" aria-hidden />{t('sc.msg.openOrder')}</Link>}
      </div>
      <ol className="card space-y-4 p-4 sm:p-5" aria-live="polite">
        {th.messages.map((m) => (
          <li key={m.id} className={`flex ${m.from === 'customer' ? 'justify-start' : 'justify-end'}`} data-testid="thread-message">
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${m.from === 'customer' ? 'rounded-ss-md bg-ink-100 text-ink-900' : m.from === 'fastmovex' ? 'rounded-se-md bg-ink-900 text-white' : 'rounded-se-md bg-brand-600 text-white'}`}>
              <p className={`mb-0.5 text-xs font-semibold ${m.from === 'customer' ? 'text-brand-700' : 'text-white/80'}`}>{m.from === 'customer' ? th.customer : m.from === 'fastmovex' ? t('sc.msg.fastmovex') : (m.by ?? t('sc.msg.you'))} · <span className="font-normal">{ago(m.createdAt)}</span></p>
              <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
            </div>
          </li>
        ))}
        <li ref={end} aria-hidden />
      </ol>
      <form onSubmit={send} className="card space-y-2 p-3 sm:p-4">
        <label htmlFor="msg-reply" className="sr-only">{t('sc.msg.placeholder', { name: th.customer })}</label>
        <textarea id="msg-reply" className="input min-h-20" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('sc.msg.placeholder', { name: th.customer })} data-testid="thread-reply" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs text-ink-500"><ShieldCheck className="size-3.5 shrink-0" aria-hidden />{t('sc.msg.hiddenNote')}</p>
          <button type="submit" className="btn-primary" disabled={busy || !text.trim()} data-testid="thread-send">{busy ? <Spinner /> : <Send className="size-4 rtl:-scale-x-100" aria-hidden />}{t('sc.msg.reply')}</button>
        </div>
      </form>
    </div>
  );
}
