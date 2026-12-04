import type { Metadata } from 'next';
import { FbfPage } from './FbfPage';

export const metadata: Metadata = { title: 'Fulfilled by FastMoveX' };

export default function Page() {
  return <FbfPage />;
}
