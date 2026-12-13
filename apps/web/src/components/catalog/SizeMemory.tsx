'use client';

import { useEffect } from 'react';
import { readSizes, SIZE_COOKIE, withSizes, writeSizes } from '@/lib/size-memory';

function cookie(): string | undefined {
  return document.cookie.split('; ').find((c) => c.startsWith(`${SIZE_COOKIE}=`))?.slice(SIZE_COOKIE.length + 1);
}

/** Saves the sizes the shopper chose in this department, or forgets them when they asked for every size. */
export function SizeMemory({ scope, sizes, cleared }: { scope: string; sizes: string[]; cleared: boolean }) {
  const key = sizes.join(',');
  useEffect(() => {
    if (!scope || (!cleared && !key)) return;
    const next = withSizes(readSizes(cookie()), scope, cleared ? [] : key.split(','));
    document.cookie = `${SIZE_COOKIE}=${writeSizes(next)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  }, [scope, key, cleared]);
  return null;
}
