'use client';

import { useState } from 'react';
import { summaryStale } from '@/components/layout/Shell';
import { Card, ConfirmDialog, EmptyState, ErrorState, NoAccess, PageHeader, SkeletonRows, Stat, StatusBadge, Table, Tabs } from '@/components/ui';
import { api } from '@/lib/api/client';
import { formatDateTime, formatMoney, timeAgo } from '@/lib/format';
import { useSession } from '@/lib/state/session';
import { qs, useAction, useApi, useUrlState } from '@/lib/use-api';

interface Payout {
  id: string;
  sellerId: string;
  amountMinor: string;
  availableMinor?: string;
  currencyCode: string;
  status: 'REQUESTED' | 'APPROVED' | 'PROCESSING' | 'PAID' | 'REJECTED';
  requestedAt: string;
  approvedAt: string | null;
  approvedById: string | null;
  paidAt: string | null;
  bankReference: string | null;
  rejectionReason: string | null;
  seller: { businessName: string; bankName: string | null; accountHolder: string | null; ibanLast4: string | null; status: string; store: { name: string } | null };
}

interface Summary { openPayouts: { status: string; count: number; amountMinor: string }[] }

const TABS = [
  { value: 'REQUESTED', label: 'To approve' },
  { value: 'APPROVED', label: 'To pay' },
  { value: 'PAID', label: 'Paid' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: '', label: 'All' },
] as const;

type Kind = 'approve' | 'reject' | 'paid';

/**
 * Sellers ask for their available balance. Finance approves the request, sends the bank transfer, then marks it as
 * paid with the transfer reference (a different person from the approver: four-eyes rule).
 */
export function PayoutsPage() {
  const { can, user } = useSession();
  const [f, setF, ready] = useUrlState({ status: 'REQUESTED' });
  const list = useApi<Payout[]>(ready && can('payouts.read') ? `/admin/payouts${qs({ status: f.status })}` : null);
  const summary = useApi<Summary>(can('ledger.read') ? '/admin/finance/summary' : null);
  const { busy, run } = useAction();
  const [confirm, setConfirm] = useState<{ row: Payout; kind: Kind } | null>(null);
  const [iban, setIban] = useState<{ id: string; value: string; bank: string | null } | null>(null);
  if (!can('payouts.read')) return <NoAccess />;

  const approver = can('payouts.approve');
  const payer = can('payouts.mark_paid');
  // the API refuses it too; the button says why up front
  const ownApproval = (p: Payout) => !!user && p.approvedById === user.id && !user.roles.includes('SUPER_ADMIN');
  const open = (s: string) => summary.data?.openPayouts.find((o) => o.status === s);
  const toPay = [open('APPROVED'), open('PROCESSING')].filter(Boolean) as { count: number; amountMinor: string }[];

  async function showIban(p: Payout) {
    const r = await run(`iban-${p.id}`, () => api<{ iban: string; accountHolder: string; bankName: string | null }>(`/admin/payouts/${p.id}/bank`));
    if (r) setIban({ id: p.id, value: r.iban.replace(/(.{4})/g, '$1 ').trim(), bank: r.bankName });
  }

  async function act(text: string) {
    if (!confirm) return;
    const { row, kind } = confirm;
    const path = kind === 'approve' ? 'approve' : kind === 'reject' ? 'reject' : 'mark-paid';
    const r = await run(
      kind,
      () => api<Payout>(`/admin/payouts/${row.id}/${path}`, { method: 'POST', body: kind === 'reject' ? { reason: text } : kind === 'paid' ? { reference: text } : undefined }),
      kind === 'approve' ? 'Approved. Send the bank transfer, then mark it as paid.' : kind === 'reject' ? 'Payout rejected' : 'Payout marked as paid',
    );
    if (r !== undefined) {
      setConfirm(null);
      list.reload();
      summary.reload();
      summaryStale();
    }
  }

  return (
    <>
      <PageHeader title="Seller payouts" description="Sellers ask to be paid their available balance. Approve, send the bank transfer, then mark it as paid with the transfer reference." />
      {summary.data ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <Stat label="Waiting for approval" value={open('REQUESTED')?.count ?? 0} sub={formatMoney(open('REQUESTED')?.amountMinor ?? '0')} tone={open('REQUESTED')?.count ? 'warn' : undefined} />
          <Stat label="Approved, to transfer" value={toPay.reduce((a, b) => a + b.count, 0)} sub={formatMoney(toPay.reduce((a, b) => a + BigInt(b.amountMinor), 0n))} />
        </div>
      ) : null}
      <Card bodyClassName="p-0">
        <Tabs value={f.status} onChange={(status) => setF({ status })} tabs={TABS.map((t) => ({ ...t, count: t.value === 'REQUESTED' ? open('REQUESTED')?.count : t.value === 'APPROVED' ? toPay.reduce((a, b) => a + b.count, 0) : undefined }))} />
        {list.error && !list.data ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : (
          <Table>
            <thead>
              <tr><th className="th">Seller</th><th className="th">Bank account</th><th className="th">Status</th><th className="th text-end">Available now</th><th className="th text-end">Amount</th><th className="th text-end">Actions</th></tr>
            </thead>
            <tbody>
              {!list.data ? <SkeletonRows cols={6} /> : null}
              {list.data?.map((p) => {
                const short = p.availableMinor !== undefined && (p.status === 'REQUESTED' || p.status === 'APPROVED') && BigInt(p.availableMinor) < BigInt(p.amountMinor);
                return (
                  <tr key={p.id} className="hover:bg-ink-25" data-testid="payout-row">
                    <td className="td">
                      <p className="font-medium text-ink-900">{p.seller.businessName}</p>
                      <p className="text-xs text-ink-500">{p.seller.store?.name ? `${p.seller.store.name} · ` : ''}<span title={formatDateTime(p.requestedAt)}>asked {timeAgo(p.requestedAt)}</span></p>
                      {p.seller.status !== 'APPROVED' ? <p className="text-xs font-medium text-danger-600">Seller is {p.seller.status.toLowerCase().replace('_', ' ')}</p> : null}
                    </td>
                    <td className="td text-ink-700">
                      {p.seller.ibanLast4 ? (
                        <>
                          <p>{p.seller.accountHolder ?? '—'}</p>
                          <p className="text-xs text-ink-500">{p.seller.bankName ? `${p.seller.bankName} · ` : ''}••{p.seller.ibanLast4}{payer && p.status !== 'PAID' && p.status !== 'REJECTED' ? <> · <button type="button" className="link" onClick={() => void showIban(p)} data-testid="payout-show-iban">Show IBAN</button></> : null}</p>
                          {iban?.id === p.id ? <p className="mt-1 select-all rounded bg-ink-50 px-1.5 py-0.5 font-mono text-xs" dir="ltr" data-testid="payout-iban">{iban.value}</p> : null}
                        </>
                      ) : <span className="text-xs font-medium text-warning-600">No bank account on file</span>}
                    </td>
                    <td className="td">
                      <StatusBadge status={p.status} label={p.status === 'APPROVED' || p.status === 'PROCESSING' ? 'To pay' : p.status === 'REQUESTED' ? 'To approve' : undefined} />
                      {p.status === 'PAID' && p.bankReference ? <p className="mt-0.5 text-xs text-ink-500">Ref {p.bankReference}{p.paidAt ? ` · ${timeAgo(p.paidAt)}` : ''}</p> : null}
                      {p.status === 'REJECTED' && p.rejectionReason ? <p className="mt-0.5 max-w-56 text-xs text-ink-500">{p.rejectionReason}</p> : null}
                    </td>
                    <td className={`td text-end tabular ${short ? 'font-medium text-danger-600' : 'text-ink-600'}`} >{p.availableMinor !== undefined ? formatMoney(p.availableMinor, p.currencyCode) : '—'}{short ? <span className="block text-xs font-normal">Less than asked: reject it</span> : null}</td>
                    <td className="td text-end font-semibold tabular">{formatMoney(p.amountMinor, p.currencyCode)}</td>
                    <td className="td text-end">
                      <div className="flex justify-end gap-2">
                        {approver && (p.status === 'REQUESTED' || p.status === 'APPROVED') ? <button type="button" className="btn-secondary btn-sm" disabled={!!busy} onClick={() => setConfirm({ row: p, kind: 'reject' })}>Reject</button> : null}
                        {approver && p.status === 'REQUESTED' ? <button type="button" className="btn-primary btn-sm" disabled={!!busy || short || p.seller.status !== 'APPROVED'} onClick={() => setConfirm({ row: p, kind: 'approve' })} data-testid="payout-approve">Approve</button> : null}
                        {payer && (p.status === 'APPROVED' || p.status === 'PROCESSING') ? (
                          ownApproval(p)
                            ? <span className="self-center text-xs text-ink-500" title="Four-eyes rule: a different person confirms the payment" data-testid="payout-own">Another person marks it paid</span>
                            : <button type="button" className="btn-primary btn-sm" disabled={!!busy} onClick={() => setConfirm({ row: p, kind: 'paid' })} data-testid="payout-paid">Mark as paid</button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {list.data?.length === 0 ? <EmptyState title={f.status === 'REQUESTED' ? 'No payout requests waiting' : f.status === 'APPROVED' ? 'Nothing to transfer' : 'Nothing here'} /> : null}
      </Card>
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={act}
        title={confirm?.kind === 'approve' ? `Approve ${formatMoney(confirm.row.amountMinor, confirm.row.currencyCode)} for ${confirm.row.seller.businessName}?` : confirm?.kind === 'reject' ? 'Reject this payout?' : 'Mark as paid'}
        description={
          confirm?.kind === 'approve'
            ? 'Next: send the bank transfer to the seller’s IBAN, then mark it as paid with the transfer reference.'
            : confirm?.kind === 'paid'
              ? `Only after ${formatMoney(confirm.row.amountMinor, confirm.row.currencyCode)} has left the bank. The seller's balance goes down by this amount.`
              : 'The seller sees the reason and can ask again.'
        }
        reason={confirm?.kind === 'reject' ? { label: 'Reason', required: true } : confirm?.kind === 'paid' ? { label: 'Transfer reference', required: true, placeholder: 'e.g. QNB-TRF-88213' } : undefined}
        confirmLabel={confirm?.kind === 'approve' ? 'Approve' : confirm?.kind === 'reject' ? 'Reject' : 'Mark as paid'}
        danger={confirm?.kind === 'reject'}
        busy={!!busy}
      />
    </>
  );
}
