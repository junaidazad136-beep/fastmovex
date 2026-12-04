'use client';

import { api } from './api/client';

const KEY = 'fmx_vid';

/**
 * A random id this browser keeps (no name, phone or email in it; never sent to any other site). Used for two things
 * only: one paid ad click per shopper, product and day; and counting an order as an ad's sale when it comes from the
 * same browser within 7 days of the click, also for guests.
 */
export function visitorId(create = true): string | undefined {
  try {
    let v = localStorage.getItem(KEY);
    if (!v && create) { v = crypto.randomUUID(); localStorage.setItem(KEY, v); }
    return v ?? undefined;
  } catch { return undefined; }
}

/** After sign-in: this browser's recent ad clicks join the account, so a later order on another device still counts. */
export function claimAdClicks(userId: string) {
  const v = visitorId(false);
  if (!v) return; // this browser never opened an ad
  const mark = `fmx_adclaim_${userId}`;
  try { if (sessionStorage.getItem(mark)) return; sessionStorage.setItem(mark, '1'); } catch { /* still fine to send once */ }
  void api('/ads/claim', { method: 'POST', body: { visitor: v } }).catch(() => undefined);
}
