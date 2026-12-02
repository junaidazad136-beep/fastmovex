'use client';

import { Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Card, Dialog, EmptyState, ErrorState, MoneyField, NoAccess, PageHeader, SelectField, SkeletonRows, Switch, Table, TextField } from '@/components/ui';
import { api } from '@/lib/api/client';
import { decimalToMinor, formatDate, formatMoney, fromQatarLocalInput, minorToInput, toQatarLocalInput } from '@/lib/format';
import { useSession } from '@/lib/state/session';
import { useCategoryOptions } from '@/lib/catalog';
import { useAction, useApi } from '@/lib/use-api';

type Scope = 'GLOBAL' | 'COUNTRY' | 'CATEGORY' | 'SELLER' | 'PRODUCT' | 'CAMPAIGN';
interface Rule {
  id: string;
  name: string;
  scope: Scope;
  countryCode: string | null;
  categoryId: string | null;
  sellerId: string | null;
  productId: string | null;
  campaignId: string | null;
  type: 'PERCENTAGE' | 'FIXED';
  rateBps: number | null;
  fixedMinor: string | null;
  minMinor: string | null;
  maxMinor: string | null;
  priority: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  category?: { name: string; path: string } | null;
  seller?: { businessName: string } | null;
  product?: { title: string } | null;
}
interface Seller { id: string; businessName: string; store: { name: string } | null }

const SCOPE_LABEL: Record<Scope, string> = { PRODUCT: 'Product', CAMPAIGN: 'Flash sale', SELLER: 'Seller', CATEGORY: 'Category', COUNTRY: 'Qatar default', GLOBAL: 'Everywhere' };
const RANK: Record<Scope, number> = { PRODUCT: 5, CAMPAIGN: 4, SELLER: 3, CATEGORY: 2, COUNTRY: 1, GLOBAL: 0 };

interface Form {
  id?: string;
  scope: Scope;
  targetId: string;
  type: 'PERCENTAGE' | 'FIXED';
  percent: string;
  fixed: string;
  min: string;
  max: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  name: string;
}

const EMPTY: Form = { scope: 'CATEGORY', targetId: '', type: 'PERCENTAGE', percent: '10', fixed: '', min: '', max: '', startsAt: '', endsAt: '', isActive: true, name: '' };

/** "10%" or "QAR 5.00 per item", with the minimum / maximum when there is one. */
function charge(r: Pick<Rule, 'type' | 'rateBps' | 'fixedMinor'>) {
  return r.type === 'PERCENTAGE' ? `${((r.rateBps ?? 0) / 100).toLocaleString('en', { maximumFractionDigits: 2 })}%` : `${formatMoney(r.fixedMinor ?? '0')} per item`;
}

/** What FMX keeps and what the seller gets on an example sale, as checkout would compute it. */
function example(f: Form, saleMinor: bigint) {
  let c = f.type === 'PERCENTAGE' ? (saleMinor * BigInt(Math.round(Number(f.percent || 0) * 100))) / 10_000n : BigInt(decimalToMinor(f.fixed || '0') ?? '0');
  const min = f.min ? BigInt(decimalToMinor(f.min) ?? '0') : null;
  const max = f.max ? BigInt(decimalToMinor(f.max) ?? '0') : null;
  if (min !== null && c < min) c = min;
  if (max !== null && c > max) c = max;
  return { fmx: c, seller: saleMinor - c };
}

/**
 * What FastMoveX keeps from each sale. The most specific rule wins: product, then seller, then category, then the
 * Qatar default. Changes apply to new orders only; placed orders keep the commission they were sold with.
 */
export function CommissionPage() {
  const { can } = useSession();
  const allowed = can('commissions.manage');
  const rules = useApi<Rule[]>(allowed ? '/admin/commissions' : null);
  const catOptions = useCategoryOptions() ?? [];
  const sellers = useApi<Seller[]>(allowed ? '/admin/commissions/sellers' : null);
  const { busy, run } = useAction();
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState('');

  const sorted = useMemo(() => [...(rules.data ?? [])].sort((a, b) => Number(b.isActive) - Number(a.isActive) || RANK[a.scope] - RANK[b.scope] || a.name.localeCompare(b.name)), [rules.data]);

  if (!allowed) return <NoAccess />;
  const base = rules.data?.find((r) => r.scope === 'COUNTRY' && r.countryCode === 'QA' && r.isActive);

  function edit(r: Rule) {
    setError('');
    setForm({
      id: r.id, scope: r.scope, targetId: r.categoryId ?? r.sellerId ?? r.productId ?? r.campaignId ?? '', type: r.type,
      percent: r.rateBps !== null ? String(r.rateBps / 100) : '', fixed: minorToInput(r.fixedMinor), min: minorToInput(r.minMinor), max: minorToInput(r.maxMinor),
      startsAt: toQatarLocalInput(r.startsAt), endsAt: toQatarLocalInput(r.endsAt), isActive: r.isActive, name: r.name,
    });
  }

  function target(r: Rule) {
    if (r.scope === 'CATEGORY') return r.category?.name ?? 'Category';
    if (r.scope === 'SELLER') return r.seller?.businessName ?? 'Seller';
    if (r.scope === 'PRODUCT') return r.product?.title ?? 'Product';
    if (r.scope === 'COUNTRY') return r.countryCode === 'QA' ? 'All of Qatar' : r.countryCode;
    return SCOPE_LABEL[r.scope];
  }

  function autoName(f: Form) {
    const what = f.scope === 'CATEGORY' ? catOptions.find((c) => c.id === f.targetId)?.label : f.scope === 'SELLER' ? sellers.data?.find((s) => s.id === f.targetId)?.businessName : 'Qatar default';
    const how = f.type === 'PERCENTAGE' ? `${f.percent || 0}%` : `QAR ${f.fixed || 0}/item`;
    return `${what ?? SCOPE_LABEL[f.scope]} ${how}`;
  }

  async function save() {
    if (!form) return;
    setError('');
    if ((form.scope === 'CATEGORY' || form.scope === 'SELLER') && !form.targetId) return setError(form.scope === 'CATEGORY' ? 'Choose a category' : 'Choose a seller');
    const pct = Number(form.percent);
    if (form.type === 'PERCENTAGE' && (form.percent === '' || !(pct >= 0 && pct <= 100))) return setError('Commission must be between 0 and 100%');
    if (form.type === 'FIXED' && !decimalToMinor(form.fixed)) return setError('Enter the amount per item');
    if (form.startsAt && form.endsAt && form.endsAt <= form.startsAt) return setError('The end must be after the start');
    const body = {
      name: form.name.trim() || autoName(form),
      scope: form.scope,
      type: form.type,
      ...(form.scope === 'CATEGORY' ? { categoryId: form.targetId } : {}),
      ...(form.scope === 'SELLER' ? { sellerId: form.targetId } : {}),
      ...(form.scope === 'PRODUCT' ? { productId: form.targetId } : {}),
      ...(form.scope === 'CAMPAIGN' ? { campaignId: form.targetId } : {}),
      ...(form.scope === 'COUNTRY' ? { countryCode: 'QA' } : {}),
      ...(form.type === 'PERCENTAGE' ? { rateBps: Math.round(pct * 100) } : { fixedMinor: decimalToMinor(form.fixed) }),
      ...(form.min ? { minMinor: decimalToMinor(form.min) } : {}),
      ...(form.max ? { maxMinor: decimalToMinor(form.max) } : {}),
      ...(form.startsAt ? { startsAt: fromQatarLocalInput(form.startsAt) } : {}),
      ...(form.endsAt ? { endsAt: fromQatarLocalInput(form.endsAt) } : {}),
      isActive: form.isActive,
    };
    const r = await run('save', () => api(form.id ? `/admin/commissions/${form.id}` : '/admin/commissions', { method: form.id ? 'PATCH' : 'POST', body }), form.id ? 'Commission saved' : 'Commission rule added');
    if (r !== undefined) { setForm(null); rules.reload(); }
  }

  async function toggle(r: Rule, isActive: boolean) {
    const body = { name: r.name, scope: r.scope, type: r.type, countryCode: r.countryCode ?? undefined, categoryId: r.categoryId ?? undefined, sellerId: r.sellerId ?? undefined, productId: r.productId ?? undefined, campaignId: r.campaignId ?? undefined, rateBps: r.rateBps ?? undefined, fixedMinor: r.fixedMinor ?? undefined, isActive };
    const res = await run(`t-${r.id}`, () => api(`/admin/commissions/${r.id}`, { method: 'PATCH', body }), isActive ? 'Rule turned on' : 'Rule turned off');
    if (res !== undefined) rules.reload();
  }

  const ex = form ? example(form, 10_000n) : null;
  const editingScope = form?.id ? form.scope : null;

  return (
    <>
      <PageHeader
        title="Commission"
        description="What FastMoveX keeps from each sale. The most specific rule wins: product, then seller, then category, then the Qatar default. Changes apply to new orders only."
        actions={<button type="button" className="btn-primary" onClick={() => { setError(''); setForm({ ...EMPTY }); }} data-testid="commission-add"><Plus className="size-4" aria-hidden /> Add rule</button>}
      />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-ink-500">Qatar default (when no other rule fits)</p>
            <p className="mt-1 text-3xl font-bold tracking-tight tabular" data-testid="commission-default">{rules.data ? (base ? charge(base) : 'Not set') : '…'}</p>
            <p className="mt-1 text-sm text-ink-500">{base ? `On a QAR 100.00 sale: FastMoveX keeps ${formatMoney(example({ ...EMPTY, type: base.type, percent: String((base.rateBps ?? 0) / 100), fixed: minorToInput(base.fixedMinor), min: minorToInput(base.minMinor), max: minorToInput(base.maxMinor) }, 10_000n).fmx)}, the seller gets the rest.` : 'Without a default, products with no rule pay no commission.'}</p>
          </div>
          {base
            ? <button type="button" className="btn-secondary" onClick={() => edit(base)}><Pencil className="size-4" aria-hidden /> Change</button>
            : rules.data ? <button type="button" className="btn-primary" onClick={() => setForm({ ...EMPTY, scope: 'COUNTRY' })}>Set default</button> : null}
        </div>
      </Card>

      <Card title="Rules" bodyClassName="p-0">
        {rules.error && !rules.data ? <ErrorState error={rules.error} onRetry={rules.reload} /> : (
          <Table>
            <thead>
              <tr><th className="th">Applies to</th><th className="th">Commission</th><th className="th">Limits</th><th className="th">Dates</th><th className="th">On</th><th className="th text-end" /></tr>
            </thead>
            <tbody>
              {!rules.data ? <SkeletonRows cols={6} /> : null}
              {sorted.map((r) => (
                <tr key={r.id} className={`hover:bg-ink-25 ${r.isActive ? '' : 'opacity-60'}`} data-testid="commission-row">
                  <td className="td">
                    <p className="font-medium text-ink-900">{target(r)}</p>
                    <p className="text-xs text-ink-500"><Badge tone={r.scope === 'SELLER' ? 'violet' : r.scope === 'CATEGORY' ? 'blue' : 'gray'}>{SCOPE_LABEL[r.scope]}</Badge> <span className="ms-1">{r.name}</span></p>
                  </td>
                  <td className="td font-semibold tabular">{charge(r)}</td>
                  <td className="td text-xs text-ink-600">{[r.minMinor ? `min ${formatMoney(r.minMinor)}` : '', r.maxMinor ? `max ${formatMoney(r.maxMinor)}` : ''].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="td text-xs text-ink-600">{r.startsAt || r.endsAt ? `${r.startsAt ? formatDate(r.startsAt) : 'Now'} → ${r.endsAt ? formatDate(r.endsAt) : 'no end'}` : 'Always'}</td>
                  <td className="td"><Switch checked={r.isActive} onChange={(v) => void toggle(r, v)} label={<span className="sr-only">Rule on</span>} disabled={!!busy} /></td>
                  <td className="td text-end"><button type="button" className="btn-ghost btn-sm" onClick={() => edit(r)}><Pencil className="size-4" aria-hidden /> Edit</button></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {rules.data?.length === 0 ? <EmptyState title="No commission rules yet" description="Set the Qatar default first, then add lower or higher rates for categories or sellers." /> : null}
      </Card>

      <Dialog
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit commission' : 'Add commission rule'}
        description={form?.id ? 'Applies to new orders only.' : 'A rule for a category or a seller overrides the Qatar default.'}
        footer={<><button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button><button type="button" className="btn-primary" disabled={!!busy} onClick={() => void save()} data-testid="commission-save">{form?.id ? 'Save' : 'Add rule'}</button></>}
      >
        {form ? (
          <div className="space-y-4">
            {error ? <p className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-600" role="alert">{error}</p> : null}
            {editingScope ? (
              <p className="text-sm text-ink-600">Applies to: <b>{SCOPE_LABEL[editingScope]}</b>{rules.data?.find((r) => r.id === form.id) ? ` · ${target(rules.data.find((r) => r.id === form.id)!)}` : ''}</p>
            ) : (
              <>
                <SelectField label="Applies to" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as Scope, targetId: '' })}>
                  <option value="CATEGORY">A category (and its sub-categories)</option>
                  <option value="SELLER">One seller (all their products)</option>
                  {!base ? <option value="COUNTRY">Qatar default</option> : null}
                </SelectField>
                {form.scope === 'CATEGORY' ? (
                  <SelectField label="Category" value={form.targetId} onChange={(e) => setForm({ ...form, targetId: e.target.value })} data-testid="commission-category">
                    <option value="">Choose…</option>
                    {catOptions.map((c) => <option key={c.id} value={c.id}>{`${'— '.repeat(c.depth)}${c.label}`}</option>)}
                  </SelectField>
                ) : null}
                {form.scope === 'SELLER' ? (
                  <SelectField label="Seller" value={form.targetId} onChange={(e) => setForm({ ...form, targetId: e.target.value })} hint="Approved sellers only" data-testid="commission-seller">
                    <option value="">Choose…</option>
                    {sellers.data?.map((s) => <option key={s.id} value={s.id}>{s.businessName}{s.store?.name && s.store.name !== s.businessName ? ` (${s.store.name})` : ''}</option>)}
                  </SelectField>
                ) : null}
              </>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Form['type'] })} disabled={!!form.id}>
                <option value="PERCENTAGE">Percentage of the sale</option>
                <option value="FIXED">Fixed amount per item</option>
              </SelectField>
              {form.type === 'PERCENTAGE'
                ? <TextField label="Commission %" type="number" inputMode="decimal" min={0} max={100} step="0.1" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} data-testid="commission-percent" />
                : <MoneyField label="Per item" value={form.fixed} onChange={(e) => setForm({ ...form, fixed: e.target.value })} />}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <MoneyField label="Minimum per item line (optional)" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} />
              <MoneyField label="Maximum per item line (optional)" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Starts (optional)" type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
              <TextField label="Ends (optional)" type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </div>
            <TextField label="Name (optional)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={autoName(form)} maxLength={80} />
            <Switch checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Rule is on" />
            {ex ? (
              <div className="rounded-xl bg-brand-50 px-4 py-3 text-sm" data-testid="commission-example">
                <p className="font-semibold text-ink-900">On a QAR 100.00 sale</p>
                <p className="mt-1 text-ink-700">FastMoveX keeps <b className="tabular">{formatMoney(ex.fmx)}</b> · seller gets <b className="tabular">{formatMoney(ex.seller)}</b></p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
