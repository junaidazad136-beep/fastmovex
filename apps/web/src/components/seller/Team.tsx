'use client';

import { Check, Copy, Crown, Link2, MessageCircle, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { useSession } from '@/lib/state/session';
import { useToast } from '@/lib/state/toast';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { Empty, ListSkeleton, useAgo } from './kit';
import { useSeller } from './SellerShell';

export const AREAS = ['orders', 'products', 'messages', 'marketing', 'finance'] as const;
export type Area = (typeof AREAS)[number];
interface Member {
  id: string; name: string; areas: Area[]; status: 'INVITED' | 'ACTIVE'; expired: boolean; acceptedAt: string | null; lastSeenAt: string | null;
  account: { name: string; contact: string } | null;
}

function AreaPicker({ value, onChange }: { value: Area[]; onChange: (a: Area[]) => void }) {
  const t = useT();
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {AREAS.map((a) => {
        const on = value.includes(a);
        return (
          <label key={a} className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${on ? 'border-brand-500 bg-brand-50/50' : 'border-ink-200 hover:border-ink-300'}`}>
            <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== a) : [...value, a])} data-testid={`area-${a}`} />
            <span className="min-w-0"><span className="block text-sm font-semibold text-ink-900">{t(`sc.team.area.${a}.t`)}</span><span className="block text-xs text-ink-500">{t(`sc.team.area.${a}.d`)}</span></span>
          </label>
        );
      })}
    </div>
  );
}

/** Seller Central → Team: the owner invites staff with a one-time link and decides what each one can open. */
export function SellerTeam() {
  const t = useT();
  const l = t.locale;
  const toast = useToast();
  const ago = useAgo();
  const { me } = useSeller();
  const [items, setItems] = useState<Member[] | null>(null);
  const [form, setForm] = useState(false);
  const [name, setName] = useState('');
  const [areas, setAreas] = useState<Area[]>(['orders']);
  const [busy, setBusy] = useState('');
  const [link, setLink] = useState<{ name: string; url: string; days: number } | null>(null);
  const [editing, setEditing] = useState<{ id: string; areas: Area[] } | null>(null);

  const load = useCallback(async () => {
    try { setItems(await api<Member[]>('/seller/team')); } catch (e) { toast({ tone: 'error', message: errorMessage(e, t) }); setItems([]); }
  }, [toast, t]);
  useEffect(() => { void load(); }, [load]);

  const shop = me.store?.name ?? me.businessName;
  const urlFor = (code: string) => `${window.location.origin}${paths.sellerJoin(l, code)}`;

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2 || !areas.length) return;
    setBusy('invite');
    try {
      const r = await api<{ code: string; expiresInDays: number }>('/seller/team', { method: 'POST', body: { name: name.trim(), areas } });
      setLink({ name: name.trim(), url: urlFor(r.code), days: r.expiresInDays });
      setForm(false); setName(''); setAreas(['orders']);
      await load();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  async function relink(m: Member) {
    setBusy(m.id);
    try {
      const r = await api<{ code: string; expiresInDays: number }>(`/seller/team/${m.id}/link`, { method: 'POST' });
      setLink({ name: m.name, url: urlFor(r.code), days: r.expiresInDays });
      await load();
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  async function saveAreas() {
    if (!editing || !editing.areas.length) return;
    setBusy(editing.id);
    try {
      setItems(await api<Member[]>(`/seller/team/${editing.id}`, { method: 'PATCH', body: { areas: editing.areas } }));
      setEditing(null);
      toast({ tone: 'success', message: t('sc.team.saved') });
    } catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  async function remove(m: Member) {
    if (!window.confirm(t('sc.team.removeConfirm', { name: m.name }))) return;
    setBusy(m.id);
    try { await api(`/seller/team/${m.id}`, { method: 'DELETE' }); toast({ tone: 'success', message: t('sc.team.removed') }); await load(); }
    catch (err) { toast({ tone: 'error', message: errorMessage(err, t) }); } finally { setBusy(''); }
  }
  async function copy() {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); toast({ tone: 'success', message: t('sc.team.copied') }); } catch { /* the link is selectable */ }
  }

  return (
    <div className="space-y-5" data-testid="seller-team">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t('sc.team.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-500">{t('sc.team.lead')}</p>
        </div>
        {!form && <button type="button" className="btn-primary" onClick={() => { setForm(true); setLink(null); }} data-testid="team-invite"><Plus className="size-4" aria-hidden />{t('sc.team.invite')}</button>}
      </div>

      {link && (
        <div className="card space-y-3 border-success-600/30 bg-success-50/60 p-4 sm:p-5" data-testid="team-link">
          <p className="flex items-center gap-2 font-bold text-ink-900"><Link2 className="size-5 text-success-700" aria-hidden />{t('sc.team.linkTitle', { name: link.name })}</p>
          <p className="text-sm text-ink-600">{t('sc.team.linkText', { days: link.days })}</p>
          <p className="select-all break-all rounded-lg bg-white px-3 py-2 font-mono text-xs text-ink-800" dir="ltr" data-testid="team-link-url">{link.url}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => void copy()}><Copy className="size-4" aria-hidden />{t('sc.team.copy')}</button>
            <a className="btn-secondary" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(t('sc.team.waText', { shop, link: link.url }))}`}><MessageCircle className="size-4" aria-hidden />{t('sc.team.whatsapp')}</a>
            <button type="button" className="btn-ghost" onClick={() => setLink(null)}>{t('sc.team.done')}</button>
          </div>
        </div>
      )}

      {form && (
        <form onSubmit={invite} className="card space-y-4 p-4 sm:p-5" data-testid="team-form">
          <div>
            <label htmlFor="tm-name" className="label">{t('sc.team.name')}</label>
            <input id="tm-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required />
            <p className="hint">{t('sc.team.nameHint')}</p>
          </div>
          <fieldset><legend className="label mb-1.5">{t('sc.team.areasLabel')}</legend><AreaPicker value={areas} onChange={setAreas} /></fieldset>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setForm(false)}>{t('sc.help.cancel')}</button>
            <button type="submit" className="btn-primary" disabled={!!busy || name.trim().length < 2 || !areas.length} data-testid="team-create">{busy === 'invite' && <Spinner />}{t('sc.team.create')}</button>
          </div>
        </form>
      )}

      {!items ? <ListSkeleton rows={2} /> : (
        <ul className="card divide-y divide-ink-100 overflow-hidden">
          <li className="flex items-center gap-3 px-4 py-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink-900 text-white"><Crown className="size-5" aria-hidden /></span>
            <div className="min-w-0 flex-1"><p className="font-semibold text-ink-900">{t('sc.team.owner')}</p><p className="text-xs text-ink-500">{t('sc.team.ownerAll')}</p></div>
          </li>
          {items.map((m) => (
            <li key={m.id} className="space-y-3 px-4 py-3.5" data-testid="team-row">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700">{m.name.charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-900">{m.name}{m.account && <span className="ms-1.5 text-sm font-normal text-ink-500">· {m.account.name}</span>}</p>
                  <p className="text-xs text-ink-500">
                    <span className={`me-1.5 rounded-full px-2 py-0.5 font-semibold ${m.status === 'ACTIVE' ? 'bg-success-50 text-success-700' : m.expired ? 'bg-danger-50 text-danger-600' : 'bg-warning-50 text-warning-600'}`}>{m.expired ? t('sc.team.status.expired') : t(`sc.team.status.${m.status}`)}</span>
                    {m.account?.contact && <span dir="ltr">{m.account.contact} · </span>}
                    {m.status === 'ACTIVE' && (m.lastSeenAt ? t('sc.team.lastSeen', { ago: ago(m.lastSeenAt) }) : t('sc.team.never'))}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {m.status === 'INVITED' && <button type="button" className="btn-secondary px-3 py-1.5 text-sm" disabled={!!busy} onClick={() => void relink(m)}><Link2 className="size-4" aria-hidden />{t('sc.team.newLink')}</button>}
                  <button type="button" className="btn-ghost px-2.5 py-1.5 text-sm" onClick={() => setEditing(editing?.id === m.id ? null : { id: m.id, areas: m.areas })} data-testid="team-edit"><Pencil className="size-4" aria-hidden />{t('sc.team.edit')}</button>
                  <button type="button" className="btn-ghost px-2.5 py-1.5 text-sm text-danger-600" disabled={!!busy} onClick={() => void remove(m)} aria-label={`${t('sc.team.remove')} ${m.name}`}><Trash2 className="size-4" aria-hidden /></button>
                </div>
              </div>
              {editing?.id === m.id ? (
                <div className="space-y-3 rounded-xl bg-ink-25 p-3">
                  <AreaPicker value={editing.areas} onChange={(a) => setEditing({ id: m.id, areas: a })} />
                  <div className="flex justify-end"><button type="button" className="btn-primary" disabled={!!busy || !editing.areas.length} onClick={() => void saveAreas()}>{busy === m.id && <Spinner />}<Check className="size-4" aria-hidden />{t('sc.team.save')}</button></div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5 ps-[52px]">{m.areas.map((a) => <span key={a} className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-medium text-ink-700">{t(`sc.team.area.${a}.t`)}</span>)}</div>
              )}
            </li>
          ))}
        </ul>
      )}
      {items?.length === 0 && !form && <Empty icon={<Users className="size-6" aria-hidden />} title={t('sc.team.empty')} text={t('sc.team.emptyText')} />}
      <p className="text-xs text-ink-400">{t('sc.team.max')}</p>
    </div>
  );
}

/** The invited person opens the link: see the shop and what they will be able to open, then join. */
export function SellerJoin({ code }: { code: string }) {
  const t = useT();
  const l = t.locale;
  const router = useRouter();
  const toast = useToast();
  const { reload } = useSession();
  const [inv, setInv] = useState<{ shop: string; shopAr: string | null; name: string; areas: Area[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ shop: string; shopAr: string | null; name: string; areas: Area[] }>(`/seller-invites/${encodeURIComponent(code)}`).then(setInv).catch((e) => setError(errorMessage(e, t)));
  }, [code, t]);

  async function accept() {
    setBusy(true);
    try {
      const r = await api<{ shop: string }>(`/seller-invites/${encodeURIComponent(code)}/accept`, { method: 'POST' });
      toast({ tone: 'success', message: t('sc.join.joined', { shop: r.shop }) });
      await reload();
      router.replace(paths.seller(l));
    } catch (e) { setError(errorMessage(e, t)); setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-lg" data-testid="seller-join">
      <div className="card space-y-4 p-5 sm:p-6">
        <span className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Users className="size-6" aria-hidden /></span>
        <h1 className="text-xl font-bold tracking-tight">{error && !inv ? t('sc.join.bad') : t('sc.join.title')}</h1>
        {error && <p className="text-sm text-danger-600" role="alert">{error}</p>}
        {!inv && !error && <div className="skeleton h-24" />}
        {inv && (
          <>
            <p className="text-ink-700">{t('sc.join.lead', { shop: l === 'ar' && inv.shopAr ? inv.shopAr : inv.shop })}</p>
            <p className="text-sm text-ink-500">{t('sc.join.as', { name: inv.name })}</p>
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-800">{t('sc.join.areas')}</p>
              <ul className="space-y-1.5">{inv.areas.map((a) => <li key={a} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-success-600" aria-hidden /><span><b>{t(`sc.team.area.${a}.t`)}</b> <span className="text-ink-500">· {t(`sc.team.area.${a}.d`)}</span></span></li>)}</ul>
            </div>
            <button type="button" className="btn-primary btn-lg w-full" disabled={busy} onClick={() => void accept()} data-testid="join-accept">{busy && <Spinner />}{t('sc.join.accept')}</button>
            <p className="text-center text-xs text-ink-500">{t('sc.join.notYou')}</p>
          </>
        )}
      </div>
    </div>
  );
}
