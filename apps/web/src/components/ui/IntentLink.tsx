'use client';

import Link from 'next/link';
import { useState, type ComponentProps } from 'react';

/**
 * A link that loads the whole next page the moment a finger touches it (or a mouse rests on it), before the tap ends.
 * Until then it prefetches only the page's shell, like every link, so a long grid of cards costs nothing extra.
 */
export function IntentLink(props: ComponentProps<typeof Link>) {
  const [hot, setHot] = useState(false);
  const warm = () => { if (!hot) setHot(true); };
  return (
    <Link
      {...props}
      prefetch={hot ? true : null}
      onMouseEnter={(e) => { warm(); props.onMouseEnter?.(e); }}
      onTouchStart={(e) => { warm(); props.onTouchStart?.(e); }}
      onFocus={(e) => { warm(); props.onFocus?.(e); }}
    />
  );
}
