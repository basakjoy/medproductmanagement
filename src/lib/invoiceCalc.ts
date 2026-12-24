import { assertSafeInteger, roundToWholeTakaPaisa } from './money';

export interface InvoiceLineInput {
  qty: number;
  bonusQty: number;
  tpPaisa: number;
  vatPerUnitPaisa: number;
}

export interface InvoiceLineCalculation {
  qty: number;
  bonusQty: number;
  tpPaisa: number;
  vatPerUnitPaisa: number;
  tpValuePaisa: number;
  vatTotalPaisa: number;
  lineTotalPaisa: number;
  totalStockDeduction: number;
}

export interface InvoiceTotalsInput {
  items: InvoiceLineInput[];
  /** Discount percentage in basis points (1% = 100 bps, e.g. 4% = 400). */
  discountBps: number;
  /** Cash/payment collected immediately in integer paisa. */
  paidPaisa: number;
  /** Shop's previous due balance in integer paisa. */
  previousDuePaisa: number;
}

export interface InvoiceTotalsCalculation {
  lines: InvoiceLineCalculation[];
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
}

export function calculateLineItem(input: InvoiceLineInput): InvoiceLineCalculation {
  assertSafeInteger(input.qty, 'qty');
  assertSafeInteger(input.bonusQty, 'bonusQty');
  assertSafeInteger(input.tpPaisa, 'tpPaisa');
  assertSafeInteger(input.vatPerUnitPaisa, 'vatPerUnitPaisa');

  if (input.qty < 0) throw new Error('Quantity cannot be negative');
  if (input.bonusQty < 0) throw new Error('Bonus quantity cannot be negative');
  if (input.tpPaisa < 0) throw new Error('TP cannot be negative');
  if (input.vatPerUnitPaisa < 0) throw new Error('VAT cannot be negative');

  const tpValuePaisa = input.tpPaisa * input.qty;
  const vatTotalPaisa = input.vatPerUnitPaisa * input.qty;
  const lineTotalPaisa = tpValuePaisa + vatTotalPaisa;

  return {
    qty: input.qty,
    bonusQty: input.bonusQty,
    tpPaisa: input.tpPaisa,
    vatPerUnitPaisa: input.vatPerUnitPaisa,
    tpValuePaisa,
    vatTotalPaisa,
    lineTotalPaisa,
    totalStockDeduction: input.qty + input.bonusQty,
  };
}

/**
 * Calculates full invoice totals using integer paisa only.
 *
 * Rules:
 * - TP value = TP × qty
 * - Line subtotal = TP value + VAT (bonus qty is NOT charged)
 * - Discount = round(subtotal × discountBps / 10000)
 * - Net before rounding = subtotal - discount
 * - Payable = rounded to nearest whole taka (multiple of 100 paisa)
 * - Rounding diff = payable - netBeforeRound
 * - Total due = previousDue + payable - paid
 */
export function calculateInvoiceTotals(input: InvoiceTotalsInput): InvoiceTotalsCalculation {
  assertSafeInteger(input.discountBps, 'discountBps');
  assertSafeInteger(input.paidPaisa, 'paidPaisa');
  assertSafeInteger(input.previousDuePaisa, 'previousDuePaisa');

  if (input.discountBps < 0 || input.discountBps > 10000) {
    throw new Error('Discount percent must be between 0% and 100%');
  }
  if (input.paidPaisa < 0) {
    throw new Error('Paid amount cannot be negative');
  }

  const lines = input.items.map(calculateLineItem);
  const tpTotalPaisa = lines.reduce((sum, l) => sum + l.tpValuePaisa, 0);
  const vatTotalPaisa = lines.reduce((sum, l) => sum + l.vatTotalPaisa, 0);
  const subtotalPaisa = tpTotalPaisa + vatTotalPaisa;

  const discountPaisa = Math.round((subtotalPaisa * input.discountBps) / 10000);
  const netBeforeRoundPaisa = subtotalPaisa - discountPaisa;

  const { roundedPaisa: payablePaisa, roundingDiffPaisa } =
    roundToWholeTakaPaisa(netBeforeRoundPaisa);

  const invoiceDuePaisa = payablePaisa - input.paidPaisa;
  const totalDuePaisa = input.previousDuePaisa + payablePaisa - input.paidPaisa;

  return {
    lines,
    tpTotalPaisa,
    vatTotalPaisa,
    subtotalPaisa,
    discountBps: input.discountBps,
    discountPaisa,
    netBeforeRoundPaisa,
    roundingDiffPaisa,
    payablePaisa,
    paidPaisa: input.paidPaisa,
    invoiceDuePaisa,
    previousDuePaisa: input.previousDuePaisa,
    totalDuePaisa,
  };
}

export interface BatchSaleValidationInput {
  expiryDate: string; // YYYY-MM-DD
  stockQty: number;
  qty: number;
  bonusQty: number;
  today?: string; // YYYY-MM-DD
}

export interface BatchSaleValidationResult {
  valid: boolean;
  reason?: string;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isBatchExpired(expiryDate: string, today: string = getTodayIsoDate()): boolean {
  return expiryDate < today;
}

export function validateBatchForSale(input: BatchSaleValidationInput): BatchSaleValidationResult {
  const today = input.today ?? getTodayIsoDate();

  if (isBatchExpired(input.expiryDate, today)) {
    return {
      valid: false,
      reason: `Batch expired on ${input.expiryDate}. Cannot sell expired medicine.`,
    };
  }
  if (!Number.isSafeInteger(input.qty) || input.qty < 0) {
    return { valid: false, reason: 'Quantity must be a whole number (0 or more).' };
  }
  if (!Number.isSafeInteger(input.bonusQty) || input.bonusQty < 0) {
    return { valid: false, reason: 'Bonus quantity must be a whole number (0 or more).' };
  }

  const totalNeeded = input.qty + input.bonusQty;
  if (totalNeeded <= 0) {
    return { valid: false, reason: 'Enter quantity or bonus quantity greater than 0.' };
  }
  if (totalNeeded > input.stockQty) {
    return {
      valid: false,
      reason: `Not enough stock. Available: ${input.stockQty}, needed: ${totalNeeded} (qty + bonus).`,
    };
  }

  return { valid: true };
}
