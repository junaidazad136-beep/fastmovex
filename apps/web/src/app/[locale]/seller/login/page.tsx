import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/LoginForm';
import { getT } from '@/lib/i18n';
import { isLocale } from '@/lib/i18n/config';

export async function generateMetadata({ params }: PageProps<'/[locale]/seller/login'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getT(locale)('sellerSite.signInTitle'), robots: { index: false, follow: false } };
}

/** Seller Central's own sign-in page (same FastMoveX account; the session stays on Seller Central's address). */
export default async function Page({ searchParams }: PageProps<'/[locale]/seller/login'>) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return <LoginForm seller nextParam={one(sp.next)} reset={one(sp.reset) === '1'} expired={one(sp.expired) === '1'} />;
}
