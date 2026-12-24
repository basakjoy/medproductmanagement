import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Search, FileText, Ban, X, AlertCircle, Printer } from 'lucide-react';
import { db } from '../db/database';
import { cancelInvoiceAtomic } from '../db/operations';
import type { Invoice, InvoiceItem } from '../db/types';
import { formatBdt } from '../lib/money';

type StatusFilter = 'all' | 'active' | 'cancelled';

interface InvoicesScreenProps {
  onOpenSlip: (invoiceId: number) => void;
}

export function InvoicesScreen({ onOpenSlip }: InvoicesScreenProps) {
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [selectedItems, setSelectedItems] = useState<InvoiceItem[]>([]);
  const [cancelMode, setCancelMode] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [busy, setBusy] = useState(false);

  const invoices =
    useLiveQuery(() => db.invoices.orderBy('seqNumber').reverse().toArray(), []) ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (dateFilter && inv.createdAt.slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.shopName.toLowerCase().includes(q) ||
        inv.shopCode.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, dateFilter, statusFilter]);

  async function openInvoiceDetail(inv: Invoice) {
    setSelected(inv);
    setCancelMode(false);
    setCancelReason('');
    setCancelError('');
    if (inv.id !== undefined) {
      const items = await db.invoiceItems.where('invoiceId').equals(inv.id).toArray();
      setSelectedItems(items);
    }
  }

  async function handleConfirmCancel() {
    if (!selected?.id) return;
    setCancelError('');
    if (!cancelReason.trim()) {
      setCancelError('Please enter a reason to cancel this invoice.');
      return;
    }
    setBusy(true);
    try {
      const updated = await cancelInvoiceAtomic(selected.id, cancelReason.trim());
      setSelected(updated);
      setCancelMode(false);
      setCancelReason('');
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Could not cancel invoice.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Invoice History</h1>
        <p className="text-sm text-slate-500">{invoices.length} invoices saved</p>
      </header>

      <div className="space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            placeholder="Search shop or invoice number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-base focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600"
            >
              Clear date
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        {(['all', 'active', 'cancelled'] as StatusFilter[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className={`rounded-full px-3.5 py-2 text-xs font-semibold capitalize ${
              statusFilter === s
                ? 'bg-teal-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-600">No invoices found.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((inv) => (
            <button
              key={inv.id}
              type="button"
              onClick={() => void openInvoiceDetail(inv)}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm active:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900">{inv.invoiceNo}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        inv.status === 'cancelled'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-800">{inv.shopName}</div>
                  <div className="text-xs text-slate-500">
                    {new Date(inv.createdAt).toLocaleString('en-GB')}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-base font-bold text-teal-800 tabular-nums">
                    {formatBdt(inv.payablePaisa, { decimals: false })}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    Paid: {formatBdt(inv.paidPaisa)}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Invoice Detail Sheet */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:p-4">
          <div
            className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-3xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-3 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selected.invoiceNo}</h2>
                <p className="text-xs text-slate-500">
                  {selected.shopName} · {new Date(selected.createdAt).toLocaleString('en-GB')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selected.status === 'cancelled' && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                <strong>Cancelled</strong>
                {selected.cancelReason ? `: ${selected.cancelReason}` : ''}
                {selected.cancelledAt
                  ? ` (${new Date(selected.cancelledAt).toLocaleString('en-GB')})`
                  : ''}
              </div>
            )}

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
              {selectedItems.map((item) => (
                <div key={item.id} className="flex justify-between py-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">{item.medicineName}</div>
                    <div className="text-slate-500">
                      Batch {item.batchNo} · Qty {item.qty}
                      {item.bonusQty > 0 ? ` + ${item.bonusQty} bonus` : ''}
                    </div>
                  </div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatBdt(item.lineTotalPaisa)}
                  </div>
                </div>
              ))}
            </div>

            <dl className="mt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="tabular-nums">{formatBdt(selected.subtotalPaisa)}</dd>
              </div>
              <div className="flex justify-between text-rose-700">
                <dt>Discount</dt>
                <dd className="tabular-nums">-{formatBdt(selected.discountPaisa)}</dd>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <dt>Rounding diff</dt>
                <dd className="tabular-nums">{formatBdt(selected.roundingDiffPaisa)}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-teal-900">
                <dt>Payable</dt>
                <dd className="tabular-nums">
                  {formatBdt(selected.payablePaisa, { decimals: false })}
                </dd>
              </div>
              <div className="flex justify-between text-xs">
                <dt className="text-slate-600">Paid / Prev Due / Total Due</dt>
                <dd className="font-medium tabular-nums">
                  {formatBdt(selected.paidPaisa)} / {formatBdt(selected.previousDuePaisa)} /{' '}
                  {formatBdt(selected.totalDuePaisa)}
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-2">
              {selected.id !== undefined && (
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    onOpenSlip(selected.id!);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white active:bg-teal-800"
                >
                  <Printer className="h-4 w-4" />
                  View / Print Slip
                </button>
              )}

              {selected.status === 'active' && !cancelMode && (
                <button
                  type="button"
                  onClick={() => setCancelMode(true)}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-sm font-semibold text-rose-700 active:bg-rose-100"
                >
                  <Ban className="h-4 w-4" />
                  Cancel Invoice
                </button>
              )}

              {cancelMode && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                  <p className="text-xs font-semibold text-rose-900">
                    Cancelling restores stock and adjusts the shop&apos;s due. Enter reason:
                  </p>
                  <textarea
                    rows={2}
                    placeholder="e.g. Shop cancelled order / Wrong medicine"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm focus:outline-none"
                  />
                  {cancelError && (
                    <p className="flex items-center gap-1 text-xs font-medium text-rose-800">
                      <AlertCircle className="h-3.5 w-3.5" /> {cancelError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleConfirmCancel()}
                      className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-semibold text-white active:bg-rose-700 disabled:opacity-60"
                    >
                      {busy ? 'Cancelling...' : 'Confirm Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelMode(false)}
                      className="flex-1 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700"
                    >
                      Keep Invoice
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
