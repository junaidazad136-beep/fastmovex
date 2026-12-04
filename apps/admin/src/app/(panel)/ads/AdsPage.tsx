'use client';

import { useState } from 'react';
import { Card, ConfirmDialog, EmptyState, ErrorState, NoAccess, PageHeader, SkeletonRows, Stat, StatusBadge, Table } from '@/components/ui';
import { api } from '@/lib/api/client';
import { formatMoney } from '@/lib/format';
import { useSession } from '@/lib/state/session';
import { useAction, useApi } from '@/lib/use-api';

interface Row {
  id: string; name: string; status: string; stopReason: string | null; seller: string; products: number; bidMinor: string; dailyBudgetMinor: string; currencyCode: string;
  todaySpendMinor: string; spend30Minor: string; clicks30: number; impressions30: number; sales30Minor: string;
}

/** Sellers' sponsored-product campaigns: what runs, what it earns FastMoveX, and a stop button for ads that break the rules. */
export function AdsPage() {
  const { can } = useSession();
  const list = useApi<Row[]>(can('campaigns.manage') ? '/admin/ads' : null);
  const { busy, run } = useAction();
  const [stop, setStop] = useState<Row | null>(null);
  if (!can('campaigns.manage')) return <NoAccess />;
  const rows = list.data ?? [];
  const sum = (k: 'todaySpendMinor' | 'spend30Minor') => rows.reduce((a, r) => a + BigInt(r[k]), 0n);
  return (
    <>
      <PageHeader title="Seller ads" description="Sponsored products sellers pay for per click. Spend is taken from each seller's balance the next day and counts as FastMoveX revenue." />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Running campaigns" value={rows.filter((r) => r.status === 'ACTIVE').length} />
        <Stat label="Ad revenue today" value={formatMoney(sum('todaySpendMinor'))} />
        <Stat label="Ad revenue, 30 days" value={formatMoney(sum('spend30Minor'))} />
      </div>
      <Card bodyClassName="p-0">
        {list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : (
          <Table>
            <thead><tr><th className="th">Campaign</th><th className="th">Status</th><th className="th text-end">Bid / budget</th><th className="th text-end">Clicks (30d)</th><th className="th text-end">Spend (30d)</th><th className="th text-end">Sales (30d)</th><th className="th" /></tr></thead>
            <tbody>
              {!list.data ? <SkeletonRows cols={7} /> : null}
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-ink-25">
                  <td className="td"><p className="font-medium">{r.name}</p><p className="text-xs text-ink-500">{r.seller} · {r.products} product{r.products === 1 ? '' : 's'}</p>{r.stopReason ? <p className="text-xs text-danger-600">{r.stopReason}</p> : null}</td>
                  <td className="td"><StatusBadge status={r.status} /></td>
                  <td className="td text-end tabular">{formatMoney(r.bidMinor, r.currencyCode)} / {formatMoney(r.dailyBudgetMinor, r.currencyCode)}</td>
                  <td className="td text-end tabular">{r.clicks30} <span className="text-xs text-ink-500">of {r.impressions30} shown</span></td>
                  <td className="td text-end tabular">{formatMoney(r.spend30Minor, r.currencyCode)}</td>
                  <td className="td text-end tabular">{formatMoney(r.sales30Minor, r.currencyCode)}</td>
                  <td className="td text-end">{r.status === 'ACTIVE' || r.status === 'PAUSED' ? <button type="button" className="btn-secondary btn-sm" onClick={() => setStop(r)}>Stop</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {list.data?.length === 0 ? <EmptyState title="No seller ads yet" /> : null}
      </Card>
      <ConfirmDialog
        open={!!stop} onClose={() => setStop(null)} title={`Stop “${stop?.name ?? ''}”?`} description="The seller sees the reason and cannot restart it. Spend so far is still charged." danger confirmLabel="Stop campaign" busy={!!busy}
        reason={{ label: 'Reason (the seller sees it)', required: true }}
        onConfirm={async (reason) => { if (!stop) return; const r = await run('stop', () => api(`/admin/ads/${stop.id}/stop`, { method: 'POST', body: { reason } }), 'Campaign stopped'); if (r !== undefined) { setStop(null); list.reload(); } }}
      />
    </>
  );
}
