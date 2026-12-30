import { describe, expect, it } from 'vitest';
import { createWeeklyReportCsv, getIsoWeekRange } from '../weeklyReport';

describe('weekly report helpers', () => {
  it('gets the Monday-to-Sunday range for dates at the start and end of a week', () => {
    expect(getIsoWeekRange('2026-12-30')).toEqual({
      startDate: '2026-12-28',
      endDate: '2027-01-03',
    });
    expect(getIsoWeekRange('2027-01-03')).toEqual({
      startDate: '2026-12-28',
      endDate: '2027-01-03',
    });
  });

  it('exports weekly summary and safely escapes invoice data', () => {
    const csv = createWeeklyReportCsv({
      companyName: 'Inter Agro BD Ltd.',
      depotName: 'Dhaka Depot',
      generatedAt: '30/12/2026, 17:00:00',
      startDate: '2026-12-28',
      endDate: '2027-01-03',
      invoiceCount: 1,
      salesPaisa: 12345,
      discountPaisa: 500,
      collectedPaisa: 10000,
      days: [
        {
          date: '2026-12-28',
          invoiceCount: 1,
          salesPaisa: 12345,
          discountPaisa: 500,
          collectedPaisa: 10000,
        },
      ],
      invoices: [
        {
          date: '2026-12-28',
          invoiceNo: 'INV-1',
          shopCode: 'S-1',
          shopName: '=Example, "Shop"',
          payablePaisa: 12345,
          discountPaisa: 500,
          totalDuePaisa: 2345,
        },
      ],
    });

    expect(csv).toContain('Inter Agro BD Ltd.');
    expect(csv).toContain('Generated on,"30/12/2026, 17:00:00"');
    expect(csv).toContain('Invoice payables after discounts,123.45,BDT');
    expect(csv).toContain('WEEK TOTAL');
    expect(csv).toContain("'=Example, \"\"Shop\"\"\"");
    expect(csv).toContain('INV-1');
  });
});
