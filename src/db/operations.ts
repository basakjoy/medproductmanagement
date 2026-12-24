import { calculateInvoiceTotals, getTodayIsoDate, validateBatchForSale } from '../lib/invoiceCalc';
import { db, ensureSettingsInitialized, type MedSlipDatabase } from './database';
import type {
  AppSettings,
  Batch,
  Invoice,
  InvoiceItem,
  Medicine,
  Payment,
  PaymentMethod,
} from './types';

export interface CreateInvoiceItemInput {
  medicineId: number;
  batchId: number;
  qty: number;
  bonusQty: number;
}

export interface CreateInvoiceInput {
  shopId: number;
  items: CreateInvoiceItemInput[];
  discountBps: number;
  paidPaisa: number;
  paymentMethod?: PaymentMethod;
  paymentNote?: string;
  today?: string; // Override for deterministic testing (YYYY-MM-DD)
}

export interface CreatedInvoiceResult {
  invoice: Invoice;
  items: InvoiceItem[];
}

export function formatInvoiceNo(prefix: string, seqNumber: number): string {
  return `${prefix}${String(seqNumber).padStart(4, '0')}`;
}

export async function addOrUpdateSettings(
  patch: Partial<Omit<AppSettings, 'id'>>,
  database: MedSlipDatabase = db
): Promise<AppSettings> {
  const current = await ensureSettingsInitialized(database);
  const updated: AppSettings = {
    ...current,
    ...patch,
    id: 1,
    updatedAt: new Date().toISOString(),
  };
  await database.settings.put(updated);
  return updated;
}

export async function addMedicineWithBatch(
  input: {
    name: string;
    packSize: string;
    tpPaisa: number;
    vatPerUnitPaisa: number;
    lowStockThreshold?: number;
    batchNo: string;
    expiryDate: string;
    stockQty: number;
  },
  database: MedSlipDatabase = db
): Promise<{ medicineId: number; batchId: number }> {
  const now = new Date().toISOString();
  return database.transaction(
    'rw',
    database.medicines,
    database.batches,
    database.stockMovements,
    async () => {
      const medicineId = await database.medicines.add({
        name: input.name.trim(),
        packSize: input.packSize.trim(),
        tpPaisa: input.tpPaisa,
        vatPerUnitPaisa: input.vatPerUnitPaisa,
        lowStockThreshold: input.lowStockThreshold,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });

      const batchId = await database.batches.add({
        medicineId,
        batchNo: input.batchNo.trim(),
        expiryDate: input.expiryDate,
        stockQty: input.stockQty,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });

      if (input.stockQty > 0) {
        await database.stockMovements.add({
          medicineId,
          batchId,
          type: 'opening',
          qtyChange: input.stockQty,
          balanceAfter: input.stockQty,
          note: 'Initial batch stock',
          createdAt: now,
        });
      }

      return { medicineId, batchId };
    }
  );
}

export async function createInvoiceAtomic(
  input: CreateInvoiceInput,
  database: MedSlipDatabase = db
): Promise<CreatedInvoiceResult> {
  if (input.items.length === 0) {
    throw new Error('Add at least one medicine to create an invoice.');
  }

  const now = new Date().toISOString();
  const today = input.today ?? getTodayIsoDate();

  return database.transaction(
    'rw',
    [
      database.settings,
      database.shops,
      database.medicines,
      database.batches,
      database.invoices,
      database.invoiceItems,
      database.payments,
      database.stockMovements,
    ],
    async () => {
      const settings = await ensureSettingsInitialized(database);
      const shop = await database.shops.get(input.shopId);
      if (!shop || !shop.isActive) {
        throw new Error('Selected shop was not found.');
      }

      // Aggregate requested deduction per batch so duplicate lines cannot bypass stock check
      const requestedPerBatch = new Map<number, number>();
      for (const item of input.items) {
        const current = requestedPerBatch.get(item.batchId) ?? 0;
        requestedPerBatch.set(item.batchId, current + item.qty + item.bonusQty);
      }

      const resolvedLines: Array<{
        medicine: Medicine;
        batch: Batch;
        qty: number;
        bonusQty: number;
      }> = [];

      for (const item of input.items) {
        const medicine = await database.medicines.get(item.medicineId);
        if (!medicine) throw new Error('A selected medicine no longer exists.');
        const batch = await database.batches.get(item.batchId);
        if (!batch || batch.medicineId !== medicine.id) {
          throw new Error(`Batch not found for ${medicine.name}.`);
        }

        const check = validateBatchForSale({
          expiryDate: batch.expiryDate,
          stockQty: batch.stockQty,
          qty: item.qty,
          bonusQty: item.bonusQty,
          today,
        });
        if (!check.valid) {
          throw new Error(`${medicine.name} (${batch.batchNo}): ${check.reason}`);
        }

        const totalForBatch = requestedPerBatch.get(item.batchId) ?? 0;
        if (totalForBatch > batch.stockQty) {
          throw new Error(
            `${medicine.name} (${batch.batchNo}): Not enough stock. Available: ${batch.stockQty}, total needed: ${totalForBatch}.`
          );
        }

        resolvedLines.push({ medicine, batch, qty: item.qty, bonusQty: item.bonusQty });
      }

      const totals = calculateInvoiceTotals({
        items: resolvedLines.map((l) => ({
          qty: l.qty,
          bonusQty: l.bonusQty,
          tpPaisa: l.medicine.tpPaisa,
          vatPerUnitPaisa: l.medicine.vatPerUnitPaisa,
        })),
        discountBps: input.discountBps,
        paidPaisa: input.paidPaisa,
        previousDuePaisa: shop.currentDuePaisa,
      });

      const seqNumber = settings.nextInvoiceSeq;
      const invoiceNo = formatInvoiceNo(settings.invoicePrefix, seqNumber);

      const invoiceData: Invoice = {
        invoiceNo,
        seqNumber,
        status: 'active',
        createdAt: now,

        shopId: shop.id!,
        shopCode: shop.code,
        shopName: shop.name,
        shopAddress: shop.address,
        shopPhone: shop.phone,
        shopTerritory: shop.territory,

        companyName: settings.companyName,
        companyAddress: settings.companyAddress,
        companyPhone: settings.companyPhone,
        depotName: settings.depotName,
        srName: settings.srName,
        srPhone: settings.srPhone,
        returnPolicy: settings.returnPolicy,

        tpTotalPaisa: totals.tpTotalPaisa,
        vatTotalPaisa: totals.vatTotalPaisa,
        subtotalPaisa: totals.subtotalPaisa,
        discountBps: totals.discountBps,
        discountPaisa: totals.discountPaisa,
        netBeforeRoundPaisa: totals.netBeforeRoundPaisa,
        roundingDiffPaisa: totals.roundingDiffPaisa,
        payablePaisa: totals.payablePaisa,
        paidPaisa: totals.paidPaisa,
        invoiceDuePaisa: totals.invoiceDuePaisa,
        previousDuePaisa: totals.previousDuePaisa,
        totalDuePaisa: totals.totalDuePaisa,
      };

      const invoiceId = await database.invoices.add(invoiceData);
      invoiceData.id = invoiceId;

      const savedItems: InvoiceItem[] = [];
      // Track running stock per batch in case multiple invoice lines reference the same batch
      const runningStock = new Map<number, number>();

      for (let i = 0; i < resolvedLines.length; i++) {
        const line = resolvedLines[i];
        const calc = totals.lines[i];
        const batchId = line.batch.id!;
        const startStock = runningStock.get(batchId) ?? line.batch.stockQty;

        const afterSale = startStock - line.qty;
        if (line.qty > 0) {
          await database.stockMovements.add({
            medicineId: line.medicine.id!,
            batchId,
            type: 'sale',
            qtyChange: -line.qty,
            balanceAfter: afterSale,
            invoiceId,
            note: `Invoice ${invoiceNo}`,
            createdAt: now,
          });
        }

        const afterBonus = afterSale - line.bonusQty;
        if (line.bonusQty > 0) {
          await database.stockMovements.add({
            medicineId: line.medicine.id!,
            batchId,
            type: 'bonus',
            qtyChange: -line.bonusQty,
            balanceAfter: afterBonus,
            invoiceId,
            note: `Bonus on ${invoiceNo}`,
            createdAt: now,
          });
        }

        runningStock.set(batchId, afterBonus);
        await database.batches.update(batchId, {
          stockQty: afterBonus,
          updatedAt: now,
        });

        const itemRecord: InvoiceItem = {
          invoiceId,
          medicineId: line.medicine.id!,
          batchId,
          medicineName: line.medicine.name,
          packSize: line.medicine.packSize,
          batchNo: line.batch.batchNo,
          expiryDate: line.batch.expiryDate,
          qty: line.qty,
          bonusQty: line.bonusQty,
          tpPaisa: calc.tpPaisa,
          vatPerUnitPaisa: calc.vatPerUnitPaisa,
          tpValuePaisa: calc.tpValuePaisa,
          vatTotalPaisa: calc.vatTotalPaisa,
          lineTotalPaisa: calc.lineTotalPaisa,
        };
        itemRecord.id = await database.invoiceItems.add(itemRecord);
        savedItems.push(itemRecord);
      }

      if (input.paidPaisa > 0) {
        await database.payments.add({
          shopId: shop.id!,
          invoiceId,
          amountPaisa: input.paidPaisa,
          method: input.paymentMethod ?? 'cash',
          note: input.paymentNote?.trim() || `Paid with ${invoiceNo}`,
          isReversed: false,
          paidAt: now,
          createdAt: now,
        });
      }

      await database.shops.update(shop.id!, {
        currentDuePaisa: totals.totalDuePaisa,
        updatedAt: now,
      });

      await database.settings.update(1, {
        nextInvoiceSeq: seqNumber + 1,
        updatedAt: now,
      });

      return { invoice: invoiceData, items: savedItems };
    }
  );
}

export async function cancelInvoiceAtomic(
  invoiceId: number,
  reason: string,
  database: MedSlipDatabase = db
): Promise<Invoice> {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new Error('A cancellation reason is required.');
  }

  const now = new Date().toISOString();

  return database.transaction(
    'rw',
    [
      database.invoices,
      database.invoiceItems,
      database.batches,
      database.shops,
      database.payments,
      database.stockMovements,
    ],
    async () => {
      const invoice = await database.invoices.get(invoiceId);
      if (!invoice) throw new Error('Invoice not found.');
      if (invoice.status === 'cancelled') {
        throw new Error('This invoice is already cancelled.');
      }

      const items = await database.invoiceItems.where('invoiceId').equals(invoiceId).toArray();
      const runningStock = new Map<number, number>();

      for (const item of items) {
        const restoreQty = item.qty + item.bonusQty;
        if (restoreQty <= 0) continue;

        let currentStock = runningStock.get(item.batchId);
        if (currentStock === undefined) {
          const batch = await database.batches.get(item.batchId);
          currentStock = batch?.stockQty ?? 0;
        }
        const nextStock = currentStock + restoreQty;
        runningStock.set(item.batchId, nextStock);

        await database.batches.update(item.batchId, {
          stockQty: nextStock,
          updatedAt: now,
        });

        await database.stockMovements.add({
          medicineId: item.medicineId,
          batchId: item.batchId,
          type: 'cancel_restore',
          qtyChange: restoreQty,
          balanceAfter: nextStock,
          invoiceId,
          note: `Cancelled ${invoice.invoiceNo}: ${trimmedReason}`,
          createdAt: now,
        });
      }

      const linkedPayments = await database.payments
        .where('invoiceId')
        .equals(invoiceId)
        .toArray();
      for (const payment of linkedPayments) {
        if (!payment.isReversed && payment.id !== undefined) {
          await database.payments.update(payment.id, { isReversed: true });
        }
      }

      const shop = await database.shops.get(invoice.shopId);
      if (shop && shop.id !== undefined) {
        await database.shops.update(shop.id, {
          currentDuePaisa: shop.currentDuePaisa - invoice.invoiceDuePaisa,
          updatedAt: now,
        });
      }

      const updatedInvoice: Invoice = {
        ...invoice,
        status: 'cancelled',
        cancelReason: trimmedReason,
        cancelledAt: now,
      };
      await database.invoices.put(updatedInvoice);
      return updatedInvoice;
    }
  );
}

export async function collectPaymentAtomic(
  input: {
    shopId: number;
    amountPaisa: number;
    method: PaymentMethod;
    note?: string;
    paidAt?: string;
  },
  database: MedSlipDatabase = db
): Promise<Payment> {
  if (!Number.isSafeInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const now = new Date().toISOString();
  const paidAt = input.paidAt ?? now;

  return database.transaction('rw', [database.shops, database.payments], async () => {
    const shop = await database.shops.get(input.shopId);
    if (!shop || shop.id === undefined) {
      throw new Error('Shop not found.');
    }

    const payment: Payment = {
      shopId: shop.id,
      amountPaisa: input.amountPaisa,
      method: input.method,
      note: input.note?.trim() || undefined,
      isReversed: false,
      paidAt,
      createdAt: now,
    };
    payment.id = await database.payments.add(payment);

    await database.shops.update(shop.id, {
      currentDuePaisa: shop.currentDuePaisa - input.amountPaisa,
      updatedAt: now,
    });

    return payment;
  });
}

export async function saveShopAtomic(
  input: {
    id?: number;
    code: string;
    name: string;
    address: string;
    phone: string;
    territory: string;
    openingDuePaisa: number;
  },
  database: MedSlipDatabase = db
): Promise<number> {
  const now = new Date().toISOString();
  if (input.id !== undefined) {
    return database.transaction('rw', database.shops, async () => {
      const existing = await database.shops.get(input.id!);
      if (!existing) throw new Error('Shop not found.');
      const openingDelta = input.openingDuePaisa - existing.openingDuePaisa;
      await database.shops.update(input.id!, {
        code: input.code.trim(),
        name: input.name.trim(),
        address: input.address.trim(),
        phone: input.phone.trim(),
        territory: input.territory.trim(),
        openingDuePaisa: input.openingDuePaisa,
        currentDuePaisa: existing.currentDuePaisa + openingDelta,
        updatedAt: now,
      });
      return input.id!;
    });
  }

  return database.shops.add({
    code: input.code.trim(),
    name: input.name.trim(),
    address: input.address.trim(),
    phone: input.phone.trim(),
    territory: input.territory.trim(),
    openingDuePaisa: input.openingDuePaisa,
    currentDuePaisa: input.openingDuePaisa,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
}
