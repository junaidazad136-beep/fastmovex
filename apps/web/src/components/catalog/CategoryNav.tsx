import { ChevronLeft } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { CategoryIcon } from '@/components/home/CategoryIcon';
import type { CategoryDetail, CategoryLink } from '@/lib/api/types';
import type { T } from '@/lib/i18n';
import { paths, pick } from '@/lib/urls';

/** Tabs only when the choice is small and clear (Men / Women / Kids / Baby, Handbags / Backpacks…). */
const TABS_MAX = 5;
const short = (locale: T['locale'], c: CategoryLink) => pick(locale, c.shortName ?? c.name, c.shortNameAr ?? c.nameAr);

/**
 * How a shopper moves down a department, phone first:
 * - Shoes:          [All · Men · Women · Kids · Baby] tabs
 * - Men's shoes:    the same tabs with Men selected, then circles for the types (Sneakers, Formal…)
 * - Men's sneakers: a back chip to Men's shoes and chips for the other types, so changing type is one tap
 * Departments with many sub-categories keep the picture circles.
 */
export function CategoryNav({ t, cat }: { t: T; cat: CategoryDetail }) {
  const { locale } = t;
  const parent = cat.parent ?? null;
  const ownTabs = !parent && cat.children.length >= 2 && cat.children.length <= TABS_MAX;
  const siblingTabs = !!parent && !cat.grandparent && parent.children.length >= 2 && parent.children.length <= TABS_MAX;

  const tabs = ownTabs
    ? { all: cat as CategoryLink, items: cat.children, active: null as string | null }
    : siblingTabs
      ? { all: parent as CategoryLink, items: parent!.children, active: cat.slug }
      : null;

  return (
    <div className="mt-3 space-y-3">
      {tabs && (
        <nav aria-label={t('category.subcategories')} data-testid="category-tabs">
          <ul className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <li className="flex min-w-full shrink-0 gap-0.5 rounded-2xl bg-ink-100 p-1 sm:min-w-0">
              {[{ slug: tabs.all.slug, label: t('category.all'), on: tabs.active === null }, ...tabs.items.map((c) => ({ slug: c.slug, label: short(locale, c), on: tabs.active === c.slug }))].map((x) => (
                <Link
                  key={x.slug}
                  href={paths.category(locale, x.slug)}
                  aria-current={x.on ? 'page' : undefined}
                  className={`flex h-9 min-w-[3.5rem] flex-1 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-3.5 text-[13px] font-semibold transition-colors active:scale-[.97] ${x.on ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-700 hover:text-ink-900'}`}
                >
                  {x.label}
                </Link>
              ))}
            </li>
          </ul>
        </nav>
      )}

      {/* types inside this page (Sneakers, Formal…), or every sub-category of a large department */}
      {cat.children.length > 0 && !ownTabs && (
        <section aria-label={t('category.shopBy')}>
          <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1" data-testid="subcategory-circles">
            {cat.children.map((c) => (
              <li key={c.slug} className="w-[72px] shrink-0">
                <Link href={paths.category(locale, c.slug)} className="group flex flex-col items-center gap-1.5 text-center">
                  <span className="grid size-16 place-items-center overflow-hidden rounded-full bg-brand-50 text-brand-700 ring-1 ring-ink-100 transition group-active:scale-95 group-hover:ring-brand-400">
                    {c.imageUrl ? (
                      <Image src={c.imageUrl} alt="" width={64} height={64} className="size-16 object-cover" />
                    ) : (
                      <CategoryIcon slug={c.slug} iconUrl={c.iconUrl} className="size-7" />
                    )}
                  </span>
                  <span className="line-clamp-2 text-[11.5px] font-medium leading-tight text-ink-700">{short(locale, c)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* deepest level: back to the parent, and the other types next to this one */}
      {parent && !tabs && (
        <nav aria-label={t('category.subcategories')} data-testid="category-siblings">
          <ul className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
            <li className="shrink-0">
              <Link href={paths.category(locale, parent.slug)} className="inline-flex h-9 items-center gap-1 rounded-full bg-ink-100 ps-2 pe-3.5 text-[13px] font-semibold text-ink-800 active:scale-[.97]">
                <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
                {t('category.allOf', { name: pick(locale, parent.name, parent.nameAr) })}
              </Link>
            </li>
            {parent.children.map((c) => {
              const on = c.slug === cat.slug;
              return (
                <li key={c.slug} className="shrink-0">
                  <Link
                    href={paths.category(locale, c.slug)}
                    aria-current={on ? 'page' : undefined}
                    className={`inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold active:scale-[.97] ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-800'}`}
                  >
                    {short(locale, c)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
