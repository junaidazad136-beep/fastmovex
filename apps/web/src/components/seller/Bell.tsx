'use client';

import {
  AlertTriangle, Bell, Boxes, CheckCheck, LifeBuoy, Megaphone, MessageCircleQuestion, MessageSquare, Package, RotateCcw, ShieldCheck, ShoppingBag, UserPlus, Wallet, Warehouse, type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import { useT } from '@/lib/i18n/client';
import type { Locale } from '@/lib/i18n/config';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { useAgo } from './kit';

interface Item { id: string; type: string; title: string; body: string; data: Record<string, unknown> | null; readAt: string | null; createdAt: string }
interface Page { items: Item[]; nextCursor: string | null; unread: number }

/** The count comes from the shell's 30-second summary, so the bell costs no extra polling. */
export const BELL_EVENT = 'fmx:seller-bell';

const ICON: Record<string, LucideIcon> = {
  SELLER_NEW_ORDER: ShoppingBag, SELLER_LATE_PACKING: AlertTriangle, SELLER_CANCEL_FEE: AlertTriangle, SELLER_RETURN_NEW: RotateCcw,
  SELLER_WARRANTY_NEW: ShieldCheck, SELLER_WARRANTY_OVERDUE: ShieldCheck, SELLER_LOW_STOCK: Boxes, SELLER_PRODUCT_STATUS: Package,
  SELLER_QUESTION_NEW: MessageCircleQuestion, SELLER_MESSAGE_NEW: MessageSquare, SELLER_CASE_REPLY: LifeBuoy, PAYOUT_PAID: Wallet,
  SELLER_BANK_CHANGED: Wallet, SELLER_ADS_BUDGET: Megaphone, SELLER_FBF_RECEIVED: Warehouse, SELLER_TEAM_JOINED: UserPlus,
};

/** Where a notification leads in Seller Central. Exported for tests. */
export function bellHref(l: Locale, n: Pick<Item, 'type' | 'data'>): string {
  const d = n.data ?? {};
  const s = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
  switch (n.type) {
    case 'SELLER_NEW_ORDER': case 'SELLER_LATE_PACKING': case 'SELLER_CANCEL_FEE':
      return s('orderNumber') ? `${paths.sellerOrders(l)}?tab=all&q=${encodeURIComponent(s('orderNumber'))}` : paths.sellerOrders(l);
    case 'SELLER_RETURN_NEW': return paths.sellerReturns(l);
    case 'SELLER_WARRANTY_NEW': case 'SELLER_WARRANTY_OVERDUE': return paths.sellerWarranty(l);
    case 'SELLER_LOW_STOCK': return paths.sellerInventory(l, 'low');
    case 'SELLER_PRODUCT_STATUS': return s('productId') ? paths.sellerProduct(l, s('productId')) : paths.sellerProducts(l);
    case 'SELLER_QUESTION_NEW': return paths.sellerQuestions(l);
    case 'SELLER_MESSAGE_NEW': return s('thread') ? paths.sellerMessage(l, s('thread')) : paths.sellerMessages(l);
    case 'SELLER_CASE_REPLY': return s('case') ? paths.sellerCase(l, s('case')) : paths.sellerHelp(l);
    case 'PAYOUT_PAID': case 'SELLER_BANK_CHANGED': return paths.sellerPayments(l);
    case 'SELLER_ADS_BUDGET': return paths.sellerAds(l);
    case 'SELLER_FBF_RECEIVED': return paths.sellerFbf(l);
    case 'SELLER_TEAM_JOINED': return paths.sellerTeam(l);
    default: return paths.seller(l);
  }
}

/** Seller Central's bell: what needs the seller's attention, newest first, each opening the right page. */
export function SellerBell() {
  const t = useT();
  const l = t.locale;
  const router = useRouter();
  const ago = useAgo();
  const [count, setCount] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = (e: Event) => setCount((e as CustomEvent<number>).detail);
    window.addEventListener(BELL_EVENT, on);
    return () => window.removeEventListener(BELL_EVENT, on);
  }, []);

  const load = useCallback(async (cursor?: string) => {
    setBusy(true);
    try {
      const r = await api<Page>(`/seller/notifications${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
      setPage((x) => (cursor && x ? { ...r, items: [...x.items, ...r.items] } : r));
      setCount(r.unread);
    } catch { setPage((x) => x ?? { items: [], nextCursor: null, unread: 0 }); } finally { setBusy(false); }
  }, []);
  useEffect(() => { if (open) void load(); }, [open, load]);

  // close on outside tap and Escape
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc); };
  }, [open]);

  async function go(n: Item) {
    setOpen(false);
    if (!n.readAt) {
      setCount((c) => (c ? c - 1 : c));
      void api<{ unread: number }>('/seller/notifications/read', { method: 'POST', body: { id: n.id } }).then((r) => setCount(r.unread)).catch(() => {});
    }
    router.push(bellHref(l, n));
  }
  async function readAll() {
    const r = await api<{ unread: number }>('/seller/notifications/read', { method: 'POST', body: {} }).catch(() => null);
    if (!r) return;
    setCount(r.unread);
    setPage((x) => x && { ...x, items: x.items.map((i) => ({ ...i, readAt: i.readAt ?? new Date().toISOString() })) });
  }

  if (count === null) return null; // not an approved seller (yet)
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        className="relative flex size-9 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100" aria-label={`${t('sc.bell.open')}${count ? ` (${count})` : ''}`} data-testid="seller-bell">
        <Bell className="size-5" aria-hidden />
        {count > 0 && <span className="tabular absolute -end-0.5 -top-0.5 min-w-[18px] rounded-full bg-danger-600 px-1 text-center text-[10.5px] font-bold leading-[18px] text-white ring-2 ring-white" data-testid="seller-bell-count">{count > 99 ? '99+' : count}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label={t('sc.bell.title')} className="fixed inset-x-2 top-[4.25rem] z-50 max-h-[75dvh] overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-[0_20px_48px_rgb(0_0_0/0.18)] sm:absolute sm:inset-x-auto sm:end-0 sm:top-11 sm:w-96" data-testid="seller-bell-panel">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <p className="font-bold">{t('sc.bell.title')}</p>
            {count > 0 && <button type="button" onClick={() => void readAll()} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline" data-testid="seller-bell-readall"><CheckCheck className="size-3.5" aria-hidden />{t('sc.bell.markAll')}</button>}
          </div>
          <div className="max-h-[calc(75dvh-3.25rem)] overflow-y-auto overscroll-contain">
            {!page ? <div className="flex justify-center p-8"><Spinner /></div> : page.items.length === 0 ? (
              <div className="px-6 py-10 text-center"><p className="font-semibold text-ink-900">{t('sc.bell.empty')}</p><p className="mt-1 text-sm text-ink-500">{t('sc.bell.emptyText')}</p></div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {page.items.map((n) => {
                  const Icon = ICON[n.type] ?? Bell;
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => void go(n)} className={`flex w-full gap-3 px-4 py-3 text-start transition hover:bg-ink-25 ${n.readAt ? '' : 'bg-brand-50/50'}`} data-testid="seller-bell-item">
                        <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${n.readAt ? 'bg-ink-100 text-ink-500' : 'bg-brand-100 text-brand-700'}`}><Icon className="size-4" aria-hidden /></span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className={`text-sm ${n.readAt ? 'font-medium text-ink-800' : 'font-bold text-ink-900'}`}>{n.title}</span>
                            <span className="shrink-0 text-[11px] text-ink-400">{ago(n.createdAt)}</span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-600">{n.body}</span>
                        </span>
                        {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {page?.nextCursor && (
              <div className="p-3 text-center"><button type="button" className="btn-ghost text-sm" disabled={busy} onClick={() => void load(page.nextCursor!)}>{busy && <Spinner />}{t('sc.bell.more')}</button></div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
