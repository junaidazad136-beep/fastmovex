'use client';

import { MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { paths } from '@/lib/urls';
import { SupportChat } from '../help/SupportChat';
import { ContactForm } from './ContactForm';

/** Contact us: signed-in shoppers get the support chat right here; guests can sign in to chat or send a message without an account. */
export function ContactHub({ order }: { order?: string }) {
  const t = useT();
  const { status } = useSession();
  if (status === 'loading') return <div className="skeleton h-96" aria-busy="true" aria-label={t('common.loading')} />;
  if (status === 'user') return <div data-testid="contact-chat"><Suspense><SupportChat /></Suspense></div>;
  const next = paths.chat(t.locale, order);
  return (
    <div className="space-y-6">
      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center" data-testid="contact-chat-cta">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><MessagesSquare className="size-5" aria-hidden /></span>
        <div className="flex-1">
          <h2 className="font-bold">{t('contact.chatTitle')}</h2>
          <p className="mt-0.5 text-sm text-ink-500">{t('contact.chatIntro')}</p>
        </div>
        <Link href={paths.login(t.locale, next)} className="btn-primary shrink-0">{t('contact.chatSignIn')}</Link>
      </div>
      <div>
        <h2 className="mb-3 text-sm font-semibold text-ink-700">{t('contact.orMessage')}</h2>
        <ContactForm order={order} />
      </div>
    </div>
  );
}
