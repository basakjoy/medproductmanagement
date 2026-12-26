export type PrintFormat = '80mm' | 'a4';
export type InvoiceStatus = 'active' | 'cancelled';
export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank';
export type StockMovementType =
  | 'opening'
  | 'stock_in'
  | 'sale'
  | 'bonus'
  | 'cancel_restore'
  | 'adjustment';

export interface AppSettings {
  id: 1;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  depotName: string;
  srName: string;
  srPhone: string;
  returnPolicy: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  nearExpiryDays: number;
  lowStockThreshold: number;
  pinEnabled: boolean;
  pinHash: string | null;
  lastBackupAt: string | null;
  persistentStorageGranted: boolean;
  defaultPrintFormat: PrintFormat;
  updatedAt: string;
}

export interface Medicine {
  id?: number;
  name: string;
  packSize: string;
  tpPaisa: number;
  vatPerUnitPaisa: number;
  lowStockThreshold?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Batch {
  id?: number;
  medicineId: number;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD
  stockQty: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Shop {
  id?: number;
  code: string;
  name: string;
  address: string;
  phone: string;
  territory: string;
  openingDuePaisa: number;
  currentDuePaisa: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id?: number;
  invoiceNo: string;
  seqNumber: number;
  status: InvoiceStatus;
  createdAt: string;

  // Shop snapshot
  shopId: number;
  shopCode: string;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  shopTerritory: string;

  // Company & SMO snapshot
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  depotName: string;
  srName: string;
  srPhone: string;
  returnPolicy: string;

  // Totals (integer paisa)
  tpTotalPaisa: number;
  vatTotalPaisa: number;
  subtotalPaisa: number;
  discountBps: number;
  discountPaisa: number;
  netBeforeRoundPaisa: number;
  roundingDiffPaisa: number;
  payablePaisa: number;
  paidPaisa: number;
  invoiceDuePaisa: number;
  previousDuePaisa: number;
  totalDuePaisa: number;

  cancelReason?: string;
  cancelledAt?: string;
}

export interface InvoiceItem {
  id?: number;
  invoiceId: number;
  medicineId: number;
  batchId: number;
  medicineName: string;
  packSize: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  bonusQty: number;
  tpPaisa: number;
  vatPerUnitPaisa: number;
  tpValuePaisa: number;
  vatTotalPaisa: number;
  lineTotalPaisa: number;
}

export interface Payment {
  id?: number;
  shopId: number;
  invoiceId?: number;
  amountPaisa: number;
  method: PaymentMethod;
  note?: string;
  isReversed: boolean;
  paidAt: string;
  createdAt: string;
}

export interface StockMovement {
  id?: number;
  medicineId: number;
  batchId: number;
  type: StockMovementType;
  qtyChange: number;
  balanceAfter: number;
  invoiceId?: number;
  note?: string;
  createdAt: string;
}

export interface BackupPayload {
  app: 'medslip-smo-invoice' | 'medslip-sr-invoice';
  schemaVersion: 1;
  exportedAt: string;
  data: {
    settings: AppSettings[];
    medicines: Medicine[];
    batches: Batch[];
    shops: Shop[];
    invoices: Invoice[];
    invoiceItems: InvoiceItem[];
    payments: Payment[];
    stockMovements: StockMovement[];
  };
}
