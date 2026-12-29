import { GState, jsPDF } from 'jspdf';
import type { Invoice, InvoiceItem, PrintFormat } from '../db/types';
import { amountInWordsBdt, bpsToPercentString, formatBdt } from './money';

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

/**
 * Adds a single centered, non-repeating watermark to the current page.
 */
function addWatermark(
  doc: jsPDF,
  watermark: string,
  format: PrintFormat
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const size =
    format === '80mm'
      ? Math.min(pageWidth - 22, pageHeight - 28, 56)
      : Math.min(pageWidth - 70, pageHeight - 100, 115);

  const x = (pageWidth - size) / 2;
  const y = (pageHeight - size) / 2;

  doc.saveGraphicsState();
  doc.setGState(new GState({ opacity: format === '80mm' ? 0.06 : 0.07 }));
  doc.addImage(watermark, 'JPEG', x, y, size, size);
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
  drawTextLines(
    `SMO: ${invoice.srName}${invoice.srPhone ? ` (${invoice.srPhone})` : ''}`,
    left,
    width,
    3.3
  );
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
    doc.text('Item / Batch', left, y);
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
    const metaText = `B:${item.batchNo} TP:${formatMoneyPlain(item.tpPaisa)} VAT:${formatMoneyPlain(item.vatPerUnitPaisa)}`;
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
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  drawTextLines(`In words: ${amountInWordsBdt(invoice.payablePaisa)}`, left, width, 3.1);

  // Signatures with space for seal above the middle line
  y += seal ? 16 : 11;
  if (drawContent) {
    doc.setLineDashPattern([], 0);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);
    doc.line(left, y, 25, y);
    doc.line(29, y, 51, y);
    doc.line(55, y, right, y);
    if (seal) {
      doc.addImage(seal, 'PNG', 31, y - 16, 18, 18);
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

  // A4 format
  const [logo, watermark, seal] = await Promise.all([
    loadImageDataUrl('/inter-agro-logo.jpg'),
    loadImageDataUrl('/waterMarkofInteragro.jpeg'),
    loadImageDataUrl('/interAgroLtd-removebg.png'),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  if (watermark) {
    addWatermark(doc, watermark, 'a4');
  }

  const left = 14;
  const right = 196;
  const contentWidth = right - left; // 182mm
  const mid = 105;
  const pageBottomLimit = 276;
  let y = 16;

  const startNewPage = () => {
    doc.addPage();
    if (watermark) {
      addWatermark(doc, watermark, 'a4');
    }
    y = 18;
  };

  const drawA4TableHeader = () => {
    doc.setFillColor(31, 78, 121);
    doc.rect(left, y - 4.5, contentWidth, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.8);
    doc.text('Medicine', left + 2.5, y + 0.8);
    doc.text('Batch', 84, y + 0.8);
    doc.text('Qty', 109, y + 0.8, { align: 'right' });
    doc.text('Bonus', 124, y + 0.8, { align: 'right' });
    doc.text('TP', 146, y + 0.8, { align: 'right' });
    doc.text('VAT/u', 168, y + 0.8, { align: 'right' });
    doc.text('Total', right - 2.5, y + 0.8, { align: 'right' });
    doc.setTextColor(0, 0, 0);
    y += 8.2;
  };

  // Header
  if (logo) {
    doc.addImage(logo, 'JPEG', left, y - 8, 22, 22);
  }

  const headerTextX = logo ? left + 26 : left;
  doc.setTextColor(31, 78, 121);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(invoice.companyName, headerTextX, y, { maxWidth: 118 });

  doc.setTextColor(0, 128, 96);
  doc.setFontSize(18);
  doc.text('INVOICE', right, y, { align: 'right' });
  doc.setTextColor(0, 0, 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  if (invoice.companyAddress) {
    doc.text(invoice.companyAddress, headerTextX, y + 5, { maxWidth: 120 });
  }
  doc.text(
    `Depot: ${invoice.depotName || '-'}${invoice.companyPhone ? `  |  Phone: ${invoice.companyPhone}` : ''}`,
    headerTextX,
    y + 9.5,
    { maxWidth: 120 }
  );
  y += 18;

  doc.setDrawColor(31, 78, 121);
  doc.setLineWidth(0.6);
  doc.line(left, y, right, y);
  y += 6.5;

  if (invoice.status === 'cancelled') {
    doc.setTextColor(190, 18, 60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      `CANCELLED${invoice.cancelReason ? ` — ${invoice.cancelReason}` : ''}`,
      mid,
      y,
      { align: 'center', maxWidth: contentWidth }
    );
    doc.setTextColor(0, 0, 0);
    y += 7;
  }

  // Info grid with dynamic row height for wrapped addresses
  const gridTop = y;
  const colGap = 91;
  const labelW = 34;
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
    ['Pay on Delivery', 'CREDIT'],
  ];

  doc.setFontSize(8.4);
  const rowHeights = leftRows.map((lRow, idx) => {
    const rRow = rightRows[idx];
    const lLines = doc.splitTextToSize(lRow[1], valueMaxW) as string[];
    const rLines = doc.splitTextToSize(rRow[1], valueMaxW) as string[];
    const maxLines = Math.max(lLines.length, rLines.length, 1);
    return Math.max(7.5, maxLines * 4 + 3.5);
  });

  const totalGridH = rowHeights.reduce((sum, h) => sum + h, 0);
  doc.setDrawColor(170, 178, 188);
  doc.setLineWidth(0.25);
  doc.rect(left, gridTop, contentWidth, totalGridH);
  doc.line(left + colGap, gridTop, left + colGap, gridTop + totalGridH);

  let rowY = gridTop;
  for (let i = 0; i < leftRows.length; i++) {
    const h = rowHeights[i];
    if (i < leftRows.length - 1) {
      doc.line(left, rowY + h, right, rowY + h);
    }

    const drawCell = (x: number, label: string, value: string) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.3);
      doc.text(label, x + 2.5, rowY + 5);
      doc.setFont('helvetica', 'normal');
      const lines = doc.splitTextToSize(value, valueMaxW) as string[];
      doc.text(lines, x + labelW, rowY + 5);
    };

    drawCell(left, leftRows[i][0], leftRows[i][1]);
    drawCell(left + colGap, rightRows[i][0], rightRows[i][1]);
    rowY += h;
  }

  y = gridTop + totalGridH + 8;

  // Table
  drawA4TableHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const itemLabel = `${item.medicineName} (${item.packSize})`;
    const nameLines = doc.splitTextToSize(itemLabel, 66) as string[];
    const rowH = Math.max(6.8, nameLines.length * 4 + 2.8);

    if (y + rowH > pageBottomLimit - 6) {
      startNewPage();
      drawA4TableHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.6);
    }

    doc.text(nameLines, left + 2.5, y);
    doc.text(item.batchNo, 84, y);
    doc.text(String(item.qty), 109, y, { align: 'right' });
    doc.text(String(item.bonusQty), 124, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.tpPaisa), 146, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.vatPerUnitPaisa), 168, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.lineTotalPaisa), right - 2.5, y, { align: 'right' });

    const sepY = y + rowH - 3.6;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(left, sepY, right, sepY);

    y += rowH;
  }

  // Summary block page-break guard
  const discountRowCount = invoice.discountPaisa > 0 ? 1 : 0;
  const estimatedSummaryHeight = 60 + discountRowCount * 5.5;
  if (y + estimatedSummaryHeight > pageBottomLimit) {
    startNewPage();
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(left, y, right, y);
  y += 6.5;

  const summaryX = 126;
  const addA4Row = (label: string, value: string, bold = false, highlight = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9.2);
    if (highlight) {
      doc.setFillColor(241, 245, 249);
      doc.rect(summaryX - 2, y - 4, right - summaryX + 2, 6.5, 'F');
    }
    doc.text(label, summaryX, y);
    doc.text(value, right - 2.5, y, { align: 'right' });
    y += highlight ? 7 : bold ? 6.2 : 5.3;
  };

  addA4Row('TP Total', formatMoneyPlain(invoice.tpTotalPaisa));
  addA4Row('VAT Total', formatMoneyPlain(invoice.vatTotalPaisa));
  addA4Row('Subtotal', formatMoneyPlain(invoice.subtotalPaisa), true);
  if (invoice.discountPaisa > 0) {
    addA4Row(
      `Discount (${bpsToPercentString(invoice.discountBps)}%)`,
      `-${formatMoneyPlain(invoice.discountPaisa)}`
    );
  }
  addA4Row('Net before rounding', formatMoneyPlain(invoice.netBeforeRoundPaisa));
  addA4Row('Rounding diff', formatMoneyPlain(invoice.roundingDiffPaisa));
  addA4Row('Payable (BDT)', formatMoneyPlain(invoice.payablePaisa, false), true, true);
  addA4Row('Paid Now', formatMoneyPlain(invoice.paidPaisa));
  addA4Row('Previous Due', formatMoneyPlain(invoice.previousDuePaisa));
  addA4Row('Total Due (BDT)', formatMoneyPlain(invoice.totalDuePaisa), true);

  y += 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  const wordsLines = doc.splitTextToSize(
    `In Words: ${amountInWordsBdt(invoice.payablePaisa)}`,
    contentWidth - 7
  ) as string[];
  const wordsBoxH = Math.max(9.5, wordsLines.length * 4.2 + 5);

  if (y + wordsBoxH > pageBottomLimit) {
    startNewPage();
  }

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(left, y - 4, contentWidth, wordsBoxH, 1, 1, 'F');
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(1.2);
  doc.line(left, y - 4, left, y - 4 + wordsBoxH);
  doc.setTextColor(0, 0, 0);
  doc.text(wordsLines, left + 3.5, y + 1.5);
  y += wordsBoxH + 2;

  // Signatures & return policy guard
  const sigBlockHeight = invoice.returnPolicy ? 52 : 38;
  if (y + sigBlockHeight > pageBottomLimit) {
    startNewPage();
  }

  y += 30;
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.line(left, y, left + 52, y);
  doc.line(mid - 26, y, mid + 26, y);
  doc.line(right - 52, y, right, y);
  if (seal) {
    doc.addImage(seal, 'PNG', mid - 14, y - 28, 28, 28);
  }
  y += 4.5;
  doc.text('Receiver Signature', left + 26, y, { align: 'center' });
  doc.text('Authorized Signature', mid, y, { align: 'center' });
  doc.text('SMO Signature', right - 26, y, { align: 'center' });

  if (invoice.returnPolicy) {
    y += 10;
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const polLines = doc.splitTextToSize(`Return policy: ${invoice.returnPolicy}`, contentWidth) as string[];
    doc.text(polLines, left, y);
    doc.setTextColor(0, 0, 0);
  }

  // Stamp footer & accurate page numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(invoice.companyName, left, 288);
    doc.text(`Page ${p} of ${totalPages}`, right, 288, { align: 'right' });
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
