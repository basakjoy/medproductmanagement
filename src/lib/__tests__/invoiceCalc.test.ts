import { describe, expect, it } from 'vitest';
import {
  amountInWordsBdt,
  bpsToPercentString,
  formatBdt,
  paisaToTakaString,
  percentToBps,
  roundToWholeTakaPaisa,
  takaToPaisa,
} from '../money';
import { calculateInvoiceTotals, calculateLineItem, validateBatchForSale } from '../invoiceCalc';

describe('money helpers (integer paisa)', () => {
  it('converts taka strings to exact integer paisa without float drift', () => {
    expect(takaToPaisa('224.89')).toBe(22489);
    expect(takaToPaisa('39.13')).toBe(3913);
    expect(takaToPaisa('1,320.10')).toBe(132010);
    expect(takaToPaisa('0')).toBe(0);
    expect(takaToPaisa('12')).toBe(1200);
    expect(takaToPaisa(224.89)).toBe(22489);
  });

  it('formats paisa back to BDT strings with Bangladeshi grouping', () => {
    expect(paisaToTakaString(126730)).toBe('1267.30');
    expect(formatBdt(126700)).toBe('৳ 1,267.00');
    expect(formatBdt(126700, { decimals: false })).toBe('৳ 1,267');
    expect(formatBdt(12345678)).toBe('৳ 1,23,456.78');
    expect(formatBdt(-30)).toBe('-৳ 0.30');
  });

  it('converts percent to basis points and back', () => {
    expect(percentToBps('4')).toBe(400);
    expect(percentToBps('2.5')).toBe(250);
    expect(percentToBps('0.25')).toBe(25);
    expect(bpsToPercentString(400)).toBe('4');
    expect(bpsToPercentString(250)).toBe('2.5');
  });

  it('rounds to whole taka and computes exact rounding difference', () => {
    expect(roundToWholeTakaPaisa(126730)).toEqual({
      roundedPaisa: 126700,
      roundingDiffPaisa: -30,
    });
    expect(roundToWholeTakaPaisa(126750)).toEqual({
      roundedPaisa: 126800,
      roundingDiffPaisa: 50,
    });
    expect(roundToWholeTakaPaisa(126700)).toEqual({
      roundedPaisa: 126700,
      roundingDiffPaisa: 0,
    });
  });

  it('converts BDT amounts into Bangladeshi words', () => {
    expect(amountInWordsBdt(126700)).toBe(
      'One Thousand Two Hundred Sixty Seven Taka Only'
    );
    expect(amountInWordsBdt(12500000)).toBe('One Lakh Twenty Five Thousand Taka Only');
    expect(amountInWordsBdt(0)).toBe('Zero Taka Only');
  });
});

describe('invoice calculation engine', () => {
  it('matches the exact required test case (TP 224.89, qty 5, VAT 195.65, 4% discount)', () => {
    const result = calculateInvoiceTotals({
      items: [
        {
          qty: 5,
          bonusQty: 0,
          tpPaisa: takaToPaisa('224.89'),
          vatPerUnitPaisa: takaToPaisa('39.13'), // 39.13 * 5 = 195.65
        },
      ],
      discountBps: percentToBps('4'),
      paidPaisa: 0,
      previousDuePaisa: 0,
    });

    expect(result.tpTotalPaisa).toBe(112445); // 1,124.45
    expect(result.vatTotalPaisa).toBe(19565); // 195.65
    expect(result.subtotalPaisa).toBe(132010); // 1,320.10
    expect(result.discountPaisa).toBe(5280); // 52.80
    expect(result.netBeforeRoundPaisa).toBe(126730); // 1,267.30
    expect(result.payablePaisa).toBe(126700); // 1,267.00
    expect(result.roundingDiffPaisa).toBe(-30); // -0.30
    expect(result.invoiceDuePaisa).toBe(126700);
    expect(result.totalDuePaisa).toBe(126700);
  });

  it('does not charge bonus quantity but includes it in stock deduction', () => {
    const line = calculateLineItem({
      qty: 10,
      bonusQty: 2,
      tpPaisa: 10000, // 100.00
      vatPerUnitPaisa: 1500, // 15.00
    });

    expect(line.tpValuePaisa).toBe(100000);
    expect(line.vatTotalPaisa).toBe(15000);
    expect(line.lineTotalPaisa).toBe(115000);
    expect(line.totalStockDeduction).toBe(12);
  });

  it('calculates total due = previous due + payable - paid', () => {
    const result = calculateInvoiceTotals({
      items: [
        {
          qty: 5,
          bonusQty: 1,
          tpPaisa: 22489,
          vatPerUnitPaisa: 3913,
        },
      ],
      discountBps: 400,
      paidPaisa: 50000, // 500.00
      previousDuePaisa: 20000, // 200.00
    });

    expect(result.payablePaisa).toBe(126700);
    expect(result.invoiceDuePaisa).toBe(76700); // 1,267 - 500
    expect(result.totalDuePaisa).toBe(96700); // 200 + 1,267 - 500
  });
});

describe('batch validation rules', () => {
  it('blocks expired batches', () => {
    const res = validateBatchForSale({
      expiryDate: '2026-12-23',
      stockQty: 50,
      qty: 5,
      bonusQty: 0,
      today: '2026-12-24',
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('expired');
  });

  it('blocks sales where qty + bonus exceeds available stock', () => {
    const res = validateBatchForSale({
      expiryDate: '2027-06-30',
      stockQty: 10,
      qty: 9,
      bonusQty: 2,
      today: '2026-12-24',
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('Not enough stock');
  });

  it('allows valid non-expired batch within stock', () => {
    const res = validateBatchForSale({
      expiryDate: '2027-06-30',
      stockQty: 10,
      qty: 8,
      bonusQty: 2,
      today: '2026-12-24',
    });
    expect(res.valid).toBe(true);
  });
});
