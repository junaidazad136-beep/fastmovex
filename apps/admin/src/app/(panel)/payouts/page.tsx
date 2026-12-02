import type { Metadata } from 'next';
import { PayoutsPage } from './PayoutsPage';

export const metadata: Metadata = { title: 'Seller payouts' };

export default function Page() {
  return <PayoutsPage />;
}
