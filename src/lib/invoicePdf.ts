import { jsPDF } from 'jspdf';
import type { Invoice, InvoiceItem, PrintFormat } from '../db/types';
import { amountInWordsBdt, bpsToPercentString, formatBdt } from './money';

function formatMoneyPlain(paisa: number, decimals = true): string {
  return formatBdt(paisa, { showSymbol: false, decimals });
}

async function loadInterAgroLogo(): Promise<string | null> {
  try {
    const response = await fetch('/inter-agro-logo.jpg');
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  format: PrintFormat
): Promise<jsPDF> {
  if (format === '80mm') {
    const estimatedHeight = Math.max(175, 118 + items.length * 14);
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, estimatedHeight],
    });

    const left = 4;
    const right = 76;
    const mid = 40;
    let y = 7;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(invoice.companyName, mid, y, { align: 'center', maxWidth: 72 });
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    if (invoice.companyAddress) {
      const addrLines = doc.splitTextToSize(invoice.companyAddress, 70);
      doc.text(addrLines, mid, y, { align: 'center' });
      y += addrLines.length * 3.5;
    }
    doc.text(
      `Depot: ${invoice.depotName || '-'}${invoice.companyPhone ? ` | ${invoice.companyPhone}` : ''}`,
      mid,
      y,
      { align: 'center', maxWidth: 72 }
    );
    y += 4;

    if (invoice.status === 'cancelled') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('*** CANCELLED ***', mid, y, { align: 'center' });
      y += 4.5;
    }

    doc.setLineDashPattern([1, 1], 0);
    doc.line(left, y, right, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(`INV: ${invoice.invoiceNo}`, left, y);
    doc.setFont('helvetica', 'normal');
    doc.text(new Date(invoice.createdAt).toLocaleString('en-GB'), right, y, { align: 'right' });
    y += 4;

    doc.text(`Shop: ${invoice.shopName} (${invoice.shopCode})`, left, y, { maxWidth: 72 });
    y += 3.8;
    if (invoice.shopAddress) {
      const sAddr = doc.splitTextToSize(invoice.shopAddress, 72);
      doc.text(sAddr, left, y);
      y += sAddr.length * 3.4;
    }
    doc.text(
      `Area: ${invoice.shopTerritory || '-'}${invoice.shopPhone ? ` | ${invoice.shopPhone}` : ''}`,
      left,
      y
    );
    y += 3.8;
    doc.text(
      `SMO: ${invoice.srName}${invoice.srPhone ? ` (${invoice.srPhone})` : ''}`,
      left,
      y
    );
    y += 3.5;

    doc.line(left, y, right, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text('Item / Batch', left, y);
    doc.text('Qty', 46, y, { align: 'right' });
    doc.text('Total', right, y, { align: 'right' });
    y += 2;
    doc.setLineDashPattern([], 0);
    doc.line(left, y, right, y);
    y += 3.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    for (const item of items) {
      doc.setFont('helvetica', 'bold');
      doc.text(item.medicineName, left, y, { maxWidth: 42 });
      doc.text(formatMoneyPlain(item.lineTotalPaisa), right, y, { align: 'right' });
      y += 3.4;

      doc.setFont('helvetica', 'normal');
      const qtyLabel = `${item.qty}${item.bonusQty > 0 ? `+${item.bonusQty}B` : ''}`;
      doc.text(
        `B:${item.batchNo} TP:${formatMoneyPlain(item.tpPaisa)} VAT:${formatMoneyPlain(item.vatPerUnitPaisa)}`,
        left,
        y,
        { maxWidth: 40 }
      );
      doc.text(qtyLabel, 46, y, { align: 'right' });
      y += 4.2;
    }

    doc.setLineDashPattern([1, 1], 0);
    doc.line(left, y, right, y);
    y += 4;

    const addRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(bold ? 8.5 : 7.5);
      doc.text(label, left, y);
      doc.text(val, right, y, { align: 'right' });
      y += bold ? 4.4 : 3.8;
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
    addRow('PAYABLE (BDT)', formatMoneyPlain(invoice.payablePaisa, false), true);
    addRow('Paid', formatMoneyPlain(invoice.paidPaisa));
    addRow('Previous Due', formatMoneyPlain(invoice.previousDuePaisa));
    addRow('TOTAL DUE (BDT)', formatMoneyPlain(invoice.totalDuePaisa), true);

    y += 1.5;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    const wordsLines = doc.splitTextToSize(`In words: ${amountInWordsBdt(invoice.payablePaisa)}`, 72);
    doc.text(wordsLines, left, y);
    y += wordsLines.length * 3.2 + 5;

    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.line(left, y, 28, y);
    doc.line(52, y, right, y);
    y += 3.2;
    doc.text('Receiver Sig.', 16, y, { align: 'center' });
    doc.text('SMO Signature', 64, y, { align: 'center' });
    y += 4.5;

    if (invoice.returnPolicy) {
      doc.setFontSize(6.5);
      const polLines = doc.splitTextToSize(invoice.returnPolicy, 72);
      doc.text(polLines, mid, y, { align: 'center' });
    }

    return doc;
  }

  // A4 format
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const left = 14;
  const right = 196;
  const mid = 105;
  let y = 16;

  const logo = await loadInterAgroLogo();
  if (logo) {
    doc.addImage(logo, 'JPEG', left, y - 8, 24, 24);
  }

  doc.setTextColor(31, 78, 121);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(invoice.companyName, left + 28, y);

  doc.setTextColor(0, 128, 96);
  doc.setFontSize(18);
  doc.text('INVOICE', right, y, { align: 'right' });
  doc.setTextColor(0, 0, 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (invoice.companyAddress) {
    doc.text(invoice.companyAddress, left + 28, y + 5);
  }
  doc.text(
    `Depot: ${invoice.depotName || '-'}${invoice.companyPhone ? `  |  Phone: ${invoice.companyPhone}` : ''}`,
    left + 28,
    y + 9.5
  );
  y += 23;

  doc.setDrawColor(31, 78, 121);
  doc.setLineWidth(0.5);
  doc.line(left, y, right, y);
  y += 7;

  if (invoice.status === 'cancelled') {
    doc.setTextColor(190, 18, 60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(
      `CANCELLED${invoice.cancelReason ? ` — ${invoice.cancelReason}` : ''}`,
      mid,
      y,
      { align: 'center' }
    );
    doc.setTextColor(0, 0, 0);
    y += 7;
  }

  const gridTop = y;
  const colGap = 91;
  const rowH = 8;
  doc.setDrawColor(170, 178, 188);
  doc.setLineWidth(0.25);
  doc.rect(left, gridTop, right - left, rowH * 4);
  doc.line(left + colGap, gridTop, left + colGap, gridTop + rowH * 4);

  const addInfoRow = (
    x: number,
    row: number,
    label: string,
    value: string,
    lastRow = false
  ) => {
    const rowY = gridTop + row * rowH;
    if (!lastRow) doc.line(x, rowY + rowH, x + colGap, rowY + rowH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(label, x + 2, rowY + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.text(value, x + 38, rowY + 5.2, { maxWidth: colGap - 40 });
  };

  addInfoRow(left, 0, 'Customer ID', invoice.shopCode);
  addInfoRow(left, 1, 'Customer Name', invoice.shopName.toUpperCase());
  addInfoRow(left, 2, 'Address', invoice.shopAddress || '-');
  addInfoRow(left, 3, 'Mobile No.', invoice.shopPhone || '-', true);
  addInfoRow(left + colGap, 0, 'Invoice No.', invoice.invoiceNo);
  addInfoRow(left + colGap, 1, 'Date', new Date(invoice.createdAt).toLocaleDateString('en-GB').replaceAll('/', '-'));
  addInfoRow(left + colGap, 2, 'SMO Name', invoice.srName.toUpperCase());
  addInfoRow(left + colGap, 3, 'Pay on Delivery', 'CREDIT', true);
  y = gridTop + rowH * 4 + 7;

  // Table header
  doc.setFillColor(31, 78, 121);
  doc.rect(left, y - 4, right - left, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text('Medicine', left + 2, y + 1);
  doc.text('Batch', 80, y + 1);
  doc.text('Qty', 105, y + 1, { align: 'right' });
  doc.text('Bonus', 120, y + 1, { align: 'right' });
  doc.text('TP', 142, y + 1, { align: 'right' });
  doc.text('VAT/u', 165, y + 1, { align: 'right' });
  doc.text('Total', right - 2, y + 1, { align: 'right' });
  doc.setTextColor(0, 0, 0);
  y += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  for (const item of items) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.text(`${item.medicineName} (${item.packSize})`, left + 2, y, { maxWidth: 62 });
    doc.text(item.batchNo, 80, y);
    doc.text(String(item.qty), 105, y, { align: 'right' });
    doc.text(String(item.bonusQty), 120, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.tpPaisa), 142, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.vatPerUnitPaisa), 165, y, { align: 'right' });
    doc.text(formatMoneyPlain(item.lineTotalPaisa), right - 2, y, { align: 'right' });
    y += 7;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(left, y, right, y);
  y += 7;

  const summaryX = 128;
  const addA4Row = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10.5 : 9.5);
    doc.text(label, summaryX, y);
    doc.text(value, right - 2, y, { align: 'right' });
    y += bold ? 6.5 : 5.5;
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
  addA4Row('Payable (BDT)', formatMoneyPlain(invoice.payablePaisa, false), true);
  addA4Row('Paid Now', formatMoneyPlain(invoice.paidPaisa));
  addA4Row('Previous Due', formatMoneyPlain(invoice.previousDuePaisa));
  addA4Row('Total Due (BDT)', formatMoneyPlain(invoice.totalDuePaisa), true);

  y += 2;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(left, y - 4, right - left, 10, 1, 1, 'F');
  doc.setDrawColor(22, 163, 74);
  doc.setLineWidth(1.2);
  doc.line(left, y - 4, left, y + 6);
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`In Words: ${amountInWordsBdt(invoice.payablePaisa)}`, left + 3, y + 2.5, {
    maxWidth: 180,
  });

  y += 28;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.line(left, y, left + 55, y);
  doc.line(mid - 27.5, y, mid + 27.5, y);
  doc.line(right - 55, y, right, y);
  y += 4.5;
  doc.text('Receiver Signature', left + 27.5, y, { align: 'center' });
  doc.text('Prepared by', mid, y, { align: 'center' });
  doc.text('SMO Signature', right - 27.5, y, { align: 'center' });

  if (invoice.returnPolicy) {
    y += 15;
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Return policy: ${invoice.returnPolicy}`, left, y, { maxWidth: 182 });
    doc.setTextColor(0, 0, 0);
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(invoice.companyName, left, 288);
  doc.text('Page 1 of 1', right, 288, { align: 'right' });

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
