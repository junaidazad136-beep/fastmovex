'use client';

import { Banknote, CalendarClock, CreditCard, LocateFixed, Lock, Smartphone, UserRound } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { track, trafficForCheckout } from '@/lib/analytics';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { AddressField, CheckoutResult, PaymentMethod } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { rememberGuestOrder } from '@/lib/guest-orders';
import { useT } from '@/lib/i18n/client';
import { initialMethod, paylaterFits, PAYLATER_MAX_MINOR, PAYLATER_MIN_MINOR, rememberMethod, useCheckoutCart } from '@/lib/state/checkout-cart';
import { useShop } from '@/lib/state/shop';
import { paths, pick } from '@/lib/urls';
import { E164, EMAIL, FormError, normalizePhone } from '../auth/fields';
import { Totals } from '../cart/CartView';
import { SLOT_REASONS, SlotPicker, useDeliverySlots } from './SlotPicker';
import { WhatsAppIcon } from '../ui/WhatsApp';
import { Spinner } from '../ui/Spinner';
import { PENDING_ORDER_KEY, PENDING_TOKEN_KEY } from './Checkout';
import { COD_REASONS, codAvailability, codErrorMessage, GuestPhoneCheck } from './cod';
import { useMoney } from '@/lib/state/shop';
import { CheckoutHint } from './CheckoutHint';
import { PayBar } from './PayBar';
import { SummaryFold } from './Steps';
import { PolicyLinks } from '../content/PolicyLinks';
import { haptic } from '@/lib/haptics';
import { startNav } from '@/components/layout/NavProgress';

const ICON: Record<PaymentMethod, typeof CreditCard> = { CARD: CreditCard, APPLE_PAY: Smartphone, GOOGLE_PAY: Smartphone, COD: Banknote, PAYLATER: CalendarClock };
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

type Form = Record<AddressField | 'fullName' | 'email' | 'phone', string> & { marketing: boolean; whatsapp: boolean; lat: number | null; lng: number | null };

/**
 * Checkout without an account: contact details + one delivery address + payment, on one page.
 * The API creates (or reuses) a guest profile for the email; the order page opens with the order's access token.
 */
export function GuestCheckout() {
  const t = useT();
  const l = t.locale;
  const router = useRouter();
  const { market } = useShop();
  const { cart, loading, refresh, buyToken } = useCheckoutCart();
  const fields = market.addressFormat.fields;
  const required = new Set<string>(['fullName', 'email', 'phone', 'city', ...market.addressFormat.required]);
  const [f, setF] = useState<Form>({
    fullName: '', email: '', phone: '', city: market.code === 'QA' ? 'Doha' : '', zone: '', street: '', building: '', unit: '', line1: '', postalCode: '',
    marketing: false, whatsapp: false, lat: null, lng: null,
  });
  const [method, setMethod] = useState<PaymentMethod | ''>(() => (typeof window === 'undefined' ? '' : initialMethod(market)));
  useEffect(() => { setMethod((m) => m || initialMethod(market)); }, [market]);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const slots = useDeliverySlots();
  const [slot, setSlot] = useState('');
  const [slotMissing, setSlotMissing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<React.ReactNode>('');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const idemKey = useRef(newKey());
  const money = useMoney();
  // cash on delivery: the mobile number is confirmed by a texted code (market rule)
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [codeError, setCodeError] = useState('');
  const cod = codAvailability(market, cart?.totals.totalMinor, true);
  const needsCode = method === 'COD' && !!market.cod?.guestPhoneCheck && !phoneVerified;
  useEffect(() => {
    if (method === 'COD' && !cod.ok) setMethod(market.paymentMethods.find((m) => m !== 'COD') ?? '');
  }, [method, cod.ok, market.paymentMethods]);
  useEffect(() => { track('checkout_start'); }, []);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    if (k === 'phone' || k === 'email') { setPhoneVerified(false); setPhoneCode(''); } // a code proves one number
  };
  /** Contact details for the code, once they are valid (the same checks as the form). */
  const codeContact = () => {
    const phone = normalizePhone(f.phone);
    if (!f.fullName.trim() || !EMAIL.test(f.email.trim()) || !E164.test(phone)) { validate(); return null; }
    return { fullName: f.fullName.trim(), email: f.email.trim().toLowerCase(), phone, locale: l };
  };

  useEffect(() => {
    if (!loading && cart && cart.groups.length === 0 && !busy) router.replace(paths.cart(l));
  }, [loading, cart, busy, router, l]);

  function locate() {
    if (!('geolocation' in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setF((x) => ({ ...x, lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) })); setLocating(false); },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    for (const k of required) if (!String(f[k as keyof Form] ?? '').trim()) errs[k] = t('errors.required');
    if (f.email && !EMAIL.test(f.email.trim())) errs.email = t('errors.invalidEmail');
    if (f.phone && market.code === 'QA' && !/^\+974[3-7]\d{7}$/.test(normalizePhone(f.phone))) errs.phone = t('guest.phoneQatar');
    else if (f.phone && !E164.test(normalizePhone(f.phone))) errs.phone = t('errors.invalidPhone');
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`gc-${Object.keys(errs)[0]}`)?.focus();
      return false;
    }
    return true;
  }

  async function place(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !method || !validate()) return;
    if (slots.data?.enabled && slots.data.required && !slot) {
      setSlotMissing(true);
      setError(t('slot.required'));
      document.querySelector('[data-testid="slot-picker"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (needsCode && phoneCode.length !== 6) {
      setCodeError(t('cod.enterCode'));
      document.querySelector('[data-testid="cod-phone-check"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setBusy(true);
    setError('');
    setCodeError('');
    const phone = normalizePhone(f.phone);
    const address: Record<string, unknown> = {
      recipientName: f.fullName.trim(), phone, countryCode: market.code,
      ...(f.lat !== null && f.lng !== null ? { lat: f.lat, lng: f.lng } : {}),
    };
    for (const k of fields) if (f[k].trim()) address[k] = f[k].trim();
    try {
      rememberMethod(method as PaymentMethod);
      const res = await api<CheckoutResult>('/checkout/guest', {
        method: 'POST',
        auth: 'none',
        // "Buy now": that one-item cart instead of the guest's cart
        cart: !buyToken,
        headers: { 'idempotency-key': idemKey.current, ...(buyToken && { 'x-cart-token': buyToken }) },
        body: {
          contact: {
            fullName: f.fullName.trim(), email: f.email.trim().toLowerCase(), phone, marketingOptIn: f.marketing || undefined, whatsappOptIn: f.whatsapp || undefined, locale: l,
            phoneCode: needsCode ? phoneCode : undefined,
          },
          address,
          paymentMethod: method,
          deliverySlot: slot || undefined,
          note: note.trim() || undefined,
          returnUrl: `${window.location.origin}/${l}/checkout/return`,
          traffic: trafficForCheckout(),
        },
      });
      const token = res.orderAccessToken!;
      rememberGuestOrder(res.orderNumber, token);
      if (res.payment.status === 'FAILED') {
        idemKey.current = newKey();
        await refresh();
        setError(t('checkout.paymentFailed'));
        setBusy(false);
        return;
      }
      if (res.payment.redirectUrl) {
        try {
          sessionStorage.setItem(PENDING_ORDER_KEY, res.orderNumber);
          sessionStorage.setItem(PENDING_TOKEN_KEY, token);
        } catch { /* the email link still opens the order */ }
        window.location.assign(res.payment.redirectUrl);
        return;
      }
      haptic('done');
      await refresh();
      startNav();
      router.replace(`${paths.track(l, res.orderNumber, token)}&placed=1`);
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : undefined;
      if (reason === 'ACCOUNT_EXISTS') {
        setErrors({ email: ' ' });
        setError(<>{t('guest.accountExists')} <Link href={paths.login(l, paths.checkout(l))} className="link">{t('auth.signIn')}</Link></>);
      } else if (reason === 'GUEST_CHECKOUT_OFF') {
        setError(<>{t('guest.off')} <Link href={paths.login(l, paths.checkout(l))} className="link">{t('auth.signIn')}</Link></>);
      } else if (reason === 'COD_PHONE_CODE') {
        setPhoneCode('');
        setCodeError(codErrorMessage(err, t, money));
      } else if ((COD_REASONS as readonly string[]).includes(reason ?? '')) {
        setError(codErrorMessage(err, t, money));
      } else if (err instanceof ApiError && (SLOT_REASONS as readonly string[]).includes(reason ?? '')) {
        setSlot('');
        setSlotMissing(true);
        slots.reload();
        setError(reason === 'SLOT_REQUIRED' ? t('slot.required') : t('slot.taken'));
      } else if (err instanceof ApiError && err.status === 409) {
        idemKey.current = newKey();
        await refresh();
        setError(t('checkout.cartChanged'));
      } else {
        const missing = err instanceof ApiError && Array.isArray(err.body?.missing) ? (err.body!.missing as string[]) : [];
        if (missing.length) setErrors(Object.fromEntries(missing.map((m) => [m, t('errors.required')])));
        setError(errorMessage(err, t));
      }
      setBusy(false);
    }
  }

  if (!cart || loading) {
    return <div className="space-y-4"><div className="skeleton h-8 w-48" /><div className="skeleton h-40" /><div className="skeleton h-40" /></div>;
  }

  const numeric: AddressField[] = ['zone', 'street', 'building'];
  const opt = <span className="ms-1 text-xs font-normal text-ink-400">({t('common.optional')})</span>;

  const span: Record<string, string> = { zone: 'col-span-2', street: 'col-span-2', building: 'col-span-2', city: 'col-span-3', unit: 'col-span-3', postalCode: 'col-span-3', line1: 'col-span-6' };
  const items = cart.groups.flatMap((g) => g.items);
  const onlyOne = market.paymentMethods.length === 1;

  return (
    <form onSubmit={place} noValidate data-testid="guest-checkout" className="pb-28 lg:pb-0">
      <div className="mb-3 flex items-center justify-between gap-3 sm:mb-5">
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-2xl">{t('checkout.title')}<Lock className="size-4 text-success-600" aria-label={t('checkout.secure')} /></h1>
        <Link href={paths.login(l, paths.checkout(l))} className="text-sm font-semibold text-brand-700 hover:underline" data-testid="guest-sign-in">{t('guest.signInShort')}</Link>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="space-y-3 sm:space-y-4">
          <section id="gc-details-box" className="card scroll-mt-40 p-4" aria-labelledby="gc-details-h">
            <h2 id="gc-details-h" className="mb-2.5 flex items-center gap-2 text-[15px] font-bold"><UserRound className="size-4 text-brand-600" aria-hidden />{t('guest.deliverTo')}</h2>
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
              <Mini id="gc-fullName" label={t('guest.fullName')} error={errors.fullName}>
                {(a) => <input {...a} value={f.fullName} onChange={set('fullName')} className="input py-2" autoComplete="name" maxLength={100} />}
              </Mini>
              <Mini id="gc-phone" label={t('guest.phone')} error={errors.phone}>
                {(a) => <input {...a} type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} className="input py-2" autoComplete="tel" dir="ltr" placeholder={market.code === 'QA' ? '5555 5555' : '+974'} />}
              </Mini>
              <div className="col-span-2">
                <Mini id="gc-email" label={t('guest.email')} error={errors.email?.trim() ? errors.email : undefined}>
                  {(a) => <input {...a} aria-invalid={!!errors.email || undefined} type="email" value={f.email} onChange={set('email')} className="input py-2" autoComplete="email" dir="ltr" maxLength={200} placeholder={t('guest.emailShort')} />}
                </Mini>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-6 gap-x-2.5 gap-y-2" aria-labelledby="gc-details-h">
              {[...fields].sort((a, b) => Number(!numeric.includes(a)) - Number(!numeric.includes(b))).map((k) => (
                <div key={k} className={span[k] ?? 'col-span-6'}>
                  <Mini id={`gc-${k}`} label={<>{t(`address.${k}`)}{!required.has(k) && <span className="ms-1 font-normal text-ink-400">({t('common.optional')})</span>}</>} error={errors[k]}>
                    {(a) => (
                      <input
                        {...a}
                        name={k}
                        value={f[k]}
                        onChange={set(k)}
                        className="input py-2"
                        maxLength={k === 'line1' ? 200 : 60}
                        inputMode={market.code === 'QA' && numeric.includes(k) ? 'numeric' : undefined}
                        autoComplete={k === 'city' ? 'address-level2' : k === 'postalCode' ? 'postal-code' : k === 'line1' ? 'address-line1' : 'off'}
                      />
                    )}
                  </Mini>
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              {market.code === 'QA' && <p className="text-[11px] leading-4 text-ink-500">{t('address.qatarHintShort')}</p>}
              <button type="button" onClick={locate} disabled={locating} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 disabled:opacity-60">
                {locating ? <Spinner className="size-3.5" /> : <LocateFixed className="size-3.5" aria-hidden />}{f.lat !== null ? t('address.locationSaved') : t('address.useLocation')}
              </button>
            </div>
            {market.whatsapp?.updates && (
              <label className="mt-2 flex items-center gap-2 text-xs text-ink-700">
                <input type="checkbox" checked={f.whatsapp} onChange={(e) => setF((x) => ({ ...x, whatsapp: e.target.checked }))} className="size-4 accent-brand-600" data-testid="whatsapp-opt-in" />
                <WhatsAppIcon className="size-4 text-[#25D366]" />{t('whatsapp.optIn')}
              </label>
            )}
            <label className="mt-1.5 flex items-center gap-2 text-xs text-ink-600">
              <input type="checkbox" checked={f.marketing} onChange={(e) => setF((x) => ({ ...x, marketing: e.target.checked }))} className="size-4 accent-brand-600" />
              {t('guest.marketing')}
            </label>
          </section>

          <SlotPicker compact data={slots.data} value={slot} onChange={(v) => { setSlot(v); setSlotMissing(false); }} invalid={slotMissing} />

          <section id="gc-pay-box" className="card scroll-mt-40 p-4" aria-labelledby="gc-pay">
            <h2 id="gc-pay" className="mb-2.5 flex items-center gap-2 text-[15px] font-bold"><CreditCard className="size-4 text-brand-600" aria-hidden />{t('checkout.payment')}</h2>
            <ul className={onlyOne ? '' : 'grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2'} role="radiogroup" aria-labelledby="gc-pay">
              {market.paymentMethods.map((m) => {
                const I = ICON[m];
                const tooSmallOrBig = m === 'PAYLATER' && !paylaterFits(cart?.totals.totalMinor);
                const off = (m === 'COD' && !cod.ok) || tooSmallOrBig;
                return (
                  <li key={m} className="min-w-0">
                    <label className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 transition ${off ? 'cursor-not-allowed border-ink-100 opacity-60' : 'cursor-pointer'} ${method === m ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600' : off ? '' : 'border-ink-200 hover:border-ink-300'}`}>
                      <input type="radio" name="payment" value={m} checked={method === m} disabled={off} onChange={() => setMethod(m)} className="size-4 accent-brand-600" data-testid={`pay-${m}`} />
                      <I className="size-5 shrink-0 text-ink-500" aria-hidden />
                      <span className="min-w-0 text-sm">
                        <span className="block font-semibold text-ink-900">{m === 'CARD' && market.cardProvider === 'dibsy' ? t('checkout.hostedCard') : t(`checkout.method.${m}`)}</span>
                        <span className="block truncate text-xs text-ink-500">
                          {off && !cod.ok
                            ? (cod.why === 'limit' ? t('cod.limit', { amount: money(cod.maxMinor!) }) : t('cod.signInForCash'))
                            : m === 'CARD' && market.cardProvider === 'dibsy' ? t('checkout.hostedCardHint') : t(`checkout.methodHint.${m}`)}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {method === 'COD' && market.cod?.guestPhoneCheck && (
              <GuestPhoneCheck t={t} contact={codeContact} code={phoneCode} onCode={(v) => { setPhoneCode(v); setCodeError(''); }} verified={phoneVerified} onVerified={setPhoneVerified} invalid={codeError} />
            )}
            {market.testPayments && method && method !== 'COD' && <p className="mt-2 rounded-xl bg-sand-50 px-3 py-2 text-xs text-sand-700">{t('checkout.testMode')}</p>}
            {noteOpen || note ? (
              <div className="mt-3">
                <label htmlFor="gc-note" className="mb-1 block text-xs font-medium text-ink-600">{t('checkout.note')} {opt}</label>
                <textarea id="gc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder={t('checkout.notePlaceholder')} className="input resize-y py-2" autoFocus={noteOpen && !note} />
              </div>
            ) : (
              <button type="button" onClick={() => setNoteOpen(true)} className="mt-2.5 text-xs font-semibold text-brand-700" data-testid="add-note">+ {t('checkout.addNote')}</button>
            )}
          </section>
        </div>

        <aside className="card space-y-3 p-4 lg:sticky lg:top-36 lg:space-y-4 lg:p-5">
          <div className="flex items-center gap-2" aria-label={`${t('checkout.items')} (${t.plural('common.items', cart.totals.itemCount)})`} data-testid="gc-items">
            <div className="flex -space-x-2 rtl:space-x-reverse">
              {items.slice(0, 4).map((i) => (
                <span key={i.id} className="relative size-9 shrink-0 overflow-hidden rounded-lg border-2 border-ink-0 bg-ink-50" title={pick(l, i.title, i.titleAr)}>
                  {i.imageUrl && <Image src={i.imageUrl} alt="" fill sizes="36px" className="object-contain p-0.5" />}
                </span>
              ))}
            </div>
            <span className="text-xs text-ink-500">{t.plural('common.items', cart.totals.itemCount)}{items.length > 4 ? ` · +${items.length - 4}` : ''}</span>
          </div>
          <SummaryFold title={t('cart.summary')} total={money(cart.totals.totalMinor)}>
            <Totals cart={cart} />
          </SummaryFold>
          <FormError message={error} />
          <div className="max-lg:hidden"><CheckoutHint cart={cart} refresh={refresh} buyToken={buyToken} missing={!method ? 'method' : null} /></div>
          <button type="submit" disabled={busy || !method || !cart.canCheckout} className="btn-primary btn-lg w-full max-lg:hidden" data-testid="place-order">
            {busy && <Spinner />}{busy ? t('checkout.placing') : t('checkout.placeOrder')}
          </button>
          <p className="text-[11px] leading-4 text-ink-500">{t('checkout.agree')} <PolicyLinks returns /></p>
        </aside>
      </div>
      <PayBar total={money(cart.totals.totalMinor)} busy={busy} disabled={!method || !cart.canCheckout} error={error} hint={<CheckoutHint cart={cart} refresh={refresh} buyToken={buyToken} missing={!method ? 'method' : null} />} />
    </form>
  );
}

/** A tighter field for the one-screen guest form: small label, no hint line. */
function Mini({ id, label, error, children }: { id: string; label: React.ReactNode; error?: string; children: (a: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-ink-600">{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-err` : undefined })}
      {error && <p id={`${id}-err`} className="mt-1 text-[11px] font-medium leading-4 text-danger-600" role="alert">{error}</p>}
    </div>
  );
}
