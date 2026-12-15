import type { Metadata } from 'next';
import { CategoryTiles, PopularSearches, ProductRail } from '@/components/home/Sections';
import { HeroSlider, HomeCoupons, SpeedStrip } from '@/components/home/HomeTop';
import { RecentlyViewed } from '@/components/home/RecentlyViewed';
import { BuyItAgain } from '@/components/home/BuyItAgain';
import { ForYouFeed } from '@/components/home/ForYouFeed';
import { QuickLinks } from '@/components/home/QuickLinks';
import { TabbedRail, type RailTab } from '@/components/home/TabbedRail';
import { RailProducts } from '@/components/home/Sections';
import { JsonLd } from '@/components/ui/JsonLd';
import { serverApi } from '@/lib/api/server';
import type { HomeSection } from '@/lib/api/types';
import { env } from '@/lib/env';
import { getT } from '@/lib/i18n';
import { isLocale } from '@/lib/i18n/config';
import { alternatesFor } from '@/lib/seo';
import { bannerHref, paths, pick, viewAllHref } from '@/lib/urls';
import { notFound } from 'next/navigation';
import { Fragment } from 'react';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getT(locale);
  return { title: { absolute: t('meta.defaultTitle') }, alternates: alternatesFor(locale, '') };
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  const [feed, market, popular] = await Promise.all([serverApi.home(), serverApi.market(), serverApi.popularSearches().catch(() => ({ queries: [] }))]);
  const mu = market.currency.minorUnits;
  const legal = (market.legal ?? {}) as { supportPhone?: string; supportEmail?: string; address?: string };
  const socialLinks = Object.values(market.seo?.social ?? {}).filter((u): u is string => typeof u === 'string' && u.startsWith('https://'));

  // Titles set in the admin panel win; otherwise the built-in title for the section.
  const known = ['trending', 'best_sellers', 'featured', 'new_arrivals', 'recommended', 'fastmovex_exclusive', 'flash_deals', 'featured_sellers', 'recently_viewed'] as const;
  const titleOf = (s: HomeSection, fallback: string) =>
    s.title ? pick(locale, s.title, s.titleAr) : (known as readonly string[]).includes(s.key) ? t(`home.${s.key as (typeof known)[number]}`) : fallback;

  // A product shows in one rail only (Trending and Best sellers often pick the same items); a rail left with too few new ones is dropped.
  // Products in stock come first in every rail: a row that opens on "Out of stock" sells nothing.
  const seen = new Set<string>();
  const dedupe = (s: HomeSection): HomeSection | null => {
    if (s.type !== 'products' && s.type !== 'deals') return s;
    const left = (s.items as { id: string; inStock?: boolean }[]).filter((p) => !seen.has(p.id));
    if (left.length < 4 && left.length < s.items.length) return null;
    const items = [...left.filter((p) => p.inStock !== false), ...left.filter((p) => p.inStock === false)];
    items.forEach((p) => seen.add(p.id));
    return { ...s, items } as HomeSection;
  };
  const pickOpt = (en?: string | null, ar?: string | null) => (locale === 'ar' ? ar || en : en || ar) || null;

  const render = (s: HomeSection) => {
    const href = viewAllHref(locale, s.viewAll);
    switch (s.type) {
      case 'banners':
        if (s.key === 'hero') {
          // a short slider of the admin's campaigns: products stay in sight
          const slides = s.items.filter((b) => b.imageUrl).map((b) => ({
            id: b.id, imageUrl: b.imageUrl!, link: bannerHref(locale, b.linkUrl), headline: pickOpt(b.headline, b.headlineAr),
            kicker: pickOpt(b.kicker, b.kickerAr), subline: pickOpt(b.subline, b.sublineAr), cta: pickOpt(b.ctaLabel, b.ctaLabelAr) ?? t('home.shopNow'),
          }));
          return <HeroSlider key={s.key} slides={slides} label={t('home.promo')} />;
        }
        // the slider at the top is the only banner; a second promo mid-page repeated the "New" tab
        return null;
      case 'value_props':
        return <SpeedStrip key={s.key} />;
      case 'categories':
        return <CategoryTiles key={s.key} items={s.items} t={t} title={s.title ? pick(locale, s.title, s.titleAr) : t('home.shopByCategory')} />;
      case 'deals':
        return <ProductRail key={s.key} id={s.key} title={titleOf(s, t('home.flash_deals'))} items={s.items} t={t} minorUnits={mu} endsAt={s.endsAt} href={href} deal boxed />;
      case 'products':
        return <ProductRail key={s.key} id={s.key} title={titleOf(s, t('home.featured'))} items={s.items} t={t} minorUnits={mu} href={href} />;
      case 'stores':
        // stores are reached from the product page ("Sold by") and search, not from a row on the home page
        return null;
      default:
        return null;
    }
  };

  // The order is the one chosen in the admin panel (or the built-in default); older API answers lack the trust strip.
  const hasValueProps = feed.sections.some((s) => s.type === 'value_props');
  const sections = hasValueProps ? feed.sections : [...feed.sections.slice(0, 1), { key: 'value_props', type: 'value_props', items: [] } as HomeSection, ...feed.sections.slice(1)];

  // Best sellers / trending and new arrivals share one row with tabs; flash deals keep their own panel with the timer.
  const deduped = sections.map(dedupe);
  const TAB_KEYS = ['trending', 'best_sellers', 'new_arrivals'];
  const tabSource = deduped.filter((s): s is Extract<HomeSection, { type: 'products' | 'deals' }> => !!s && TAB_KEYS.includes(s.key) && (s.type === 'products' || s.type === 'deals'));
  const hot = [...tabSource.filter((s) => s.key === 'trending' || s.key === 'best_sellers').flatMap((s) => s.items)];
  const fresh = tabSource.find((s) => s.key === 'new_arrivals');
  const tabs = ([
    hot.length ? { key: 'hot', label: t('home.tabHot'), node: <RailProducts id="hot" label={t('home.tabHot')} items={hot} t={t} minorUnits={mu} compact />, href: viewAllHref(locale, tabSource.find((s) => s.key === 'trending')?.viewAll) } : null,
    fresh?.items.length ? { key: 'new', label: t('home.tabNew'), node: <RailProducts id="new" label={t('home.tabNew')} items={fresh.items} t={t} minorUnits={mu} compact />, href: viewAllHref(locale, fresh.viewAll) } : null,
  ] as (RailTab | null)[]).filter((x): x is RailTab => !!x);
  const useTabs = tabs.length >= 2;
  const tabbed = useTabs ? <TabbedRail key="tabs" tabs={tabs} seeAll={t('common.seeAll')} /> : null;
  // Under the categories: the shortcut chips; after the flash deals (or the categories): the tabs, then the coupons
  const rest = deduped.filter((s) => !(useTabs && s && TAB_KEYS.includes(s.key)));
  const rows: (HomeSection | 'tabs' | 'quick' | 'coupons' | null)[] = [...rest];
  const cats = rows.findIndex((s) => typeof s === 'object' && s?.type === 'categories');
  rows.splice(cats >= 0 ? cats + 1 : 0, 0, 'quick');
  const deal = rows.findIndex((s) => typeof s === 'object' && s?.type === 'deals');
  const after = deal >= 0 ? deal + 1 : cats >= 0 ? cats + 2 : 1;
  rows.splice(after, 0, ...(useTabs ? ['tabs' as const] : []), 'coupons');
  // the guest "For you" first page comes with the page (cached), so the grid is never a wall of grey boxes
  const forYou = await serverApi.forYouGuest([...seen], 20).catch(() => null);

  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': ['Organization', 'OnlineStore'],
              '@id': `${env.siteUrl}/#org`, name: 'FastMoveX', alternateName: 'فاست موف إكس', url: env.siteUrl, logo: `${env.siteUrl}/icons/icon-512.png`,
              description: t('meta.defaultDescription'),
              areaServed: { '@type': 'Country', name: 'Qatar' },
              // social profiles tie the shop's pages together in Google (knowledge panel)
              ...(socialLinks.length ? { sameAs: socialLinks } : {}),
              ...(legal.supportPhone || legal.supportEmail
                ? { contactPoint: { '@type': 'ContactPoint', contactType: 'customer service', areaServed: 'QA', availableLanguage: ['en', 'ar'], ...(legal.supportPhone && { telephone: legal.supportPhone }), ...(legal.supportEmail && { email: legal.supportEmail }) } }
                : {}),
              ...(legal.address ? { address: { '@type': 'PostalAddress', streetAddress: legal.address, addressCountry: 'QA' } } : {}),
            },
            {
              '@type': 'WebSite',
              '@id': `${env.siteUrl}/#website`,
              url: `${env.siteUrl}/${locale}`,
              name: t('meta.siteName'),
              inLanguage: locale,
              publisher: { '@id': `${env.siteUrl}/#org` },
              potentialAction: {
                '@type': 'SearchAction',
                target: { '@type': 'EntryPoint', urlTemplate: `${env.siteUrl}/${locale}/search?q={search_term_string}` },
                'query-input': 'required name=search_term_string',
              },
            },
          ],
        }}
      />
      <h1 className="sr-only">{t('meta.defaultTitle')}</h1>
      <PopularSearches queries={popular.queries} t={t} />
      {rows.map((s, i) => (
        <Fragment key={i}>{s === 'tabs' ? tabbed : s === 'quick' ? <QuickLinks t={t} /> : s === 'coupons' ? <HomeCoupons /> : s ? render(s) : null}</Fragment>
      ))}
      <BuyItAgain />
      <RecentlyViewed />
      <ForYouFeed exclude={[...seen]} initial={forYou} />
    </>
  );
}
