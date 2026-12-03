import { SellerMessageThread } from '@/components/seller/Messages';

export default async function Page({ params }: PageProps<'/[locale]/seller/messages/[number]'>) {
  const { number } = await params;
  return <SellerMessageThread number={decodeURIComponent(number)} />;
}
