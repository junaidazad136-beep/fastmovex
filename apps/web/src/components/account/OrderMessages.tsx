'use client';

import { MessageSquare, Send, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n/client';
import { useToast } from '@/lib/state/toast';
import { Dialog } from '../ui/Dialog';
import { Spinner } from '../ui/Spinner';

interface Thread { number: string | null; messages: { id: string; body: string; createdAt: string; fromYou: boolean }[]; hidden?: boolean }

/** "Message the shop" on a shipment: one conversation per shop and order, contact details kept out of it. */
export function MessageShop({ sellerOrderId, store }: { sellerOrderId: string; store: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost px-3 py-1.5 text-sm" onClick={() => setOpen(true)} data-testid="message-shop">
        <MessageSquare className="size-4" aria-hidden />{t('sc.orderMsg.button', { store })}
      </button>
      {open && <MessageDialog sellerOrderId={sellerOrderId} store={store} onClose={() => setOpen(false)} />}
    </>
  );
}

function MessageDialog({ sellerOrderId, store, onClose }: { sellerOrderId: string; store: string; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [th, setTh] = useState<Thread | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  const load = useCallback(async () => {
    try { setTh(await api<Thread>(`/me/order-messages/${sellerOrderId}`)); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); setTh({ number: null, messages: [] }); }
  }, [sellerOrderId, toast, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [th?.messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api<Thread>('/me/order-messages', { method: 'POST', body: { sellerOrderId, message: text.trim() } });
      setTh(r); setText('');
      if (r.hidden) toast({ tone: 'info', message: t('sc.orderMsg.hidden') });
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(false); }
  }

  return (
    <Dialog open onClose={onClose} title={t('sc.orderMsg.title', { store })} subtitle={t('sc.orderMsg.lead')} closeLabel={t('common.close')} sheet>
      <div className="space-y-3" data-testid="order-messages">
        <ol className="max-h-[45dvh] space-y-3 overflow-y-auto rounded-xl bg-ink-25 p-3">
          {!th ? <li className="flex justify-center py-6"><Spinner /></li> : th.messages.length === 0 ? <li className="py-6 text-center text-sm text-ink-500">{t('sc.orderMsg.empty')}</li> : th.messages.map((m) => (
            <li key={m.id} className={`flex ${m.fromYou ? 'justify-end' : 'justify-start'}`} data-testid="order-message">
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${m.fromYou ? 'rounded-se-md bg-brand-600 text-white' : 'rounded-ss-md bg-white text-ink-900 shadow-sm'}`}>
                <p className={`mb-0.5 text-[11px] font-semibold ${m.fromYou ? 'text-white/80' : 'text-brand-700'}`}>{m.fromYou ? t('sc.orderMsg.you') : store} · <span className="font-normal">{formatDateTime(m.createdAt, t.locale)}</span></p>
                <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
              </div>
            </li>
          ))}
          <li ref={end} aria-hidden />
        </ol>
        <form onSubmit={send} className="space-y-2">
          <label htmlFor="om-text" className="sr-only">{t('sc.orderMsg.placeholder')}</label>
          <textarea id="om-text" className="input min-h-20" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('sc.orderMsg.placeholder')} data-testid="order-message-text" />
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs text-ink-500"><ShieldCheck className="size-3.5 shrink-0" aria-hidden />{t('sc.orderMsg.note')}</p>
            <button type="submit" className="btn-primary" disabled={busy || !text.trim()} data-testid="order-message-send">{busy ? <Spinner /> : <Send className="size-4 rtl:-scale-x-100" aria-hidden />}{t('sc.orderMsg.send')}</button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
