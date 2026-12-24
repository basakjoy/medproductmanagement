import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Wallet, Search, X, CheckCircle2, Phone } from 'lucide-react';
import { db } from '../db/database';
import { collectPaymentAtomic } from '../db/operations';
import type { PaymentMethod, Shop } from '../db/types';
import { formatBdt, paisaToTakaString, takaToPaisa } from '../lib/money';

export function DuesScreen() {
  const [search, setSearch] = useState('');
  const [onlyWithDue, setOnlyWithDue] = useState(true);
  const [targetShop, setTargetShop] = useState<Shop | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const shops = useLiveQuery(() => db.shops.toArray(), []) ?? [];
  const payments =
    useLiveQuery(() => db.payments.orderBy('paidAt').reverse().limit(15).toArray(), []) ?? [];

  const shopMap = useMemo(() => new Map(shops.map((s) => [s.id!, s])), [shops]);

  const totalMarketDue = useMemo(
    () => shops.filter((s) => s.isActive && s.currentDuePaisa > 0).reduce((s, x) => s + x.currentDuePaisa, 0),
    [shops]
  );

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops
      .filter((s) => s.isActive)
      .filter((s) => (onlyWithDue ? s.currentDuePaisa > 0 : true))
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          s.territory.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.currentDuePaisa - a.currentDuePaisa);
  }, [shops, search, onlyWithDue]);

  function openCollect(shop: Shop) {
    setTargetShop(shop);
    setAmountInput(shop.currentDuePaisa > 0 ? paisaToTakaString(shop.currentDuePaisa) : '');
    setMethod('cash');
    setNote('');
    setError('');
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!targetShop?.id) return;
    setError('');
    setNotice('');
    try {
      const amountPaisa = takaToPaisa(amountInput);
      if (amountPaisa <= 0) {
        setError('Enter an amount greater than 0.');
        return;
      }
      setSaving(true);
      await collectPaymentAtomic({
        shopId: targetShop.id,
        amountPaisa,
        method,
        note,
      });
      setNotice(`Collected ${formatBdt(amountPaisa)} from ${targetShop.name}.`);
      setTargetShop(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save payment.');
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100';

  return (
    <div className="space-y-4">
      <header className="rounded-2xl bg-amber-600 p-5 text-white shadow-sm">
        <div className="flex items-center gap-1.5 text-xs font-medium text-amber-100">
          <Wallet className="h-4 w-4" />
          Total Market Due
        </div>
        <div className="mt-1 text-3xl font-bold tabular-nums">{formatBdt(totalMarketDue)}</div>
      </header>

      {notice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      <div className="space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            placeholder="Search shop or territory..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-base focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setOnlyWithDue(true)}
            className={`rounded-full px-3.5 py-2 text-xs font-semibold ${
              onlyWithDue ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            Shops with due
          </button>
          <button
            type="button"
            onClick={() => setOnlyWithDue(false)}
            className={`rounded-full px-3.5 py-2 text-xs font-semibold ${
              !onlyWithDue ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            All shops
          </button>
        </div>
      </div>

      {filteredShops.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No shops with due balance found.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredShops.map((shop) => (
            <div
              key={shop.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{shop.name}</h2>
                  <p className="text-xs text-slate-500">
                    {shop.code} {shop.territory ? `· ${shop.territory}` : ''}
                  </p>
                  {shop.phone && (
                    <a
                      href={`tel:${shop.phone}`}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-teal-700"
                    >
                      <Phone className="h-3 w-3" /> {shop.phone}
                    </a>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Balance</div>
                  <div
                    className={`text-lg font-bold tabular-nums ${
                      shop.currentDuePaisa > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatBdt(shop.currentDuePaisa)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openCollect(shop)}
                className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white active:bg-teal-800"
              >
                <Wallet className="h-4 w-4" />
                Collect Payment
              </button>
            </div>
          ))}
        </div>
      )}

      {payments.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-2">Recent Collections</h2>
          <div className="divide-y divide-slate-100">
            {payments.map((p) => {
              const s = shopMap.get(p.shopId);
              return (
                <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">
                      {s?.name ?? 'Shop'}{' '}
                      {p.isReversed && (
                        <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">
                          Reversed
                        </span>
                      )}
                    </div>
                    <div className="text-slate-500">
                      {p.method.toUpperCase()} · {new Date(p.paidAt).toLocaleString('en-GB')}
                    </div>
                  </div>
                  <span
                    className={`font-bold tabular-nums ${
                      p.isReversed ? 'line-through text-slate-400' : 'text-emerald-700'
                    }`}
                  >
                    {formatBdt(p.amountPaisa)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {targetShop && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:p-4">
          <div
            className="w-full rounded-t-3xl bg-white p-5 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-3xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Collect Payment</h2>
                <p className="text-xs text-slate-500">
                  {targetShop.name} · Current due: {formatBdt(targetShop.currentDuePaisa)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetShop(null)}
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
            <form onSubmit={(e) => void handleSavePayment(e)} className="space-y-3">
              <label className="block text-sm font-medium text-slate-700">
                Amount received (BDT)
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className={inputCls}
                />
              </label>
              {targetShop.currentDuePaisa > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput(paisaToTakaString(targetShop.currentDuePaisa))}
                  className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 border border-emerald-200"
                >
                  Full due ({formatBdt(targetShop.currentDuePaisa)})
                </button>
              )}

              <div className="grid grid-cols-4 gap-1.5">
                {(['cash', 'bkash', 'nagad', 'bank'] as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`rounded-xl py-2.5 text-xs font-semibold capitalize ${
                      method === m
                        ? 'bg-teal-700 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <label className="block text-sm font-medium text-slate-700">
                Note (optional)
                <input
                  type="text"
                  placeholder="e.g. bKash Trx ID"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className={inputCls}
                />
              </label>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[52px] w-full rounded-xl bg-teal-700 py-3 text-base font-semibold text-white active:bg-teal-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Payment'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
