import { useEffect, useState } from 'react';
import { Printer, Share2, X, CheckCircle2 } from 'lucide-react';
import { db } from '../db/database';
import type { Invoice, InvoiceItem, PrintFormat } from '../db/types';
import { amountInWordsBdt, bpsToPercentString, formatBdt } from '../lib/money';
import { shareOrDownloadInvoicePdf } from '../lib/invoicePdf';

interface InvoiceSlipModalProps {
  invoiceId: number | null;
  defaultFormat: PrintFormat;
  onClose: () => void;
}

export function InvoiceSlipModal({
  invoiceId,
  defaultFormat,
  onClose,
}: InvoiceSlipModalProps) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [format, setFormat] = useState<PrintFormat>(defaultFormat);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFormat(defaultFormat);
  }, [defaultFormat]);

  useEffect(() => {
    if (invoiceId === null) {
      setInvoice(null);
      setItems([]);
      return;
    }
    let active = true;
    void (async () => {
      const inv = await db.invoices.get(invoiceId);
      const lineItems = await db.invoiceItems.where('invoiceId').equals(invoiceId).toArray();
      if (active) {
        setInvoice(inv ?? null);
        setItems(lineItems);
        setStatus('');
      }
    })();
    return () => {
      active = false;
    };
  }, [invoiceId]);

  if (invoiceId === null || !invoice) return null;

  function handlePrint() {
    window.print();
  }

  async function handleSharePdf() {
    if (!invoice) return;
    setBusy(true);
    setStatus('');
    try {
      const mode = await shareOrDownloadInvoicePdf(invoice, items, format);
      setStatus(mode === 'shared' ? 'PDF shared!' : 'PDF saved to your phone.');
    } catch (err) {
      // User cancelling native share sheet is not an error
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStatus('Could not create PDF.');
    } finally {
      setBusy(false);
    }
  }

  const isThermal = format === '80mm';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 print:static print:bg-white">
      <style media="print">{
        isThermal
          ? '@page { size: 80mm auto; margin: 2mm; }'
          : '@page { size: A4 portrait; margin: 8mm; }'
      }</style>
      {/* Toolbar (hidden while printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setFormat('80mm')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              isThermal ? 'bg-teal-700 text-white' : 'text-slate-600'
            }`}
          >
            80 mm
          </button>
          <button
            type="button"
            onClick={() => setFormat('a4')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              !isThermal ? 'bg-teal-700 text-white' : 'text-slate-600'
            }`}
          >
            A4
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white active:bg-teal-800"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSharePdf()}
            className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white active:bg-slate-900 disabled:opacity-60"
          >
            <Share2 className="h-4 w-4" />
            PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
            aria-label="Close slip"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {status && (
        <div className="no-print mx-auto mt-2 flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {status}
        </div>
      )}

      {/* Scrollable Slip Preview */}
      <div className="flex-1 overflow-y-auto p-4 print:overflow-visible print:p-0">
        <article
          className={`invoice-slip relative mx-auto overflow-hidden bg-white text-black shadow-md print:shadow-none ${
            isThermal
              ? 'slip-80mm w-full max-w-[302px] p-3 text-[11px] leading-snug'
              : 'slip-a4 w-full max-w-[760px] p-6 text-sm leading-normal'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center p-6"
          >
            <img
              src="/waterMarkofInteragro.jpeg"
              alt=""
              className={`object-contain opacity-[0.07] ${
                isThermal ? 'h-48 w-48' : 'h-80 w-80'
              }`}
            />
          </div>
          <div className="relative z-10">
          {/* Company Header */}
          <div className={isThermal ? 'border-b border-dashed border-black pb-2 text-center' : 'flex items-center border-b-2 border-blue-700 pb-3'}>
            {!isThermal && (
              <img
                src="/inter-agro-logo.jpg"
                alt="Inter Agro BD Ltd. logo"
                className="h-16 w-16 object-contain"
              />
            )}
            <div className={isThermal ? 'text-center' : 'ml-3'}>
              <h1 className={isThermal ? 'text-sm font-bold' : 'text-xl font-extrabold text-blue-800'}>
                {invoice.companyName}
              </h1>
              {invoice.companyAddress && <p className={isThermal ? '' : 'text-xs text-slate-600'}>{invoice.companyAddress}</p>}
              <p className={isThermal ? '' : 'text-xs text-slate-600'}>
                Depot: {invoice.depotName || '-'}
                {invoice.companyPhone ? ` · ${invoice.companyPhone}` : ''}
              </p>
            </div>
            {!isThermal && <div className="ml-auto text-xl font-extrabold text-emerald-700">INVOICE</div>}
            {invoice.status === 'cancelled' && (
              <p className="mt-1 inline-block border-2 border-rose-700 px-2 py-0.5 text-xs font-bold uppercase text-rose-700">
                Cancelled{invoice.cancelReason ? `: ${invoice.cancelReason}` : ''}
              </p>
            )}
          </div>

          {/* Invoice & Shop Meta */}
          <div className={isThermal ? 'border-b border-dashed border-black py-2 space-y-0.5' : 'mt-3 grid grid-cols-2 border border-slate-300 text-[11px]'}>
            {isThermal ? (
              <>
                <p><strong>Invoice:</strong> {invoice.invoiceNo}</p>
                <p><strong>Shop:</strong> {invoice.shopName} ({invoice.shopCode})</p>
                {invoice.shopAddress && <p>{invoice.shopAddress}</p>}
                <p>Territory: {invoice.shopTerritory || '-'}{invoice.shopPhone ? ` · ${invoice.shopPhone}` : ''}</p>
                <p>{new Date(invoice.createdAt).toLocaleString('en-GB')}</p>
                <p><strong>SMO:</strong> {invoice.srName}{invoice.srPhone ? ` · ${invoice.srPhone}` : ''}</p>
              </>
            ) : (
              <>
                <div className="grid grid-cols-[110px_1fr] border-r border-slate-300">
                  <div className="border-b border-slate-300 px-2 py-1.5 font-bold">Customer ID</div><div className="border-b border-slate-300 px-2 py-1.5">{invoice.shopCode}</div>
                  <div className="border-b border-slate-300 px-2 py-1.5 font-bold">Customer Name</div><div className="border-b border-slate-300 px-2 py-1.5 uppercase">{invoice.shopName}</div>
                  <div className="border-b border-slate-300 px-2 py-1.5 font-bold">Address</div><div className="border-b border-slate-300 px-2 py-1.5">{invoice.shopAddress || '-'}</div>
                  <div className="border-b-0 px-2 py-1.5 font-bold">Mobile No.</div><div className="px-2 py-1.5">{invoice.shopPhone || '-'}</div>
                </div>
                <div className="grid grid-cols-[110px_1fr]">
                  <div className="border-b border-slate-300 px-2 py-1.5 font-bold">Invoice No.</div><div className="border-b border-slate-300 px-2 py-1.5">{invoice.invoiceNo}</div>
                  <div className="border-b border-slate-300 px-2 py-1.5 font-bold">Date</div><div className="border-b border-slate-300 px-2 py-1.5">{new Date(invoice.createdAt).toLocaleDateString('en-GB').replaceAll('/', '-')}</div>
                  <div className="border-b border-slate-300 px-2 py-1.5 font-bold">SMO Name</div><div className="border-b border-slate-300 px-2 py-1.5 uppercase">{invoice.srName}</div>
                  <div className="px-2 py-1.5 font-bold">Pay on Delivery</div><div className="px-2 py-1.5 uppercase">CREDIT</div>
                </div>
              </>
            )}
          </div>

          {/* Items Table */}
          <table className={`mt-3 w-full border-collapse ${isThermal ? '' : 'border border-slate-300 text-[11px]'}`}>
            <thead>
              <tr className={isThermal ? 'border-b border-black text-left' : 'bg-blue-800 text-left text-white'}>
                <th className={isThermal ? 'py-1' : 'px-2 py-2'}>SL / Item / Batch</th>
                <th className={isThermal ? 'py-1 text-right' : 'px-1 py-2 text-right'}>Pack / Qty</th>
                {!isThermal && <th className="px-1 py-2 text-right">TP</th>}
                {!isThermal && <th className="px-1 py-2 text-right">VAT/u</th>}
                <th className={isThermal ? 'py-1 text-right' : 'px-2 py-2 text-right'}>Total / Payable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dashed divide-slate-400">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1.5 pr-1">
                    <div className="font-semibold">
                      {item.medicineName} {!isThermal && `(${item.packSize})`}
                    </div>
                    <div className="text-[10px] text-slate-700">
                      B:{item.batchNo} · Exp:{item.expiryDate}
                      {isThermal && (
                        <>
                          {' '}
                          · TP:{formatBdt(item.tpPaisa, { showSymbol: false })} VAT:
                          {formatBdt(item.vatPerUnitPaisa, { showSymbol: false })}
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-1.5 text-right tabular-nums align-top">
                    {item.qty}
                    {item.bonusQty > 0 ? `+${item.bonusQty}B` : ''}
                  </td>
                  {!isThermal && (
                    <td className="py-1.5 text-right tabular-nums align-top">
                      {formatBdt(item.tpPaisa, { showSymbol: false })}
                    </td>
                  )}
                  {!isThermal && (
                    <td className="py-1.5 text-right tabular-nums align-top">
                      {formatBdt(item.vatPerUnitPaisa, { showSymbol: false })}
                    </td>
                  )}
                  <td className="py-1.5 text-right font-semibold tabular-nums align-top">
                    {formatBdt(item.lineTotalPaisa, { showSymbol: false })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className={`mt-2 border-t border-black pt-2 ${isThermal ? 'space-y-0.5' : 'ml-auto max-w-xs space-y-1'}`}>
            <div className="flex justify-between">
              <span>TP Total</span>
              <span className="tabular-nums">{formatBdt(invoice.tpTotalPaisa)}</span>
            </div>
            <div className="flex justify-between">
              <span>VAT Total</span>
              <span className="tabular-nums">{formatBdt(invoice.vatTotalPaisa)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatBdt(invoice.subtotalPaisa)}</span>
            </div>
            {invoice.discountPaisa > 0 && (
              <div className="flex justify-between">
                <span>Discount ({bpsToPercentString(invoice.discountBps)}%)</span>
                <span className="tabular-nums">-{formatBdt(invoice.discountPaisa)}</span>
              </div>
            )}
            <div className="flex justify-between text-[10px]">
              <span>Rounding diff</span>
              <span className="tabular-nums">{formatBdt(invoice.roundingDiffPaisa)}</span>
            </div>
            <div className="flex justify-between border-t border-black pt-1 text-sm font-bold">
              <span>PAYABLE</span>
              <span className="tabular-nums">
                {formatBdt(invoice.payablePaisa, { decimals: false })}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Paid</span>
              <span className="tabular-nums">{formatBdt(invoice.paidPaisa)}</span>
            </div>
            <div className="flex justify-between">
              <span>Previous Due</span>
              <span className="tabular-nums">{formatBdt(invoice.previousDuePaisa)}</span>
            </div>
            <div className="flex justify-between border-t border-dashed border-black pt-1 font-bold">
              <span>TOTAL DUE</span>
              <span className="tabular-nums">{formatBdt(invoice.totalDuePaisa)}</span>
            </div>
          </div>

          <p className={isThermal ? 'mt-2 border-t border-dashed border-black pt-1.5 italic' : 'mt-3 border-l-4 border-emerald-600 bg-slate-50 px-3 py-2.5 text-[11px]'}>
            <strong>In Words:</strong> {amountInWordsBdt(invoice.payablePaisa)}
          </p>

          {/* Signatures */}
          <div className="mt-10 grid grid-cols-3 gap-5 text-center text-[10px]">
            <div className="border-t border-slate-400 pt-2">Customer's Signature &amp; Seal</div>
            <div className="relative flex flex-col items-center">
              <img
                src="/interAgroLtd-removebg.png"
                alt="Inter Agro authorised seal"
                className={`absolute object-contain ${
                  isThermal
                    ? '-top-16 h-16 w-16'
                    : '-top-24 h-28 w-28'
                }`}
              />
              <div className="mt-10 w-full border-t border-slate-400 pt-2">Authorised Signature</div>
            </div>
            <div className="border-t border-slate-400 pt-2">SMO Signature</div>
          </div>

          {invoice.returnPolicy && (
            <p className="mt-4 border-t border-dashed border-black pt-2 text-center text-[9px] text-slate-700">
              {invoice.returnPolicy}
            </p>
          )}
          </div>
        </article>
      </div>
    </div>
  );
}
