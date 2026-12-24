import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, AlertTriangle, Package, Pencil, X } from 'lucide-react';
import { db } from '../db/database';
import { addMedicineWithBatch } from '../db/operations';
import type { AppSettings, Batch, Medicine } from '../db/types';
import { formatBdt, paisaToTakaString, takaToPaisa } from '../lib/money';
import { getTodayIsoDate, isBatchExpired } from '../lib/invoiceCalc';

export type MedicineFilter = 'all' | 'low-stock' | 'near-expiry' | 'expired';

interface MedicinesScreenProps {
  settings: AppSettings;
  initialFilter?: MedicineFilter;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function MedicinesScreen({ settings, initialFilter = 'all' }: MedicinesScreenProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MedicineFilter>(initialFilter);
  const [showAddMed, setShowAddMed] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [batchTarget, setBatchTarget] = useState<Medicine | null>(null);
  const [restockBatch, setRestockBatch] = useState<Batch | null>(null);
  const [error, setError] = useState('');

  // Form states for new/edit medicine
  const [name, setName] = useState('');
  const [packSize, setPackSize] = useState('');
  const [tp, setTp] = useState('');
  const [vat, setVat] = useState('');
  const [lowStock, setLowStock] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [stockQty, setStockQty] = useState('');

  // Restock input
  const [restockQty, setRestockQty] = useState('');

  const medicines = useLiveQuery(() => db.medicines.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];

  const today = getTodayIsoDate();

  const grouped = useMemo(() => {
    const map = new Map<number, Batch[]>();
    for (const b of batches) {
      const list = map.get(b.medicineId) ?? [];
      list.push(b);
      map.set(b.medicineId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    }
    return map;
  }, [batches]);

  const enriched = useMemo(() => {
    return medicines
      .filter((m) => m.isActive)
      .map((m) => {
        const medBatches = grouped.get(m.id!) ?? [];
        const totalStock = medBatches.reduce((s, b) => s + b.stockQty, 0);
        const threshold = m.lowStockThreshold ?? settings.lowStockThreshold;
        const isLow = totalStock <= threshold;
        const hasExpired = medBatches.some(
          (b) => b.stockQty > 0 && isBatchExpired(b.expiryDate, today)
        );
        const hasNearExpiry = medBatches.some((b) => {
          if (b.stockQty <= 0 || isBatchExpired(b.expiryDate, today)) return false;
          const d = daysBetween(today, b.expiryDate);
          return d >= 0 && d <= settings.nearExpiryDays;
        });
        return { medicine: m, batches: medBatches, totalStock, isLow, hasExpired, hasNearExpiry };
      })
      .sort((a, b) => a.medicine.name.localeCompare(b.medicine.name));
  }, [medicines, grouped, settings.lowStockThreshold, settings.nearExpiryDays, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((entry) => {
      if (filter === 'low-stock' && !entry.isLow) return false;
      if (filter === 'near-expiry' && !entry.hasNearExpiry) return false;
      if (filter === 'expired' && !entry.hasExpired) return false;
      if (!q) return true;
      return (
        entry.medicine.name.toLowerCase().includes(q) ||
        entry.medicine.packSize.toLowerCase().includes(q) ||
        entry.batches.some((b) => b.batchNo.toLowerCase().includes(q))
      );
    });
  }, [enriched, filter, search]);

  function openAddMedicine() {
    setError('');
    setEditingMed(null);
    setName('');
    setPackSize('');
    setTp('');
    setVat('');
    setLowStock('');
    setBatchNo('');
    setExpiryDate('');
    setStockQty('');
    setShowAddMed(true);
  }

  function openEditMedicine(med: Medicine) {
    setError('');
    setEditingMed(med);
    setName(med.name);
    setPackSize(med.packSize);
    setTp(paisaToTakaString(med.tpPaisa));
    setVat(paisaToTakaString(med.vatPerUnitPaisa));
    setLowStock(med.lowStockThreshold !== undefined ? String(med.lowStockThreshold) : '');
    setShowAddMed(true);
  }

  function openAddBatch(med: Medicine) {
    setError('');
    setBatchTarget(med);
    setBatchNo('');
    setExpiryDate('');
    setStockQty('');
  }

  function openRestock(batch: Batch) {
    setError('');
    setRestockBatch(batch);
    setRestockQty('');
  }

  async function handleSaveMedicine(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const tpPaisa = takaToPaisa(tp);
      const vatPaisa = takaToPaisa(vat || '0');
      const threshold = lowStock.trim() ? Math.max(0, parseInt(lowStock, 10)) : undefined;

      if (!name.trim() || !packSize.trim()) {
        setError('Name and pack size are required.');
        return;
      }

      if (editingMed?.id !== undefined) {
        await db.medicines.update(editingMed.id, {
          name: name.trim(),
          packSize: packSize.trim(),
          tpPaisa,
          vatPerUnitPaisa: vatPaisa,
          lowStockThreshold: threshold,
          updatedAt: new Date().toISOString(),
        });
      } else {
        if (!batchNo.trim() || !expiryDate) {
          setError('Batch number and expiry date are required.');
          return;
        }
        const qty = Math.max(0, parseInt(stockQty || '0', 10));
        await addMedicineWithBatch({
          name,
          packSize,
          tpPaisa,
          vatPerUnitPaisa: vatPaisa,
          lowStockThreshold: threshold,
          batchNo,
          expiryDate,
          stockQty: qty,
        });
      }
      setShowAddMed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save medicine.');
    }
  }

  async function handleSaveBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!batchTarget?.id) return;
    setError('');
    const qty = Math.max(0, parseInt(stockQty || '0', 10));
    if (!batchNo.trim() || !expiryDate) {
      setError('Batch number and expiry date are required.');
      return;
    }
    const now = new Date().toISOString();
    await db.transaction('rw', db.batches, db.stockMovements, async () => {
      const batchId = await db.batches.add({
        medicineId: batchTarget.id!,
        batchNo: batchNo.trim(),
        expiryDate,
        stockQty: qty,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      if (qty > 0) {
        await db.stockMovements.add({
          medicineId: batchTarget.id!,
          batchId,
          type: 'stock_in',
          qtyChange: qty,
          balanceAfter: qty,
          note: 'New batch added',
          createdAt: now,
        });
      }
    });
    setBatchTarget(null);
  }

  async function handleRestock(e: React.FormEvent) {
    e.preventDefault();
    if (!restockBatch?.id) return;
    const addQty = parseInt(restockQty, 10);
    if (!Number.isSafeInteger(addQty) || addQty <= 0) {
      setError('Enter a positive quantity to add.');
      return;
    }
    const now = new Date().toISOString();
    await db.transaction('rw', db.batches, db.stockMovements, async () => {
      const current = await db.batches.get(restockBatch.id!);
      if (!current) return;
      const next = current.stockQty + addQty;
      await db.batches.update(restockBatch.id!, { stockQty: next, updatedAt: now });
      await db.stockMovements.add({
        medicineId: current.medicineId,
        batchId: restockBatch.id!,
        type: 'stock_in',
        qtyChange: addQty,
        balanceAfter: next,
        note: 'Restocked batch',
        createdAt: now,
      });
    });
    setRestockBatch(null);
  }

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100';

  const filterChips: Array<{ id: MedicineFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'low-stock', label: 'Low Stock' },
    { id: 'near-expiry', label: 'Near Expiry' },
    { id: 'expired', label: 'Expired' },
  ];

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Medicines</h1>
          <p className="text-sm text-slate-500">{enriched.length} medicines</p>
        </div>
        <button
          type="button"
          onClick={openAddMedicine}
          className="flex min-h-[46px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm active:bg-teal-800"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Add
        </button>
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          placeholder="Search medicine or batch..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {filterChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setFilter(chip.id)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
              filter === chip.id
                ? 'bg-teal-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Package className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-600">No medicines found.</p>
          <button
            type="button"
            onClick={openAddMedicine}
            className="mt-3 rounded-xl bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800"
          >
            + Add first medicine
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ medicine, batches: medBatches, totalStock, isLow, hasExpired, hasNearExpiry }) => (
            <article
              key={medicine.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{medicine.name}</h2>
                  <p className="text-xs text-slate-500">Pack: {medicine.packSize}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditMedicine(medicine)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 active:bg-slate-200"
                    aria-label="Edit medicine"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddBatch(medicine)}
                    className="rounded-lg bg-teal-50 px-2.5 py-2 text-xs font-semibold text-teal-800 active:bg-teal-100"
                  >
                    + Batch
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                <div>
                  <div className="text-slate-500">TP</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatBdt(medicine.tpPaisa)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">VAT / unit</div>
                  <div className="font-semibold text-slate-900 tabular-nums">
                    {formatBdt(medicine.vatPerUnitPaisa)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Stock</div>
                  <div
                    className={`font-bold tabular-nums ${
                      isLow ? 'text-amber-700' : 'text-teal-800'
                    }`}
                  >
                    {totalStock}
                  </div>
                </div>
              </div>

              {(isLow || hasExpired || hasNearExpiry) && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {hasExpired && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
                      <AlertTriangle className="h-3 w-3" /> Expired batch
                    </span>
                  )}
                  {hasNearExpiry && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      Near expiry
                    </span>
                  )}
                  {isLow && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800">
                      Low stock
                    </span>
                  )}
                </div>
              )}

              {medBatches.length > 0 && (
                <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                  {medBatches.map((b) => {
                    const expired = isBatchExpired(b.expiryDate, today);
                    const daysLeft = daysBetween(today, b.expiryDate);
                    const near = !expired && daysLeft <= settings.nearExpiryDays && b.stockQty > 0;
                    return (
                      <div key={b.id} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-semibold text-slate-800">Batch {b.batchNo}</span>
                          <span
                            className={`ml-2 ${
                              expired
                                ? 'font-semibold text-rose-700'
                                : near
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            Exp: {b.expiryDate}
                            {expired ? ' (Expired)' : near ? ` (${daysLeft}d)` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 tabular-nums">
                            {b.stockQty} pcs
                          </span>
                          <button
                            type="button"
                            onClick={() => openRestock(b)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-teal-800 active:bg-slate-50"
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Medicine Modal */}
      {showAddMed && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:p-4">
          <div
            className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-3xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingMed ? 'Edit Medicine' : 'Add Medicine'}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddMed(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {error && (
              <p className="mb-3 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-800">
                {error}
              </p>
            )}
            <form onSubmit={(e) => void handleSaveMedicine(e)} className="space-y-3">
              <label className="block text-sm font-medium text-slate-700">
                Medicine name
                <input
                  type="text"
                  required
                  placeholder="e.g. Napa Extend 665mg"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">
                  Pack size
                  <input
                    type="text"
                    required
                    placeholder="e.g. 10×10's"
                    value={packSize}
                    onChange={(e) => setPackSize(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Low stock alert
                  <input
                    type="number"
                    inputMode="numeric"
                    placeholder={String(settings.lowStockThreshold)}
                    value={lowStock}
                    onChange={(e) => setLowStock(e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">
                  TP (BDT)
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="224.89"
                    value={tp}
                    onChange={(e) => setTp(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  VAT per unit (BDT)
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="39.13"
                    value={vat}
                    onChange={(e) => setVat(e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>

              {!editingMed && (
                <>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="block text-sm font-medium text-slate-700">
                      Batch number
                      <input
                        type="text"
                        required
                        placeholder="B-2026-01"
                        value={batchNo}
                        onChange={(e) => setBatchNo(e.target.value)}
                        className={inputCls}
                      />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                      Starting stock
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        placeholder="50"
                        value={stockQty}
                        onChange={(e) => setStockQty(e.target.value)}
                        className={inputCls}
                      />
                    </label>
                  </div>
                  <label className="block text-sm font-medium text-slate-700">
                    Expiry date
                    <input
                      type="date"
                      required
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className={inputCls}
                    />
                  </label>
                </>
              )}

              <button
                type="submit"
                className="min-h-[50px] w-full rounded-xl bg-teal-700 py-3 text-base font-semibold text-white active:bg-teal-800"
              >
                {editingMed ? 'Update Medicine' : 'Save Medicine'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Batch Modal */}
      {batchTarget && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:p-4">
          <div
            className="w-full rounded-t-3xl bg-white p-5 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-3xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">New Batch · {batchTarget.name}</h2>
              <button
                type="button"
                onClick={() => setBatchTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {error && (
              <p className="mb-3 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-800">
                {error}
              </p>
            )}
            <form onSubmit={(e) => void handleSaveBatch(e)} className="space-y-3">
              <label className="block text-sm font-medium text-slate-700">
                Batch number
                <input
                  type="text"
                  required
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Expiry date
                <input
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Stock quantity
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  required
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  className={inputCls}
                />
              </label>
              <button
                type="submit"
                className="min-h-[50px] w-full rounded-xl bg-teal-700 py-3 text-base font-semibold text-white active:bg-teal-800"
              >
                Save Batch
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Restock Modal */}
      {restockBatch && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:p-4">
          <div
            className="w-full rounded-t-3xl bg-white p-5 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-3xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Add Stock · Batch {restockBatch.batchNo}
              </h2>
              <button
                type="button"
                onClick={() => setRestockBatch(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-500">
              Current stock: <strong>{restockBatch.stockQty}</strong> · Exp: {restockBatch.expiryDate}
            </p>
            {error && (
              <p className="mb-3 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-800">
                {error}
              </p>
            )}
            <form onSubmit={(e) => void handleRestock(e)} className="space-y-3">
              <label className="block text-sm font-medium text-slate-700">
                Quantity to add
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className={inputCls}
                />
              </label>
              <button
                type="submit"
                className="min-h-[50px] w-full rounded-xl bg-teal-700 py-3 text-base font-semibold text-white active:bg-teal-800"
              >
                Add to Stock
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
