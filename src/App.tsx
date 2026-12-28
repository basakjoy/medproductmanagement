import { useCallback, useEffect, useState } from 'react';
import { db, ensureSettingsInitialized } from './db/database';
import type { AppSettings } from './db/types';
import type { ScreenId } from './types/nav';
import { checkPersistentStorage, downloadBackupFile, isBackupOverdue } from './lib/storageSafety';
import { BottomNav } from './components/BottomNav';
import { MoreSheet } from './components/MoreSheet';
import { BackupBanner } from './components/BackupBanner';
import { PinLockScreen } from './components/PinLockScreen';
import { InvoiceSlipModal } from './components/InvoiceSlipModal';
import { HomeScreen } from './screens/HomeScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { MedicinesScreen, type MedicineFilter } from './screens/MedicinesScreen';
import { ShopsScreen } from './screens/ShopsScreen';
import { NewInvoiceScreen } from './screens/NewInvoiceScreen';
import { InvoicesScreen } from './screens/InvoicesScreen';
import { DuesScreen } from './screens/DuesScreen';
import { ReportsScreen } from './screens/ReportsScreen';

export default function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [screen, setScreen] = useState<ScreenId>('home');
  const [medicineFilter, setMedicineFilter] = useState<MedicineFilter>('all');
  const [moreOpen, setMoreOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [slipInvoiceId, setSlipInvoiceId] = useState<number | null>(null);

  const loadSettings = useCallback(async () => {
    const s = await ensureSettingsInitialized(db);
    const persisted = await checkPersistentStorage();
    if (persisted !== s.persistentStorageGranted) {
      await db.settings.update(1, { persistentStorageGranted: persisted });
      setSettings({ ...s, persistentStorageGranted: persisted });
    } else {
      setSettings(s);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function handleQuickBackup() {
    setBackupBusy(true);
    try {
      await downloadBackupFile(db);
      await loadSettings();
    } finally {
      setBackupBusy(false);
    }
  }

  function navigateTo(next: ScreenId) {
    if (next === 'medicines') {
      setMedicineFilter('all');
    }
    setScreen(next);
  }

  function openMedicinesWithFilter(filter: MedicineFilter) {
    setMedicineFilter(filter);
    setScreen('medicines');
  }

  if (!settings) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-slate-600">
        <img
          src="/inter-agro-logo.jpg"
          alt="Inter Agro BD Ltd."
          className="h-24 w-24 object-contain"
        />
        <span>Loading Inter Agro Invoice...</span>
      </div>
    );
  }

  if (settings.pinEnabled && settings.pinHash && !unlocked) {
    return <PinLockScreen pinHash={settings.pinHash} onUnlock={() => setUnlocked(true)} />;
  }

  const backupNeeded = isBackupOverdue(settings.lastBackupAt, 7);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div
        className={`mx-auto max-w-lg px-4 pt-4 ${slipInvoiceId !== null ? 'no-print' : ''}`}
        style={{ paddingBottom: 'calc(5.75rem + env(safe-area-inset-bottom))' }}
      >
        {backupNeeded && screen !== 'settings' && (
          <BackupBanner
            lastBackupAt={settings.lastBackupAt}
            busy={backupBusy}
            onBackupNow={() => void handleQuickBackup()}
          />
        )}

        {screen === 'home' && (
          <HomeScreen
            settings={settings}
            onNavigate={navigateTo}
            onOpenMedicinesFilter={openMedicinesWithFilter}
            onOpenSlip={(id) => setSlipInvoiceId(id)}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen settings={settings} onSettingsChanged={() => void loadSettings()} />
        )}

        {screen === 'medicines' && (
          <MedicinesScreen
            key={medicineFilter}
            settings={settings}
            initialFilter={medicineFilter}
          />
        )}

        {screen === 'shops' && <ShopsScreen />}

        {screen === 'new-invoice' && (
          <NewInvoiceScreen
            onInvoiceSaved={(id) => {
              setScreen('invoices');
              setSlipInvoiceId(id);
            }}
          />
        )}

        {screen === 'invoices' && (
          <InvoicesScreen onOpenSlip={(id) => setSlipInvoiceId(id)} />
        )}

        {screen === 'dues' && <DuesScreen />}

        {screen === 'reports' && <ReportsScreen settings={settings} />}
      </div>

      <BottomNav active={screen} onNavigate={navigateTo} onOpenMore={() => setMoreOpen(true)} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} onNavigate={navigateTo} />

      <InvoiceSlipModal
        invoiceId={slipInvoiceId}
        defaultFormat={settings.defaultPrintFormat}
        onClose={() => setSlipInvoiceId(null)}
      />
    </div>
  );
}
