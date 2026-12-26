import { db, ensureSettingsInitialized, type MedSlipDatabase } from '../db/database';
import type { BackupPayload } from '../db/types';

const PIN_SALT = 'medslip-sr-v1::';

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  const already = (await navigator.storage.persisted?.()) ?? false;
  if (already) return true;
  return navigator.storage.persist();
}

export async function checkPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return false;
  }
  return navigator.storage.persisted();
}

export function isBackupOverdue(lastBackupAt: string | null, days = 7, nowMs = Date.now()): boolean {
  if (!lastBackupAt) return true;
  const lastMs = Date.parse(lastBackupAt);
  if (Number.isNaN(lastMs)) return true;
  const diffDays = (nowMs - lastMs) / (1000 * 60 * 60 * 24);
  return diffDays >= days;
}

export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!/^\d{4}$/.test(clean)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const encoded = new TextEncoder().encode(`${PIN_SALT}${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPin(pin: string, expectedHash: string | null): Promise<boolean> {
  if (!expectedHash) return true;
  try {
    const actual = await hashPin(pin);
    return actual === expectedHash;
  } catch {
    return false;
  }
}

export async function exportBackupPayload(database: MedSlipDatabase = db): Promise<BackupPayload> {
  await ensureSettingsInitialized(database);
  const exportedAt = new Date().toISOString();

  const [settings, medicines, batches, shops, invoices, invoiceItems, payments, stockMovements] =
    await Promise.all([
      database.settings.toArray(),
      database.medicines.toArray(),
      database.batches.toArray(),
      database.shops.toArray(),
      database.invoices.toArray(),
      database.invoiceItems.toArray(),
      database.payments.toArray(),
      database.stockMovements.toArray(),
    ]);

  return {
    app: 'medslip-smo-invoice',
    schemaVersion: 1,
    exportedAt,
    data: {
      settings,
      medicines,
      batches,
      shops,
      invoices,
      invoiceItems,
      payments,
      stockMovements,
    },
  };
}

export function validateAndParseBackup(rawJson: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid backup file: could not read JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  const obj = parsed as Partial<BackupPayload>;
  if (
    (obj.app !== 'medslip-smo-invoice' && obj.app !== 'medslip-sr-invoice') ||
    obj.schemaVersion !== 1 ||
    !obj.data
  ) {
    throw new Error('This file is not a valid MedSlip backup (v1).');
  }

  const requiredArrays: Array<keyof BackupPayload['data']> = [
    'settings',
    'medicines',
    'batches',
    'shops',
    'invoices',
    'invoiceItems',
    'payments',
    'stockMovements',
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(obj.data[key])) {
      throw new Error(`Backup file is missing "${key}" records.`);
    }
  }

  return obj as BackupPayload;
}

export async function restoreBackupAtomic(
  payload: BackupPayload,
  database: MedSlipDatabase = db
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.settings,
      database.medicines,
      database.batches,
      database.shops,
      database.invoices,
      database.invoiceItems,
      database.payments,
      database.stockMovements,
    ],
    async () => {
      await Promise.all([
        database.settings.clear(),
        database.medicines.clear(),
        database.batches.clear(),
        database.shops.clear(),
        database.invoices.clear(),
        database.invoiceItems.clear(),
        database.payments.clear(),
        database.stockMovements.clear(),
      ]);

      await Promise.all([
        database.settings.bulkPut(payload.data.settings),
        database.medicines.bulkPut(payload.data.medicines),
        database.batches.bulkPut(payload.data.batches),
        database.shops.bulkPut(payload.data.shops),
        database.invoices.bulkPut(payload.data.invoices),
        database.invoiceItems.bulkPut(payload.data.invoiceItems),
        database.payments.bulkPut(payload.data.payments),
        database.stockMovements.bulkPut(payload.data.stockMovements),
      ]);
    }
  );
  await ensureSettingsInitialized(database);
}

export async function downloadBackupFile(database: MedSlipDatabase = db): Promise<BackupPayload> {
  const payload = await exportBackupPayload(database);
  const datePart = payload.exportedAt.slice(0, 10);
  const filename = `medslip-backup-${datePart}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  await database.settings.update(1, {
    lastBackupAt: payload.exportedAt,
    updatedAt: payload.exportedAt,
  });

  return payload;
}
