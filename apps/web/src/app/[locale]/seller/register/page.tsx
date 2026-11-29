import type { Metadata } from 'next';
import { RegisterForm } from '@/components/auth/RegisterForm';
import { getT } from '@/lib/i18n';
import { isLocale } from '@/lib/i18n/config';

export async function generateMetadata({ params }: PageProps<'/[locale]/seller/register'>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getT(locale)('sellerSite.registerTitle'), robots: { index: false, follow: false } };
}

/** Step 0 of selling: a FastMoveX account. Then Seller Central asks for the business details. */
export default function Page() {
  return <RegisterForm seller />;
}
