import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2, AlertCircle, CheckCircle2, Save } from 'lucide-react';
import { db } from '../db/database';
import { createInvoiceAtomic } from '../db/operations';
import type { Batch, PaymentMethod } from '../db/types';
import {
  calculateInvoiceTotals,
  getTodayIsoDate,
  isBatchExpired,
  validateBatchForSale,
} from '../lib/invoiceCalc';
import {
  amountInWordsBdt,
  formatBdt,
  paisaToTakaString,
  percentToBps,
  takaToPaisa,
} from '../lib/money';

interface CartLine {
  key: string;
  medicineId: number;
  batchId: number;
  qty: number;
  bonusQty: number;
}

interface NewInvoiceScreenProps {
  onInvoiceSaved: (invoiceId: number) => void;
}

export function NewInvoiceScreen({ onInvoiceSaved }: NewInvoiceScreenProps) {
  const [shopId, setShopId] = useState<string>('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedMedId, setSelectedMedId] = useState<string>('');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [qtyInput, setQtyInput] = useState('1');
  const [bonusInput, setBonusInput] = useState('0');
  const [discountInput, setDiscountInput] = useState('0');
  const [paidInput, setPaidInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [lineError, setLineError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  const shops = useLiveQuery(() => db.shops.toArray(), []) ?? [];
  const medicines = useLiveQuery(() => db.medicines.toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.toArray(), []) ?? [];
  const today = getTodayIsoDate();

  const activeShops = useMemo(
    () => shops.filter((s) => s.isActive).sort((a, b) => a.name.localeCompare(b.name)),
    [shops]
  );

  const activeMeds = useMemo(
    () => medicines.filter((m) => m.isActive).sort((a, b) => a.name.localeCompare(b.name)),
    [medicines]
  );

  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id!, m])), [medicines]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [b.id!, b])), [batches]);

  const batchesForSelectedMed = useMemo<Batch[]>(() => {
    const id = Number(selectedMedId);
    if (!id) return [];
    return batches
      .filter((b) => b.medicineId === id && b.isActive)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [batches, selectedMedId]);

  const selectedShop = activeShops.find((s) => String(s.id) === shopId);

  const safeDiscountBps = useMemo(() => {
    try {
      return percentToBps(discountInput || '0');
    } catch {
      return 0;
    }
  }, [discountInput]);

  const safePaidPaisa = useMemo(() => {
    try {
      return Math.max(0, takaToPaisa(paidInput || '0'));
    } catch {
      return 0;
    }
  }, [paidInput]);

  const totals = useMemo(() => {
    const lineInputs = cart
      .map((line) => {
        const med = medMap.get(line.medicineId);
        if (!med) return null;
        return {
          qty: line.qty,
          bonusQty: line.bonusQty,
          tpPaisa: med.tpPaisa,
          vatPerUnitPaisa: med.vatPerUnitPaisa,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return calculateInvoiceTotals({
      items: lineInputs,
      discountBps: safeDiscountBps,
      paidPaisa: safePaidPaisa,
      previousDuePaisa: selectedShop?.currentDuePaisa ?? 0,
    });
  }, [cart, medMap, safeDiscountBps, safePaidPaisa, selectedShop?.currentDuePaisa]);

  function handleSelectMedicine(val: string) {
    setSelectedMedId(val);
    setLineError('');
    const id = Number(val);
    const firstValid = batches
      .filter((b) => b.medicineId === id && b.isActive && !isBatchExpired(b.expiryDate, today) && b.stockQty > 0)
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
    setSelectedBatchId(firstValid?.id ? String(firstValid.id) : '');
  }

  function handleAddLine() {
    setLineError('');
    const medId = Number(selectedMedId);
    const bId = Number(selectedBatchId);
    const qty = parseInt(qtyInput || '0', 10);
    const bonusQty = parseInt(bonusInput || '0', 10);

    if (!medId || !bId) {
      setLineError('Please pick a medicine and a valid batch.');
      return;
    }
    const batch = batchMap.get(bId);
    if (!batch) {
      setLineError('Selected batch not found.');
      return;
    }

    const alreadyUsed = cart
      .filter((l) => l.batchId === bId)
      .reduce((sum, l) => sum + l.qty + l.bonusQty, 0);

    const check = validateBatchForSale({
      expiryDate: batch.expiryDate,
      stockQty: batch.stockQty - alreadyUsed,
      qty,
      bonusQty,
      today,
    });
    if (!check.valid) {
      setLineError(check.reason ?? 'Cannot add this batch.');
      return;
    }

    setCart((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        medicineId: medId,
        batchId: bId,
        qty,
        bonusQty,
      },
    ]);
    setQtyInput('1');
    setBonusInput('0');
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }

  async function handleSaveInvoice() {
    setSubmitError('');
    if (!selectedShop?.id) {
      setSubmitError('Please select a shop first.');
      return;
    }
    if (cart.length === 0) {
      setSubmitError('Please add at least one medicine.');
      return;
    }

    setSaving(true);
    try {
      const discountBps = percentToBps(discountInput || '0');
      const paidPaisa = Math.max(0, takaToPaisa(paidInput || '0'));

      const created = await createInvoiceAtomic({
        shopId: selectedShop.id,
        items: cart.map((l) => ({
          medicineId: l.medicineId,
          batchId: l.batchId,
          qty: l.qty,
          bonusQty: l.bonusQty,
        })),
        discountBps,
        paidPaisa,
        paymentMethod,
        today,
      });

      setCart([]);
      setDiscountInput('0');
      setPaidInput('0');
      if (created.invoice.id !== undefined) {
        onInvoiceSaved(created.invoice.id);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save invoice.');
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100';

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">New Invoice</h1>
        <p className="text-sm text-slate-500">Create a sales slip offline</p>
      </header>

      {/* 1. Shop */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <label className="block text-sm font-semibold text-slate-800">
          1. Select Shop
          <select
            value={shopId}
            onChange={(e) => setShopId(e.target.value)}
            className={inputCls}
          >
            <option value="">-- Choose a pharmacy --</option>
            {activeShops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code}) {s.territory ? `· ${s.territory}` : ''}
              </option>
            ))}
          </select>
        </label>
        {selectedShop && (
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
            <span className="text-slate-600">{selectedShop.phone || selectedShop.address}</span>
            <span className="font-semibold text-amber-800">
              Previous due: {formatBdt(selectedShop.currentDuePaisa)}
            </span>
          </div>
        )}
      </section>

      {/* 2. Add Medicine */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <h2 className="text-sm font-semibold text-slate-800">2. Add Medicines</h2>

        <label className="block text-xs font-medium text-slate-600">
          Medicine
          <select
            value={selectedMedId}
            onChange={(e) => handleSelectMedicine(e.target.value)}
            className={inputCls}
          >
            <option value="">-- Pick a medicine --</option>
            {activeMeds.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.packSize}) · TP {formatBdt(m.tpPaisa)}
              </option>
            ))}
          </select>
        </label>

        {selectedMedId && (
          <label className="block text-xs font-medium text-slate-600">
            Batch & Expiry
            <select
              value={selectedBatchId}
              onChange={(e) => {
                setSelectedBatchId(e.target.value);
                setLineError('');
              }}
              className={inputCls}
            >
              <option value="">-- Pick a batch --</option>
              {batchesForSelectedMed.map((b) => {
                const expired = isBatchExpired(b.expiryDate, today);
                const disabled = expired || b.stockQty <= 0;
                return (
                  <option key={b.id} value={b.id} disabled={disabled}>
                    {b.batchNo} · Exp {b.expiryDate} · Stock {b.stockQty}
                    {expired ? ' (EXPIRED)' : b.stockQty <= 0 ? ' (OUT OF STOCK)' : ''}
                  </option>
                );
              })}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-medium text-slate-600">
            Quantity
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Bonus Qty (free)
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={bonusInput}
              onChange={(e) => setBonusInput(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        {lineError && (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{lineError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleAddLine}
          className="flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-xl bg-teal-50 py-2.5 text-sm font-semibold text-teal-800 border border-teal-200 active:bg-teal-100"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Add to Invoice
        </button>

        {cart.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {cart.map((line, idx) => {
              const med = medMap.get(line.medicineId);
              const batch = batchMap.get(line.batchId);
              const calc = totals.lines[idx];
              return (
                <div key={line.key} className="flex items-start justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">
                      {med?.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Batch {batch?.batchNo} · Qty {line.qty}
                      {line.bonusQty > 0 ? ` + ${line.bonusQty} bonus` : ''}
                    </div>
                    <div className="text-xs text-slate-600 tabular-nums">
                      TP {formatBdt(calc?.tpValuePaisa ?? 0)} + VAT{' '}
                      {formatBdt(calc?.vatTotalPaisa ?? 0)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 tabular-nums">
                      {formatBdt(calc?.lineTotalPaisa ?? 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Discount & Payment */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <h2 className="text-sm font-semibold text-slate-800">3. Discount & Payment</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-medium text-slate-600">
            Invoice discount %
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Amount paid (BDT)
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={paidInput}
              onChange={(e) => setPaidInput(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPaidInput(paisaToTakaString(totals.payablePaisa))}
            className="flex-1 rounded-xl bg-emerald-50 py-2 text-xs font-semibold text-emerald-800 border border-emerald-200"
          >
            Full Cash ({formatBdt(totals.payablePaisa, { decimals: false })})
          </button>
          <button
            type="button"
            onClick={() => setPaidInput('0')}
            className="flex-1 rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-700"
          >
            Credit (0)
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {(['cash', 'bkash', 'nagad', 'bank'] as PaymentMethod[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPaymentMethod(m)}
              className={`rounded-xl py-2 text-xs font-semibold capitalize ${
                paymentMethod === m
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </section>

      {/* 4. Totals */}
      <section className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 shadow-sm space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-slate-600">TP Total</span>
          <span className="font-medium tabular-nums">{formatBdt(totals.tpTotalPaisa)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">VAT Total</span>
          <span className="font-medium tabular-nums">{formatBdt(totals.vatTotalPaisa)}</span>
        </div>
        <div className="flex justify-between border-t border-teal-100 pt-1.5">
          <span className="text-slate-700 font-medium">Subtotal</span>
          <span className="font-semibold tabular-nums">{formatBdt(totals.subtotalPaisa)}</span>
        </div>
        <div className="flex justify-between text-rose-700">
          <span>Discount ({discountInput || 0}%)</span>
          <span className="font-medium tabular-nums">-{formatBdt(totals.discountPaisa)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">Net before rounding</span>
          <span className="font-medium tabular-nums">{formatBdt(totals.netBeforeRoundPaisa)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">Rounding diff</span>
          <span className="font-medium tabular-nums">{formatBdt(totals.roundingDiffPaisa)}</span>
        </div>
        <div className="flex justify-between border-t border-teal-200 pt-2 text-lg font-bold text-teal-900">
          <span>Payable</span>
          <span className="tabular-nums">{formatBdt(totals.payablePaisa, { decimals: false })}</span>
        </div>
        <div className="flex justify-between text-xs text-slate-600">
          <span>Previous due</span>
          <span className="tabular-nums">{formatBdt(totals.previousDuePaisa)}</span>
        </div>
        <div className="flex justify-between text-xs text-slate-600">
          <span>Paid now</span>
          <span className="tabular-nums">-{formatBdt(totals.paidPaisa)}</span>
        </div>
        <div className="flex justify-between border-t border-teal-200 pt-1.5 font-bold text-amber-900">
          <span>Total due</span>
          <span className="tabular-nums">{formatBdt(totals.totalDuePaisa)}</span>
        </div>
        {totals.payablePaisa > 0 && (
          <p className="rounded-lg bg-white/80 px-2.5 py-1.5 text-xs text-teal-900">
            {amountInWordsBdt(totals.payablePaisa)}
          </p>
        )}
      </section>

      {submitError && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <button
        type="button"
        onClick={() => void handleSaveInvoice()}
        disabled={saving}
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 py-4 text-lg font-bold text-white shadow-md active:bg-teal-800 disabled:opacity-60"
      >
        {saving ? (
          'Saving...'
        ) : (
          <>
            <Save className="h-5 w-5" />
            Save Invoice
          </>
        )}
      </button>

      {cart.length > 0 && selectedShop && (
        <p className="flex items-center justify-center gap-1 text-xs text-slate-500">
          <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
          Stock and dues update automatically when saved.
        </p>
      )}
    </div>
  );
}
