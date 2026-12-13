import { Headset, PackageSearch, Receipt, Tag } from 'lucide-react';
import Link from 'next/link';
import type { T } from '@/lib/i18n';
import { paths } from '@/lib/urls';

/** Shortcut chips under the categories (Offers, Track order, Orders, Help). Phones only. */
export function QuickLinks({ t }: { t: T }) {
  const l = t.locale;
  const items = [
    { href: paths.offers(l), label: t('nav.offers'), Icon: Tag },
    { href: paths.track(l), label: t('nav.track'), Icon: PackageSearch },
    { href: paths.orders(l), label: t('nav.orders'), Icon: Receipt },
    { href: paths.contact(l), label: t('nav.contact'), Icon: Headset },
  ];
  return (
    <nav aria-label={t('home.quick')} className="container-page mt-2.5 md:hidden">
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {items.map(({ href, label, Icon }) => (
          <li key={href} className="shrink-0">
            <Link href={href} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-[12.5px] font-semibold text-ink-800 ring-1 ring-ink-200 hover:ring-brand-300">
              <Icon className="size-4 text-brand-600" strokeWidth={2} aria-hidden />{label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
