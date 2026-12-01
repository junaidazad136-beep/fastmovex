'use client';

import { Banknote, CalendarClock, ChevronDown, CreditCard, Lock, MapPin, Plus, Smartphone } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { track, trafficForCheckout } from '@/lib/analytics';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Address, CheckoutResult, PaymentMethod } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { initialMethod, paylaterFits, PAYLATER_MAX_MINOR, PAYLATER_MIN_MINOR, rememberMethod, useCheckoutCart } from '@/lib/state/checkout-cart';
import { useMoney, useShop } from '@/lib/state/shop';
import { CheckoutHint } from './CheckoutHint';
import { PayBar } from './PayBar';
import { SummaryFold } from './Steps';
import { paths, pick } from '@/lib/urls';
import { AddressForm, formatAddress } from '../account/AddressForm';
import { Totals } from '../cart/CartView';
import { SLOT_REASONS, SlotPicker, useDeliverySlots } from './SlotPicker';
import { COD_REASONS, codAvailability, codErrorMessage } from './cod';
import { WhatsAppIcon } from '../ui/WhatsApp';
import { useSession } from '@/lib/state/session';
import { FormError } from '../auth/fields';
import { Dialog } from '../ui/Dialog';
import { Spinner } from '../ui/Spinner';
import { PolicyLinks } from '../content/PolicyLinks';
import { haptic } from '@/lib/haptics';
import { startNav } from '@/components/layout/NavProgress';

export const PENDING_ORDER_KEY = 'fmx_pending_order';
/** Guest checkout: the order's access token, so the payment return page can open the order without an account. */
export const PENDING_TOKEN_KEY = 'fmx_pending_order_token';
const ICON: Record<PaymentMethod, typeof CreditCard> = { CARD: CreditCard, APPLE_PAY: Smartphone, GOOGLE_PAY: Smartphone, COD: Banknote, PAYLATER: CalendarClock };

function newKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** 1-based position of a shipment in the cart. */
function i0(cart: { groups: { store: { slug: string } }[] }, g: { store: { slug: string } }) { return cart.groups.findIndex((x) => x.store.slug === g.store.slug) + 1; }

export function Checkout() {
  const t = useT();
  const l = t.locale;
  const router = useRouter();
  const { market } = useShop();
  const { cart, loading, refresh, buyToken } = useCheckoutCart();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addressId, setAddressId] = useState<string>('');
  const [method, setMethod] = useState<PaymentMethod | ''>(() => (typeof window === 'undefined' ? '' : initialMethod(market)));
  useEffect(() => { setMethod((m) => m || initialMethod(market)); }, [market]);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [itemsOpen, setItemsOpen] = useState(false);
  const slots = useDeliverySlots();
  const [slot, setSlot] = useState('');
  const [slotMissing, setSlotMissing] = useState(false);
  const { user } = useSession();
  const [whatsapp, setWhatsapp] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One key per checkout attempt: a double tap or a retried request returns the same order, never a second one.
  const idemKey = useRef(newKey());
  useEffect(() => { track('checkout_start'); }, []);
  const money = useMoney();
  const cod = codAvailability(market, cart?.totals.totalMinor, false);
  useEffect(() => {
    if (method === 'COD' && !cod.ok) setMethod(market.paymentMethods.find((m) => m !== 'COD') ?? '');
  }, [method, cod.ok, market.paymentMethods]);

  useEffect(() => {
    api<Address[]>('/addresses').then((list) => {
      setAddresses(list);
      setAddressId((cur) => cur || (list.find((a) => a.isDefault) ?? list[0])?.id || '');
      if (!list.length) setAdding(true);
    }).catch((e) => setError(errorMessage(e, t)));
  }, [t]);

  useEffect(() => {
    if (!loading && cart && cart.groups.length === 0 && !busy) router.replace(paths.cart(l));
  }, [loading, cart, busy, router, l]);

  async function place() {
    if (!addressId || !method || busy) return;
    if (slots.data?.enabled && slots.data.required && !slot) {
      setSlotMissing(true);
      setError(t('slot.required'));
      document.querySelector('[data-testid="slot-picker"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setBusy(true);
    setError('');
    rememberMethod(method);
    try {
      const res = await api<CheckoutResult>('/checkout', {
        method: 'POST',
        body: { addressId, paymentMethod: method, ...(buyToken && { buyNowToken: buyToken }), note: note.trim() || undefined, deliverySlot: slot || undefined, whatsappOptIn: whatsapp || undefined, returnUrl: `${window.location.origin}/${l}/checkout/return`, traffic: trafficForCheckout() },
        headers: { 'idempotency-key': idemKey.current },
      });
      if (res.payment.status === 'FAILED') {
        idemKey.current = newKey(); // the failed order is closed; the next attempt is a new order
        await refresh();
        setError(t('checkout.paymentFailed'));
        setBusy(false);
        return;
      }
      if (res.payment.redirectUrl) {
        try { sessionStorage.setItem(PENDING_ORDER_KEY, res.orderNumber); } catch { /* the return page falls back to the orders list */ }
        window.location.assign(res.payment.redirectUrl);
        return;
      }
      haptic('done');
      await refresh();
      startNav();
      router.replace(`${paths.order(l, res.orderNumber)}?placed=1`);
    } catch (e) {
      if (e instanceof ApiError && (SLOT_REASONS as readonly string[]).includes(e.reason ?? '')) {
        setSlot('');
        setSlotMissing(true);
        slots.reload();
        setError(e.reason === 'SLOT_REQUIRED' ? t('slot.required') : t('slot.taken'));
      } else if ((COD_REASONS as readonly string[]).includes((e instanceof ApiError && e.reason) || '')) {
        setError(codErrorMessage(e, t, money));
      } else if (e instanceof ApiError && e.status === 409) {
        idemKey.current = newKey();
        await refresh();
        setError(t('checkout.cartChanged'));
      } else {
        setError(errorMessage(e, t));
      }
      setBusy(false);
    }
  }

  if (!cart || loading || addresses === null) {
    return <div className="space-y-4"><div className="skeleton h-8 w-48" /><div className="skeleton h-40" /><div className="skeleton h-40" /></div>;
  }

  const selected = addresses.find((a) => a.id === addressId);

  return (
    <div className="pb-28 lg:pb-0">
      <div className="mb-3 flex items-center justify-between sm:mb-5">
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-2xl">{t('checkout.title')}<Lock className="size-4 text-success-600" aria-label={t('checkout.secure')} /></h1>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <div className="space-y-3 sm:space-y-4">
          <section id="co-address-box" className="card scroll-mt-40 p-4" aria-labelledby="co-address">
            <h2 id="co-address" className="mb-2.5 flex items-center gap-2 text-[15px] font-bold"><MapPin className="size-4 text-brand-600" aria-hidden />{t('checkout.address')}</h2>
            {addresses.length === 0 ? (
              <p className="text-sm text-ink-500">{t('checkout.noAddress')}</p>
            ) : (
              <ul className="space-y-2" role="radiogroup" aria-labelledby="co-address">
                {addresses.map((a) => (
                  <li key={a.id}>
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition ${addressId === a.id ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600' : 'border-ink-200 hover:border-ink-300'}`}>
                      <input type="radio" name="address" checked={addressId === a.id} onChange={() => setAddressId(a.id)} className="mt-1 size-4 accent-brand-600" />
                      <span className="min-w-0 text-sm">
                        <span className="flex items-center gap-2 font-semibold text-ink-900">{a.label ?? a.recipientName}{a.isDefault && <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-600">{t('address.isDefault')}</span>}</span>
                        <span className="block truncate text-xs text-ink-500">{formatAddress(a, t)} · <span dir="ltr">{a.phone}</span></span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setAdding(true)} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700"><Plus className="size-3.5" aria-hidden />{t('checkout.addAddress')}</button>
          </section>

          <SlotPicker compact data={slots.data} value={slot} onChange={(v) => { setSlot(v); setSlotMissing(false); }} invalid={slotMissing} />

          <section id="co-pay-box" className="card scroll-mt-40 p-4" aria-labelledby="co-pay">
            <h2 id="co-pay" className="mb-2.5 flex items-center gap-2 text-[15px] font-bold"><CreditCard className="size-4 text-brand-600" aria-hidden />{t('checkout.payment')}</h2>
            <ul className={market.paymentMethods.length === 1 ? '' : 'grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2'} role="radiogroup" aria-labelledby="co-pay">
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
                          {tooSmallOrBig
                            ? t('checkout.paylaterRange', { min: money(PAYLATER_MIN_MINOR.toString()), max: money(PAYLATER_MAX_MINOR.toString()) })
                            : off && !cod.ok && cod.why === 'limit'
                            ? t('cod.limit', { amount: money(cod.maxMinor!) })
                            : m === 'CARD' && market.cardProvider === 'dibsy' ? t('checkout.hostedCardHint') : t(`checkout.methodHint.${m}`)}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {market.testPayments && method && method !== 'COD' && (
              <p className="mt-2 rounded-xl bg-sand-50 px-3 py-2 text-xs text-sand-700" data-testid="test-mode">{t('checkout.testMode')}</p>
            )}
            {market.whatsapp?.updates && !user?.whatsappOptIn && (
              <label className="mt-2.5 flex items-center gap-2 text-xs text-ink-700">
                <input type="checkbox" checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} className="size-4 accent-brand-600" data-testid="whatsapp-opt-in" />
                <WhatsAppIcon className="size-4 text-[#25D366]" />{t('whatsapp.optIn')}
              </label>
            )}
            {noteOpen || note ? (
              <div className="mt-3">
                <label htmlFor="co-note" className="mb-1 block text-xs font-medium text-ink-600">{t('checkout.note')} <span className="font-normal text-ink-400">({t('common.optional')})</span></label>
                <textarea id="co-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder={t('checkout.notePlaceholder')} className="input resize-y py-2" autoFocus={noteOpen && !note} />
              </div>
            ) : (
              <button type="button" onClick={() => setNoteOpen(true)} className="mt-2.5 block text-xs font-semibold text-brand-700" data-testid="add-note">+ {t('checkout.addNote')}</button>
            )}
          </section>
        </div>

        <aside className="card space-y-3 p-4 lg:sticky lg:top-36 lg:space-y-4 lg:p-5">
          <button type="button" onClick={() => setItemsOpen((o) => !o)} aria-expanded={itemsOpen} className="flex w-full items-center gap-2 text-start" data-testid="co-items-toggle">
            <span className="flex -space-x-2 rtl:space-x-reverse">
              {cart.groups.flatMap((g) => g.items).slice(0, 4).map((i) => (
                <span key={i.id} className="relative size-9 shrink-0 overflow-hidden rounded-lg border-2 border-ink-0 bg-ink-50">{i.imageUrl && <Image src={i.imageUrl} alt="" fill sizes="36px" className="object-contain p-0.5" />}</span>
              ))}
            </span>
            <span className="flex-1 text-xs text-ink-500">{t.plural('common.items', cart.totals.itemCount)}{cart.groups.length > 1 ? ` · ${t('checkout.shipments', { n: cart.groups.length })}` : ''}</span>
            <ChevronDown className={`size-4 text-ink-500 transition-transform ${itemsOpen ? 'rotate-180' : ''}`} aria-hidden />
          </button>
          {itemsOpen && <div aria-labelledby="co-items" data-testid="co-items">
            <h2 id="co-items" className="sr-only">{t('checkout.items')}</h2>
            {cart.groups.map((g) => (
              <div key={g.store.slug} className="border-t border-ink-100 py-3 first:border-0 first:pt-0">
                <p className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs font-medium text-ink-500">
                  <span className="min-w-0">{cart.groups.length > 1 ? `${t('cart.shipment', { n: i0(cart, g), total: cart.groups.length })} · ` : ''}{t('cart.soldBy', { store: pick(l, g.store.name, g.store.nameAr) })}</span>
                  <span className="tabular shrink-0 text-ink-700">{t('cart.delivery')}: <b className="font-semibold">{g.deliveryWaived || g.deliveryFeeMinor === '0' ? t('cart.deliveryFree') : money(g.deliveryFeeMinor)}</b></span>
                </p>
                <ul className="space-y-2">
                  {g.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-3 text-sm">
                      <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-ink-50">{i.imageUrl && <Image src={i.imageUrl} alt="" fill sizes="48px" className="object-contain p-1" />}</span>
                      <span className="line-clamp-1 flex-1 text-ink-800">{pick(l, i.title, i.titleAr)}</span>
                      <span className="tabular text-ink-500">×{i.quantity}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>}
          <SummaryFold title={t('cart.summary')} total={money(cart.totals.totalMinor)}>
            {selected && <p className="mb-3 text-xs text-ink-500"><MapPin className="me-1 inline size-3.5" aria-hidden />{formatAddress(selected, t)}</p>}
            <Totals cart={cart} />
          </SummaryFold>
          <FormError message={error} />
          <div className="max-lg:hidden"><CheckoutHint cart={cart} refresh={refresh} buyToken={buyToken} missing={!addressId ? 'address' : !method ? 'method' : null} /></div>
          <button type="button" onClick={place} disabled={busy || !addressId || !method || !cart.canCheckout} className="btn-primary btn-lg w-full max-lg:hidden" data-testid="place-order">
            {busy && <Spinner />}{busy ? t('checkout.placing') : t('checkout.placeOrder')}
          </button>
          <p className="text-[11px] leading-4 text-ink-500">{t('checkout.agree')} <PolicyLinks returns /></p>
        </aside>
      </div>
      <PayBar total={money(cart.totals.totalMinor)} busy={busy} disabled={!addressId || !method || !cart.canCheckout} error={error} onClick={place} hint={<CheckoutHint cart={cart} refresh={refresh} buyToken={buyToken} missing={!addressId ? 'address' : !method ? 'method' : null} />} />

      <Dialog open={adding} onClose={() => setAdding(false)} title={t('address.add')} closeLabel={t('common.close')} wide>
        <AddressForm
          onSaved={(a) => {
            setAddresses((list) => [...(list ?? []).map((x) => (a.isDefault ? { ...x, isDefault: false } : x)), a]);
            setAddressId(a.id);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      </Dialog>
    </div>
  );
}
