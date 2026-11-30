'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';
import type { ProductCard as Card } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { Spinner } from '../ui/Spinner';
import { ProductCard } from './ProductCard';

interface Page { items: Card[]; page: number; hasMore: boolean }
const LIMIT = 12;

/**
 * "More like this": similar products below the product page, three across like everywhere else.
 * The next page loads just before you reach the end; a button stays as a fallback.
 */
export function MoreLikeThis({ slug, exclude, minorUnits }: { slug: string; exclude: string[]; minorUnits: number }) {
  const t = useT();
  const [items, setItems] = useState<Card[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const skip = useRef(exclude);

  const load = useCallback(async (next: number) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(next), limit: String(LIMIT) });
      if (skip.current.length) qs.set('exclude', skip.current.slice(0, 60).join(','));
      const r = await api<Page>(`/products/${encodeURIComponent(slug)}/similar?${qs}`, { auth: 'none' });
      setItems((x) => { const seen = new Set(x.map((i) => i.id)); return [...x, ...r.items.filter((i) => !seen.has(i.id))]; });
      setPage(r.page);
      setHasMore(r.hasMore);
    } catch {
      setHasMore(false);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => { void load(1); }, [load]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || items.length === 0) return;
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting && page < 6) void load(page + 1); }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, items.length, page, load]);

  if (!loading && items.length === 0) return null;
  return (
    <section aria-labelledby="more-like-this" className="mt-12" data-testid="more-like-this">
      <h2 id="more-like-this" className="section-title mb-4">{t('product.moreLikeThis')}</h2>
      <ul className="grid grid-cols-3 gap-2 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((p) => (
          <li key={p.id} className="min-w-0">
            <ProductCard p={p} t={t} minorUnits={minorUnits} compact sizes="(min-width: 1280px) 18vw, (min-width: 1024px) 24vw, 32vw" />
          </li>
        ))}
      </ul>
      <div ref={sentinel} className="mt-4 flex min-h-10 justify-center">
        {loading ? <Spinner className="size-5 text-ink-400" /> : hasMore && page >= 6 ? (
          <button type="button" onClick={() => void load(page + 1)} className="btn-secondary">{t('common.loadMore')}</button>
        ) : null}
      </div>
    </section>
  );
}
