'use client';

import { Check, Eye, EyeOff, Mail, Smartphone } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';

export function Field({ label, hint, error, children, id }: { label: ReactNode; hint?: ReactNode; error?: string; children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode; id?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const describedBy = [error ? `${fid}-err` : null, hint ? `${fid}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={fid} className="label">{label}</label>
      {children({ id: fid, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint && !error && <p id={`${fid}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${fid}-err`} className="field-error" role="alert">{error}</p>}
    </div>
  );
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? 'text' : 'password'} className="input pe-11" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')} className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-400 hover:text-ink-700">
        {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

export function FormError({ message }: { message: ReactNode }) {
  if (!message) return null;
  return <p className="rounded-xl bg-danger-50 px-3.5 py-2.5 text-sm font-medium text-danger-600" role="alert">{message}</p>;
}

export function AuthCard({ title, subtitle, children, top }: { title: string; subtitle?: string; children: ReactNode; top?: ReactNode }) {
  return (
    <div className="container-page flex justify-center py-6 sm:py-14">
      <div className="w-full max-w-md">
        <div className="card p-5 sm:p-8">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
          {top}
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;
export const E164 = /^\+[1-9]\d{7,14}$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "+974 5555 5555", "0097455555555", "55555555" (Qatar) → "+97455555555". Anything else is returned trimmed. */
export function normalizePhone(input: string, countryDial = '+974'): string {
  const s = input.replace(/[\s()-]/g, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (s.startsWith('00')) return `+${s.slice(2)}`;
  if (/^\d{8}$/.test(s) && countryDial === '+974') return `${countryDial}${s}`;
  return s;
}

/** A recovery code for two-step sign-in, e.g. "K7QM-2XPA" (the dash is optional). */
export const RECOVERY_CODE = /^[A-Z2-7]{4}-?[A-Z2-7]{4}$/;

/**
 * What the shopper types as a two-step sign-in code: the authenticator's 6 digits (Arabic-Indic digits and spaces
 * accepted), or a recovery code (upper-cased, spaces dropped).
 */
export function normalizeOtp(input: string, recovery = false): string {
  const latin = input.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  return recovery ? latin.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) : latin.replace(/\D/g, '').slice(0, 6);
}

export function normalizeIdentifier(input: string): string {
  const s = input.trim();
  return s.includes('@') ? s.toLowerCase() : normalizePhone(s);
}

/** Email or mobile: two clear tabs instead of a small "use … instead" link. */
export function AuthTabs({ mode, onChange }: { mode: 'email' | 'phone'; onChange: (m: 'email' | 'phone') => void }) {
  const t = useT();
  const tab = (m: 'email' | 'phone', Icon: typeof Mail, label: string) => (
    <button
      type="button" role="tab" aria-selected={mode === m} onClick={() => onChange(m)} data-testid={`auth-tab-${m}`}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${mode === m ? 'bg-ink-0 text-ink-900 shadow-sm' : 'bg-transparent text-ink-500 hover:text-ink-800'}`}
    >
      <Icon className="size-4" aria-hidden />{label}
    </button>
  );
  return (
    <div role="tablist" aria-label={t('auth.signInWith')} className="flex gap-1 rounded-xl bg-ink-100 p-1">
      {tab('email', Mail, t('auth.email'))}
      {tab('phone', Smartphone, t('auth.phone'))}
    </div>
  );
}

const DIAL: Record<string, string> = { QA: '+974', AE: '+971', SA: '+966', KW: '+965', BH: '+973', OM: '+968' };
export const dialFor = (market: string) => DIAL[market] ?? '+974';

/** Mobile number with the country code shown in front, so people type only their local number. */
export function PhoneInput({ dial, ...props }: InputHTMLAttributes<HTMLInputElement> & { dial: string }) {
  return (
    <div className="flex items-stretch overflow-hidden rounded-xl border border-ink-200 bg-ink-0 transition-colors focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-600/15 has-[input[aria-invalid=true]]:border-danger-600" dir="ltr">
      <span className="flex items-center border-e border-ink-200 bg-ink-50 px-3 text-sm font-semibold text-ink-700">{dial}</span>
      <input {...props} type="tel" inputMode="tel" dir="ltr" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-[15px] text-ink-900 outline-none placeholder:text-ink-400" />
    </div>
  );
}

/** What the person typed in the local box → full international number. */
export function phoneWithDial(local: string, dial: string): string {
  const s = normalizePhone(local, dial);
  if (s.startsWith('+')) return s;
  return `${dial}${s.replace(/^0+/, '')}`;
}

/** Live checklist + strength bar while choosing a password. */
export function PasswordChecks({ value }: { value: string }) {
  const t = useT();
  const rules = [
    { ok: value.length >= 8, label: t('auth.pw.length') },
    { ok: /[A-Za-z]/.test(value), label: t('auth.pw.letter') },
    { ok: /\d/.test(value), label: t('auth.pw.number') },
  ];
  const extra = (value.length >= 12 ? 1 : 0) + (/[^A-Za-z0-9]/.test(value) ? 1 : 0) + (/[a-z]/.test(value) && /[A-Z]/.test(value) ? 1 : 0);
  const passed = rules.filter((r) => r.ok).length;
  const level = !value ? 0 : passed < 3 ? 1 : extra === 0 ? 2 : extra === 1 ? 3 : 4;
  const tone = ['bg-ink-200', 'bg-danger-500', 'bg-sand-500', 'bg-success-500', 'bg-success-600'][level];
  return (
    <div className="mt-2" data-testid="password-checks">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1" aria-hidden>
          {[1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= level ? tone : 'bg-ink-100'}`} />)}
        </div>
        {level > 0 && <span className="w-20 text-end text-xs font-semibold text-ink-600" aria-live="polite">{t(`auth.pw.level${level as 1 | 2 | 3 | 4}`)}</span>}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {rules.map((r) => (
          <span key={r.label} className={`inline-flex items-center gap-1 text-xs ${r.ok ? 'text-success-700' : 'text-ink-500'}`}>
            <Check className={`size-3.5 ${r.ok ? '' : 'opacity-30'}`} aria-hidden />{r.label}
          </span>
        ))}
      </div>
    </div>
  );
}
