import { SellerCase } from '@/components/seller/Help';

export default async function Page({ params }: PageProps<'/[locale]/seller/help/[number]'>) {
  const { number } = await params;
  return <SellerCase number={decodeURIComponent(number)} />;
}
