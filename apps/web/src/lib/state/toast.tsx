'use client';

import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Tone = 'success' | 'error' | 'info';
interface Toast {
  id: number; tone: Tone; message: string; action?: { label: string; href?: string; onClick?: () => void };
  /** a product photo in place of the icon ("Added to cart") */
  image?: string | null;
  /** a second line under the message (e.g. the free-delivery progress) */
  detail?: ReactNode;
}

const ToastContext = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});

export function ToastProvider({ children, closeLabel }: { children: ReactNode; closeLabel: string }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((x) => x.id !== id)), []);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++seq.current;
    setToasts((all) => [...all.slice(-2), { ...t, id }]);
    window.setTimeout(() => dismiss(id), t.tone === 'error' ? 7000 : 4000);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite" role="status">
        {toasts.map((t) => {
          const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? XCircle : Info;
          return (
            <div key={t.id} className={`${t.image ? 'fmx-rise items-center' : 'toast-in items-start'} pointer-events-auto flex w-full max-w-md gap-3 rounded-xl bg-ink-900 px-4 py-3 text-sm text-white shadow-lg`} data-testid={t.image ? 'added-toast' : undefined}>
              {t.image ? (
                <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-white">
                  <Image src={t.image} alt="" fill sizes="44px" className="object-contain p-0.5" />
                  <span className="absolute -bottom-0.5 -end-0.5 flex size-4 items-center justify-center rounded-full bg-emerald-500 ring-2 ring-ink-900"><CheckCircle2 className="size-3 text-white" aria-hidden /></span>
                </span>
              ) : (
                <Icon className={`mt-0.5 size-5 shrink-0 ${t.tone === 'success' ? 'text-emerald-400' : t.tone === 'error' ? 'text-red-400' : 'text-sky-300'}`} aria-hidden />
              )}
              <div className="min-w-0 flex-1 leading-snug">
                <p className={t.image ? 'font-semibold' : undefined}>{t.message}</p>
                {t.detail}
              </div>
              {t.action && (t.action.href ? (
                <Link href={t.action.href} className="shrink-0 font-semibold text-sand-300 underline-offset-2 hover:underline">{t.action.label}</Link>
              ) : (
                <button type="button" onClick={t.action.onClick} className="shrink-0 font-semibold text-sand-300">{t.action.label}</button>
              ))}
              <button type="button" onClick={() => dismiss(t.id)} className="shrink-0 text-white/60 hover:text-white" aria-label={closeLabel}>
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
