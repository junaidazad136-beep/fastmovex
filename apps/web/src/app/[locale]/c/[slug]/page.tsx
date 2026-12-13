import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CategoryNav } from '@/components/catalog/CategoryNav';
import { SizeMemory } from '@/components/catalog/SizeMemory';
import { Ruler, X } from 'lucide-react';
import { cookies } from 'next/headers';
import { Listing } from '@/components/search/Listing';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { JsonLd } from '@/components/ui/JsonLd';
import { serverApi } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import { env } from '@/lib/env';
import { getT } from '@/lib/i18n';
import { isLocale } from '@/lib/i18n/config';
import { hasFilters, parseListing, toApiParams, type ListingQuery } from '@/lib/listing';
import { readSizes, SIZE_COOKIE, sizeScope } from '@/lib/size-memory';
import { SeoText } from '@/components/seo/SeoText';
import { alternatesFor, itemListJsonLd, seoDescriptionOf, seoTitleOf } from '@/lib/seo';
import { paths, pick } from '@/lib/urls';

async function load(slug: string) {
  try {
    return await serverApi.category(slug);
  } catch (e) {
    if (isNotFound(e)) notFound();
    throw e;
  }
}

export async function generateMetadata({ params, searchParams }: PageProps<'/[locale]/c/[slug]'>): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  const [cat, market] = await Promise.all([load(slug), serverApi.market()]);
  const name = pick(locale, cat.name, cat.nameAr);
  const country = pick(locale, market.name, market.nameAr);
  const query = parseListing(await searchParams);
  const title = seoTitleOf(locale, cat, t('meta.categoryTitle', { name, country }));
  const description = seoDescriptionOf(locale, cat, t('meta.categoryDescription', { name, country }));
  return {
    title,
    description,
    openGraph: { title, description, ...(cat.imageUrl ? { images: [{ url: cat.imageUrl, alt: name }] } : {}) },
    alternates: alternatesFor(locale, `/c/${slug}`),
    // Filtered / paged / re-sorted variants point search engines at the clean category page.
    robots: hasFilters(query) || query.page > 1 || query.q ? { index: false, follow: true } : undefined,
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps<'/[locale]/c/[slug]'>) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  let query: ListingQuery = { ...parseListing(await searchParams), category: slug };
  const [cat, market, jar] = await Promise.all([load(slug), serverApi.market(), cookies()]);
  // "Your size": the size picked in this department last time, used again unless the shopper asked for every size
  const scope = sizeScope(cat.breadcrumbs);
  const explicitSizes = query.sizes ?? [];
  const saved = !query.allSizes && !explicitSizes.length ? readSizes(jar.get(SIZE_COOKIE)?.value)[scope] : undefined;
  const mine = saved ? await serverApi.search(toApiParams({ ...query, sizes: saved }, market.currency.minorUnits)) : null;
  const remembered = !!mine && mine.total > 0;
  if (remembered) query = { ...query, sizes: saved };
  const result = remembered && mine ? mine : await serverApi.search(toApiParams(query, market.currency.minorUnits));
  if (remembered || explicitSizes.length) query = { ...query, allSizes: true };
  const name = pick(locale, cat.name, cat.nameAr);
  const crumbs = [
    { name: t('common.home'), href: paths.home(locale) },
    ...cat.breadcrumbs.map((c) => ({ name: pick(locale, c.name, c.nameAr), href: paths.category(locale, c.slug) })),
  ];

  return (
    <div className="container-page py-6">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: `${env.siteUrl}${c.href}` })),
        }}
      />
      {result.items.length && !hasFilters(query) && query.page === 1 ? <JsonLd data={itemListJsonLd(env.siteUrl, locale, result.items, name)} /> : null}
      <Breadcrumbs items={crumbs} label={t('nav.breadcrumb')} />
      <Listing
        t={t}
        result={result}
        query={query}
        basePath={paths.category(locale, slug)}
        fixed={['category']}
        minorUnits={market.currency.minorUnits}
        categoryBase={`/${locale}/c/`}
        empty={hasFilters(query)
          ? { title: t('category.noMatch'), hint: t('category.noMatchHint'), action: { label: t('common.clearAll'), href: `${paths.category(locale, slug)}${query.allSizes ? '?size=all' : ''}` } }
          : { title: t('category.emptyNamed', { name }), hint: t('category.emptyHint'), action: cat.parent ? { label: t('category.allOf', { name: pick(locale, cat.parent.name, cat.parent.nameAr) }), href: paths.category(locale, cat.parent.slug) } : { label: t('category.browseAll'), href: `/${locale}/categories` } }}
        heading={
          <div className="mb-3">
            <SizeMemory scope={scope} sizes={explicitSizes} cleared={!!query.allSizes && !remembered && !explicitSizes.length} />
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{name}</h1>
            <CategoryNav t={t} cat={cat} />
            {remembered && (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-[12.5px] text-brand-800" data-testid="your-size">
                <Ruler className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1"><b className="font-semibold">{t('search.yourSize')}: <bdi>{saved!.join(', ')}</bdi></b> · {t('search.yourSizeHint')}</span>
                <Link href={`${paths.category(locale, slug)}?size=all`} scroll={false} className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-brand-700 ring-1 ring-brand-200" aria-label={t('search.removeFilter', { name: t('search.yourSize') })} data-testid="your-size-clear">
                  <X className="size-3.5" aria-hidden />
                </Link>
              </p>
            )}
          </div>
        }
      />
      {query.page === 1 && !hasFilters(query) && !query.q ? (
        <SeoText title={t('category.about', { name })} text={(locale === 'ar' ? cat.descriptionAr : cat.description) ?? null} faqTitle={t('category.faq', { name })} faq={cat.faq ?? []} locale={locale} />
      ) : null}
    </div>
  );
}
