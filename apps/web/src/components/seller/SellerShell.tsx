'use client';

import { BarChart3, Bell, Boxes, HeartPulse, BellOff, FileText, Home, LifeBuoy, Lock, Megaphone, TrendingUp, Warehouse, MessageCircleQuestion, MessagesSquare, Package, RotateCcw, ShoppingBag, Star, Store, TicketPercent, Users, Wallet, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { RequireAuth } from '../auth/RequireAuth';
import { BecomeSeller } from './BecomeSeller';
import { Onboarding } from './Onboarding';
import type { SellerMe, SellerSummary } from './types';
import { AwayBanner } from './Health';
import { SellerLanding } from './SellerLanding';
import { SellerTopBar } from './SellerTopBar';
import { BELL_EVENT } from './Bell';

interface SellerCtx {
  me: SellerMe;
  summary: SellerSummary | null;
  reloadMe: () => Promise<void>;
  reloadSummary: () => Promise<void>;
  sound: boolean;
  toggleSound: () => void;
}
const Ctx = createContext<SellerCtx | null>(null);
export function useSeller(): SellerCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSeller outside SellerShell');
  return v;
}

const SOUND_KEY = 'fmx_seller_sound';
const SEEN_KEY = 'fmx_seller_seen_order';
const POLL_MS = 30_000;

function read(key: string) { try { return window.localStorage.getItem(key); } catch { return null; } }
function write(key: string, v: string | null) { try { if (v === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, v); } catch { /* storage off: still works this visit */ } }

/** A short "ding-dong" with the Web Audio API (no file to load). Needs one tap first (browsers block sound until then). */
let audio: AudioContext | null = null;
function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    audio ??= new AC();
    if (audio.state === 'suspended') void audio.resume();
  } catch { /* no audio on this device */ }
}
function ding() {
  if (!audio) return;
  const now = audio.currentTime;
  for (const [i, f] of [880, 660, 880].entries()) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, now + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.35, now + i * 0.22 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.22 + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(now + i * 0.22);
    o.stop(now + i * 0.22 + 0.21);
  }
}

/** Seller Central frame: its own header; who you are as a seller decides what you see (landing → register → application → your shop). */
export function SellerShell({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const t = useT();
  const l = t.locale;
  const pathname = usePathname();
  const [storeName, setStoreName] = useState<string | null>(null);
  const auth = pathname === paths.sellerLogin(l) || pathname === paths.sellerRegister(l);
  const login = useCallback((next: string) => paths.sellerLogin(l, next), [l]);
  let body: ReactNode;
  if (auth) body = <div className="px-4 py-8 sm:py-12">{children}</div>;
  // Seller Central's front page for visitors: why sell here, fees, documents, rules
  else if (status === 'guest' && pathname === paths.seller(l)) body = <SellerLanding />;
  // an invitation link: the person is not in the team yet, so no seller gate
  else if (pathname.startsWith(`/${l}/seller/join/`)) body = <div className="px-4 py-8 sm:py-12"><RequireAuth login={login}>{children}</RequireAuth></div>;
  else body = <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6"><RequireAuth login={login}><Gate onStore={setStoreName}>{children}</Gate></RequireAuth></div>;
  return (
    <div className="min-h-dvh bg-[#f7f7fa]" data-testid="seller-central">
      <SellerTopBar storeName={storeName} />
      {body}
    </div>
  );
}

function Gate({ children, onStore }: { children: ReactNode; onStore: (name: string | null) => void }) {
  const { user } = useSession();
  const t = useT();
  const [me, setMe] = useState<SellerMe | null | 'none'>(null);
  const [failed, setFailed] = useState('');
  const loadMe = useCallback(async () => {
    try {
      const m = await api<SellerMe>('/seller/me');
      setMe(m);
      onStore(m.store?.name ?? m.businessName);
      setFailed('');
    } catch (e) {
      // 403 "Seller account required" / "profile not found": this user has not applied yet
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) setMe('none');
      else setFailed(errorMessage(e, t));
    }
  }, [t, onStore]);
  useEffect(() => { void loadMe(); }, [loadMe, user?.seller?.status]);

  if (failed) return <div className="card p-6 text-center"><p className="text-danger-600" role="alert">{failed}</p><button type="button" className="btn-secondary mt-4" onClick={() => void loadMe()}>{t('common.retry')}</button></div>;
  if (me === null) return <div className="space-y-4" aria-busy="true"><div className="skeleton h-8 w-56" /><div className="skeleton h-40" /></div>;
  if (me === 'none') return <BecomeSeller onCreated={loadMe} />;
  if (me.status !== 'APPROVED') return <Onboarding me={me} reload={loadMe} />;
  return <Approved me={me} reloadMe={loadMe}>{children}</Approved>;
}

function Approved({ me, reloadMe, children }: { me: SellerMe; reloadMe: () => Promise<void>; children: ReactNode }) {
  const t = useT();
  const l = t.locale;
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [summary, setSummary] = useState<SellerSummary | null>(null);
  const [sound, setSound] = useState(false);
  const title = useRef<string | null>(null);

  useEffect(() => { setSound(read(SOUND_KEY) === '1'); }, []);

  const reloadSummary = useCallback(async () => {
    const s = await api<SellerSummary>('/seller/orders/summary').catch(() => null);
    if (!s) return;
    setSummary(s);
    window.dispatchEvent(new CustomEvent(BELL_EVENT, { detail: s.bell ?? 0 }));
    const newest = s.newestNew?.id ?? null;
    const seen = read(SEEN_KEY);
    if (newest && seen && newest !== seen) {
      // a new order since the last look: sound, a toast that opens it, and a dot in the tab title
      if (read(SOUND_KEY) === '1') ding();
      toast({ tone: 'success', message: t('seller.home.newOrder'), action: { label: t('seller.nav.orders'), onClick: () => router.push(paths.sellerOrder(l, newest)) } });
      if (typeof document !== 'undefined' && !document.title.startsWith('● ')) { title.current = document.title; document.title = `● ${document.title}`; }
    }
    if (newest) write(SEEN_KEY, newest);
  }, [toast, t, router, l]);

  useEffect(() => {
    void reloadSummary();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible' || read(SOUND_KEY) === '1') void reloadSummary(); }, POLL_MS);
    const clear = () => { if (title.current && document.visibilityState === 'visible') { document.title = title.current; title.current = null; } };
    document.addEventListener('visibilitychange', clear);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', clear); };
  }, [reloadSummary]);

  const toggleSound = useCallback(() => {
    const on = read(SOUND_KEY) !== '1';
    write(SOUND_KEY, on ? '1' : null);
    setSound(on);
    if (on) { unlockAudio(); ding(); }
  }, []);
  // browsers only play sound after a tap on the page: unlock on the first one
  useEffect(() => {
    if (!sound) return;
    const once = () => unlockAudio();
    window.addEventListener('pointerdown', once, { once: true });
    return () => window.removeEventListener('pointerdown', once);
  }, [sound]);

  const value = useMemo(() => ({ me, summary, reloadMe, reloadSummary, sound, toggleSound }), [me, summary, reloadMe, reloadSummary, sound, toggleSound]);
  const open = (summary?.orders.new ?? 0) + (summary?.orders.packing ?? 0);
  type Item = { href: string; label: string; Icon: typeof Home; exact?: boolean; badge?: number; area?: string };
  const groups: { title?: string; items: Item[] }[] = [
    { items: [
      { href: paths.seller(l), label: t('seller.nav.home'), Icon: Home, exact: true },
      { href: paths.sellerOrders(l), label: t('seller.nav.orders'), Icon: ShoppingBag, badge: open, area: 'orders' },
      { href: paths.sellerProducts(l), label: t('seller.nav.products'), Icon: Package, area: 'products' },
      { href: paths.sellerInventory(l), label: t('sc.nav.inventory'), Icon: Boxes, badge: summary?.products.lowStock, area: 'products' },
      { href: paths.sellerFbf(l), label: t('sc.nav.fbf'), Icon: Warehouse, area: 'products' },
      { href: paths.sellerReturns(l), label: t('seller.nav.returns'), Icon: RotateCcw, badge: summary?.todo?.returns, area: 'orders' },
      { href: paths.sellerWarranty(l), label: t('seller.nav.warranty'), Icon: ShieldCheck, area: 'orders' },
      { href: paths.sellerMessages(l), label: t('sc.nav.messages'), Icon: MessagesSquare, badge: summary?.todo?.messages, area: 'messages' },
      { href: paths.sellerQuestions(l), label: t('seller.nav.questions'), Icon: MessageCircleQuestion, badge: summary?.todo?.questions, area: 'messages' },
      { href: paths.sellerReviews(l), label: t('seller.nav.reviews'), Icon: Star, area: 'messages' },
    ] },
    { title: t('sellerSite.groupGrow'), items: [
      { href: paths.sellerGrow(l), label: t('sc.nav.grow'), Icon: TrendingUp, area: 'products' },
      { href: paths.sellerAds(l), label: t('sc.nav.ads'), Icon: Megaphone, area: 'marketing' },
      { href: paths.sellerCoupons(l), label: t('seller.nav.coupons'), Icon: TicketPercent, area: 'marketing' },
      { href: paths.sellerReports(l), label: t('seller.nav.reports'), Icon: BarChart3, area: 'finance' },
    ] },
    { title: t('sellerSite.groupAccount'), items: [
      { href: paths.sellerHealth(l), label: t('seller.nav.health'), Icon: HeartPulse },
      { href: paths.sellerPayments(l), label: t('seller.nav.payments'), Icon: Wallet, area: 'finance' },
      { href: paths.sellerStore(l), label: t('seller.nav.store'), Icon: Store, area: 'owner' },
      { href: paths.sellerTeam(l), label: t('sc.nav.team'), Icon: Users, area: 'owner' },
      { href: paths.sellerHelp(l), label: t('sc.nav.help'), Icon: LifeBuoy, badge: summary?.todo?.cases },
    ] },
  ];
  const active = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));
  // a team member sees only the parts the owner gave them
  const access = me.access ?? { role: 'owner' as const, areas: [] };
  const allowed = (area?: string) => access.role === 'owner' || !area || (area !== 'owner' && access.areas.includes(area));
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => allowed(i.area)) })).filter((g) => g.items.length);
  const here = groups.flatMap((g) => g.items).filter((i) => !i.exact && pathname.startsWith(i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  const blocked = !!here && !allowed(here.area);
  const link = ({ href, label, Icon, exact, badge }: Item) => (
    <li key={href} className="shrink-0">
      <Link href={href} aria-current={active(href, exact) ? 'page' : undefined} className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition ${active(href, exact) ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink-700 hover:bg-ink-100'} max-lg:border max-lg:border-ink-200 max-lg:bg-white`}>
        <Icon className="size-4" aria-hidden /><span className="flex-1">{label}</span>
        {!!badge && <span className="tabular min-w-5 rounded-full bg-danger-600 px-1.5 text-center text-[11px] font-bold leading-5 text-white" data-testid={href === paths.sellerOrders(l) ? 'seller-open-orders' : undefined}>{badge}</span>}
      </Link>
    </li>
  );

  return (
    <Ctx.Provider value={value}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label={t('seller.title')} className="min-w-0 lg:sticky lg:top-24 lg:self-start" data-testid="seller-nav">
          <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:gap-0.5 lg:px-0">
            {shown.map((g, gi) => (
              <li key={gi} className="contents">
                {g.title && <p className="mb-1 mt-4 hidden px-3 text-[11px] font-bold uppercase tracking-wide text-ink-400 lg:block">{g.title}</p>}
                <ul className="contents">{g.items.map(link)}</ul>
              </li>
            ))}
            <li className="shrink-0 lg:mt-3 lg:border-t lg:border-ink-100 lg:pt-3">
              <Link href={paths.sellerPolicy(l)} target="_blank" className="flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium text-ink-600 hover:bg-ink-100 max-lg:border max-lg:border-ink-200 max-lg:bg-white" data-testid="seller-nav-policy">
                <FileText className="size-4" aria-hidden />{t('seller.nav.policy')}
              </Link>
            </li>
            <li className="shrink-0">
              <button type="button" onClick={toggleSound} aria-pressed={sound} className={`flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium ${sound ? 'text-success-700' : 'text-ink-600'} hover:bg-ink-100 max-lg:border max-lg:border-ink-200 max-lg:bg-white`} data-testid="seller-sound">
                {sound ? <Bell className="size-4" aria-hidden /> : <BellOff className="size-4" aria-hidden />}
                {sound ? t('seller.home.soundOn') : t('seller.home.soundOff')}
              </button>
            </li>
          </ul>
        </nav>
        <div className="min-w-0">
          <AwayBanner href={paths.sellerHealth(l)} />
          {blocked ? (
            <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center" data-testid="seller-no-access">
              <span className="flex size-12 items-center justify-center rounded-full bg-ink-100 text-ink-500"><Lock className="size-6" aria-hidden /></span>
              <p className="font-semibold text-ink-900">{t('sc.noAccess.title')}</p>
              <p className="max-w-sm text-sm text-ink-500">{t('sc.noAccess.text')}</p>
            </div>
          ) : children}
        </div>
      </div>
    </Ctx.Provider>
  );
}
