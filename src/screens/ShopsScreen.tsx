import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, Phone, MapPin, Pencil, Store, X } from 'lucide-react';
import { db } from '../db/database';
import { saveShopAtomic } from '../db/operations';
import type { Shop } from '../db/types';
import { formatBdt, paisaToTakaString, takaToPaisa } from '../lib/money';

export function ShopsScreen() {
  const [search, setSearch] = useState('');
  const [territoryFilter, setTerritoryFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Shop | null>(null);
  const [error, setError] = useState('');

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [territory, setTerritory] = useState('');
  const [openingDue, setOpeningDue] = useState('');

  const shops = useLiveQuery(() => db.shops.toArray(), []) ?? [];

  const activeShops = useMemo(
    () => shops.filter((s) => s.isActive).sort((a, b) => a.name.localeCompare(b.name)),
    [shops]
  );

  const territories = useMemo(() => {
    const set = new Set<string>();
    for (const s of activeShops) {
      if (s.territory.trim()) set.add(s.territory.trim());
    }
    return Array.from(set).sort();
  }, [activeShops]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeShops.filter((s) => {
      if (territoryFilter !== 'all' && s.territory !== territoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.territory.toLowerCase().includes(q)
      );
    });
  }, [activeShops, search, territoryFilter]);

  function openAdd() {
    setError('');
    setEditing(null);
    const nextNum = String(shops.length + 1).padStart(3, '0');
    setCode(`SH-${nextNum}`);
    setName('');
    setAddress('');
    setPhone('');
    setTerritory('');
    setOpeningDue('0');
    setShowModal(true);
  }

  function openEdit(shop: Shop) {
    setError('');
    setEditing(shop);
    setCode(shop.code);
    setName(shop.name);
    setAddress(shop.address);
    setPhone(shop.phone);
    setTerritory(shop.territory);
    setOpeningDue(paisaToTakaString(shop.openingDuePaisa));
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (!code.trim() || !name.trim()) {
        setError('Shop code and shop name are required.');
        return;
      }
      const openingDuePaisa = takaToPaisa(openingDue || '0');
      await saveShopAtomic({
        id: editing?.id,
        code,
        name,
        address,
        phone,
        territory,
        openingDuePaisa,
      });
      setShowModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save shop.';
      setError(msg.includes('ConstraintError') ? 'That shop code already exists.' : msg);
    }
  }

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100';

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Shops</h1>
          <p className="text-sm text-slate-500">{activeShops.length} pharmacies</p>
        </div>
        <button
          type="button"
          onClick={openAdd}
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
          placeholder="Search shop, code, phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-base focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
        />
      </div>

      {territories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setTerritoryFilter('all')}
            className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
              territoryFilter === 'all'
                ? 'bg-teal-700 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            All areas
          </button>
          {territories.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTerritoryFilter(t)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                territoryFilter === t
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Store className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-600">No shops found.</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-3 rounded-xl bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800"
          >
            + Add first shop
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((shop) => (
            <article
              key={shop.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{shop.name}</h2>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                      {shop.code}
                    </span>
                  </div>
                  {shop.territory && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-teal-700 font-medium">
                      <MapPin className="h-3.5 w-3.5" /> {shop.territory}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(shop)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 active:bg-slate-200"
                  aria-label="Edit shop"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>

              {shop.address && <p className="mt-1.5 text-xs text-slate-600">{shop.address}</p>}

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                {shop.phone ? (
                  <a
                    href={`tel:${shop.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200"
                  >
                    <Phone className="h-3.5 w-3.5 text-teal-700" />
                    {shop.phone}
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">No phone</span>
                )}
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Current due</div>
                  <div
                    className={`text-sm font-bold tabular-nums ${
                      shop.currentDuePaisa > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatBdt(shop.currentDuePaisa)}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Shop Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:p-4">
          <div
            className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:mx-auto sm:max-w-md sm:rounded-3xl"
            style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editing ? 'Edit Shop' : 'Add Shop'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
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
            <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">
                  Shop code
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Territory
                  <input
                    type="text"
                    placeholder="e.g. Mirpur"
                    value={territory}
                    onChange={(e) => setTerritory(e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>
              <label className="block text-sm font-medium text-slate-700">
                Shop name
                <input
                  type="text"
                  required
                  placeholder="e.g. Shifa Pharmacy"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Address
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={inputCls}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">
                  Phone
                  <input
                    type="tel"
                    placeholder="017..."
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={inputCls}
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Opening due (BDT)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={openingDue}
                    onChange={(e) => setOpeningDue(e.target.value)}
                    className={inputCls}
                  />
                </label>
              </div>
              <button
                type="submit"
                className="min-h-[50px] w-full rounded-xl bg-teal-700 py-3 text-base font-semibold text-white active:bg-teal-800"
              >
                {editing ? 'Update Shop' : 'Save Shop'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
