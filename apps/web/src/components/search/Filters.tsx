'use client';

import { SlidersHorizontal, Star } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import type { SearchResult } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { toUrlParams, type ListingQuery } from '@/lib/listing';
import { swatchFor } from '@/lib/colors';
import { decimalToMinor } from '@/lib/money';
import { useShop } from '@/lib/state/shop';
import { pick } from '@/lib/urls';
import { Dialog } from '../ui/Dialog';
import { startNav } from '@/components/layout/NavProgress';

interface Props {
  query: ListingQuery;
  facets: SearchResult['facets'];
  basePath: string;
  /** Keys fixed by the page itself (e.g. the category on a category page). */
  fixed?: (keyof ListingQuery)[];
  categoryBase?: string;
}

function href(basePath: string, q: Partial<ListingQuery>, fixed: (keyof ListingQuery)[]) {
  const params = new URLSearchParams(toUrlParams(q, fixed));
  const s = params.toString();
  return s ? `${basePath}?${s}` : basePath;
}

function Panel({ query, facets, basePath, fixed = [], categoryBase, onNavigate, sheet = false }: Props & { onNavigate: (url: string) => void; sheet?: boolean }) {
  const t = useT();
  const { market } = useShop();
  const [min, setMin] = useState(query.min ?? '');
  const [max, setMax] = useState(query.max ?? '');
  const [priceError, setPriceError] = useState('');
  // Checkboxes react at once; the URL (and the results) follow when navigation completes.
  const [local, setLocal] = useState({ brands: query.brands, rating: query.rating, inStock: query.inStock, sizes: query.sizes ?? [], colors: query.colors ?? [] });
  useEffect(() => { setMin(query.min ?? ''); setMax(query.max ?? ''); }, [query.min, query.max]);
  useEffect(() => { setLocal({ brands: query.brands, rating: query.rating, inStock: query.inStock, sizes: query.sizes ?? [], colors: query.colors ?? [] }); }, [query.brands, query.rating, query.inStock, query.sizes, query.colors]);

  const go = (patch: Partial<ListingQuery>) => {
    setLocal((x) => ({ ...x, ...(patch.brands ? { brands: patch.brands } : {}), ...('rating' in patch ? { rating: patch.rating } : {}), ...('inStock' in patch ? { inStock: !!patch.inStock } : {}), ...(patch.sizes ? { sizes: patch.sizes } : {}), ...(patch.colors ? { colors: patch.colors } : {}) }));
    onNavigate(href(basePath, { ...query, ...patch, page: 1 }, fixed));
  };

  function applyPrice(e: React.FormEvent) {
    e.preventDefault();
    const a = min.trim() ? decimalToMinor(min, market.currency.minorUnits) : null;
    const b = max.trim() ? decimalToMinor(max, market.currency.minorUnits) : null;
    if ((min.trim() && a === null) || (max.trim() && b === null) || (a && b && BigInt(a) > BigInt(b))) {
      setPriceError(t('search.priceInvalid'));
      return;
    }
    setPriceError('');
    go({ min: min.trim() || undefined, max: max.trim() || undefined });
  }

  const showCategories = !fixed.includes('category') && facets.categories.length > 0;
  return (
    <div className={`text-sm ${sheet ? 'space-y-5' : 'space-y-6'}`}>
      {showCategories && (
        <fieldset>
          <legend className={`mb-2 font-bold text-ink-900 ${sheet ? 'text-[15px]' : ''}`}>{t('search.filterCategory')}</legend>
          <ul className={sheet ? 'flex flex-wrap gap-2' : 'space-y-1'}>
            {facets.categories.slice(0, 12).map((c) => (
              <li key={c.slug}>
                <Link
                  href={categoryBase ? `${categoryBase}${c.slug}` : href(basePath, { ...query, category: c.slug, page: 1 }, fixed)}
                  className={sheet
                    ? `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${query.category === c.slug ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-ink-200 bg-white text-ink-800'}`
                    : `flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-ink-100 ${query.category === c.slug ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink-700'}`}
                >
                  <span>{pick(t.locale, c.name, c.nameAr)}</span>
                  <span className="tabular text-xs text-ink-400">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {(facets.sizes?.length ?? 0) > 1 || local.sizes.length ? (
        <fieldset data-testid="filter-sizes">
          <legend className={`mb-2 font-bold text-ink-900 ${sheet ? 'text-[15px]' : ''}`}>{t('search.filterSize')}</legend>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-2">
            {(facets.sizes ?? []).map((o) => {
              const on = local.sizes.some((v) => v.toLowerCase() === o.value.toLowerCase());
              return (
                <li key={o.value}>
                  <label className={`flex h-11 cursor-pointer items-center justify-center rounded-xl border px-1 text-[13px] font-semibold tabular has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-400 ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-900 hover:border-ink-400'}`}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => go({ sizes: on ? local.sizes.filter((v) => v.toLowerCase() !== o.value.toLowerCase()) : [...local.sizes, o.value] })} />
                    <bdi className="truncate">{o.value}</bdi>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {(facets.colors?.length ?? 0) > 1 || local.colors.length ? (
        <fieldset data-testid="filter-colors">
          <legend className={`mb-2 font-bold text-ink-900 ${sheet ? 'text-[15px]' : ''}`}>{t('search.filterColor')}</legend>
          <ul className="flex flex-wrap gap-2">
            {(facets.colors ?? []).map((o) => {
              const on = local.colors.some((v) => v.toLowerCase() === o.value.toLowerCase());
              const sw = swatchFor(o.value);
              return (
                <li key={o.value}>
                  <label className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border ps-1.5 pe-3 text-[13px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-400 ${on ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-ink-200 bg-white text-ink-800'}`}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => go({ colors: on ? local.colors.filter((v) => v.toLowerCase() !== o.value.toLowerCase()) : [...local.colors, o.value] })} />
                    <span className={`size-6 shrink-0 rounded-full ring-1 ring-inset ring-black/15 ${sw ? '' : 'grid place-items-center bg-ink-100 text-[10px] font-bold text-ink-500'}`} style={sw ? { background: sw } : undefined} aria-hidden>{sw ? null : o.value.slice(0, 1).toUpperCase()}</span>
                    {t.locale === 'ar' && o.valueAr ? o.valueAr : o.value}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {facets.brands.length > 0 && (
        <fieldset>
          <legend className={`mb-2 font-bold text-ink-900 ${sheet ? 'text-[15px]' : ''}`}>{t('search.filterBrand')}</legend>
          <ul className={sheet ? 'flex flex-wrap gap-2' : 'space-y-1'}>
            {facets.brands.slice(0, 15).map((b) => {
              const checked = local.brands.includes(b.slug);
              return (
                <li key={b.slug}>
                  <label className={sheet ? `inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-400 ${checked ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-ink-200 bg-white text-ink-800'}` : 'flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink-100'}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => go({ brands: checked ? local.brands.filter((x) => x !== b.slug) : [...local.brands, b.slug] })}
                      className={sheet ? 'sr-only' : 'size-4 rounded border-ink-300 accent-brand-600'}
                    />
                    <span className={sheet ? '' : 'flex-1 text-ink-700'}>{b.name}</span>
                    <span className="tabular text-xs text-ink-400">{b.count}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      <form onSubmit={applyPrice}>
        <fieldset>
          <legend className={`mb-2 font-bold text-ink-900 ${sheet ? 'text-[15px]' : ''}`}>{t('search.filterPrice', { currency: market.currency.code })}</legend>
          <div className="flex items-center gap-2">
            <input
              inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder={t('search.minPrice')}
              aria-label={t('search.minPrice')} className="input py-2 text-sm" aria-invalid={!!priceError}
            />
            <span className="text-ink-400">–</span>
            <input
              inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder={t('search.maxPrice')}
              aria-label={t('search.maxPrice')} className="input py-2 text-sm" aria-invalid={!!priceError}
            />
            <button type="submit" className="btn-secondary px-3 py-2">{t('common.apply')}</button>
          </div>
          {priceError && <p className="field-error" role="alert">{priceError}</p>}
        </fieldset>
      </form>

      <fieldset>
        <legend className={`mb-2 font-bold text-ink-900 ${sheet ? 'text-[15px]' : ''}`}>{t('search.filterRating')}</legend>
        <ul className={sheet ? 'flex flex-wrap items-center gap-2' : 'space-y-1'}>
          {[4, 3, 2].map((r) => (
            <li key={r}>
              <label className={sheet ? `inline-flex cursor-pointer items-center rounded-full border px-3 py-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-400 ${local.rating === r ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-ink-200 bg-white'}` : 'flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink-100'}>
                <input type="radio" name="rating" checked={local.rating === r} onChange={() => go({ rating: r })} className={sheet ? 'sr-only' : 'size-4 accent-brand-600'} />
                <span className={`inline-flex items-center gap-1 ${sheet ? '' : 'text-ink-700'}`}>
                  <Star className="size-3.5 fill-sand-500 text-sand-500" aria-hidden />
                  {t('search.ratingAndUp', { n: r })}
                </span>
              </label>
            </li>
          ))}
          {local.rating && (
            <li><button type="button" onClick={() => go({ rating: undefined })} className="link px-2 text-xs">{t('common.clear')}</button></li>
          )}
        </ul>
      </fieldset>

      <label className={sheet ? 'flex cursor-pointer items-center justify-between rounded-xl border border-ink-200 bg-white px-3.5 py-3' : 'flex cursor-pointer items-center gap-2.5 px-2'}>
        {sheet ? <span className="font-semibold text-ink-900">{t('search.inStockOnly')}</span> : null}
        <input type="checkbox" checked={local.inStock} onChange={() => go({ inStock: !local.inStock })} className="size-4 rounded accent-brand-600" />
        {sheet ? null : <span className="font-medium text-ink-800">{t('search.inStockOnly')}</span>}
      </label>
    </div>
  );
}

/**
 * Filters, two ways: a sidebar on large screens (`variant="sidebar"`) and, on phones and tablets, a full-width button in
 * the results toolbar that opens the same panel in a sheet (`variant="button"`) — so the products keep the whole width.
 */
export function Filters({ variant, className = '', ...props }: Props & { total: number; variant: 'sidebar' | 'button' | 'chip'; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const navigate = (url: string) => { setOpen(false); startNav(); start(() => router.push(url, { scroll: false })); };
  const activeCount = props.query.brands.length + (props.query.min || props.query.max ? 1 : 0) + (props.query.rating ? 1 : 0) + (props.query.inStock ? 1 : 0) + (props.query.sizes?.length ?? 0) + (props.query.colors?.length ?? 0);
  if (variant === 'sidebar') {
    return (
      <aside className={`hidden w-60 shrink-0 lg:block ${pending ? 'opacity-60' : ''} ${className}`} aria-label={t('search.filters')}>
        <Panel {...props} onNavigate={navigate} />
      </aside>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={variant === 'chip'
          ? `inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold ${activeCount ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-ink-200 bg-white text-ink-900'} ${pending ? 'opacity-60' : ''} ${className}`
          : `inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-3 text-sm font-semibold text-ink-900 hover:bg-ink-50 lg:hidden ${pending ? 'opacity-60' : ''} ${className}`}
        data-testid="open-filters"
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        {t('search.filters')}
        {activeCount > 0 && <span className={`tabular min-w-5 rounded-full px-1.5 text-xs leading-5 bg-brand-600 text-white`}>{activeCount}</span>}
      </button>
      <Dialog
        open={open} onClose={() => setOpen(false)} title={t('search.filters')} closeLabel={t('common.close')} sheet
        footer={(
          <div className="flex gap-2">
            {activeCount > 0 && (
              <button type="button" onClick={() => navigate(href(props.basePath, { ...props.query, brands: [], rating: undefined, inStock: false, min: undefined, max: undefined, sizes: [], colors: [], page: 1 }, props.fixed ?? []))} className="btn-secondary shrink-0 px-4" data-testid="filters-clear">{t('common.clear')}</button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="btn-primary w-full">{t('search.showResults')} · {t.plural('search.count', props.total)}</button>
          </div>
        )}
      >
        {open && <Panel {...props} onNavigate={navigate} sheet />}
      </Dialog>
    </>
  );
}
