'use client';

import { Check, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/lib/i18n/client';

/** Shares the store link: the phone's share sheet when there is one, else copies the link. */
export function ShareStore({ name }: { name: string }) {
  const t = useT();
  const [done, setDone] = useState(false);
  async function share() {
    const url = window.location.origin + window.location.pathname;
    try {
      if (navigator.share) { await navigator.share({ title: name, url }); return; }
      await navigator.clipboard.writeText(url);
      setDone(true);
      window.setTimeout(() => setDone(false), 1500);
    } catch { /* cancelled */ }
  }
  return (
    <button type="button" onClick={share} className="btn-secondary shrink-0 px-3 py-2 text-sm" data-testid="store-share" aria-label={t('store.share')}>
      {done ? <Check className="size-4" aria-hidden /> : <Share2 className="size-4" aria-hidden />}
      <span className="max-sm:sr-only">{done ? t('common.copied') : t('store.share')}</span>
    </button>
  );
}
