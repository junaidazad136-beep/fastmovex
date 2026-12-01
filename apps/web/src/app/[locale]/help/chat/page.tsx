import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SupportChat } from '@/components/help/SupportChat';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function ChatPage() {
  return <div className="container-page max-w-2xl py-4 sm:py-8"><Suspense><RequireAuth><SupportChat /></RequireAuth></Suspense></div>;
}
