'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card, Dialog, EmptyState, ErrorState, NoAccess, PageHeader, SkeletonRows, StatusBadge, Table, Tabs, TextField } from '@/components/ui';
import { api } from '@/lib/api/client';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useSession } from '@/lib/state/session';
import { qs, useAction, useApi, useUrlState } from '@/lib/use-api';

interface Shipment { id: string; number: string; status: string; note: string | null; sentAt: string | null; receivedAt: string | null; feeMinor: string; seller: { businessName: string }; units: number; received: number }
interface ToPack { id: string; status: string; createdAt: string; orderNumber: string; seller: string; items: number }
interface Detail {
  id: string; number: string; status: string; note: string | null; seller: { businessName: string; contactPhone: string };
  lines: { id: string; variantId: string; quantity: number; received: number | null; damaged: number | null; title?: string; sku?: string; barcode?: string | null; options?: string; tracksExpiry?: boolean }[];
}

/**
 * Fulfilled by FastMoveX, warehouse side: sellers' inbound shipments to count in, and the orders FastMoveX must pack
 * from sellers' stock held here.
 */
export function FbfPage() {
  const { can } = useSession();
  const [f, setF, ready] = useUrlState({ status: 'SENT' });
  const list = useApi<{ shipments: Shipment[]; ordersToPack: ToPack[] }>(ready && can('orders.read') ? `/admin/fbf${qs({ status: f.status })}` : null);
  const [open, setOpen] = useState<string | null>(null);
  if (!can('orders.read')) return <NoAccess />;
  return (
    <>
      <PageHeader title="Fulfilled by FastMoveX" description="Sellers send stock here. Count each shipment in: good units go on sale from our warehouse and their orders show below for us to pack." />
      {list.data?.ordersToPack.length ? (
        <Card title={`Orders to pack from seller stock (${list.data.ordersToPack.length})`} className="mb-4" bodyClassName="p-0">
          <Table>
            <thead><tr><th className="th">Order</th><th className="th">Seller</th><th className="th">Status</th><th className="th">Placed</th></tr></thead>
            <tbody>{list.data.ordersToPack.map((o) => (
              <tr key={o.id} className="relative hover:bg-ink-25">
                <td className="td"><Link href={`/orders/${o.orderNumber}`} className="font-medium after:absolute after:inset-0 hover:text-brand-700">{o.orderNumber}</Link><p className="text-xs text-ink-500">{o.items} item{o.items === 1 ? '' : 's'}</p></td>
                <td className="td">{o.seller}</td><td className="td"><StatusBadge status={o.status} /></td><td className="td text-ink-600">{timeAgo(o.createdAt)}</td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
      ) : null}
      <Card bodyClassName="p-0">
        <Tabs value={f.status} onChange={(status) => setF({ status })} tabs={[{ value: 'SENT', label: 'To receive' }, { value: 'RECEIVED', label: 'Received' }, { value: 'all', label: 'All' }]} />
        {list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : (
          <Table>
            <thead><tr><th className="th">Shipment</th><th className="th">Seller</th><th className="th">Status</th><th className="th text-end">Units</th><th className="th">Sent</th></tr></thead>
            <tbody>
              {!list.data ? <SkeletonRows cols={5} /> : null}
              {list.data?.shipments.map((s) => (
                <tr key={s.id} className="cursor-pointer hover:bg-ink-25" onClick={() => setOpen(s.id)} data-testid="fbf-row">
                  <td className="td font-mono font-medium">{s.number}</td><td className="td">{s.seller.businessName}</td><td className="td"><StatusBadge status={s.status} /></td>
                  <td className="td text-end tabular">{s.status === 'RECEIVED' ? `${s.received} / ${s.units}` : s.units}</td><td className="td text-ink-600">{s.sentAt ? formatDateTime(s.sentAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {list.data?.shipments.length === 0 ? <EmptyState title={f.status === 'SENT' ? 'No shipments on their way' : 'Nothing here'} /> : null}
      </Card>
      {open ? <ReceiveDialog id={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); list.reload(); }} /> : null}
    </>
  );
}

function ReceiveDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { can } = useSession();
  const d = useApi<Detail>(`/admin/fbf/shipments/${id}`);
  const { busy, run } = useAction();
  const [counts, setCounts] = useState<Record<string, { received: string; damaged: string; expiresOn: string }>>({});
  const s = d.data;
  const editable = s?.status === 'SENT' && can('inventory.manage');
  const val = (l: Detail['lines'][number]) => counts[l.variantId] ?? { received: String(l.received ?? l.quantity), damaged: String(l.damaged ?? 0), expiresOn: '' };
  async function receive() {
    if (!s) return;
    const lines = s.lines.map((l) => { const v = val(l); return { variantId: l.variantId, received: Math.max(0, Number(v.received) || 0), damaged: Math.max(0, Number(v.damaged) || 0), ...(v.expiresOn && { expiresOn: v.expiresOn }) }; });
    const r = await run('receive', () => api(`/admin/fbf/shipments/${id}/receive`, { method: 'POST', body: { lines } }), 'Shipment received: stock is on sale');
    if (r !== undefined) onDone();
  }
  return (
    <Dialog open onClose={onClose} title={s ? `Shipment ${s.number}` : 'Shipment'} description={s ? `${s.seller.businessName} · ${s.seller.contactPhone}${s.note ? ` · “${s.note}”` : ''}` : undefined}
      footer={editable ? <><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button type="button" className="btn-primary" disabled={!!busy} onClick={() => void receive()} data-testid="fbf-receive">Receive into stock</button></> : undefined}>
      {!s ? <div className="skeleton h-32" /> : (
        <div className="space-y-3">
          {editable ? <p className="text-sm text-ink-600">Count each product. Good units go on sale; damaged ones are recorded and the seller is told.</p> : null}
          <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100">
            {s.lines.map((l) => {
              const v = val(l);
              return (
                <li key={l.id} className="space-y-2 p-3">
                  <p className="text-sm font-medium">{l.title}{l.options ? ` · ${l.options}` : ''}</p>
                  <p className="text-xs text-ink-500"><span className="font-mono">{l.sku}</span>{l.barcode ? ` · ${l.barcode}` : ''} · sent {l.quantity}</p>
                  {editable ? (
                    <div className="grid grid-cols-3 gap-2">
                      <TextField label="Good" inputMode="numeric" value={v.received} onChange={(e) => setCounts((c) => ({ ...c, [l.variantId]: { ...v, received: e.target.value.replace(/[^\d]/g, '') } }))} />
                      <TextField label="Damaged" inputMode="numeric" value={v.damaged} onChange={(e) => setCounts((c) => ({ ...c, [l.variantId]: { ...v, damaged: e.target.value.replace(/[^\d]/g, '') } }))} />
                      {l.tracksExpiry ? <TextField label="Expiry" type="date" value={v.expiresOn} onChange={(e) => setCounts((c) => ({ ...c, [l.variantId]: { ...v, expiresOn: e.target.value } }))} /> : <span />}
                    </div>
                  ) : <p className="text-sm">Received {l.received ?? '—'} · damaged {l.damaged ?? 0}</p>}
                </li>
              );
            })}
          </ul>
          {d.error ? <ErrorState error={d.error} onRetry={d.reload} /> : null}
        </div>
      )}
    </Dialog>
  );
}

