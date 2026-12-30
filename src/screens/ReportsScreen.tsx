import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Download, Store, Pill, Package, AlertTriangle } from 'lucide-react';
import { db } from '../db/database';
import type { AppSettings } from '../db/types';
import { formatBdt } from '../lib/money';
import { getTodayIsoDate, isBatchExpired } from '../lib/invoiceCalc';
import { createWeeklyReportCsv, getIsoWeekRange } from '../lib/weeklyReport';

type ReportTab = 'daily' | 'weekly' | 'monthly' | 'shop' | 'medicine' | 'stock';

interface ReportsScreenProps {
  settings: AppSettings;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function ReportsScreen({ settings }: ReportsScreenProps) {
  const today = getTodayIsoDate();
  const [tab, setTab] = useState<ReportTab>('daily');
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [weeklyDownloadStatus, setWeeklyDownloadStatus] = useState('');

  const invoices = useLiveQuery(() => db.invoices.toArray(), []) ?? [];
  const invoiceItems = useLiveQuery(() => db.invoiceItems.toArray(), []) ?? [];
  const payments = useLiveQuery(() => db.payments.toArray(), []) ?? [];
  const medicines = useLiveQuery(() => db.medicines.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];

  const activeInvoices = useMemo(
    () => invoices.filter((inv) => inv.status === 'active'),
    [invoices]
  );

  const activeInvoiceIds = useMemo(
    () => new Set(activeInvoices.map((inv) => inv.id!).filter((id) => id !== undefined)),
    [activeInvoices]
  );

  const dailySummary = useMemo(() => {
    const dayInvoices = activeInvoices.filter((inv) => inv.createdAt.slice(0, 10) === selectedDate);
    const salesPaisa = dayInvoices.reduce((s, x) => s + x.payablePaisa, 0);
    const discountPaisa = dayInvoices.reduce((s, x) => s + x.discountPaisa, 0);
    const collectedPaisa = payments
      .filter((p) => !p.isReversed && p.paidAt.slice(0, 10) === selectedDate)
      .reduce((s, p) => s + p.amountPaisa, 0);
    return { dayInvoices, salesPaisa, discountPaisa, collectedPaisa };
  }, [activeInvoices, payments, selectedDate]);

  const weeklySummary = useMemo(() => {
    const { startDate, endDate } = getIsoWeekRange(selectedDate);
    const weekInvoices = activeInvoices.filter((inv) => {
      const date = inv.createdAt.slice(0, 10);
      return date >= startDate && date <= endDate;
    });
    const weekPayments = payments.filter((payment) => {
      const date = payment.paidAt.slice(0, 10);
      return !payment.isReversed && date >= startDate && date <= endDate;
    });
    const days = Array.from({ length: 7 }, (_, index) => {
      const dayDate = new Date(`${startDate}T00:00:00.000Z`);
      dayDate.setUTCDate(dayDate.getUTCDate() + index);
      const date = dayDate.toISOString().slice(0, 10);
      const dayInvoices = weekInvoices.filter((inv) => inv.createdAt.slice(0, 10) === date);
      const dayPayments = weekPayments.filter((payment) => payment.paidAt.slice(0, 10) === date);
      return {
        date,
        invoiceCount: dayInvoices.length,
        salesPaisa: dayInvoices.reduce((sum, inv) => sum + inv.payablePaisa, 0),
        discountPaisa: dayInvoices.reduce((sum, inv) => sum + inv.discountPaisa, 0),
        collectedPaisa: dayPayments.reduce((sum, payment) => sum + payment.amountPaisa, 0),
      };
    });

    return {
      startDate,
      endDate,
      invoiceCount: weekInvoices.length,
      salesPaisa: weekInvoices.reduce((sum, inv) => sum + inv.payablePaisa, 0),
      discountPaisa: weekInvoices.reduce((sum, inv) => sum + inv.discountPaisa, 0),
      collectedPaisa: weekPayments.reduce((sum, payment) => sum + payment.amountPaisa, 0),
      days,
      invoices: weekInvoices.map((inv) => ({
        date: inv.createdAt.slice(0, 10),
        invoiceNo: inv.invoiceNo,
        shopCode: inv.shopCode,
        shopName: inv.shopName,
        payablePaisa: inv.payablePaisa,
        discountPaisa: inv.discountPaisa,
        totalDuePaisa: inv.totalDuePaisa,
      })),
    };
  }, [activeInvoices, payments, selectedDate]);

  const downloadWeeklyReport = () => {
    const csv = createWeeklyReportCsv({
      ...weeklySummary,
      companyName: settings.companyName,
      depotName: settings.depotName,
      generatedAt: new Date().toLocaleString('en-GB'),
    });
    const url = URL.createObjectURL(
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `weekly-report-${weeklySummary.startDate}-to-${weeklySummary.endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setWeeklyDownloadStatus('Weekly report download started.');
  };

  const monthlySummary = useMemo(() => {
    const monthInvoices = activeInvoices.filter(
      (inv) => inv.createdAt.slice(0, 7) === selectedMonth
    );
    const salesPaisa = monthInvoices.reduce((s, x) => s + x.payablePaisa, 0);
    const collectedPaisa = payments
      .filter((p) => !p.isReversed && p.paidAt.slice(0, 7) === selectedMonth)
      .reduce((s, p) => s + p.amountPaisa, 0);

    const byDayMap = new Map<string, { count: number; salesPaisa: number }>();
    for (const inv of monthInvoices) {
      const day = inv.createdAt.slice(0, 10);
      const prev = byDayMap.get(day) ?? { count: 0, salesPaisa: 0 };
      byDayMap.set(day, { count: prev.count + 1, salesPaisa: prev.salesPaisa + inv.payablePaisa });
    }
    const byDay = Array.from(byDayMap.entries())
      .map(([day, val]) => ({ day, ...val }))
      .sort((a, b) => b.day.localeCompare(a.day));

    return { count: monthInvoices.length, salesPaisa, collectedPaisa, byDay };
  }, [activeInvoices, payments, selectedMonth]);

  const salesByShop = useMemo(() => {
    const map = new Map<
      number,
      { shopName: string; shopCode: string; count: number; salesPaisa: number; paidPaisa: number }
    >();
    for (const inv of activeInvoices) {
      if (inv.createdAt.slice(0, 7) !== selectedMonth) continue;
      const prev = map.get(inv.shopId) ?? {
        shopName: inv.shopName,
        shopCode: inv.shopCode,
        count: 0,
        salesPaisa: 0,
        paidPaisa: 0,
      };
      map.set(inv.shopId, {
        ...prev,
        count: prev.count + 1,
        salesPaisa: prev.salesPaisa + inv.payablePaisa,
        paidPaisa: prev.paidPaisa + inv.paidPaisa,
      });
    }
    return Array.from(map.values()).sort((a, b) => b.salesPaisa - a.salesPaisa);
  }, [activeInvoices, selectedMonth]);

  const salesByMedicine = useMemo(() => {
    const invoiceDateMap = new Map(activeInvoices.map((inv) => [inv.id!, inv.createdAt.slice(0, 7)]));
    const map = new Map<
      number,
      { name: string; packSize: string; qty: number; bonusQty: number; totalPaisa: number }
    >();
    for (const item of invoiceItems) {
      if (!activeInvoiceIds.has(item.invoiceId)) continue;
      if (invoiceDateMap.get(item.invoiceId) !== selectedMonth) continue;
      const prev = map.get(item.medicineId) ?? {
        name: item.medicineName,
        packSize: item.packSize,
        qty: 0,
        bonusQty: 0,
        totalPaisa: 0,
      };
      map.set(item.medicineId, {
        ...prev,
        qty: prev.qty + item.qty,
        bonusQty: prev.bonusQty + item.bonusQty,
        totalPaisa: prev.totalPaisa + item.lineTotalPaisa,
      });
    }
    return Array.from(map.values()).sort((a, b) => b.totalPaisa - a.totalPaisa);
  }, [activeInvoices, activeInvoiceIds, invoiceItems, selectedMonth]);

  const stockRows = useMemo(() => {
    const medMap = new Map(medicines.map((m) => [m.id!, m]));
    return batches
      .filter((b) => b.isActive)
      .map((b) => {
        const med = medMap.get(b.medicineId);
        const expired = isBatchExpired(b.expiryDate, today);
        const daysLeft = daysBetween(today, b.expiryDate);
        const near = !expired && b.stockQty > 0 && daysLeft <= settings.nearExpiryDays;
        const valuePaisa = (med?.tpPaisa ?? 0) * b.stockQty;
        return {
          batch: b,
          medName: med?.name ?? 'Unknown',
          packSize: med?.packSize ?? '',
          expired,
          near,
          daysLeft,
          valuePaisa,
        };
      })
      .sort((a, b) => a.batch.expiryDate.localeCompare(b.batch.expiryDate));
  }, [batches, medicines, today, settings.nearExpiryDays]);

  const totalStockValuePaisa = useMemo(
    () => stockRows.filter((r) => !r.expired).reduce((s, r) => s + r.valuePaisa, 0),
    [stockRows]
  );

  const tabs: Array<{ id: ReportTab; label: string }> = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'shop', label: 'By Shop' },
    { id: 'medicine', label: 'By Medicine' },
    { id: 'stock', label: 'Stock' },
  ];

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
        <p className="text-sm text-slate-500">Sales, collections & batch stock summary</p>
      </header>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
              tab === t.id
                ? 'bg-teal-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'daily' && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm">
            <Calendar className="h-4 w-4 text-teal-700" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full bg-transparent focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Sales ({dailySummary.dayInvoices.length})</div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatBdt(dailySummary.salesPaisa, { decimals: false })}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Collected</div>
              <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {formatBdt(dailySummary.collectedPaisa, { decimals: false })}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold text-slate-900">Invoices on {selectedDate}</h2>
            {dailySummary.dayInvoices.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No active invoices on this date.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {dailySummary.dayInvoices.map((inv) => (
                  <div key={inv.id} className="flex justify-between py-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">{inv.shopName}</div>
                      <div className="text-slate-500">{inv.invoiceNo}</div>
                    </div>
                    <span className="font-bold text-teal-800 tabular-nums">
                      {formatBdt(inv.payablePaisa, { decimals: false })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'weekly' && (
        <div className="space-y-3">
          <label className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm">
            <Calendar className="h-4 w-4 shrink-0 text-teal-700" />
            <span className="shrink-0 text-slate-600">Choose a date in the week</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setWeeklyDownloadStatus('');
              }}
              className="w-full bg-transparent focus:outline-none"
            />
          </label>

          <section className="rounded-2xl border border-teal-100 bg-teal-50 p-4">
            <div className="text-sm font-bold text-slate-900">Weekly Report</div>
            <div className="mt-1 text-xs text-slate-600">
              {weeklySummary.startDate} to {weeklySummary.endDate}
            </div>
            <button
              type="button"
              onClick={downloadWeeklyReport}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white active:bg-teal-800"
            >
              <Download className="h-4 w-4" />
              Download weekly report (CSV)
            </button>
            {weeklyDownloadStatus && (
              <p className="mt-2 text-center text-xs text-teal-800" role="status" aria-live="polite">
                {weeklyDownloadStatus}
              </p>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Sales ({weeklySummary.invoiceCount} invoices)</div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatBdt(weeklySummary.salesPaisa, { decimals: false })}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Collections</div>
              <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {formatBdt(weeklySummary.collectedPaisa, { decimals: false })}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Discounts</div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatBdt(weeklySummary.discountPaisa, { decimals: false })}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Invoices</div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {weeklySummary.invoiceCount}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold text-slate-900">Daily Breakdown</h2>
            <div className="divide-y divide-slate-100">
              {weeklySummary.days.map((day) => (
                <div key={day.date} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <div className="font-medium text-slate-700">
                    {day.date} · {day.invoiceCount} {day.invoiceCount === 1 ? 'invoice' : 'invoices'}
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-teal-800 tabular-nums">
                      {formatBdt(day.salesPaisa, { decimals: false })}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Collected: {formatBdt(day.collectedPaisa, { decimals: false })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {(tab === 'monthly' || tab === 'shop' || tab === 'medicine') && (
        <label className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm">
          <Calendar className="h-4 w-4 text-teal-700" />
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full bg-transparent focus:outline-none"
          />
        </label>
      )}

      {tab === 'monthly' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Sales ({monthlySummary.count} inv)</div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatBdt(monthlySummary.salesPaisa, { decimals: false })}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Collected</div>
              <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {formatBdt(monthlySummary.collectedPaisa, { decimals: false })}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold text-slate-900">Day-by-Day ({selectedMonth})</h2>
            {monthlySummary.byDay.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No sales in this month.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {monthlySummary.byDay.map((row) => (
                  <div key={row.day} className="flex justify-between py-2 text-xs">
                    <span className="font-medium text-slate-700">
                      {row.day} ({row.count} inv)
                    </span>
                    <span className="font-bold text-teal-800 tabular-nums">
                      {formatBdt(row.salesPaisa, { decimals: false })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'shop' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Store className="h-4 w-4 text-teal-700" />
            Sales by Shop ({selectedMonth})
          </div>
          {salesByShop.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">No shop sales in this month.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {salesByShop.map((row) => (
                <div key={row.shopCode} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{row.shopName}</div>
                    <div className="text-slate-500">
                      {row.shopCode} · {row.count} {row.count === 1 ? 'invoice' : 'invoices'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-teal-800 tabular-nums">
                      {formatBdt(row.salesPaisa, { decimals: false })}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Paid: {formatBdt(row.paidPaisa, { decimals: false })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'medicine' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Pill className="h-4 w-4 text-teal-700" />
            Sales by Medicine ({selectedMonth})
          </div>
          {salesByMedicine.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">No medicine sales in this month.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {salesByMedicine.map((row) => (
                <div key={`${row.name}-${row.packSize}`} className="flex justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{row.name}</div>
                    <div className="text-slate-500">
                      Qty: {row.qty}
                      {row.bonusQty > 0 ? ` + ${row.bonusQty} bonus` : ''}
                    </div>
                  </div>
                  <span className="font-bold text-teal-800 tabular-nums">
                    {formatBdt(row.totalPaisa)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'stock' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-teal-700 p-4 text-white shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-teal-100">
              <Package className="h-4 w-4" />
              Active Stock Value (at TP, excluding expired)
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {formatBdt(totalStockValuePaisa)}
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold text-slate-900">Batch-wise Stock & Expiry</h2>
            {stockRows.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No batches added yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {stockRows.map((row) => (
                  <div key={row.batch.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 flex items-center gap-1">
                        {row.medName}
                        {(row.expired || row.near) && (
                          <AlertTriangle
                            className={`h-3.5 w-3.5 ${
                              row.expired ? 'text-rose-600' : 'text-amber-600'
                            }`}
                          />
                        )}
                      </div>
                      <div className="text-slate-500">
                        Batch {row.batch.batchNo} · Exp {row.batch.expiryDate}
                        {row.expired
                          ? ' (Expired)'
                          : row.near
                            ? ` (${row.daysLeft}d left)`
                            : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900 tabular-nums">
                        {row.batch.stockQty} pcs
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {formatBdt(row.valuePaisa, { decimals: false })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
