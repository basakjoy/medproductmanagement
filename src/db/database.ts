import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  Batch,
  Invoice,
  InvoiceItem,
  Medicine,
  Payment,
  Shop,
  StockMovement,
} from './types';

export const DEFAULT_SETTINGS = (): AppSettings => ({
  id: 1,
  companyName: 'Your Medicine Company Ltd.',
  companyAddress: 'Dhaka, Bangladesh',
  companyPhone: '',
  depotName: 'Dhaka Depot',
  srName: 'Sales Representative',
  srPhone: '',
  returnPolicy:
    'Goods once sold will not be taken back without prior approval. Please check batch & expiry before receiving.',
  invoicePrefix: `INV-${new Date().getFullYear()}-`,
  nextInvoiceSeq: 1,
  nearExpiryDays: 90,
  lowStockThreshold: 10,
  pinEnabled: false,
  pinHash: null,
  lastBackupAt: null,
  persistentStorageGranted: false,
  defaultPrintFormat: '80mm',
  updatedAt: new Date().toISOString(),
});

export class MedSlipDatabase extends Dexie {
  settings!: Table<AppSettings, number>;
  medicines!: Table<Medicine, number>;
  batches!: Table<Batch, number>;
  shops!: Table<Shop, number>;
  invoices!: Table<Invoice, number>;
  invoiceItems!: Table<InvoiceItem, number>;
  payments!: Table<Payment, number>;
  stockMovements!: Table<StockMovement, number>;

  constructor(name = 'MedSlipDB') {
    super(name);
    this.version(1).stores({
      settings: 'id',
      medicines: '++id, name, isActive',
      batches: '++id, medicineId, batchNo, expiryDate, [medicineId+batchNo], isActive',
      shops: '++id, &code, name, territory, phone, isActive',
      invoices: '++id, &invoiceNo, &seqNumber, shopId, createdAt, status',
      invoiceItems: '++id, invoiceId, medicineId, batchId',
      payments: '++id, shopId, invoiceId, paidAt, isReversed',
      stockMovements: '++id, batchId, medicineId, invoiceId, createdAt',
    });
  }
}

export const db = new MedSlipDatabase();

export async function ensureSettingsInitialized(database: MedSlipDatabase = db): Promise<AppSettings> {
  const existing = await database.settings.get(1);
  if (existing) return existing;
  const defaults = DEFAULT_SETTINGS();
  await database.settings.put(defaults);
  return defaults;
}
