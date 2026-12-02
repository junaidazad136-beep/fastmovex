'use client';

import { BadgeCheck, Heart, Package } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api/errors';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { useShop } from '@/lib/state/shop';
import { paths, safeNext } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { SocialButtons } from './SocialButtons';
import { AuthCard, AuthTabs, dialFor, E164, EMAIL, Field, FormError, PASSWORD_RULE, PasswordChecks, PasswordInput, PhoneInput, phoneWithDial } from './fields';
import { PolicyLinks } from '../content/PolicyLinks';

export function RegisterForm({ nextParam, seller = false }: { nextParam?: string; seller?: boolean }) {
  const t = useT();
  const l = t.locale;
  const router = useRouter();
  const next = seller && !nextParam ? paths.seller(l) : safeNext(nextParam, l);
  const { market } = useShop();
  const { register } = useSession();
  const [mode, setMode] = useState<'email' | 'phone'>('email');
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<React.ReactNode>('');
  const [busy, setBusy] = useState(false);
  const dial = dialFor(market.code);
  const fullPhone = () => phoneWithDial(form.phone, dial);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function validate() {
    const e: Record<string, string> = {};
    if (form.fullName.trim().length < 2) e.fullName = t('errors.minLength', { n: 2 });
    if (mode === 'email' && !EMAIL.test(form.email.trim())) e.email = t('errors.invalidEmail');
    if (mode === 'phone' && !(market.code === 'QA' ? /^\+974[3-7]\d{7}$/ : E164).test(fullPhone())) e.phone = market.code === 'QA' ? t('guest.phoneQatar') : t('errors.invalidPhone');
    if (!PASSWORD_RULE.test(form.password)) e.password = t('errors.passwordRule');
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setError('');
    try {
      await register({
        fullName: form.fullName.trim(),
        ...(mode === 'email' ? { email: form.email.trim().toLowerCase() } : { phone: fullPhone() }),
        password: form.password,
        locale: l,
        countryCode: market.code,
      });
      // A verification code was sent to the new address; confirming it is optional but recommended.
      // No SMS provider yet: there is no code to type, so a phone sign-up goes straight on (they can verify later).
      if (mode === 'phone' && market.cod?.sms === false) router.replace(next);
      else router.replace(`/${l}/account/verify?channel=${mode}&next=${encodeURIComponent(next)}`);
    } catch (err) {
      // Ordered as a guest before: the reset code proves the email is theirs, then their orders are in the account.
      if (err instanceof ApiError && err.reason === 'GUEST_ACCOUNT') {
        setError(<>{t('auth.guestAccount')} <Link href={paths.forgot(l)} className="link">{t('auth.forgot')}</Link></>);
      } else {
        setError(errorMessage(err, t));
      }
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={seller ? t('sellerSite.registerTitle') : t('auth.registerTitle')}
      subtitle={seller ? t('sellerSite.registerSubtitle') : t('auth.registerSubtitle')}
      top={!seller && (
        <ul className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] font-medium leading-tight text-ink-600">
          {[[Package, t('auth.perk.track')], [Heart, t('auth.perk.wishlist')], [BadgeCheck, t('auth.perk.faster')]].map(([I, label]) => {
            const Icon = I as typeof Package;
            return <li key={label as string} className="flex flex-col items-center gap-1 rounded-xl bg-brand-50/60 px-1.5 py-2.5"><Icon className="size-4 text-brand-600" aria-hidden />{label as string}</li>;
          })}
        </ul>
      )}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label={t('auth.fullName')} error={errors.fullName}>
          {(a) => <input {...a} value={form.fullName} onChange={set('fullName')} className="input" autoComplete="name" required maxLength={100} placeholder={t('auth.fullNamePlaceholder')} />}
        </Field>
        <AuthTabs mode={mode} onChange={(m) => { setMode(m); setErrors({}); }} />
        {mode === 'email' ? (
          <Field key="email" label={t('auth.email')} error={errors.email}>
            {(a) => <input {...a} type="email" value={form.email} onChange={set('email')} className="input" autoComplete="email" dir="ltr" required maxLength={254} placeholder="name@example.com" />}
          </Field>
        ) : (
          <Field key="phone" label={t('auth.phone')} hint={t('auth.phoneCodeHint')} error={errors.phone}>
            {(a) => <PhoneInput {...a} dial={dial} value={form.phone} onChange={set('phone')} autoComplete="tel-national" placeholder="5555 5555" required />}
          </Field>
        )}
        <Field label={t('auth.password')} error={errors.password}>
          {(a) => (
            <>
              <PasswordInput {...a} value={form.password} onChange={set('password')} autoComplete="new-password" required />
              <PasswordChecks value={form.password} />
            </>
          )}
        </Field>
        <button type="submit" disabled={busy} className="btn-primary btn-lg w-full" data-testid="register-submit">
          {busy && <Spinner />}{busy ? t('auth.creating') : t('auth.createAccount')}
        </button>
        <p className="text-center text-xs text-ink-500">{t('auth.terms')} <PolicyLinks /></p>
      </form>
      <SocialButtons onDone={() => router.replace(next)} />
      <p className="mt-6 text-center text-sm text-ink-600">
        {t('auth.haveAccount')} <Link href={seller ? paths.sellerLogin(l) : paths.login(l, nextParam)} className="link">{t('auth.signIn')}</Link>
      </p>
    </AuthCard>
  );
}
