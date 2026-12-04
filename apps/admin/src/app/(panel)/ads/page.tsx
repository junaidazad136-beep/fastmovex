import type { Metadata } from 'next';
import { AdsPage } from './AdsPage';

export const metadata: Metadata = { title: 'Seller ads' };

export default function Page() {
  return <AdsPage />;
}
