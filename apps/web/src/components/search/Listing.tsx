import { X } from 'lucide-react';
import Link from 'next/link';
import type { SearchResult } from '@/lib/api/types';
import type { T } from '@/lib/i18n';
import { toApiParams, toUrlParams, type ListingQuery } from '@/lib/listing';
import { QuickChips } from './QuickChips';
import { InfiniteResults } from './InfiniteResults';
import { NoResults, SpellingNote, type EmptyNote } from './SearchHelp';
import { SearchLogger } from './SearchLogger';
import { Filters } from './Filters';
import { SortSelect } from './SortSelect';

function url(basePath: string, q: Partial<ListingQuery>, fixed: (keyof ListingQuery)[]) {
  const s = new URLSearchParams(toUrlParams(q, fixed)).toString();
  return s ? `${basePath}?${s}` : basePath;
}

export function Listing({
  t, result, query, basePath, fixed = [], minorUnits, heading, categoryBase, empty,
}: {
  /** what to say when nothing is listed (a category page says it differently from a search) */
  empty?: EmptyNote;
  t: T;
  result: SearchResult;
  query: ListingQuery;
  basePath: string;
  fixed?: (keyof ListingQuery)[];
  minorUnits: number;
  heading: React.ReactNode;
  categoryBase?: string;
}) {
  const chips: { label: string; href: string }[] = [
    ...query.brands.map((b) => ({ label: result.facets.brands.find((x) => x.slug === b)?.name ?? b, href: url(basePath, { ...query, brands: query.brands.filter((x) => x !== b), page: 1 }, fixed) })),
    ...(query.min || query.max ? [{ label: `${query.min ?? '0'} – ${query.max ?? '∞'}`, href: url(basePath, { ...query, min: undefined, max: undefined, page: 1 }, fixed) }] : []),
    ...(query.rating ? [{ label: t('search.ratingAndUp', { n: query.rating }), href: url(basePath, { ...query, rating: undefined, page: 1 }, fixed) }] : []),
    ...(query.sizes ?? []).map((v) => ({ label: `${t('search.filterSize')} ${v}`, href: url(basePath, { ...query, sizes: query.sizes!.filter((x) => x !== v), page: 1 }, fixed) })),
    ...(query.colors ?? []).map((v) => ({ label: (t.locale === 'ar' ? result.facets.colors?.find((c) => c.value.toLowerCase() === v.toLowerCase())?.valueAr : null) ?? v, href: url(basePath, { ...query, colors: query.colors!.filter((x) => x !== v), page: 1 }, fixed) })),
    ...(query.inStock ? [{ label: t('search.inStockOnly'), href: url(basePath, { ...query, inStock: false, page: 1 }, fixed) }] : []),
  ];

  return (
    <div className="lg:flex lg:gap-8">
      <Filters variant="sidebar" query={query} facets={result.facets} basePath={basePath} fixed={fixed} total={result.total} categoryBase={categoryBase} />
      <div className="min-w-0 flex-1">
        <QuickChips t={t} result={result} query={query} basePath={basePath} fixed={fixed} minorUnits={minorUnits} categoryBase={categoryBase} />
        {heading}
        {result.spelling && query.q && (
          <SpellingNote
            t={t}
            spelling={result.spelling}
            exactHref={url(basePath, { ...query, q: result.spelling.original, exact: true, page: 1 }, fixed)}
            correctedHref={url(basePath, { ...query, q: result.spelling.corrected, exact: undefined, page: 1 }, fixed)}
          />
        )}
        {/* Phones: [Filters] [Sort] side by side, count below. Large screens: count … sort (filters are in the sidebar). */}
        <div className="mb-4 flex flex-wrap items-center gap-2 max-lg:hidden lg:flex-nowrap lg:gap-3">
          <SortSelect query={query} basePath={basePath} fixed={fixed} className="min-w-0 flex-1 lg:order-last lg:flex-none" />
          <p className="w-full text-sm text-ink-500 lg:w-auto lg:flex-1" data-testid="result-count">{t.plural('search.count', result.total)}</p>
        </div>
        {chips.length > 0 && (
          <ul className="mb-4 flex flex-wrap items-center gap-2 max-lg:hidden" aria-label={t('search.activeFilters')}>
            {chips.map((c) => (
              <li key={c.label}>
                <Link href={c.href} scroll={false} className="chip chip-active" aria-label={t('search.removeFilter', { name: c.label })}>
                  {c.label} <X className="size-3.5" aria-hidden />
                </Link>
              </li>
            ))}
            <li><Link href={url(basePath, { q: query.q, category: query.category, store: query.store, brands: [] }, fixed)} scroll={false} className="link text-sm">{t('common.clearAll')}</Link></li>
          </ul>
        )}
        {query.q && result.page === 1 && <SearchLogger q={query.q} total={result.total} corrected={!!result.spelling?.auto} />}
        {result.query.matchMode === 'any' && !result.query.exactTotal && result.total > 0 && !result.spelling?.auto && (
          <p className="mb-4 rounded-xl bg-sand-50 px-4 py-3 text-sm text-sand-700">{t('search.broadMatch')}</p>
        )}
        {result.items.length ? (
          <InfiniteResults
            initial={result.items}
            params={toApiParams(query, minorUnits)}
            page={result.page}
            pageCount={result.pageCount}
            total={result.total}
            minorUnits={minorUnits}
            count={<p className="text-[12.5px] text-ink-500" data-testid="result-count-phone"><b className="font-semibold text-ink-900">{t.plural('search.count', result.total)}</b>{query.q ? <> · <bdi>{t.locale === 'ar' ? `«${query.q}»` : `“${query.q}”`}</bdi></> : null}</p>}
            also={query.category || fixed.includes('category') ? undefined : result.facets.categories.slice(0, 3).map((c) => ({ label: t.locale === 'ar' ? c.nameAr : c.name, href: url(basePath, { ...query, category: c.slug, page: 1 }, fixed) }))}
          />
        ) : (
          <NoResults t={t} help={result.noResults} minorUnits={minorUnits} empty={empty} />
        )}
        {/* the numbered pages stay for search engines and keyboards; shoppers just keep scrolling */}
        {result.pageCount > 1 && (
          <nav className="sr-only mt-10 flex items-center justify-center gap-2 focus-within:not-sr-only" data-testid="pager" aria-label={t('common.page', { page: result.page, pages: result.pageCount })}>
            {result.page > 1 && <Link rel="prev" href={url(basePath, { ...query, page: result.page - 1 }, fixed)} className="btn-secondary">{t('common.previous')}</Link>}
            <span className="tabular px-3 text-sm text-ink-500">{t('common.page', { page: result.page, pages: result.pageCount })}</span>
            {result.page < result.pageCount && <Link rel="next" href={url(basePath, { ...query, page: result.page + 1 }, fixed)} className="btn-secondary">{t('common.next')}</Link>}
          </nav>
        )}
      </div>
    </div>
  );
}
