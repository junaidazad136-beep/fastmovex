'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';

export interface Step { key: string; label: string; done: boolean; target: string }

/** Address → Delivery time → Payment at the top of checkout: done steps get a tick; tapping one scrolls to it. */
export function CheckoutSteps({ steps }: { steps: Step[] }) {
  const t = useT();
  const current = steps.findIndex((s) => !s.done);
  const go = (sel: string) => document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <nav aria-label={t('checkout.steps')} className="mb-5" data-testid="checkout-steps">
      <ol className="flex items-start">
        {steps.map((s, i) => {
          const now = i === current;
          return (
            <li key={s.key} className="flex flex-1 items-start last:flex-none">
              <button type="button" onClick={() => go(s.target)} className="flex min-w-0 flex-col items-center gap-1.5 text-center" aria-current={now ? 'step' : undefined} data-testid={`step-${s.key}`} data-done={s.done || undefined}>
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${s.done ? 'bg-brand-600 text-white' : now ? 'bg-white text-brand-700 ring-2 ring-brand-600' : 'bg-ink-100 text-ink-500'}`}>
                  {s.done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}
                </span>
                <span className={`max-w-[88px] text-[12px] leading-4 ${s.done || now ? 'font-semibold text-ink-900' : 'text-ink-500'}`}>{s.label}</span>
              </button>
              {i < steps.length - 1 && <span aria-hidden className={`mx-1.5 mt-4 h-0.5 flex-1 rounded ${s.done ? 'bg-brand-600' : 'bg-ink-200'}`} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The order summary: on phones folded to one line with the total (the pay bar is already at the bottom); open on large screens. */
export function SummaryFold({ total, title, children }: { total: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-start lg:hidden" data-testid="summary-toggle">
        <span className="text-base font-bold">{title}</span>
        <span className="flex items-center gap-1.5">
          <span className="tabular font-bold text-ink-900">{total}</span>
          <ChevronDown className={`size-5 text-ink-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </span>
      </button>
      <h2 className="text-base font-bold max-lg:hidden">{title}</h2>
      <div className={open ? '' : 'max-lg:hidden'} data-testid="summary-body">{children}</div>
    </>
  );
}
