'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useRef } from 'react';

/**
 * One line that opens (Description, Specifications): closed on phones so the page stays short, open on large screens.
 * The text is in the page either way, so search engines read it.
 */
export function Fold({ title, children, id, testId }: { title: React.ReactNode; children: React.ReactNode; id?: string; testId?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia('(min-width: 1024px)').matches) ref.current.open = true;
  }, []);
  return (
    <details ref={ref} className="group" data-testid={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 text-[15px] font-semibold text-ink-900 select-none sm:px-5 [&::-webkit-details-marker]:hidden">
        <h2 id={id} className="min-w-0 flex-1">{title}</h2>
        <ChevronDown className="size-5 shrink-0 text-ink-500 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4 sm:px-5">{children}</div>
    </details>
  );
}
