import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  WifiOff,
  Plus,
  TrendingUp,
  Banknote,
  Wallet,
  AlertTriangle,
  PackageX,
  ChevronRight,
} from 'lucide-react';
import { db } from '../db/database';
import type { AppSettings } from '../db/types';
import type { ScreenId } from '../types/nav';
import type { MedicineFilter } from './MedicinesScreen';
import { formatBdt } from '../lib/money';
import { getTodayIsoDate, isBatchExpired } from '../lib/invoiceCalc';

interface HomeScreenProps {
  settings: AppSettings;
  onNavigate: (screen: ScreenId) => void;
  onOpenMedicinesFilter: (filter: MedicineFilter) => void;
  onOpenSlip: (invoiceId: number) => void;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function HomeScreen({
  settings,
  onNavigate,
  onOpenMedicinesFilter,
  onOpenSlip,
}: HomeScreenProps) {
  const today = getTodayIsoDate();

  const invoices = useLiveQuery(() => db.invoices.toArray(), []) ?? [];
  const payments = useLiveQuery(() => db.payments.toArray(), []) ?? [];
  const shops = useLiveQuery(() => db.shops.toArray(), []) ?? [];
  const medicines = useLiveQuery(() => db.medicines.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];

  const stats = useMemo(() => {
    const todaySalesPaisa = invoices
      .filter((inv) => inv.status === 'active' && inv.createdAt.slice(0, 10) === today)
      .reduce((sum, inv) => sum + inv.payablePaisa, 0);

    const todaySalesCount = invoices.filter(
      (inv) => inv.status === 'active' && inv.createdAt.slice(0, 10) === today
    ).length;

    const cashCollectedTodayPaisa = payments
      .filter((p) => !p.isReversed && p.paidAt.slice(0, 10) === today)
      .reduce((sum, p) => sum + p.amountPaisa, 0);

    const totalDuesPaisa = shops
      .filter((s) => s.isActive && s.currentDuePaisa > 0)
      .reduce((sum, s) => sum + s.currentDuePaisa, 0);

    const stockByMed = new Map<number, number>();
    let nearExpiryCount = 0;
    for (const b of batches) {
      stockByMed.set(b.medicineId, (stockByMed.get(b.medicineId) ?? 0) + b.stockQty);
      if (b.stockQty > 0 && !isBatchExpired(b.expiryDate, today)) {
        const d = daysBetween(today, b.expiryDate);
        if (d >= 0 && d <= settings.nearExpiryDays) {
          nearExpiryCount += 1;
        }
      }
    }

    let lowStockCount = 0;
    for (const m of medicines) {
      if (!m.isActive) continue;
      const threshold = m.lowStockThreshold ?? settings.lowStockThreshold;
      const qty = stockByMed.get(m.id!) ?? 0;
      if (qty <= threshold) lowStockCount += 1;
    }

    const recentInvoices = [...invoices]
      .sort((a, b) => b.seqNumber - a.seqNumber)
      .slice(0, 5);

    return {
      todaySalesPaisa,
      todaySalesCount,
      cashCollectedTodayPaisa,
      totalDuesPaisa,
      lowStockCount,
      nearExpiryCount,
      recentInvoices,
    };
  }, [invoices, payments, shops, medicines, batches, today, settings.lowStockThreshold, settings.nearExpiryDays]);

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-teal-700">{settings.companyName}</p>
          <h1 className="text-2xl font-bold text-slate-900">Hi, {settings.srName}</h1>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
          <WifiOff className="h-3.5 w-3.5" />
          Offline ready
        </span>
      </header>

      <button
        type="button"
        onClick={() => onNavigate('new-invoice')}
        className="flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 py-4 text-lg font-bold text-white shadow-sm active:bg-teal-800"
      >
        <Plus className="h-6 w-6 stroke-[2.5]" />
        New Invoice
      </button>

      {/* Today's stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <TrendingUp className="h-4 w-4 text-teal-700" />
            Today&apos;s Sales
          </div>
          <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
            {formatBdt(stats.todaySalesPaisa, { decimals: false })}
          </div>
          <div className="text-[11px] text-slate-500">
            {stats.todaySalesCount} {stats.todaySalesCount === 1 ? 'invoice' : 'invoices'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Banknote className="h-4 w-4 text-emerald-700" />
            Cash Collected
          </div>
          <div className="mt-1.5 text-xl font-bold text-emerald-800 tabular-nums">
            {formatBdt(stats.cashCollectedTodayPaisa, { decimals: false })}
          </div>
          <div className="text-[11px] text-slate-500">Today</div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onNavigate('dues')}
        className="flex w-full items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left shadow-sm active:bg-amber-100"
      >
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <Wallet className="h-4 w-4 text-amber-700" />
            Total Market Dues
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-950 tabular-nums">
            {formatBdt(stats.totalDuesPaisa)}
          </div>
        </div>
        <ChevronRight className="h-5 w-5 text-amber-700" />
      </button>

      {/* Stock alerts */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onOpenMedicinesFilter('low-stock')}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm active:bg-slate-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-700">
            <PackageX className="h-5 w-5" />
          </span>
          <div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {stats.lowStockCount}
            </div>
            <div className="text-xs text-slate-500">Low stock</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenMedicinesFilter('near-expiry')}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm active:bg-slate-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">
              {stats.nearExpiryCount}
            </div>
            <div className="text-xs text-slate-500">Near expiry</div>
          </div>
        </button>
      </div>

      {/* Recent invoices */}
      {stats.recentInvoices.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Recent Invoices</h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-semibold text-teal-700"
            >
              See all
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {stats.recentInvoices.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => inv.id !== undefined && onOpenSlip(inv.id)}
                className="flex w-full items-center justify-between py-2.5 text-left active:bg-slate-50"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {inv.shopName}{' '}
                    {inv.status === 'cancelled' && (
                      <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                        Cancelled
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {inv.invoiceNo} · {new Date(inv.createdAt).toLocaleDateString('en-GB')}
                  </div>
                </div>
                <span className="text-sm font-bold text-teal-800 tabular-nums">
                  {formatBdt(inv.payablePaisa, { decimals: false })}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
