import { SellerJoin } from '@/components/seller/Team';

export default async function Page({ params }: PageProps<'/[locale]/seller/join/[code]'>) {
  const { code } = await params;
  return <SellerJoin code={decodeURIComponent(code)} />;
}
