import { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Download,
  Upload,
  Lock,
  Save,
  CheckCircle2,
  AlertCircle,
  HardDrive,
} from 'lucide-react';
import { addOrUpdateSettings } from '../db/operations';
import type { AppSettings, BackupPayload, PrintFormat } from '../db/types';
import {
  downloadBackupFile,
  hashPin,
  requestPersistentStorage,
  restoreBackupAtomic,
  validateAndParseBackup,
} from '../lib/storageSafety';

interface SettingsScreenProps {
  settings: AppSettings;
  onSettingsChanged: () => void;
}

export function SettingsScreen({ settings, onSettingsChanged }: SettingsScreenProps) {
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [companyAddress, setCompanyAddress] = useState(settings.companyAddress);
  const [companyPhone, setCompanyPhone] = useState(settings.companyPhone);
  const [depotName, setDepotName] = useState(settings.depotName);
  const [srName, setSrName] = useState(settings.srName);
  const [srPhone, setSrPhone] = useState(settings.srPhone);
  const [returnPolicy, setReturnPolicy] = useState(settings.returnPolicy);
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix);
  const [nearExpiryDays, setNearExpiryDays] = useState(String(settings.nearExpiryDays));
  const [lowStockThreshold, setLowStockThreshold] = useState(String(settings.lowStockThreshold));
  const [defaultPrintFormat, setDefaultPrintFormat] = useState<PrintFormat>(
    settings.defaultPrintFormat
  );

  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCompanyName(settings.companyName);
    setCompanyAddress(settings.companyAddress);
    setCompanyPhone(settings.companyPhone);
    setDepotName(settings.depotName);
    setSrName(settings.srName);
    setSrPhone(settings.srPhone);
    setReturnPolicy(settings.returnPolicy);
    setInvoicePrefix(settings.invoicePrefix);
    setNearExpiryDays(String(settings.nearExpiryDays));
    setLowStockThreshold(String(settings.lowStockThreshold));
    setDefaultPrintFormat(settings.defaultPrintFormat);
  }, [settings]);

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    const expiryDaysNum = Math.max(1, parseInt(nearExpiryDays, 10) || 90);
    const lowStockNum = Math.max(0, parseInt(lowStockThreshold, 10) || 10);

    try {
      await addOrUpdateSettings({
        companyName: companyName.trim() || 'Your Medicine Company Ltd.',
        companyAddress: companyAddress.trim(),
        companyPhone: companyPhone.trim(),
        depotName: depotName.trim(),
        srName: srName.trim() || 'Sales Representative',
        srPhone: srPhone.trim(),
        returnPolicy: returnPolicy.trim(),
        invoicePrefix: invoicePrefix.trim() || `INV-${new Date().getFullYear()}-`,
        nearExpiryDays: expiryDaysNum,
        lowStockThreshold: lowStockNum,
        defaultPrintFormat,
      });
      onSettingsChanged();
      setStatus({ type: 'ok', text: 'Settings saved.' });
    } catch (err) {
      setStatus({ type: 'err', text: err instanceof Error ? err.message : 'Could not save.' });
    }
  }

  async function handleEnablePin() {
    setPinMsg('');
    if (!/^\d{4}$/.test(newPin.trim())) {
      setPinMsg('Enter exactly 4 numbers.');
      return;
    }
    const pinHash = await hashPin(newPin.trim());
    await addOrUpdateSettings({ pinEnabled: true, pinHash });
    setNewPin('');
    setPinMsg('PIN lock turned ON.');
    onSettingsChanged();
  }

  async function handleDisablePin() {
    setPinMsg('');
    await addOrUpdateSettings({ pinEnabled: false, pinHash: null });
    setPinMsg('PIN lock turned OFF.');
    onSettingsChanged();
  }

  async function handleRequestPersist() {
    const granted = await requestPersistentStorage();
    await addOrUpdateSettings({ persistentStorageGranted: granted });
    onSettingsChanged();
    setStatus({
      type: granted ? 'ok' : 'err',
      text: granted
        ? 'Phone storage protection is ON.'
        : 'Browser did not grant persistent storage right now. Keep taking backups.',
    });
  }

  async function handleBackup() {
    setBusy(true);
    setStatus(null);
    try {
      await downloadBackupFile();
      onSettingsChanged();
      setStatus({ type: 'ok', text: 'Backup file downloaded. Keep it safe!' });
    } catch (err) {
      setStatus({ type: 'err', text: err instanceof Error ? err.message : 'Backup failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = validateAndParseBackup(text);
      setPendingRestore(parsed);
    } catch (err) {
      setStatus({ type: 'err', text: err instanceof Error ? err.message : 'Invalid backup file.' });
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return;
    setBusy(true);
    setStatus(null);
    try {
      await restoreBackupAtomic(pendingRestore);
      setPendingRestore(null);
      onSettingsChanged();
      setStatus({ type: 'ok', text: 'All data restored from backup.' });
    } catch (err) {
      setStatus({ type: 'err', text: err instanceof Error ? err.message : 'Restore failed.' });
    } finally {
      setBusy(false);
    }
  }

  const inputCls =
    'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100';
  const labelCls = 'block text-sm font-medium text-slate-700';

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">Company details, printing, backup & PIN lock</p>
      </header>

      {status && (
        <div
          className={`flex items-start gap-2 rounded-2xl border p-3.5 text-sm font-medium ${
            status.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {status.type === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      {/* Backup & Storage Safety */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <ShieldCheck className="h-5 w-5 text-teal-700" />
          Data Safety & Backup
        </div>
        <p className="text-xs text-slate-500">
          Last backup:{' '}
          <strong className="text-slate-700">
            {settings.lastBackupAt
              ? new Date(settings.lastBackupAt).toLocaleString('en-GB')
              : 'Never backed up'}
          </strong>
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleBackup()}
            disabled={busy}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-3 py-3 text-sm font-semibold text-white active:bg-teal-800 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            Backup now
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-semibold text-slate-800 active:bg-slate-50 disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            Restore file
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleFileSelected(e)}
          />
        </div>

        <button
          type="button"
          onClick={() => void handleRequestPersist()}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-left text-sm text-slate-700 border border-slate-200 active:bg-slate-100"
        >
          <span className="flex items-center gap-2 font-medium">
            <HardDrive className="h-4 w-4 text-slate-500" />
            Protect phone storage
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              settings.persistentStorageGranted
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {settings.persistentStorageGranted ? 'Active' : 'Tap to enable'}
          </span>
        </button>

        {pendingRestore && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
            <p className="text-sm font-semibold text-amber-950">Replace current data with backup?</p>
            <p className="text-xs text-amber-900">
              Backup date: {new Date(pendingRestore.exportedAt).toLocaleString('en-GB')}
              <br />
              Medicines: {pendingRestore.data.medicines.length} · Shops:{' '}
              {pendingRestore.data.shops.length} · Invoices: {pendingRestore.data.invoices.length}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                disabled={busy}
                className="flex-1 rounded-xl bg-amber-600 py-2.5 text-sm font-semibold text-white active:bg-amber-700"
              >
                Yes, Restore
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="flex-1 rounded-xl border border-amber-300 bg-white py-2.5 text-sm font-semibold text-amber-900"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* PIN Lock */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Lock className="h-5 w-5 text-teal-700" />
            Simple PIN Lock
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              settings.pinEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {settings.pinEnabled ? 'ON' : 'OFF'}
          </span>
        </div>

        <div className="flex gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="4-digit PIN"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-base tracking-widest focus:border-teal-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleEnablePin()}
            className="shrink-0 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white active:bg-teal-800"
          >
            {settings.pinEnabled ? 'Change' : 'Turn ON'}
          </button>
        </div>

        {settings.pinEnabled && (
          <button
            type="button"
            onClick={() => void handleDisablePin()}
            className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-sm font-semibold text-rose-700 active:bg-rose-100"
          >
            Turn OFF PIN Lock
          </button>
        )}
        {pinMsg && <p className="text-xs font-medium text-teal-800">{pinMsg}</p>}
      </section>

      {/* Company & SR Details */}
      <form
        onSubmit={(e) => void handleSaveDetails(e)}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <h2 className="font-semibold text-slate-900">Company & SR Details</h2>

        <label className={labelCls}>
          Company name
          <input
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className={inputCls}
            required
          />
        </label>

        <label className={labelCls}>
          Company address
          <textarea
            rows={2}
            value={companyAddress}
            onChange={(e) => setCompanyAddress(e.target.value)}
            className={inputCls}
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className={labelCls}>
            Company phone
            <input
              type="tel"
              value={companyPhone}
              onChange={(e) => setCompanyPhone(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className={labelCls}>
            Depot name
            <input
              type="text"
              value={depotName}
              onChange={(e) => setDepotName(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className={labelCls}>
            SR name
            <input
              type="text"
              value={srName}
              onChange={(e) => setSrName(e.target.value)}
              className={inputCls}
              required
            />
          </label>
          <label className={labelCls}>
            SR phone
            <input
              type="tel"
              value={srPhone}
              onChange={(e) => setSrPhone(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <label className={labelCls}>
          Return policy (printed on slip)
          <textarea
            rows={2}
            value={returnPolicy}
            onChange={(e) => setReturnPolicy(e.target.value)}
            className={inputCls}
          />
        </label>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <label className={labelCls}>
            Invoice prefix
            <input
              type="text"
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className={labelCls}>
            Default print size
            <select
              value={defaultPrintFormat}
              onChange={(e) => setDefaultPrintFormat(e.target.value as PrintFormat)}
              className={inputCls}
            >
              <option value="80mm">80 mm thermal</option>
              <option value="a4">A4 paper</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className={labelCls}>
            Near-expiry alert (days)
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={nearExpiryDays}
              onChange={(e) => setNearExpiryDays(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className={labelCls}>
            Low stock alert (qty)
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={lowStockThreshold}
              onChange={(e) => setLowStockThreshold(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>

        <button
          type="submit"
          className="mt-2 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 py-3.5 text-base font-semibold text-white shadow-sm active:bg-teal-800"
        >
          <Save className="h-5 w-5" />
          Save Settings
        </button>
      </form>
    </div>
  );
}
