'use client';

import { ChevronRight, FileText, Globe, HelpCircle, MessageCircle, PackageSearch, RotateCcw, Scale, ShieldCheck, Truck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CompanyDetails } from '../content/CompanyDetails';
import { ThemeToggle } from '../layout/ThemeToggle';
import { useT } from '@/lib/i18n/client';
import { useShop } from '@/lib/state/shop';
import { paths } from '@/lib/urls';

/**
 * Phones have no footer (like the shopping apps): help, policies, language, dark mode, payment methods and the
 * company details the law asks for live here, at the bottom of the Account tab (signed in or not).
 */
export function MoreMenu() {
  const t = useT();
  const l = t.locale;
  const { market } = useShop();
  const pathname = usePathname();
  const other = l === 'ar' ? 'en' : 'ar';
  const switchHref = pathname.replace(/^\/(en|ar)(?=\/|$)/, `/${other}`);
  const row = 'flex min-h-13 items-center gap-3.5 px-4 py-3 text-[15px] font-medium text-ink-900 active:bg-ink-50';
  const help = [
    { href: paths.help(l), label: t('help.title'), Icon: HelpCircle },
    { href: paths.contact(l), label: t('footer.contact'), Icon: MessageCircle },
    { href: paths.track(l), label: t('footer.track'), Icon: PackageSearch },
    { href: paths.deliveryInfo(l), label: t('help.deliveryInfo'), Icon: Truck },
    { href: paths.returnsPolicy(l), label: t('help.returnsPolicy'), Icon: RotateCcw },
  ];
  const legal = [
    { href: paths.terms(l), label: t('footer.terms'), Icon: FileText },
    { href: paths.privacy(l), label: t('footer.privacy'), Icon: ShieldCheck },
    { href: paths.policies(l), label: t('footer.policies'), Icon: Scale },
  ];
  const list = (items: typeof help) => (
    <ul className="card divide-y divide-ink-100 overflow-hidden">
      {items.map(({ href, label, Icon }) => (
        <li key={href}><Link href={href} className={row}><Icon className="size-5 shrink-0 text-ink-500" aria-hidden /><span className="flex-1">{label}</span><ChevronRight className="size-4 text-ink-300 rtl:rotate-180" aria-hidden /></Link></li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-4" data-testid="more-menu">
      <section aria-labelledby="more-help">
        <h2 id="more-help" className="mb-2 px-1 text-sm font-bold text-ink-500">{t('account.moreHelp')}</h2>
        {list(help)}
      </section>
      <section aria-labelledby="more-settings">
        <h2 id="more-settings" className="mb-2 px-1 text-sm font-bold text-ink-500">{t('account.moreSettings')}</h2>
        <div className="card divide-y divide-ink-100 overflow-hidden">
          <Link href={switchHref} className={row} hrefLang={other} data-testid="more-language">
            <Globe className="size-5 shrink-0 text-ink-500" aria-hidden />
            <span className="flex-1">{t('account.language')}</span>
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">{other === 'ar' ? 'العربية' : 'English'}</span>
          </Link>
          <ThemeToggle variant="row" className="!rounded-none !border-0 !px-4 !py-2.5" />
        </div>
      </section>
      <section aria-labelledby="more-legal">
        <h2 id="more-legal" className="mb-2 px-1 text-sm font-bold text-ink-500">{t('account.moreLegal')}</h2>
        {list(legal)}
      </section>
      <div className="px-1 pb-2 text-xs leading-5 text-ink-500">
        {market.paymentMethods.length > 0 && (
          <p className="mb-2">{t('account.payWith')} {market.paymentMethods.map((m) => (m === 'CARD' && market.cardProvider === 'dibsy' ? t('footer.cardsWallets') : t(`checkout.method.${m}`))).join(' · ')}</p>
        )}
        <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
        <CompanyDetails market={market} t={t} compact />
      </div>
    </div>
  );
}
