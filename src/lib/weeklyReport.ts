export interface WeeklyReportDay {
  date: string;
  invoiceCount: number;
  salesPaisa: number;
  discountPaisa: number;
  collectedPaisa: number;
}

export interface WeeklyReportInvoice {
  date: string;
  invoiceNo: string;
  shopCode: string;
  shopName: string;
  payablePaisa: number;
  discountPaisa: number;
  totalDuePaisa: number;
}

export interface WeeklyReportData {
  companyName: string;
  depotName: string;
  generatedAt: string;
  startDate: string;
  endDate: string;
  invoiceCount: number;
  salesPaisa: number;
  discountPaisa: number;
  collectedPaisa: number;
  days: WeeklyReportDay[];
  invoices: WeeklyReportInvoice[];
}

export function getIsoWeekRange(anchorDate: string): { startDate: string; endDate: string } {
  const date = new Date(`${anchorDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid report date: ${anchorDate}`);
  }

  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  const startDate = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 6);
  return { startDate, endDate: date.toISOString().slice(0, 10) };
}

function escapeCsvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function formatPaisa(paisa: number): string {
  return (paisa / 100).toFixed(2);
}

export function createWeeklyReportCsv(report: WeeklyReportData): string {
  const rows: Array<Array<string | number>> = [
    [report.companyName],
    ['WEEKLY SALES REPORT'],
    ['Depot', report.depotName || '-'],
    ['Reporting period', `${report.startDate} to ${report.endDate}`],
    ['Generated on', report.generatedAt],
    [],
    ['WEEKLY SUMMARY'],
    ['Metric', 'Value', 'Unit'],
    ['Active invoices', report.invoiceCount, 'invoices'],
    ['Invoice payables after discounts', formatPaisa(report.salesPaisa), 'BDT'],
    ['Discounts', formatPaisa(report.discountPaisa), 'BDT'],
    ['Collections received', formatPaisa(report.collectedPaisa), 'BDT'],
    [],
    ['Definitions'],
    ['Invoice payables', 'Total payable amount on active invoices created during the reporting week.'],
    ['Collections received', 'Valid payments received during the reporting week; reversed payments are excluded.'],
    [],
    ['DAILY BREAKDOWN'],
    [
      'Date',
      'Day',
      'Invoice Count',
      'Invoice Payables (BDT)',
      'Discounts (BDT)',
      'Collections Received (BDT)',
    ],
    ...report.days.map((day) => [
      day.date,
      new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
        new Date(`${day.date}T00:00:00.000Z`)
      ),
      day.invoiceCount,
      formatPaisa(day.salesPaisa),
      formatPaisa(day.discountPaisa),
      formatPaisa(day.collectedPaisa),
    ]),
    [
      'WEEK TOTAL',
      '',
      report.invoiceCount,
      formatPaisa(report.salesPaisa),
      formatPaisa(report.discountPaisa),
      formatPaisa(report.collectedPaisa),
    ],
    [],
    ['INVOICE DETAILS'],
    [
      'Date',
      'Invoice No.',
      'Customer Code',
      'Customer Name',
      'Payable (BDT)',
      'Discount (BDT)',
      'Total Due at Invoice (BDT)',
    ],
    ...report.invoices.map((invoice) => [
      invoice.date,
      invoice.invoiceNo,
      invoice.shopCode,
      invoice.shopName,
      formatPaisa(invoice.payablePaisa),
      formatPaisa(invoice.discountPaisa),
      formatPaisa(invoice.totalDuePaisa),
    ]),
    [
      'WEEK TOTAL',
      '',
      '',
      '',
      formatPaisa(report.salesPaisa),
      formatPaisa(report.discountPaisa),
      '',
    ],
  ];

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}
