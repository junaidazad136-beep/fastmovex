'use client';

import { multiBuyUnit } from '@/lib/multibuy';
import { SoldBar } from './ProductCard';
import { MultiBuyOffer } from './MultiBuyOffer';
import { flyToCart } from '@/lib/fly';
import { useAddedToast } from '@/lib/state/added';
import { BadgeCheck, Bell, Check, Minus, Plus, ShieldCheck, RotateCcw, ShoppingCart, Truck } from 'lucide-react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProductDetail, TogetherCard } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useCart } from '@/lib/state/cart';
import { useSession } from '@/lib/state/session';
import { useMoney, useShop } from '@/lib/state/shop';
import { useToast } from '@/lib/state/toast';
import { paths, pick } from '@/lib/urls';
import { Countdown } from '../ui/Countdown';
import { Stars } from '../ui/Stars';
import { Spinner } from '../ui/Spinner';
import { BoughtTogether } from './BoughtTogether';
import { DeliveryTiles, PayLaterLine } from './DeliveryLine';
import { Gallery, type GalleryImage } from './Gallery';
import { SizeGuideLink } from './SizeGuide';
import { SIZE_OPTION } from '@/lib/size-chart';
import { Price, effectivePrice } from './Price';
import { defaultVariant, findVariant, isValueAvailable, optionNames, optionValues, selectValue } from './variants';
import { WishlistButton } from './WishlistButton';
import { startNav } from '@/components/layout/NavProgress';
import { haptic } from '@/lib/haptics';

const MAX_QTY = 99;

/** Gallery + options + add to cart. One client island, because the chosen variant drives the photo, price and stock. */
export function ProductBuy({ product, images, title, together = [], togetherKind = 'bought' }: { product: ProductDetail; images: GalleryImage[]; title: string; together?: TogetherCard[]; togetherKind?: 'bought' | 'goes' }) {
  const t = useT();
  const { market } = useShop();
  const money = useMoney();
  const cart = useCart();
  const toast = useToast();
  const names = useMemo(() => optionNames(product.variants), [product.variants]);
  const [selected, setSelected] = useState<Record<string, string>>(() => ({ ...(defaultVariant(product.variants)?.optionValues ?? {}) }));
  const [qty, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const addedTimer = useRef<number | undefined>(undefined);
  const [buying, setBuying] = useState(false);
  const router = useRouter();
  // Server-rendered buttons only work once hydrated; keep them disabled until then so an early tap is never lost.
  // …and until we know whether the shopper is signed in, so the item lands in the right cart (account or guest).
  const [mounted, setMounted] = useState(false);
  // phones: the bar at the bottom of the screen steps away while the price card's own buttons are on screen
  const buyRef = useRef<HTMLDivElement>(null);
  const [cardButtonsOnScreen, setCardButtonsOnScreen] = useState(false);
  useEffect(() => {
    const el = buyRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setCardButtonsOnScreen(e.isIntersecting), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [mounted]);
  useEffect(() => setMounted(true), []);
  const { status } = useSession();
  const ready = mounted && status !== 'loading';

  const variant = findVariant(product.variants, selected) ?? defaultVariant(product.variants);
  const inCart = cart.cart?.groups.flatMap((g) => g.items).find((i) => i.variantId === variant?.id)?.quantity ?? 0;
  const maxQty = Math.min(MAX_QTY, variant?.lowStockCount ?? MAX_QTY);
  const price = variant ? effectivePrice(variant) : null;

  const added = useAddedToast();
  /** "Added ✓" and the cart badge change the moment it is tapped; if the shop refuses (sold out meanwhile), it goes back. */
  function add() {
    if (!variant) return;
    haptic('success');
    setJustAdded(true);
    window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => setJustAdded(false), 2500);
    flyToCart(productPhoto());
    cart.add(variant.id, qty).then(
      (c) => added(c, variant.id),
      (e) => {
        window.clearTimeout(addedTimer.current);
        setJustAdded(false);
        haptic('error');
        toast({ tone: 'error', message: errorMessage(e, t) });
      },
    );
  }

  /** "Buy Now": a one-item cart of its own, straight to checkout; the shopper's cart is left as it is. */
  async function buyNow() {
    if (!variant) return;
    setBuying(true);
    try {
      const { cartToken } = await api<{ cartToken: string }>('/cart/buy-now', { method: 'POST', auth: 'none', body: { variantId: variant.id, quantity: qty } });
      startNav();
      router.push(`${paths.checkout(t.locale)}?buy=${encodeURIComponent(cartToken)}`);
    } catch (e) {
      setBuying(false);
      toast({ tone: 'error', message: errorMessage(e, t) });
    }
  }
  // "Buy 2, save 10%": what these units really cost (the cart uses the same rule)
  const mb = price && variant ? multiBuyUnit(price.now, variant.priceMinor, qty, product.multiBuy) : null;
  const goods = price ? (mb?.unit ?? BigInt(price.now)) * BigInt(qty) : 0n;
  /** the store is closed for a holiday: the page stays, nothing can be bought until it is back */
  const away = product.store.awayUntil && new Date(product.store.awayUntil).getTime() > Date.now() ? product.store.awayUntil : null;
  const canBuy = ready && !!variant?.inStock && !buying && !away;

  const storeName = pick(t.locale, product.store.name, product.store.nameAr);
  /** option words in the shopper's language ("Colour" → "اللون"); sizes and codes stay as they are */
  const word = (w: string) => (t.locale === 'ar' ? product.optionsAr?.[w] ?? w : w);
  const chart = product.sizeChart ?? null;
  const sizeOption = names.find((n) => SIZE_OPTION.test(n)) ?? null;
  const bought = product.boughtLastMonth ?? 0;
  const subtitle = pick(t.locale, product.shortDescription ?? '', product.shortDescriptionAr).trim();
  /** the photo of each option value (a colour's own picture), when the seller added one */
  const valueImage = (name: string, value: string) => {
    const ids = new Set(product.variants.filter((v) => v.optionValues?.[name] === value).map((v) => v.id));
    return images.find((im) => im.variantId && ids.has(im.variantId))?.url ?? null;
  };

  return (
    // Phones: who sells it + title first, then the photos, the options and the rest (Amazon's order). Larger screens:
    // photos on the left, everything else on the right.
    <>
    <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12">
      <div className="max-lg:order-2 max-lg:mt-4 lg:col-start-2 lg:row-start-1" data-testid="product-head">
        {/* The shop selling it, once, at the top (Amazon's "Visit the Store" line): its logo line when it has a logo,
            otherwise one plain line. The rating sits on the right. The brand is in the specifications. */}
        <div className="flex min-h-5 items-center gap-2 text-[13px]">
          {/* who sells it, small and plain like Amazon's "Visit the Store": the name, then the link; the rating on the right */}
          <Link href={paths.store(t.locale, product.store.slug)} className="flex min-w-0 items-center gap-1.5" data-testid="product-store">
            <span className="truncate font-semibold text-ink-900">{storeName}</span>
            {product.store.isHouse && <BadgeCheck className="size-3.5 shrink-0 text-brand-600" aria-label={t('product.officialStore')} />}
            <span className="shrink-0 text-brand-700">{t('product.visitTheStore')}</span>
          </Link>
          {product.ratingCount > 0 && (
            <a href="#reviews" className="ms-auto flex shrink-0 items-center gap-1" aria-label={t('product.seeReviews', { count: product.ratingCount })} data-testid="product-rating">
              <span className="tabular font-semibold text-ink-800">{product.ratingAvg.toFixed(1)}</span>
              <Stars value={product.ratingAvg} label={t('product.ratingOutOf', { rating: product.ratingAvg })} />
              <span className="tabular text-ink-500">({product.ratingCount.toLocaleString('en')})</span>
            </a>
          )}
        </div>
        <h1 className="mt-1.5 text-[22px] font-bold leading-7 tracking-tight text-ink-900 lg:text-[26px] lg:leading-8" data-testid="product-title">{(() => {
          // the name in two tones: brand and model dark, the rest lighter ("Nova X12 Wireless Earbuds")
          const words = title.split(/\s+/);
          const brand = product.brand ? pick(t.locale, product.brand.name, product.brand.nameAr) : '';
          const strong = brand && title.toLowerCase().startsWith(brand.toLowerCase()) ? brand.split(/\s+/).length + 1 : 2;
          if (words.length <= strong) return title;
          return <>{words.slice(0, strong).join(' ')} <span className="font-semibold text-ink-500">{words.slice(strong).join(' ')}</span></>;
        })()}</h1>
        {subtitle && <p className="mt-0.5 text-[15px] leading-5 text-ink-500 lg:mt-1 lg:text-base" data-testid="product-subtitle">{subtitle}</p>}
        {bought > 0 && (
          <p className="mt-1.5 text-sm text-ink-900" data-testid="bought-last-month">
            <strong className="font-bold">{t('product.boughtCount', { n: bought >= 1000 ? `${bought / 1000}K` : String(bought) })}</strong> {t('product.boughtPeriod')}
          </p>
        )}
        {variant?.inStock && <DeliveryTiles goodsMinor={goods} returnDays={product.returnWindowDays} cod={!!market.cod} warrantyMonths={product.warrantyMonths ?? 0} />}
      </div>

      <div className="-mx-4 sm:-mx-6 max-lg:order-1 max-lg:-mt-3 md:mx-0 md:mt-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <Gallery images={images} activeVariantId={variant?.id} productId={product.id} title={title} />
      </div>

      <div className="flex flex-col max-lg:order-3 lg:col-start-2 lg:row-start-2">
        <div>
        {names.map((name) => {
          const values = optionValues(product.variants, name);
          const pictures = values.map((v) => valueImage(name, v));
          // a picture card per value (Amazon's colour cards) when most values have their own photo; small buttons otherwise
          const visual = pictures.filter(Boolean).length >= Math.max(2, Math.ceil(values.length / 2));
          return (
            <fieldset key={name} className="mt-4">
              <legend className="mb-2 flex w-full items-center justify-between gap-3 text-sm font-semibold text-ink-800">
                <span>{word(name)}: <span className="font-normal text-ink-600">{selected[name] ? word(selected[name]) : null}</span></span>
                {chart && name === sizeOption && <SizeGuideLink chart={chart} selected={selected[name]} />}
              </legend>
              <div className={visual ? 'no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:px-0' : 'flex flex-wrap gap-2'} data-testid={visual ? 'option-cards' : undefined}>
                {values.map((value, i) => {
                  const active = selected[name] === value;
                  const available = isValueAvailable(product.variants, selected, name, value);
                  const choose = () => { setSelected(selectValue(product.variants, selected, name, value)); setQty(1); };
                  if (!visual) {
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={choose}
                        aria-pressed={active}
                        className={`min-w-12 rounded-xl px-3.5 py-2.5 text-sm transition ${active ? 'bg-brand-50 font-semibold text-brand-700 ring-2 ring-brand-600' : 'bg-ink-100 text-ink-800 hover:bg-ink-200'} ${available ? '' : 'text-ink-400 line-through decoration-ink-300'}`}
                      >
                        {word(value)}
                      </button>
                    );
                  }
                  const v = findVariant(product.variants, selectValue(product.variants, selected, name, value));
                  const vp = v ? effectivePrice(v) : null;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={choose}
                      aria-pressed={active}
                      className={`w-[104px] shrink-0 overflow-hidden rounded-xl bg-ink-0 text-start transition ${active ? 'ring-2 ring-brand-600' : ''}`}
                      data-testid="option-card"
                    >
                      <span className={`relative block aspect-square bg-ink-50 ${available ? '' : 'opacity-40'}`}>
                        {pictures[i] && <Image src={pictures[i]!} alt="" fill sizes="104px" className="object-contain p-1.5" />}
                      </span>
                      <span className="block px-2 pb-2 pt-1.5 leading-tight">
                        <span className="block truncate text-xs font-medium text-ink-800">{word(value)}</span>
                        {vp && available ? (
                          <span className="tabular mt-0.5 block whitespace-nowrap text-xs font-bold text-ink-900">{money(vp.now)}</span>
                        ) : (
                          <span className="mt-0.5 block text-[11px] text-ink-400">{t('product.outOfStock')}</span>
                        )}
                        {vp?.was && available && <span className="tabular block whitespace-nowrap text-[11px] text-ink-400 line-through">{money(vp.was)}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
        {/* a guide the seller attached to a product without a "Size" option (one size, or sizes in the title) */}
        {chart && !sizeOption && <div className="mt-3"><SizeGuideLink chart={chart} /></div>}
        </div>

        {variant && (
          <div className="mt-4 rounded-2xl bg-ink-0 p-4" data-testid="price-card">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Price input={variant} currency={variant.currencyCode} minorUnits={market.currency.minorUnits} locale={t.locale} size="lg" stacked showPercent percentLabel={(n) => t('product.percentOff', { n })} />
                {variant.inStock ? (
                  <p className={`mt-1.5 text-[13px] font-semibold ${variant.lowStockCount !== null ? 'text-warning-600' : 'text-success-600'}`} data-testid="stock-status">
                    {variant.lowStockCount !== null ? t.plural('product.onlyLeft', variant.lowStockCount) : t('product.inStock')}
                    {price?.was && <span className="ms-2 font-medium text-success-700">· {t('product.youSave', { amount: money((BigInt(price.was) - BigInt(price.now)).toString()) })}</span>}
                  </p>
                ) : (
                  <p className="mt-1.5 text-[13px] font-semibold text-danger-600" data-testid="stock-status">{t('product.outOfStock')}</p>
                )}
              </div>
              {variant.inStock && (
                <div className="flex h-10 shrink-0 items-center rounded-xl bg-ink-100">
                  <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label={t('product.decrease')} className="flex size-10 items-center justify-center text-ink-700 disabled:text-ink-300">
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <output className="tabular w-6 text-center text-[15px] font-semibold" aria-label={t('product.quantity')} data-testid="qty">{qty}</output>
                  <button type="button" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={qty >= maxQty} aria-label={t('product.increase')} className="flex size-10 items-center justify-center text-ink-700 disabled:text-ink-300">
                    <Plus className="size-4" aria-hidden />
                  </button>
                </div>
              )}
            </div>
            <p className="mt-1 text-xs text-ink-500">{market.pricesIncludeTax ? t('product.vatIncluded') : t('product.vatExcluded')}</p>
            <PayLaterLine totalMinor={goods} />
            {variant.dealEndsAt && price?.onDeal && (
              <div className="mt-3 rounded-xl bg-deal-500/8 px-3 py-2 text-sm text-deal-600">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{t('product.dealEndsIn')}</span>
                  <Countdown endsAt={variant.dealEndsAt} />
                  {variant.dealStockLeft !== null && variant.dealStockLeft <= 20 && (
                    <span className="text-xs">· {t.plural('product.dealLeft', variant.dealStockLeft)}</span>
                  )}
                </div>
                {variant.dealSoldPercent != null && <SoldBar percent={variant.dealSoldPercent} t={t} big />}
              </div>
            )}
            {product.multiBuy && variant.inStock && price && (
              <MultiBuyOffer offer={product.multiBuy} qty={qty} maxQty={maxQty} unit={mb?.unit ?? BigInt(price.now)} applied={!!mb?.applied} onPick={() => setQty(Math.min(maxQty, product.multiBuy!.minQty))} />
            )}
            
            {variant.inStock ? (
              <div ref={buyRef} className="mt-4 flex gap-2.5">
                <button type="button" onClick={add} disabled={!ready || !!away} className="btn-primary h-12 min-w-0 flex-1 rounded-xl px-2 text-[15px]" data-testid="add-to-cart">
                  {justAdded ? <Check className="pop size-5 shrink-0" aria-hidden /> : <ShoppingCart className="size-[18px] shrink-0" aria-hidden />}
                  <span className="truncate">{justAdded ? t('product.added') : t('product.addToCart')}</span>
                </button>
                <button type="button" onClick={buyNow} disabled={!canBuy} className="btn btn-ink h-12 min-w-0 flex-1 rounded-xl px-2 text-[15px]" data-testid="buy-now">
                  {buying ? <Spinner /> : null}
                  <span className="truncate">{buying ? t('product.buyingNow') : t('product.buyNow')}</span>
                </button>
                <span className="max-md:hidden"><WishlistButton productId={product.id} /></span>
              </div>
            ) : (
              mounted && <div className="mt-3"><NotifyMe productId={product.id} /></div>
            )}
            {inCart > 0 && (
              <p className="mt-2.5 text-[13px] text-ink-500">
                <Link href={paths.cart(t.locale)} className="link">{t('product.viewCart')}</Link> · {t.plural('common.items', inCart)}
              </p>
            )}
          </div>
        )}

        {away && (
          <div className="mt-4 rounded-2xl bg-warning-50 p-4 text-sm" data-testid="store-away" role="status">
            <p className="font-semibold text-warning-600">{t('product.storeAway', { date: new Date(away).toLocaleDateString(t.locale === 'ar' ? 'ar-QA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' }) })}</p>
            {product.store.awayMessage && <p className="mt-1 text-ink-700" dir="auto">“{product.store.awayMessage}”</p>}
            <p className="mt-1 text-ink-600">{t('product.storeAwayHint')}</p>
          </div>
        )}
        {variant && <p className="mt-3 text-xs text-ink-400 max-lg:hidden">{t('product.sku')}: <span dir="ltr">{variant.sku}</span></p>}
      </div>

      {/* Phones: price + "Add to cart" always at the bottom of the screen (the tab bar steps aside on product pages). */}
      {variant && price && (
        <div className={`fixed inset-x-0 bottom-0 z-40 bg-ink-0/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgb(0_0_0/0.06)] backdrop-blur transition-transform duration-200 md:hidden ${cardButtonsOnScreen ? 'pointer-events-none translate-y-full' : ''}`} aria-hidden={cardButtonsOnScreen || undefined} data-testid="sticky-buy">
          <div className="flex items-center gap-3">
            <div className="min-w-0 shrink-0">
              <p className="tabular text-lg font-extrabold leading-tight text-brand-700" data-testid="sticky-price">{money(price.now)}</p>
              {names.length > 0 ? (
                <p className="max-w-[104px] truncate text-xs leading-tight text-ink-600" data-testid="sticky-option">{names.map((n) => selected[n] ? word(selected[n]) : null).filter(Boolean).join(' · ')}</p>
              ) : price.was && price.percent > 0 && (
                <p className="tabular flex items-center gap-1.5 text-xs leading-tight">
                  <span className="text-ink-400 line-through">{money(price.was)}</span>
                  <span className="rounded bg-brand-600 px-1 font-bold text-white">-{price.percent}%</span>
                </p>
              )}
            </div>
            {variant.inStock ? (
              <>
                <button
                  type="button"
                  onClick={add}
                  disabled={!ready || buying || !!away}
                  className="btn-primary h-12 min-w-0 flex-1 rounded-xl px-2 text-[15px]"
                  data-testid="sticky-add"
                >
                  {justAdded ? <Check className="pop size-5 shrink-0" aria-hidden /> : null}
                  <span className="truncate">{justAdded ? t('product.added') : away ? t('product.onHoliday') : t('product.addToCart')}</span>
                </button>
                <button
                  type="button"
                  onClick={buyNow}
                  disabled={!canBuy}
                  className="btn btn-ink h-12 min-w-0 flex-1 rounded-xl px-2 text-[15px]"
                  data-testid="sticky-buy-now"
                >
                  {buying && <Spinner />}
                  <span className="truncate">{buying ? t('product.buyingNow') : t('product.buyNow')}</span>
                </button>
              </>
            ) : (
              <button type="button" disabled className="btn h-12 min-w-0 flex-1 rounded-xl bg-ink-200 text-[15px] text-ink-500" data-testid="sticky-add">
                {t('product.outOfStock')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
    {variant && (
      <BoughtTogether
        main={variant.inStock && price ? { variantId: variant.id, title, imageUrl: images.find((im) => im.variantId === variant.id)?.url ?? images[0]?.url ?? null, priceMinor: price.now } : null}
        items={together}
        kind={togetherKind}
      />
    )}
    </>
  );
}

function NotifyMe({ productId }: { productId: string }) {
  const t = useT();
  const { status } = useSession();
  const toast = useToast();
  const pathname = usePathname();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  if (status === 'loading') return null;
  if (status !== 'user') {
    return <Link href={paths.login(t.locale, pathname)} className="btn-secondary px-3 py-1.5 text-sm" data-testid="notify-me"><Bell className="size-4" aria-hidden />{t('product.notifyMe')}</Link>;
  }
  async function go() {
    setState('busy');
    try {
      await api('/wishlists/items', { method: 'POST', body: { productId } }).catch((e) => { if (!(e instanceof ApiError && e.status === 409)) throw e; });
      await api(`/wishlists/items/${productId}/alerts`, { method: 'PATCH', body: { notifyBackInStock: true } });
      setState('done');
      toast({ tone: 'success', message: t('product.notifySaved') });
    } catch (e) {
      setState('idle');
      toast({ tone: 'error', message: errorMessage(e, t) });
    }
  }
  return state === 'done'
    ? <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success-600" data-testid="notify-me-done"><Check className="size-4" aria-hidden />{t('product.notifyOn')}</span>
    : <button type="button" onClick={go} disabled={state === 'busy'} className="btn-secondary px-3 py-1.5 text-sm" data-testid="notify-me">{state === 'busy' ? <Spinner className="size-4" /> : <Bell className="size-4" aria-hidden />}{t('product.notifyMe')}</button>;
}

/** The photo the shopper is looking at in the gallery (for the fly-to-cart motion). */
function productPhoto(): HTMLImageElement | null {
  const all = [...document.querySelectorAll<HTMLImageElement>('[data-testid="gallery-slide"] img')];
  return all.find((img) => { const r = img.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.right <= window.innerWidth + 1; }) ?? all[0] ?? null;
}
