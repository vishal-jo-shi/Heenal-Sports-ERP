'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BrowserMultiFormatReader } from '@zxing/browser';
import Button from "@/components/Button";
import { useRouter } from 'next/navigation';
import { useUserRole } from "@/components/UserRoleContext";
import { usePrinter } from "@/lib/printer/PrinterContext";
import { completeSoftNavigation } from 'next/dist/client/components/segment-cache/navigation';

export default function LedgerPage() {
  const { role } = useUserRole();
  const { setMode } = usePrinter();
  const [qrCode, setQrCode] = useState('');
  const [cart, setCart] = useState([]);
  const [error, setError] = useState('');
  const router = useRouter();

  // QR sales checkout defaults the global printer to RECEIPT mode.
  useEffect(() => {
    setMode('RECEIPT');
  }, [setMode]);
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [completedInvoice, setCompletedInvoice] = useState(null);
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const addQrCodeRef = useRef(null);

  useEffect(() => {
    if (!cameraOpen || !videoRef.current) return;
    let active = true;
    const reader = new BrowserMultiFormatReader();
    let controls;
    reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (!active || !result) return;
        const scannedQrCode = result.getText().trim();
        if (!scannedQrCode) return;
        active = false;
        void addQrCodeRef.current?.(scannedQrCode);
        setCameraOpen(false);
      })
      .then(scannerControls => {
        controls = scannerControls;
        if (!active) controls.stop();
      })
      .catch(scanError => {
        if (!active) return;
        console.error("Camera QR scanner failed:", scanError);
        setError("Could not start the camera. Check browser permission and use a secure HTTPS connection.");
        setCameraOpen(false);
      });
    return () => {
      active = false;
      controls?.stop();
    };
  }, [cameraOpen]);

  const addQrCode = async (rawQrCode = qrCode) => {
    const value = rawQrCode.trim();
    if (!value) return;
    setError('');
    if (!/^\d{11,20}$/.test(value)) {
      setError('Enter or scan an 11-or-more digit variation QR code.');
      return;
    }

    try {
      const response = await fetch(`/api/qr-codes?qr_code=${encodeURIComponent(value)}`);
      if (response.status === 401 || response.status === 403) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "QR lookup failed.");
      if (result.item.available_qty < 1) {
        throw new Error(`${result.item.sku} is out of stock.`);
      }
      const existingItem = cart.find(item => item.qr_code === value);
      if (existingItem) {
        if (existingItem.quantity >= result.item.available_qty) {
          throw new Error(`Only ${result.item.available_qty} unit(s) of ${result.item.sku} are available.`);
        }
        setCart(current => current.map(item => item.qr_code === value
          ? { ...item, quantity: item.quantity + 1, available_qty: result.item.available_qty }
          : item
        ));
      } else {
        setCart(current => [...current, {
          qr_code: result.item.qr_code,
          product_name: result.item.product_name,
          brand_name: result.item.brand_name,
          sku: result.item.sku,
          specs: result.item.specs || {},
          quantity: 1,
          available_qty: result.item.available_qty,
          selling_price: Number(result.item.selling_price)
        }]);
      }
      setQrCode('');
      inputRef.current?.focus();
    } catch (lookupError) {
      setError(lookupError.message || "Could not look up this QR code.");
    }
  };

  useEffect(() => {
    addQrCodeRef.current = addQrCode;
  });

  const completeSale = async () => {
    let invoiceId  // to navigate after ceating the bill

    if (cart.length === 0) return setError("Scan at least one in-stock variation before checkout.");
    const invalidQuantityItem = cart.find(item =>
      !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > item.available_qty
    );
    if (invalidQuantityItem) {
      return setError(`Enter a quantity from 1 to ${invalidQuantityItem.available_qty} for ${invalidQuantityItem.sku}.`);
    }
    setSubmitting(true);
    
    setError('');
      try {
        const response = await fetch('/api/invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: cart.map(item => ({
              qr_code: item.qr_code,
              quantity: item.quantity
            }))
          })
        });
        if (response.status === 401 || response.status === 403) {
          window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
          return;
        }
        const result = await response.json();
        invoiceId = result.invoice.id;
      if (!response.ok) throw new Error(result.error || "Could not complete this sales bill.");
      setSuccess(`Sales bill ${result.invoice.invoice_number} completed. Total ₹${Number(result.invoice.total_amount).toFixed(2)}.`);
      setCompletedInvoice(result.invoice);
      setCart([]);
    } catch (checkoutError) {
      setError(checkoutError.message || "Could not complete this sales bill.");
    } finally {
      setSubmitting(false);
      
       router.push(`/sales-bills/${invoiceId}`);
    }
  };

  const getItemTotal = item =>
    Math.round(Number(item.selling_price) * 100) * item.quantity / 100;
  const cartTotal = cart.reduce((total, item) => total + getItemTotal(item), 0);

  return (
    <div className="mx-auto max-w-4xl space-y-6 text-gray-900">
      <div>
        <h1 className="text-2xl font-black text-blue-600">QR checkout</h1>
        <p className="mt-1 text-xs text-gray-500">Scan a variation QR code; scan it again or change quantity to add more units. Stock changes only when you complete the sales bill.</p>
      </div>

      <div className="flex flex-wrap gap-3 rounded-xl border bg-white p-4">
        <form
          onSubmit={event => { event.preventDefault(); void addQrCode(); }}
          className="flex min-w-0 flex-1 flex-col gap-2 min-[380px]:flex-row"
        >
          <input
            ref={inputRef}
            value={qrCode}
            onChange={event => setQrCode(event.target.value)}
            inputMode="numeric"
            placeholder="Scan or enter 11+ digit QR code"
            className="min-w-0 flex-1 rounded-lg border p-3 font-mono text-sm"
          />
          <Button
            type="submit"
            variant="primary"
            fullWidth={false}
            className="shrink-0 whitespace-nowrap"
          >
            Add item
          </Button>
        </form>
        <Button
          type="button"
          variant="success"
          fullWidth={false}
          className="shrink-0 whitespace-nowrap"
          onClick={() => { setError(''); setCameraOpen(true); }}
        >
          Scan with camera
        </Button>
      </div>

      {cameraOpen && (
        <div className="rounded-xl border bg-black p-3">
          <video ref={videoRef} className="mx-auto max-h-80 w-full rounded-lg" />
          <button type="button" onClick={() => setCameraOpen(false)} className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-bold">
            Close camera
          </button>
        </div>
      )}

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</p>}
      {completedInvoice && (
        <Link
          href={`/sales-bills/${completedInvoice.id}`}
          target="_blank"
          className="inline-block rounded-lg border border-blue-200 bg-white px-4 py-2 text-sm font-bold text-blue-700 hover:bg-blue-50"
        >
          Open / print sales bill {completedInvoice.invoice_number}
        </Link>
      )}

      <section className="overflow-hidden rounded-xl border bg-white">
        <div className="border-b p-4">
          <h2 className="font-bold">Checkout variations ({cart.length})</h2>
        </div>
        {cart.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">Scan a variation QR code to add it to this bill.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="p-3">Item / SKU</th>
                  <th className="p-3">Variation QR code</th>
                  <th className="p-3 text-right">Quantity</th>
                  <th className="p-3 text-right">Unit selling price</th>
                  <th className="p-3 text-right">Line total</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {cart.map(item => (
                  <tr key={item.qr_code}>
                    <td className="p-3">
                      <div className="font-bold">{item.product_name}</div>
                      <div className="text-xs text-gray-500">{item.brand_name} · {item.sku}</div>
                    </td>
                    <td className="p-3 font-mono text-xs">{item.qr_code}<div className="text-gray-400">FIFO batch allocation</div></td>
                    <td className="p-3 text-right">
                      <input
                        type="number"
                        min="1"
                        max={item.available_qty}
                        step="1"
                        required
                        aria-label={`Quantity for ${item.sku}`}
                        value={item.quantity}
                        onChange={event => setCart(current => current.map(row => row.qr_code === item.qr_code
                          ? { ...row, quantity: Number(event.target.value) || 1 }
                          : row
                        ))}
                        className="w-20 rounded border p-2 text-right font-mono"
                      />
                      <div className="text-[10px] text-gray-400">{item.available_qty} available</div>
                    </td>
                    <td className="p-3 text-right font-mono">₹{Number(item.selling_price).toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold">₹{getItemTotal(item).toFixed(2)}</td>
                    <td className="p-3">
                      <button type="button" onClick={() => setCart(current => current.filter(row => row.qr_code !== item.qr_code))} className="text-xs font-bold text-red-600">
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-gray-50 p-4">
          <div className="text-sm font-black">Total: ₹{cartTotal.toFixed(2)}</div>
          <Button type="button" variant="success" disabled={submitting || cart.length === 0} onClick={completeSale}>
            {submitting ? 'Completing sales bill…' : 'Complete sale & create sales bill'}
          </Button>
        </div>
      </section>

      {role === "admin" && (
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href="/ledger/returns" className="font-bold text-blue-600 hover:underline">Customer return</Link>
          <Link href="/ledger/supplier-returns" className="font-bold text-blue-600 hover:underline">Return to supplier</Link>
          <Link href="/ledger/history" className="font-bold text-blue-600 hover:underline">View stock ledger</Link>
        </div>
      )}
    </div>
  );
}
