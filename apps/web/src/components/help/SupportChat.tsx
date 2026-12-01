'use client';

import { Send } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import type { TicketStatus } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';

interface ChatMessage { body: string; createdAt: string; fromYou: boolean; pending?: boolean }
interface Chat { number: string | null; status: TicketStatus | null; messages: ChatMessage[] }

const ORDER_NO = /^(?:FMX|JV)-[A-Z]{2}-\d{6}-[A-Z0-9]{6}$/;
const POLL_MS = 7000;

/** One running conversation with support. Replies show up here (and in the bell) without a ticket form. */
export function SupportChat() {
  const t = useT();
  const l = t.locale;
  const orderParam = useSearchParams().get('order') ?? '';
  const order = ORDER_NO.test(orderParam) ? orderParam : undefined;
  const [chat, setChat] = useState<Chat | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    try {
      const c = await api<Chat>('/support/chat');
      setChat((prev) => (busy.current ? prev : c));
      setFailed(false);
    } catch { setFailed((f) => f || !chatRef.current); }
  }, []);
  const chatRef = useRef<Chat | null>(null);
  chatRef.current = chat;

  useEffect(() => {
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  // keep the newest message in view, unless the customer scrolled up to read
  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat?.messages.length]);

  async function send(body: string) {
    const message = body.trim();
    if (!message || sending) return;
    setSending(true); setError(null); busy.current = true; stick.current = true;
    const sent = new Date().toISOString();
    setChat((c) => ({ number: c?.number ?? null, status: c?.status ?? null, messages: [...(c?.messages ?? []), { body: message, createdAt: sent, fromYou: true, pending: true }] }));
    setText('');
    try {
      const c = await api<Chat>('/support/chat', { method: 'POST', body: { message, ...(order && !chat?.number ? { orderNumber: order } : {}) } });
      setChat(c);
    } catch (e) {
      setChat((c) => c && { ...c, messages: c.messages.filter((m) => !m.pending) });
      setText(message);
      setError(errorMessage(e, t) || t('chat.sendFailed'));
    } finally {
      busy.current = false; setSending(false);
    }
  }

  const msgs = chat?.messages ?? [];
  const quick = [t('chat.whereOrder'), t('chat.returns'), t('chat.payment'), t('chat.seller')];
  const time = (iso: string) => new Date(iso).toLocaleTimeString(l, { hour: '2-digit', minute: '2-digit' });

  return (
    <div data-testid="support-chat">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('chat.title')}</h1>
          <p className="text-sm text-ink-500">{t('chat.intro')}</p>
        </div>
        <Link href={paths.tickets(l)} className="link shrink-0 text-xs">{t('chat.pastTickets')}</Link>
      </div>
      {order && <p className="mb-2 inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700" dir="auto">{t('chat.aboutOrder', { order })}</p>}

      <div className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
        <div
          ref={box}
          onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
          className="flex h-[clamp(14rem,calc(100dvh-22rem),30rem)] flex-col gap-2 overflow-y-auto bg-ink-25 p-3 sm:p-4"
          role="log" aria-live="polite" aria-label={t('chat.title')}
        >
          {chat === null && !failed && <div className="m-auto"><Spinner className="size-5" /></div>}
          {chat === null && failed && <p className="m-auto text-sm text-ink-500">{t('chat.loadFailed')}</p>}
          {chat !== null && msgs.length === 0 && (
            <div className="m-auto w-full max-w-sm text-center">
              <p className="mb-3 text-base font-semibold text-ink-800">{t('chat.welcome')}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {quick.map((q) => <button key={q} type="button" onClick={() => void send(q)} disabled={sending} className="chip" data-testid="chat-quick">{q}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`flex max-w-[85%] flex-col ${m.fromYou ? 'ms-auto items-end' : 'me-auto items-start'}`}>
              {!m.fromYou && <span className="mb-0.5 text-[11px] font-semibold text-ink-500">{t('chat.support')}</span>}
              <p dir="auto" className={`whitespace-pre-line break-words rounded-2xl px-3.5 py-2 text-sm leading-6 ${m.fromYou ? 'rounded-ee-md bg-brand-600 text-white' : 'rounded-es-md bg-white text-ink-800 ring-1 ring-ink-100'} ${m.pending ? 'opacity-60' : ''}`}>{m.body}</p>
              <span className="mt-0.5 text-[10px] text-ink-400">{time(m.createdAt)}</span>
            </div>
          ))}
          {chat?.status === 'RESOLVED' && <p className="mx-auto mt-1 text-center text-xs text-ink-500">{t('chat.solved')}</p>}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="flex items-end gap-2 border-t border-ink-100 p-2.5">
          <textarea
            value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} dir="auto"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }}
            placeholder={t('chat.placeholder')} aria-label={t('chat.placeholder')}
            className="input max-h-28 min-h-11 flex-1 resize-none py-2.5" data-testid="chat-input"
          />
          <button type="submit" disabled={sending || !text.trim()} className="btn-primary size-11 shrink-0 p-0" aria-label={t('chat.send')} data-testid="chat-send">
            {sending ? <Spinner className="size-4" /> : <Send className="size-4 rtl:-scale-x-100" aria-hidden />}
          </button>
        </form>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger-600">{error}</p>}
    </div>
  );
}
