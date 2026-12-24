import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MedSlipDatabase, ensureSettingsInitialized } from '../database';
import {
  addMedicineWithBatch,
  cancelInvoiceAtomic,
  collectPaymentAtomic,
  createInvoiceAtomic,
  saveShopAtomic,
} from '../operations';
import {
  exportBackupPayload,
  hashPin,
  isBackupOverdue,
  restoreBackupAtomic,
  validateAndParseBackup,
  verifyPin,
} from '../../lib/storageSafety';
import { percentToBps, takaToPaisa } from '../../lib/money';

let testDb: MedSlipDatabase;
let dbCounter = 0;

beforeEach(async () => {
  dbCounter += 1;
  testDb = new MedSlipDatabase(`MedSlipTest_${Date.now()}_${dbCounter}`);
  await ensureSettingsInitialized(testDb);
});

afterEach(async () => {
  await testDb.delete();
});

describe('Dexie atomic operations', () => {
  it('creates sequential invoices, matches test case, deducts qty + bonus, and updates due', async () => {
    const { medicineId, batchId } = await addMedicineWithBatch(
      {
        name: 'Test Med 500mg',
        packSize: "10×10's",
        tpPaisa: takaToPaisa('224.89'),
        vatPerUnitPaisa: takaToPaisa('39.13'), // 39.13 * 5 = 195.65
        batchNo: 'B-101',
        expiryDate: '2028-06-30',
        stockQty: 20,
      },
      testDb
    );

    const shopId = await saveShopAtomic(
      {
        code: 'SH-001',
        name: 'Shifa Pharmacy',
        address: 'Mirpur 10, Dhaka',
        phone: '01700000001',
        territory: 'Mirpur',
        openingDuePaisa: 20000, // 200.00
      },
      testDb
    );

    const created = await createInvoiceAtomic(
      {
        shopId,
        items: [{ medicineId, batchId, qty: 5, bonusQty: 1 }],
        discountBps: percentToBps('4'),
        paidPaisa: 50000, // 500.00
        paymentMethod: 'cash',
        today: '2026-12-24',
      },
      testDb
    );

    expect(created.invoice.seqNumber).toBe(1);
    expect(created.invoice.invoiceNo).toMatch(/-0001$/);
    expect(created.invoice.subtotalPaisa).toBe(132010); // 1,320.10
    expect(created.invoice.discountPaisa).toBe(5280); // 52.80
    expect(created.invoice.netBeforeRoundPaisa).toBe(126730); // 1,267.30
    expect(created.invoice.payablePaisa).toBe(126700); // 1,267.00
    expect(created.invoice.roundingDiffPaisa).toBe(-30); // -0.30
    expect(created.invoice.previousDuePaisa).toBe(20000);
    expect(created.invoice.totalDuePaisa).toBe(96700); // 200 + 1267 - 500

    const batch = await testDb.batches.get(batchId);
    expect(batch?.stockQty).toBe(14); // 20 - (5 + 1)

    const shop = await testDb.shops.get(shopId);
    expect(shop?.currentDuePaisa).toBe(96700);

    const payments = await testDb.payments.toArray();
    expect(payments).toHaveLength(1);
    expect(payments[0].amountPaisa).toBe(50000);
    expect(payments[0].isReversed).toBe(false);

    // Second invoice gets sequential number 2
    const second = await createInvoiceAtomic(
      {
        shopId,
        items: [{ medicineId, batchId, qty: 1, bonusQty: 0 }],
        discountBps: 0,
        paidPaisa: 0,
        today: '2026-12-24',
      },
      testDb
    );
    expect(second.invoice.seqNumber).toBe(2);
    expect(second.invoice.invoiceNo).toMatch(/-0002$/);
  });

  it('blocks expired batches and leaves DB unchanged', async () => {
    const { medicineId, batchId } = await addMedicineWithBatch(
      {
        name: 'Old Med',
        packSize: "10×10's",
        tpPaisa: 10000,
        vatPerUnitPaisa: 1000,
        batchNo: 'EXP-01',
        expiryDate: '2026-12-01',
        stockQty: 15,
      },
      testDb
    );
    const shopId = await saveShopAtomic(
      {
        code: 'SH-002',
        name: 'Amina Medical',
        address: 'Dhanmondi',
        phone: '01700000002',
        territory: 'Dhanmondi',
        openingDuePaisa: 0,
      },
      testDb
    );

    await expect(
      createInvoiceAtomic(
        {
          shopId,
          items: [{ medicineId, batchId, qty: 2, bonusQty: 0 }],
          discountBps: 0,
          paidPaisa: 0,
          today: '2026-12-24',
        },
        testDb
      )
    ).rejects.toThrow(/expired/i);

    const settings = await testDb.settings.get(1);
    expect(settings?.nextInvoiceSeq).toBe(1);
    const batch = await testDb.batches.get(batchId);
    expect(batch?.stockQty).toBe(15);
  });

  it('blocks duplicate invoice lines that together exceed batch stock', async () => {
    const { medicineId, batchId } = await addMedicineWithBatch(
      {
        name: 'Low Stock Med',
        packSize: '100 ml',
        tpPaisa: 5000,
        vatPerUnitPaisa: 500,
        batchNo: 'LS-1',
        expiryDate: '2028-01-01',
        stockQty: 10,
      },
      testDb
    );
    const shopId = await saveShopAtomic(
      {
        code: 'SH-003',
        name: 'City Pharmacy',
        address: 'Uttara',
        phone: '01700000003',
        territory: 'Uttara',
        openingDuePaisa: 0,
      },
      testDb
    );

    await expect(
      createInvoiceAtomic(
        {
          shopId,
          items: [
            { medicineId, batchId, qty: 6, bonusQty: 0 },
            { medicineId, batchId, qty: 4, bonusQty: 1 },
          ],
          discountBps: 0,
          paidPaisa: 0,
          today: '2026-12-24',
        },
        testDb
      )
    ).rejects.toThrow(/Not enough stock/i);
  });

  it('cancels an invoice with reason, restoring stock, reversing payment, and restoring shop due', async () => {
    const { medicineId, batchId } = await addMedicineWithBatch(
      {
        name: 'Cancel Test Med',
        packSize: "10×10's",
        tpPaisa: 10000,
        vatPerUnitPaisa: 1500,
        batchNo: 'C-1',
        expiryDate: '2028-01-01',
        stockQty: 10,
      },
      testDb
    );
    const shopId = await saveShopAtomic(
      {
        code: 'SH-004',
        name: 'Popular Pharma',
        address: 'Gulshan',
        phone: '01700000004',
        territory: 'Gulshan',
        openingDuePaisa: 5000,
      },
      testDb
    );

    const created = await createInvoiceAtomic(
      {
        shopId,
        items: [{ medicineId, batchId, qty: 3, bonusQty: 1 }],
        discountBps: 0,
        paidPaisa: 10000,
        today: '2026-12-24',
      },
      testDb
    );

    await expect(cancelInvoiceAtomic(created.invoice.id!, '   ', testDb)).rejects.toThrow(
      /reason is required/i
    );

    const cancelled = await cancelInvoiceAtomic(created.invoice.id!, 'Wrong shop selected', testDb);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('Wrong shop selected');

    const batchAfter = await testDb.batches.get(batchId);
    expect(batchAfter?.stockQty).toBe(10);

    const shopAfter = await testDb.shops.get(shopId);
    expect(shopAfter?.currentDuePaisa).toBe(5000);

    const payments = await testDb.payments.toArray();
    expect(payments[0].isReversed).toBe(true);

    await expect(
      cancelInvoiceAtomic(created.invoice.id!, 'Cancel again', testDb)
    ).rejects.toThrow(/already cancelled/i);
  });

  it('collects standalone payment and updates shop due', async () => {
    const shopId = await saveShopAtomic(
      {
        code: 'SH-005',
        name: 'Care Plus',
        address: 'Banani',
        phone: '01700000005',
        territory: 'Banani',
        openingDuePaisa: 100000,
      },
      testDb
    );

    await collectPaymentAtomic(
      { shopId, amountPaisa: 35000, method: 'bkash', note: 'Trx123' },
      testDb
    );

    const shop = await testDb.shops.get(shopId);
    expect(shop?.currentDuePaisa).toBe(65000);
  });
});

describe('backup, restore, reminder, and PIN safety', () => {
  it('round-trips backup JSON and restores all data accurately', async () => {
    await addMedicineWithBatch(
      {
        name: 'Backup Med',
        packSize: '10s',
        tpPaisa: 1200,
        vatPerUnitPaisa: 180,
        batchNo: 'BK-1',
        expiryDate: '2029-01-01',
        stockQty: 50,
      },
      testDb
    );
    await saveShopAtomic(
      {
        code: 'SH-B1',
        name: 'Backup Shop',
        address: 'Motijheel',
        phone: '01711111111',
        territory: 'Motijheel',
        openingDuePaisa: 45000,
      },
      testDb
    );

    const payload = await exportBackupPayload(testDb);
    const json = JSON.stringify(payload);
    const parsed = validateAndParseBackup(json);

    // Wipe database and restore
    await testDb.medicines.clear();
    await testDb.batches.clear();
    await testDb.shops.clear();
    expect(await testDb.shops.count()).toBe(0);

    await restoreBackupAtomic(parsed, testDb);
    expect(await testDb.medicines.count()).toBe(1);
    expect(await testDb.batches.count()).toBe(1);
    expect(await testDb.shops.count()).toBe(1);
    const restoredShop = (await testDb.shops.toArray())[0];
    expect(restoredShop.currentDuePaisa).toBe(45000);
  });

  it('detects overdue backup after 7 days', () => {
    const now = Date.parse('2026-12-24T12:00:00Z');
    expect(isBackupOverdue(null, 7, now)).toBe(true);
    expect(isBackupOverdue('2026-12-16T11:59:59Z', 7, now)).toBe(true);
    expect(isBackupOverdue('2026-12-20T12:00:00Z', 7, now)).toBe(false);
  });

  it('hashes and verifies a 4-digit PIN without storing plaintext', async () => {
    const hash = await hashPin('2468');
    expect(hash).not.toBe('2468');
    expect(hash.length).toBe(64);
    expect(await verifyPin('2468', hash)).toBe(true);
    expect(await verifyPin('1111', hash)).toBe(false);
  });
});
