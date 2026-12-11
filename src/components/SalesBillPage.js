'use client';
import { useEffect, useState } from 'react';
import { errorFromResponse } from '@/lib/client-error';
import { usePrinter } from '@/lib/printer/PrinterContext';
import { buildEscPosReceipt } from '@/lib/printer/escpos-receipt';

export default function SalesBillPage({ id }) {
  const { printer, setMenuOpen, setMode, printPayload } = usePrinter();
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [printMessage, setPrintMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    const loadInvoice = async () => {
      try {
        const response = await fetch(`/api/invoices/${id}`);
        if (!response.ok) throw await errorFromResponse(response, 'Could not load sales bill.');
        const data = await response.json();
        if (!cancelled) setInvoice(data.invoice);
      } catch (loadError) {
        if (!cancelled) setError(loadError.message || 'Could not load sales bill.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadInvoice();
    return () => { cancelled = true; };
  }, [id]);

  const handlePrintBill = async () => {
    setPrintMessage('');
    if (!printer) {
      setPrintMessage('Connect a Bluetooth printer from the top bar first.');
      setMenuOpen(true);
      return;
    }

    setPrinting(true);
    try {
      const modeChanged = await setMode('RECEIPT');
      if (!modeChanged) {
        setPrintMessage('Could not switch the printer to receipt mode. Check the printer status in the top bar.');
        return;
      }

      const receipt = {
        invoiceNo: invoice.invoice_number,
        date: new Date(invoice.created_at).toLocaleString('en-IN'),
        items: invoice.lines.map(line => {
          const qty = Number(line.sold_quantity ?? line.quantity);
          const price = Number(line.selling_price);
          return {
            name: `${line.product_name} ${line.sold_unit_label || line.base_unit || ''}`.trim(),
            qty,
            price,
            lineTotal: Number(line.line_total ?? qty * price),
          };
        }),
        grandTotal: Number(invoice.total_amount),
      };
      const sent = await printPayload(buildEscPosReceipt(receipt));
      setPrintMessage(sent
        ? 'Sales bill sent to the Bluetooth printer.'
        : 'The printer did not accept the sales bill. Check its connection and status in the top bar.');
    } catch (printError) {
      setPrintMessage(printError?.message || 'Could not print the sales bill.');
    } finally {
      setPrinting(false);
    }
  };

  if (loading) return <p className="p-8 text-center text-sm text-gray-500">Loading sales bill…</p>;
  if (error) return <p role="alert" className="p-8 text-center text-sm text-red-600">{error}</p>;
  if (!invoice) return null;

  return (
    <main className="sales-bill-document mx-auto max-w-3xl bg-white p-6 text-gray-900 sm:my-8 sm:rounded-xl sm:border sm:p-10 print:my-0 print:max-w-none print:border-0 print:p-0">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-600">Heenal Sports</p>
          <h1 className="mt-2 text-2xl font-black">Sales Bill</h1>
          <p className="mt-1 text-xs font-semibold text-gray-500">Bill No.</p>
          <p className="font-mono text-sm text-gray-700">{invoice.invoice_number}</p>
        </div>
        <div className="text-right text-xs text-gray-500">
          <p>{new Date(invoice.created_at).toLocaleString('en-IN')}</p>
          <p className="mt-1">{invoice.status}</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="p-3">#</th>
              <th className="p-3">Product</th>
              <th className="p-3">Variation QR code</th>
              <th className="p-3 text-right">Qty / selling unit</th>
              <th className="p-3 text-right">Price per selling unit</th>
              <th className="p-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {invoice.lines.map(line => (
              <tr key={line.id}>
                <td className="p-3">{line.line_number}</td>
                <td className="p-3">
                  <div className="font-bold">{line.product_name}</div>
                  <div className="text-xs text-gray-500">{line.brand_name} · {line.sku}</div>
                  {line.batch_number && <div className="text-[10px] text-gray-400">Batch {line.batch_number}</div>}
                  {Number(line.returned_quantity) > 0 && <div className="text-[10px] font-bold text-amber-700">Returned: {line.returned_quantity} {line.base_unit}</div>}
                </td>
                <td className="p-3 font-mono text-xs">{line.barcode || line.qr_code}</td>
                <td className="p-3 text-right font-mono">
                  {line.sold_quantity ?? line.quantity} {line.sold_unit_label || line.base_unit}
                  {Number(line.units_per_sold_unit) > 1 && (
                    <span className="mt-1 block text-[10px] text-gray-500">
                      {line.quantity} {line.base_unit}
                    </span>
                  )}
                </td>
                <td className="p-3 text-right font-mono">₹{Number(line.selling_price).toFixed(2)}</td>
                <td className="p-3 text-right font-mono">₹{Number(line.line_total ?? (Number(line.selling_price) * Number(line.sold_quantity ?? line.quantity))).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t">
              <th colSpan="5" className="p-3 text-right">Total</th>
              <th className="p-3 text-right font-mono">₹{Number(invoice.total_amount).toFixed(2)}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-8 flex justify-end print:hidden">
        <button
          type="button"
          onClick={handlePrintBill}
          disabled={printing}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {printing ? 'Sending to printer…' : 'Print sales bill via Bluetooth'}
        </button>
      </div>
      {printMessage && (
        <p role={printMessage.includes('sent') ? 'status' : 'alert'} className="mt-3 text-right text-sm text-gray-600">
          {printMessage}
        </p>
      )}
    </main>
  );
}
