'use client';

import { ArrowUp, CheckCircle2, LayoutGrid, RefreshCw, Sparkles, Zap } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import type { ProductCard as Card } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { useShop } from '@/lib/state/shop';
import { paths, pick } from '@/lib/urls';
import { ProductCard } from '../product/ProductCard';

type Reason = { kind: 'viewed' | 'wishlist' | 'bought'; category: { name: string; nameAr: string | null } } | { kind: 'deal' | 'popular' | 'new' | 'category' };
type Item = Card & { reason: Reason };
interface Chip { slug: string; name: string; nameAr: string | null }
interface Page { items: Item[]; page: number; hasMore: boolean; personal: boolean; chips?: Chip[] }
interface Saved { chip: string; items: Item[]; page: number; hasMore: boolean; personal: boolean; chips: Chip[]; y: number; at: number; who: string }

const KEY = 'fmx_for_you';
const LIMIT = 20;
/** a full-width tile after every this many cards, so the feed does not feel like one long grid */
const TILE_EVERY = 12;

/**
 * "For you": an endless grid at the bottom of the home page. The next page loads before you reach the end;
 * chips narrow it to a category; each card says why it is there. Coming back from a product puts you where you were.
 */
export function ForYouFeed({ exclude = [], initial = null }: { exclude?: string[]; initial?: { items: unknown[]; hasMore: boolean; chips?: Chip[] } | null }) {
  const t = useT();
  const l = t.locale;
  const { status, user } = useSession();
  const { market } = useShop();
  const who = status === 'user' ? (user?.id ?? 'user') : 'guest';
  const [chip, setChip] = useState('');
  // a guest sees the first page at once, straight from the page itself; a signed-in shopper gets theirs right after
  const first = useRef(initial ? { items: (initial.items as Item[]).filter((i) => !exclude.includes(i.id)), hasMore: initial.hasMore, chips: initial.chips ?? [] } : null);
  const [chips, setChips] = useState<Chip[]>(first.current?.chips ?? []);
  const [items, setItems] = useState<Item[]>(first.current?.items ?? []);
  const [page, setPage] = useState(first.current ? 1 : 0);
  const [hasMore, setHasMore] = useState(first.current?.hasMore ?? true);
  const [personal, setPersonal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const top = useRef<HTMLElement>(null);
  const hidden = useRef(exclude);
  hidden.current = exclude;
  // the chips stop right under the search bar while scrolling: their top follows the header's visible bottom edge
  const chipsRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(0);
  useEffect(() => {
    let frame = 0;
    const place = () => {
      frame = 0;
      const h = document.querySelector('header.sticky') as HTMLElement | null;
      const bottom = h ? Math.max(0, Math.round(h.getBoundingClientRect().bottom)) : 0;
      stickRef.current = bottom;
      const el = chipsRef.current;
      if (el) {
        el.style.top = `${bottom}px`;
        // stuck under the header: solid bar with an edge, like a tab bar (Binance-style)
        el.dataset.stuck = String(Math.round(el.getBoundingClientRect().top) <= bottom && window.scrollY > 0);
      }
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(place); };
    place();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame); };
  }, [chips.length]);
  const state = useRef({ chip, items, page, hasMore, personal, chips, who });
  state.current = { chip, items, page, hasMore, personal, chips, who };

  const load = useCallback(async (nextPage: number, forChip: string, replace = false) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setFailed(false);
    try {
      const qs = new URLSearchParams({ page: String(nextPage), limit: String(LIMIT) });
      if (forChip) qs.set('category', forChip);
      if (hidden.current.length) qs.set('exclude', hidden.current.slice(0, 60).join(','));
      const r = await api<Page>(`/home/for-you?${qs}`, { auth: 'optional' });
      setItems((x) => {
        // never what this page already shows above (Hot / New / Deals), never twice
        const have = new Set([...(replace ? [] : x.map((i) => i.id)), ...hidden.current]);
        return [...(replace ? [] : x), ...r.items.filter((i) => !have.has(i.id))];
      });
      setPage(r.page);
      setHasMore(r.hasMore);
      if (r.chips) { setChips(r.chips); setPersonal(r.personal); }
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  // first page (or what was on screen before opening a product)
  useEffect(() => {
    if (status === 'loading') return;
    let saved: Saved | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; } catch { /* private mode */ }
    if (saved && saved.who === who && Date.now() - saved.at < 15 * 60_000 && saved.items.length) {
      setChip(saved.chip); setChips(saved.chips); setItems(saved.items); setPage(saved.page); setHasMore(saved.hasMore); setPersonal(saved.personal);
      const y = saved.y;
      // once now, and again when the photos above have taken their space
      const go = () => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
      requestAnimationFrame(() => requestAnimationFrame(go));
      setTimeout(go, 400);
      setTimeout(go, 1000);
      try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
      return;
    }
    const f = first.current;
    if (who === 'guest' && f?.items.length) {
      setChip(''); setChips(f.chips); setItems(f.items); setPage(1); setHasMore(f.hasMore); setPersonal(false);
      return;
    }
    // signed in: the guest cards stay until the shopper's own page replaces them (no flash of empty boxes)
    if (!f?.items.length) { setItems([]); setPage(0); }
    setHasMore(true); setChip('');
    void load(1, '', true);
  }, [status, who, load]);

  // remember the feed when leaving for a product, so "back" returns to the same card
  useEffect(() => {
    const save = () => {
      const s = state.current;
      if (!s.items.length) return;
      const data: Saved = { chip: s.chip, items: s.items.slice(0, 200), page: s.page, hasMore: s.hasMore, personal: s.personal, chips: s.chips, y: window.scrollY, at: Date.now(), who: s.who };
      try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch { /* full or private */ }
    };
    const onClick = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('[data-testid="for-you"] a')) save(); };
    document.addEventListener('click', onClick, true);
    window.addEventListener('pagehide', save);
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('pagehide', save); };
  }, []);

  // the next page starts loading well before the last card is on screen
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || failed || page === 0) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !busy.current) void load(state.current.page + 1, state.current.chip);
    }, { rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, failed, page, load]);

  // "back to top" once the shopper is deep in the feed
  useEffect(() => {
    const onScroll = () => {
      const s = top.current;
      setShowTop(!!s && window.scrollY > s.offsetTop + window.innerHeight * 1.5);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const pickChip = (slug: string, el?: HTMLElement) => {
    // the tapped chip slides to the middle, so a half-hidden one is fully shown
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    if (slug === chip) return;
    setChip(slug);
    setItems([]); setPage(0); setHasMore(true);
    void load(1, slug, true);
    const grid = document.querySelector('[data-testid="for-you-grid"]') as HTMLElement | null;
    const chipsH = (document.querySelector('[data-testid="for-you-chips"]') as HTMLElement | null)?.offsetHeight ?? 0;
    if (grid && grid.getBoundingClientRect().top < stickRef.current + chipsH) window.scrollTo({ top: grid.getBoundingClientRect().top + window.scrollY - stickRef.current - chipsH - 8, behavior: 'smooth' });
  };

  const note = (r: Reason) => {
    switch (r.kind) {
      case 'viewed': return t('home.fyViewed', { cat: pick(l, r.category.name, r.category.nameAr) });
      case 'wishlist': return t('home.fyWishlist', { cat: pick(l, r.category.name, r.category.nameAr) });
      case 'bought': return t('home.fyBought', { cat: pick(l, r.category.name, r.category.nameAr) });
      case 'deal': return t('home.fyDeal');
      case 'popular': return t('home.fyPopular');
      case 'new': return t('home.fyNew');
      default: return null;
    }
  };

  if (!loading && !failed && page > 0 && items.length === 0 && !chip) return null; // nothing to show at all
  const title = t('home.forYou');
  const tiles = [
    { href: paths.offers(l), Icon: Zap, title: t('home.fyTileDeals'), text: t('home.fyTileDealsText'), cls: 'from-[#ff5a3c] to-[#d9264a]' },
    { href: `/${l}/categories`, Icon: LayoutGrid, title: t('home.fyTileCats'), text: t('home.fyTileCatsText'), cls: 'from-brand-600 to-[#3b0f8c]' },
  ];

  return (
    <section ref={top} className="container-page mt-10 scroll-mt-24" aria-labelledby="for-you-h" data-testid="for-you">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="for-you-h" className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">
            <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-[#ff5a8a] text-white shadow-[0_4px_12px_rgb(109_40_217/0.35)]" aria-hidden><Sparkles className="size-4" /></span>
            {title}
          </h2>
          <p className="mt-1 text-sm text-ink-500">
            {personal ? t('home.fySubPersonal') : t('home.fySubGuest')}
            {!personal && status === 'guest' && <> <Link href={paths.login(l, `/${l}`)} className="link font-semibold">{t('home.fySignIn')}</Link></>}
          </p>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="no-scrollbar sticky z-30 -mx-4 mt-2 flex gap-2 overflow-x-auto bg-ink-25 px-4 py-2.5 transition-shadow data-[stuck=true]:border-b data-[stuck=true]:border-ink-100 data-[stuck=true]:shadow-[0_6px_12px_-8px_rgb(0_0_0/0.18)]" ref={chipsRef} role="group" aria-label={t('home.fyFilter')} data-testid="for-you-chips">
          {[{ slug: '', name: t('home.fyAll'), nameAr: null }, ...chips].map((c) => {
            const on = c.slug === chip;
            return (
              <button key={c.slug || 'all'} type="button" onClick={(e) => pickChip(c.slug, e.currentTarget)} aria-pressed={on}
                className={`shrink-0 whitespace-nowrap rounded-lg border px-3.5 py-1.5 text-[13px] font-semibold transition ${on ? 'border-ink-900 bg-ink-900 text-white' : 'border-ink-200 bg-white text-ink-800 hover:border-ink-400'}`}
                data-testid={`fy-chip-${c.slug || 'all'}`}>
                {c.slug ? pick(l, c.name, c.nameAr) : c.name}
              </button>
            );
          })}
        </div>
      )}

      <ul className="mt-1 grid grid-cols-3 gap-2 sm:gap-3 md:grid-cols-4 xl:grid-cols-5" data-testid="for-you-grid">
        {items.map((p, i) => {
          const tile = i > 0 && i % TILE_EVERY === 0 ? tiles[(i / TILE_EVERY - 1) % tiles.length] : null;
          return (
            <Fragment key={p.id}>
              {tile && (
                <li className="col-span-full">
                  <Link href={tile.href} className={`feed-in flex items-center gap-4 rounded-2xl bg-gradient-to-r ${tile.cls} p-4 text-white shadow-[0_8px_24px_rgb(0_0_0/0.12)] sm:p-5`} data-testid="for-you-tile">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/20"><tile.Icon className="size-6" aria-hidden /></span>
                    <span className="min-w-0 flex-1"><span className="block text-base font-extrabold sm:text-lg">{tile.title}</span><span className="block text-sm text-white/85">{tile.text}</span></span>
                    <span className="hidden rounded-xl bg-white px-4 py-2 text-sm font-bold text-ink-900 sm:block">{t('home.fyGo')}</span>
                  </Link>
                </li>
              )}
              <li className="feed-in min-w-0" style={{ animationDelay: `${(i % LIMIT) * 30}ms` }}>
                <ProductCard p={p} t={t} minorUnits={market.currency.minorUnits} compact note={note(p.reason)} sizes="(min-width: 1280px) 18vw, (min-width: 768px) 24vw, 32vw" />
              </li>
            </Fragment>
          );
        })}
        {loading && Array.from({ length: items.length ? 4 : 8 }, (_, i) => (
          <li key={`s${i}`} aria-hidden className="overflow-hidden rounded-2xl border border-ink-100 bg-white">
            <div className="skeleton aspect-square rounded-none" />
            <div className="space-y-2 p-2.5"><div className="skeleton h-3.5 w-11/12" /><div className="skeleton h-3.5 w-2/3" /><div className="skeleton h-5 w-1/2" /><div className="skeleton h-8 w-full" /></div>
          </li>
        ))}
      </ul>

      <div ref={sentinel} aria-hidden className="h-px" />
      <p className="sr-only" aria-live="polite">{loading ? t('home.fyLoading') : ''}</p>

      {failed && (
        <div className="mt-4 flex flex-col items-center gap-2 text-center text-sm text-ink-500" role="alert">
          {t('home.fyError')}
          <button type="button" onClick={() => void load(page + 1, chip, page === 0)} className="btn-secondary px-4 py-2 text-sm" data-testid="for-you-retry"><RefreshCw className="size-4" aria-hidden />{t('common.retry')}</button>
        </div>
      )}
      {!hasMore && !loading && items.length > 0 && (
        <div className="mx-auto mt-6 max-w-md rounded-2xl border border-ink-100 bg-white p-6 text-center" data-testid="for-you-end">
          <CheckCircle2 className="mx-auto size-9 text-success-600" aria-hidden />
          <p className="mt-2 font-bold text-ink-900">{t('home.fyEnd')}</p>
          <p className="mt-1 text-sm text-ink-500">{t('home.fyEndText')}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href={paths.offers(l)} className="btn-secondary px-4 py-2 text-sm">{t('home.fyTileDeals')}</Link>
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="btn-primary px-4 py-2 text-sm"><ArrowUp className="size-4" aria-hidden />{t('home.fyTop')}</button>
          </div>
        </div>
      )}
      {!loading && chip && items.length === 0 && !failed && <p className="mt-6 text-center text-sm text-ink-500">{t('home.fyEmptyChip')}</p>}

      <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label={t('home.fyTop')}
        className={`fixed end-4 z-30 flex size-11 items-center justify-center rounded-full bg-ink-900 text-white shadow-[0_8px_20px_rgb(0_0_0/0.25)] transition-all duration-200 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-8 ${showTop ? 'opacity-100' : 'pointer-events-none translate-y-3 opacity-0'}`}
        data-testid="back-to-top" tabIndex={showTop ? 0 : -1}>
        <ArrowUp className="size-5" aria-hidden />
      </button>
    </section>
  );
}
