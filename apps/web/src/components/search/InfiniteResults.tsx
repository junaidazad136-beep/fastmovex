'use client';

import { ArrowUp, CheckCircle2, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api/client';
import type { ProductCard as Card, SearchResult } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { ProductGrid } from '../product/ProductCard';
import { ProductRow } from '../product/ProductRow';
import { ResultsView } from './ResultsView';

type Params = Record<string, string | number | boolean | undefined>;
interface Saved { key: string; items: Card[]; page: number; y: number; at: number }
const KEY = 'fmx_results_more';

/**
 * Search and category results that keep coming as you scroll (like Amazon / Temu): the next page loads before the end,
 * "Showing 48 of 120" with a thin bar says how far you are, and the end says so with other places to look.
 * The numbered pages stay in the page for search engines and keyboards. Back from a product returns to the same place.
 */
export function InfiniteResults({ initial, params, page, pageCount, total, minorUnits, count, also }: {
  initial: Card[]; params: Params; page: number; pageCount: number; total: number; minorUnits: number; count: ReactNode;
  /** a few places to look next, shown at the end (e.g. the result's top categories) */
  also?: { label: string; href: string }[];
}) {
  const t = useT();
  const pathname = usePathname();
  // the same search with the same filters: page and items belong together
  const key = `${pathname}?${JSON.stringify({ ...params, page: undefined })}`;
  const [items, setItems] = useState(initial);
  const [at, setAt] = useState(page);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const live = useRef({ items, at, key });
  live.current = { items, at, key };

  // new search or filters: start again from what the server sent (or from where the shopper was, coming back)
  useEffect(() => {
    let saved: Saved | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; } catch { /* private mode */ }
    if (saved && saved.key === key && saved.page > page && Date.now() - saved.at < 15 * 60_000) {
      setItems(saved.items); setAt(saved.page);
      const y = saved.y;
      // once now, and again when the photos above have taken their space
      const go = () => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
      requestAnimationFrame(() => requestAnimationFrame(go));
      setTimeout(go, 400);
      setTimeout(go, 1000);
    } else { setItems(initial); setAt(page); }
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    setFailed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const save = () => {
      const s = live.current;
      if (s.at <= page) return;
      try { sessionStorage.setItem(KEY, JSON.stringify({ key: s.key, items: s.items.slice(0, 240), page: s.at, y: window.scrollY, at: Date.now() } satisfies Saved)); } catch { /* full */ }
    };
    const onClick = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('[data-testid="results"] a[href*="/p/"]')) save(); };
    document.addEventListener('click', onClick, true);
    window.addEventListener('pagehide', save);
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('pagehide', save); };
  }, [page]);

  const more = useCallback(async () => {
    if (busy.current) return;
    busy.current = true; setLoading(true); setFailed(false);
    try {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries({ ...params, page: live.current.at + 1 })) if (v !== undefined && String(v) !== '') qs.set(k, String(v));
      const r = await api<SearchResult>(`/search?${qs}`, { auth: 'none' });
      setItems((x) => { const have = new Set(x.map((p) => p.id)); return [...x, ...r.items.filter((p) => !have.has(p.id))]; });
      setAt(r.page);
    } catch { setFailed(true); } finally { busy.current = false; setLoading(false); }
  }, [params]);

  const done = at >= pageCount;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || done || failed) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) void more(); }, { rootMargin: '1000px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [done, failed, more, at]);

  const shown = Math.min(items.length, total);
  return (
    <div data-testid="results">
      <ResultsView
        count={count}
        list={<ul className="space-y-2.5">{items.map((p, i) => <li key={p.id} className={i >= initial.length ? 'feed-in' : undefined}><ProductRow p={p} t={t} minorUnits={minorUnits} priority={i < 3} /></li>)}</ul>}
        grid={<ProductGrid items={items} t={t} minorUnits={minorUnits} priorityCount={4} />}
      />
      {loading && (
        <ul className="mt-2.5 space-y-2.5" aria-hidden>
          {[0, 1].map((i) => (
            <li key={i} className="flex gap-3 rounded-2xl border border-ink-100 bg-white p-2.5">
              <div className="skeleton size-[118px] shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2 py-1"><div className="skeleton h-4 w-11/12" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-6 w-1/3" /><div className="skeleton h-9 w-full" /></div>
            </li>
          ))}
        </ul>
      )}
      <div ref={sentinel} aria-hidden className="h-px" />
      <p className="sr-only" aria-live="polite">{loading ? t('home.fyLoading') : ''}</p>

      {pageCount > 1 && !done && (
        <div className="mx-auto mt-5 max-w-xs text-center" data-testid="results-progress">
          <p className="tabular text-xs text-ink-500">{t('search.showing', { n: shown, total })}</p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-600 transition-[width] duration-300" style={{ width: `${Math.round((shown / Math.max(1, total)) * 100)}%` }} /></div>
        </div>
      )}
      {failed && (
        <div className="mt-4 flex flex-col items-center gap-2 text-center text-sm text-ink-500" role="alert">
          {t('home.fyError')}
          <button type="button" onClick={() => void more()} className="btn-secondary px-4 py-2 text-sm" data-testid="results-retry"><RefreshCw className="size-4" aria-hidden />{t('common.retry')}</button>
        </div>
      )}
      {done && pageCount > 1 && (
        <div className="mx-auto mt-6 max-w-md rounded-2xl border border-ink-100 bg-white p-6 text-center" data-testid="results-end">
          <CheckCircle2 className="mx-auto size-9 text-success-600" aria-hidden />
          <p className="mt-2 font-bold text-ink-900">{t('search.seenAll', { n: total })}</p>
          {also && also.length > 0 && (
            <>
              <p className="mt-1 text-sm text-ink-500">{t('search.lookAlso')}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">{also.map((a) => <Link key={a.href} href={a.href} className="chip">{a.label}</Link>)}</div>
            </>
          )}
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="btn-primary mt-4 px-4 py-2 text-sm"><ArrowUp className="size-4" aria-hidden />{t('home.fyTop')}</button>
        </div>
      )}
    </div>
  );
}
