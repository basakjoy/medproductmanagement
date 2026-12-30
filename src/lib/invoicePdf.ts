import { GState, jsPDF } from 'jspdf';
import type { Invoice, InvoiceItem, PrintFormat } from '../db/types';
import { amountInWordsBdt, bpsToPercentString, formatBdt } from './money';

type RGB = [number, number, number];
const BLUE: RGB = [31, 78, 121];
const GREEN: RGB = [0, 128, 96];
const INK: RGB = [30, 41, 59];
const MUTED: RGB = [100, 116, 139];
const RULE: RGB = [203, 213, 225];
const TOTAL_BG: RGB = [238, 243, 248];
const WORDS_BG: RGB = [248, 250, 252];

function formatMoneyPlain(paisa: number, decimals = true): string {
  return formatBdt(paisa, { showSymbol: false, decimals });
}

const assetCache = new Map<string, string | null>();

async function loadImageDataUrl(path: string): Promise<string | null> {
  if (assetCache.has(path)) {
    return assetCache.get(path) ?? null;
  }
  try {
    const response = await fetch(path);
    if (!response.ok) {
      assetCache.set(path, null);
      return null;
    }
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    assetCache.set(path, dataUrl);
    return dataUrl;
  } catch {
    assetCache.set(path, null);
    return null;
  }
}

/** Centered, faint watermark behind the page content. */
function addWatermark(doc: jsPDF, watermark: string, format: PrintFormat): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const size =
    format === '80mm'
      ? Math.min(pageWidth - 22, pageHeight - 28, 56)
      : Math.min(pageWidth - 60, pageHeight - 110, 120);

  const x = (pageWidth - size) / 2;
  const y = (pageHeight - size) / 2;

  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity: format === '80mm' ? 0.06 : 0.08 }));
  doc.addImage(watermark, 'JPEG', x, y, size, size);
  doc.restoreGraphicsState();
}

function addSeal(doc: jsPDF, seal: string, x: number, y: number, size: number): void {
  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity: 0.7 }));
  doc.addImage(seal, 'PNG', x, y, size, size);
  doc.restoreGraphicsState();
}

function renderThermalContent(
  doc: jsPDF,
  invoice: Invoice,
  items: InvoiceItem[],
  seal: string | null,
  drawContent: boolean
): number {
  const left = 4;
  const right = 76;
  const width = right - left; // 72mm
  const mid = 40;
  let y = 7;

  const drawTextLines = (
    text: string,
    x: number,
    maxWidth: number,
    lineHeight: number,
    align: 'left' | 'center' | 'right' = 'left'
  ) => {
    const lines = doc.splitTextToSize(text, maxWidth) as string[];
    if (drawContent) {
      doc.text(lines, x, y, { align });
    }
    y += lines.length * lineHeight;
  };

  // Company header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  drawTextLines(invoice.companyName, mid, width, 4.2, 'center');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  if (invoice.companyAddress) {
    drawTextLines(invoice.companyAddress, mid, width - 2, 3.3, 'center');
  }
  drawTextLines(
    `Depot: ${invoice.depotName || '-'}${invoice.companyPhone ? ` | ${invoice.companyPhone}` : ''}`,
    mid,
    width,
    3.4,
    'center'
  );
  y += 0.8;

  if (invoice.status === 'cancelled') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    if (drawContent) {
      doc.setTextColor(190, 18, 60);
      doc.text('*** CANCELLED ***', mid, y, { align: 'center' });
      doc.setTextColor(0, 0, 0);
    }
    y += 4.2;
    if (invoice.cancelReason) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      drawTextLines(invoice.cancelReason, mid, width, 3.2, 'center');
    }
  }

  if (drawContent) {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(left, y, right, y);
  }
  y += 3.8;

  // Invoice meta
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  if (drawContent) {
    doc.text(`INV: ${invoice.invoiceNo}`, left, y);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  if (drawContent) {
    doc.text(new Date(invoice.createdAt).toLocaleString('en-GB'), right, y, {
      align: 'right',
    });
  }
  y += 3.8;

  doc.setFontSize(7.2);
  drawTextLines(`Shop: ${invoice.shopName} (${invoice.shopCode})`, left, width, 3.4);
  if (invoice.shopAddress) {
    drawTextLines(invoice.shopAddress, left, width, 3.2);
  }
  drawTextLines(
    `Area: ${invoice.shopTerritory || '-'}${invoice.shopPhone ? ` | ${invoice.shopPhone}` : ''}`,
    left,
    width,
    3.3
  );
  drawTextLines(`SMO Name: ${invoice.srName}`, left, width, 3.3);
  drawTextLines(`SMO Phone: ${invoice.srPhone || '-'}`, left, width, 3.3);
  y += 0.6;

  if (drawContent) {
    doc.setLineDashPattern([1, 1], 0);
    doc.line(left, y, right, y);
  }
  y += 3.6;

  // Table header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  if (drawContent) {
    doc.text('Product name', left, y);
    doc.text('Qty', 50, y, { align: 'right' });
    doc.text('Total', right, y, { align: 'right' });
  }
  y += 1.6;
  if (drawContent) {
    doc.setLineDashPattern([], 0);
    doc.line(left, y, right, y);
  }
  y += 3.5;

  // Items
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    const nameLines = doc.splitTextToSize(item.medicineName, 46) as string[];
    if (drawContent) {
      doc.text(nameLines, left, y);
      doc.text(formatMoneyPlain(item.lineTotalPaisa), right, y, { align: 'right' });
    }
    y += nameLines.length * 3.3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    const qtyLabel = `${item.qty}${item.bonusQty > 0 ? `+${item.bonusQty}B` : ''}`;
    const metaText = `TP:${formatMoneyPlain(item.tpPaisa)} VAT:${formatMoneyPlain(item.vatPerUnitPaisa)}`;
    const metaLines = doc.splitTextToSize(metaText, 41) as string[];
    if (drawContent) {
      doc.text(metaLines, left, y);
      doc.text(qtyLabel, 50, y, { align: 'right' });
    }
    y += metaLines.length * 3.1 + 1.2;

    if (drawContent && i < items.length - 1) {
      doc.setDrawColor(190, 190, 190);
      doc.setLineWidth(0.15);
      doc.setLineDashPattern([0.6, 0.8], 0);
      doc.line(left, y - 0.8, right, y - 0.8);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.25);
    }
  }

  y += 0.5;
  if (drawContent) {
    doc.setLineDashPattern([1, 1], 0);
    doc.line(left, y, right, y);
  }
  y += 3.8;

  // Totals
  const addRow = (label: string, val: string, bold = false, highlight = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(highlight ? 8.6 : bold ? 7.8 : 7.3);
    if (highlight && drawContent) {
      doc.setFillColor(241, 245, 249);
      doc.rect(left, y - 3.1, width, 4.6, 'F');
    }
    if (drawContent) {
      doc.text(label, left + (highlight ? 1 : 0), y);
      doc.text(val, right - (highlight ? 1 : 0), y, { align: 'right' });
    }
    y += highlight ? 5 : bold ? 4.1 : 3.6;
  };

  addRow('TP Total', formatMoneyPlain(invoice.tpTotalPaisa));
  addRow('VAT Total', formatMoneyPlain(invoice.vatTotalPaisa));
  addRow('Subtotal', formatMoneyPlain(invoice.subtotalPaisa), true);
  if (invoice.discountPaisa > 0) {
    addRow(
      `Discount (${bpsToPercentString(invoice.discountBps)}%)`,
      `-${formatMoneyPlain(invoice.discountPaisa)}`
    );
  }
  if (invoice.roundingDiffPaisa !== 0) {
    addRow('Rounding', formatMoneyPlain(invoice.roundingDiffPaisa));
  }
  addRow('PAYABLE (BDT)', formatMoneyPlain(invoice.payablePaisa, false), true, true);
  addRow('Paid', formatMoneyPlain(invoice.paidPaisa));
  addRow('Previous Due', formatMoneyPlain(invoice.previousDuePaisa));
  addRow('TOTAL DUE (BDT)', formatMoneyPlain(invoice.totalDuePaisa), true);

  y += 1.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  drawTextLines('Payment: Credit (Pay on Delivery)', left, width, 3.1);
  y += 0.5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  drawTextLines(`In words: ${amountInWordsBdt(invoice.payablePaisa)}`, left, width, 3.1);

  // Signatures with space for seal above the middle line
  y += seal ? 19 : 14;
  if (drawContent) {
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.line(left, y, 25, y);
    doc.line(29, y, 51, y);
    doc.line(55, y, right, y);
    if (seal) {
      addSeal(doc, seal, 31, y - 16, 18);
    }
  }
  y += 3.2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  if (drawContent) {
    doc.text('Receiver Sig.', 14.5, y, { align: 'center' });
    doc.text('Authorized Sig.', 40, y, { align: 'center' });
    doc.text('SMO Signature', 65.5, y, { align: 'center' });
  }
  y += 4.2;

  if (invoice.returnPolicy) {
    if (drawContent) {
      doc.setLineDashPattern([0.8, 0.8], 0);
      doc.setDrawColor(140, 140, 140);
      doc.line(left, y - 1.2, right, y - 1.2);
      doc.setDrawColor(0, 0, 0);
    }
    doc.setFontSize(6.3);
    drawTextLines(invoice.returnPolicy, mid, width, 2.9, 'center');
  }

  return y + 4;
}

export async function generateInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  format: PrintFormat
): Promise<jsPDF> {
  if (format === '80mm') {
    const [watermark, seal] = await Promise.all([
      loadImageDataUrl('/waterMarkofInteragro.jpeg'),
      loadImageDataUrl('/interAgroLtd-removebg.png'),
    ]);

    // First pass: measure exact receipt height so there is zero clipping and no excessive tail
    const measureDoc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, 400],
    });
    const exactHeight = Math.max(120, Math.ceil(renderThermalContent(measureDoc, invoice, items, seal, false)));

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, exactHeight],
    });

    if (watermark) {
      addWatermark(doc, watermark, '80mm');
    }
    renderThermalContent(doc, invoice, items, seal, true);
    return doc;
  }

  // ---------- A4 ----------
  const [logo, watermark, seal] = await Promise.all([
    loadImageDataUrl('/inter-agro-logo.jpg'),
    loadImageDataUrl('/waterMarkofInteragro.jpeg'),
    loadImageDataUrl('/interAgroLtd-removebg.png'),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  if (watermark) addWatermark(doc, watermark, 'a4');

  const L = 14;
  const R = 196;
  const W = R - L; // 182mm
  const MID = 105;
  const BOTTOM = 270;   // content must stay above this line
  const FOOTER_Y = 287;
  const COL = { name: L + 3, qty: 105, bonus: 125, tp: 147, vat: 169, total: R - 3 };
  let y = 16;

  const newPage = () => {
    doc.addPage();
    if (watermark) addWatermark(doc, watermark, 'a4');
    y = 20;
  };

  const tableHeader = () => {
    doc.setFillColor(...BLUE);
    doc.rect(L, y - 4.6, W, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(255, 255, 255);
    const ty = y + 0.8;
    doc.text('Product name', COL.name, ty);
    doc.text('Qty', COL.qty, ty, { align: 'right' });
    doc.text('Bonus', COL.bonus, ty, { align: 'right' });
    doc.text('TP', COL.tp, ty, { align: 'right' });
    doc.text('VAT/unit', COL.vat, ty, { align: 'right' });
    doc.text('Total', COL.total, ty, { align: 'right' });
    doc.setTextColor(...INK);
    y += 8.4;
  };

  // ---- Header ----
  if (logo) {
    doc.addImage(logo, 'JPEG', L, y - 7, 22, 22);
  }
  const headerX = logo ? L + 27 : L;
  doc.setTextColor(...BLUE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(invoice.companyName, headerX, y, { maxWidth: 110 });

  doc.setTextColor(...GREEN);
  doc.setFontSize(18);
  doc.text('INVOICE', R, y, { align: 'right' });

  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  if (invoice.companyAddress) {
    doc.text(invoice.companyAddress, headerX, y + 5, { maxWidth: 110 });
  }
  doc.text(
    `Depot: ${invoice.depotName || '-'}${invoice.companyPhone ? `   |   Phone: ${invoice.companyPhone}` : ''}`,
    headerX,
    y + 9.5,
    { maxWidth: 110 }
  );
  doc.setTextColor(...INK);
  y += 17;

  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.6);
  doc.line(L, y, R, y);
  y += 7;

  if (invoice.status === 'cancelled') {
    doc.setTextColor(190, 18, 60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      `CANCELLED${invoice.cancelReason ? ` — ${invoice.cancelReason}` : ''}`,
      MID,
      y,
      { align: 'center', maxWidth: W }
    );
    doc.setTextColor(...INK);
    y += 7;
  }

  // ---- Info grid (dynamic row height for wrapped text) ----
  const gridTop = y;
  const colGap = 91;
  const labelW = 32;
  const valueMaxW = colGap - labelW - 4;
  const leftRows: Array<[string, string]> = [
    ['Customer ID', invoice.shopCode],
    ['Customer Name', invoice.shopName.toUpperCase()],
    ['Address', invoice.shopAddress || '-'],
    ['Mobile No.', invoice.shopPhone || '-'],
  ];
  const rightRows: Array<[string, string]> = [
    ['Invoice No.', invoice.invoiceNo],
    ['Date', new Date(invoice.createdAt).toLocaleDateString('en-GB').replaceAll('/', '-')],
    ['SMO Name', invoice.srName.toUpperCase()],
    ['SMO Phone', invoice.srPhone || '-'],
  ];

  doc.setFontSize(8.6);
  const rowHeights = leftRows.map((lRow, idx) => {
    const lLines = doc.splitTextToSize(lRow[1], valueMaxW) as string[];
    const rLines = doc.splitTextToSize(rightRows[idx][1], valueMaxW) as string[];
    return Math.max(7.6, Math.max(lLines.length, rLines.length, 1) * 4 + 3.6);
  });
  const gridH = rowHeights.reduce((s, h) => s + h, 0);

  doc.setDrawColor(...RULE);
  doc.setLineWidth(0.25);
  doc.rect(L, gridTop, W, gridH);
  doc.line(L + colGap, gridTop, L + colGap, gridTop + gridH);

  let rowY = gridTop;
  for (let i = 0; i < leftRows.length; i++) {
    const h = rowHeights[i];
    if (i < leftRows.length - 1) {
      doc.line(L, rowY + h, R, rowY + h);
    }
    const drawCell = (x: number, label: string, value: string) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.4);
      doc.text(label, x + 2.5, rowY + 5);
      doc.setFont('helvetica', 'normal');
      doc.text(doc.splitTextToSize(value, valueMaxW) as string[], x + labelW, rowY + 5);
    };
    drawCell(L, leftRows[i][0], leftRows[i][1]);
    drawCell(L + colGap, rightRows[i][0], rightRows[i][1]);
    rowY += h;
  }

  // ---- Items table ----
  y = gridTop + gridH + 9;
  tableHeader();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.setTextColor(...INK);

  for (const item of items) {
    const nameLines = doc.splitTextToSize(`${item.medicineName} (${item.packSize})`, 82) as string[];
    const rowH = Math.max(7, nameLines.length * 4 + 3);

    if (y + rowH > BOTTOM - 10) {
      newPage();
      tableHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(...INK);
    }

    doc.text(nameLines, COL.name, y);
    doc.text(String(item.qty), COL.qty, y, { align: 'right' });
    doc.text(String(item.bonusQty), COL.bonus, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.tpPaisa), COL.tp, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.vatPerUnitPaisa), COL.vat, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.lineTotalPaisa), COL.total, y, { align: 'right' });

    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.2);
    doc.line(L, y + rowH - 3.8, R, y + rowH - 3.8);
    y += rowH;
  }

  // ---- Summary (right block) ----
  const discountRows = invoice.discountPaisa > 0 ? 1 : 0;
  if (y + 72 + discountRows * 6 > BOTTOM) newPage();

  y += 6;
  const SX = 124;
  const addSummaryRow = (label: string, value: string, bold = false, highlight = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.6 : 9);
    if (highlight) {
      doc.setFillColor(...TOTAL_BG);
      doc.rect(SX, y - 4.3, R - SX, 6.8, 'F');
    }
    doc.setTextColor(...INK);
    doc.text(label, SX + 2, y);
    doc.text(value, R - 3, y, { align: 'right' });
    y += highlight ? 7 : 5.4;
  };

  addSummaryRow('TP Total', formatMoneyPlain(invoice.tpTotalPaisa));
  addSummaryRow('VAT Total', formatMoneyPlain(invoice.vatTotalPaisa));
  addSummaryRow('Subtotal', formatMoneyPlain(invoice.subtotalPaisa), true);
  if (invoice.discountPaisa > 0) {
    addSummaryRow(
      `Discount (${bpsToPercentString(invoice.discountBps)}%)`,
      `-${formatMoneyPlain(invoice.discountPaisa)}`
    );
  }
  addSummaryRow('Net before rounding', formatMoneyPlain(invoice.netBeforeRoundPaisa));
  addSummaryRow('Rounding diff', formatMoneyPlain(invoice.roundingDiffPaisa));
  addSummaryRow('Payable (BDT)', formatMoneyPlain(invoice.payablePaisa, false), true, true);
  addSummaryRow('Paid Now', formatMoneyPlain(invoice.paidPaisa));
  addSummaryRow('Previous Due', formatMoneyPlain(invoice.previousDuePaisa));

  // Total due bar
  doc.setFillColor(...BLUE);
  doc.rect(SX, y - 4.6, R - SX, 8.4, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL DUE (BDT)', SX + 2, y + 0.6);
  doc.text(formatMoneyPlain(invoice.totalDuePaisa), R - 3, y + 0.6, { align: 'right' });
  doc.setTextColor(...INK);
  y += 9;

  // ---- Amount in words ----
  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Payment:  Credit (Pay on Delivery)', L, y);
  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const wordsLines = doc.splitTextToSize(
    `In Words:  ${amountInWordsBdt(invoice.payablePaisa)}`,
    W - 8
  ) as string[];
  const wordsH = wordsLines.length * 4.4 + 6;
  if (y + wordsH > BOTTOM) newPage();

  doc.setFillColor(...WORDS_BG);
  doc.rect(L, y - 4, W, wordsH, 'F');
  doc.setFillColor(22, 163, 74);
  doc.rect(L, y - 4, 1.2, wordsH, 'F');
  doc.setTextColor(...INK);
  doc.text(wordsLines, L + 5, y + 0.8);
  y += wordsH + 6;

  // ---- Signatures (seal stamped over the Authorized Signature line) ----
  const sigH = invoice.returnPolicy ? 72 : 58;
  if (y + sigH > BOTTOM) newPage();

  y += 50;                       // space above the line for the seal
  const sigLineY = y;
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.3);
  doc.line(L + 10, sigLineY, L + 60, sigLineY);
  doc.line(MID - 25, sigLineY, MID + 25, sigLineY);
  doc.line(R - 60, sigLineY, R - 10, sigLineY);

  if (seal) {
    addSeal(doc, seal, MID - 15, sigLineY - 30, 30);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...INK);
  y = sigLineY + 4.5;
  doc.text('Receiver Signature', L + 35, y, { align: 'center' });
  doc.text('Authorized Signature', MID, y, { align: 'center' });
  doc.text('SMO Signature', R - 35, y, { align: 'center' });

  if (invoice.returnPolicy) {
    y += 9;
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      doc.splitTextToSize(`Return policy: ${invoice.returnPolicy}`, W) as string[],
      L,
      y
    );
    doc.setTextColor(...INK);
  }

  // ---- Footer on every page ----
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...RULE);
    doc.setLineWidth(0.3);
    doc.line(L, FOOTER_Y - 4, R, FOOTER_Y - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`${invoice.companyName}  |  ${invoice.invoiceNo}`, L, FOOTER_Y);
    doc.text(`Page ${p} of ${totalPages}`, R, FOOTER_Y, { align: 'right' });
  }
  doc.setTextColor(0, 0, 0);

  return doc;
}

export async function shareOrDownloadInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  format: PrintFormat
): Promise<'shared' | 'downloaded'> {
  const doc = await generateInvoicePdf(invoice, items, format);
  const filename = `${invoice.invoiceNo}-${format}.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: `Invoice ${invoice.invoiceNo}`,
      text: `${invoice.companyName} invoice for ${invoice.shopName}`,
      files: [file],
    });
    return 'shared';
  }

  doc.save(filename);
  return 'downloaded';
}