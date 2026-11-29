'use client';

import { ChevronDown } from 'lucide-react';
import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';

/** Long text cut to a few lines with "Read more"; the button only shows when there is more to read. */
export function ReadMore({ children, lines = 4, className = '' }: { children: ReactNode; lines?: number; className?: string }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 2 || open);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);
  return (
    <div>
      <div ref={ref} className={className} style={open ? undefined : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden' }} data-testid="read-more-body">
        {children}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700" data-testid="read-more">
          {open ? t('product.readLess') : t('product.readMore')}
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** A list of rows that shows the first few, with "Show all (n)" for the rest. */
export function ShowFirst({ children, count = 5, className = '' }: { children: ReactNode; count?: number; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rows = Children.toArray(children);
  return (
    <>
      <dl className={className}>{open ? rows : rows.slice(0, count)}</dl>
      {rows.length > count && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700" data-testid="specs-more">
          {open ? t('product.readLess') : t('product.allSpecs', { n: rows.length })}
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
    </>
  );
}
