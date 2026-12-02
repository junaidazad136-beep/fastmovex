import type { Metadata } from 'next';
import { CommissionPage } from './CommissionPage';

export const metadata: Metadata = { title: 'Commission' };

export default function Page() {
  return <CommissionPage />;
}
