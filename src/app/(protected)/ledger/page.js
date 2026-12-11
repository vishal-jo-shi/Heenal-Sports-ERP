'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BrowserMultiFormatReader } from '@zxing/browser';
import Button from "@/components/Button";
import { useRouter } from 'next/navigation';
import { useUserRole } from "@/components/UserRoleContext";

export default function LedgerPage() {
  const { role } = useUserRole();
  const [qrCode, setQrCode] = useState('');
  const [cart, setCart] = useState([]);
  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState('');
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    let active = true;
    fetch('/api/locations', { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load sales locations.');
        return response.json();
      })
      .then(data => {
        if (active) setLocations(Array.isArray(data.locations) ? data.locations : []);
      })
      .catch(locationError => {
        if (active) setError(locationError.message || 'Could not load sales locations.');
      })
      .finally(() => {
        if (active) setLocationsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [completedInvoice, setCompletedInvoice] = useState(null);
  const cartKeyRef = useRef(0);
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
    if (!locationId) {
      setError('Choose the selling location before scanning items.');
      return;
    }
    if (!/^\d{11,20}$/.test(value)) {
      setError('Enter or scan an 11-or-more digit variation QR code.');
      return;
    }

    try {
      const response = await fetch(`/api/qr-codes?qr_code=${encodeURIComponent(value)}&location_id=${encodeURIComponent(locationId)}`);
      if (response.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "QR lookup failed.");
      if (result.item.available_qty < 1) {
        throw new Error(`${result.item.sku} is out of stock.`);
      }
      const existingItem = cart.find(item => item.qr_code === value);
      if (existingItem) {
        const alreadyUsed = cart
          .filter(item => item.qr_code === value)
          .reduce((sum, item) => sum + item.quantity * item.units_per_sale_unit, 0);
        const remainingBaseUnits = result.item.available_qty - alreadyUsed;
        if (remainingBaseUnits < existingItem.units_per_sale_unit) {
          throw new Error(`Only ${result.item.available_qty} ${result.item.base_unit} of ${result.item.sku} are available.`);
        }
        setCart(current => current.map(item => item.line_key === existingItem.line_key
          ? { ...item, quantity: item.quantity + 1, available_qty: result.item.available_qty }
          : item
        ));
      } else {
        setCart(current => [...current, {
          line_key: `${value}-${cartKeyRef.current++}`,
          qr_code: result.item.qr_code,
          product_name: result.item.product_name,
          brand_name: result.item.brand_name,
          sku: result.item.sku,
          specs: result.item.specs || {},
          base_unit: result.item.base_unit || 'units',
          pack_options: result.item.pack_options || [],
          package_option_id: null,
          sale_unit_label: result.item.base_unit || 'units',
          units_per_sale_unit: 1,
          quantity: 1,
          available_qty: result.item.available_qty,
          base_selling_price: Number(result.item.selling_price),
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
    if (!locationId) return setError("Choose the selling location before completing the sale.");
    if (cart.length === 0) return setError("Scan at least one in-stock variation before checkout.");
    const invalidQuantityItem = cart.find(item =>
      !Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
      item.quantity * item.units_per_sale_unit > item.available_qty
    );
    if (invalidQuantityItem) {
      return setError(`Enter a valid quantity of ${invalidQuantityItem.sale_unit_label} for ${invalidQuantityItem.sku}.`);
    }
    const requestedByQr = new Map();
    for (const item of cart) {
      requestedByQr.set(item.qr_code, (requestedByQr.get(item.qr_code) || 0) +
        item.quantity * item.units_per_sale_unit);
    }
    const oversoldItem = cart.find(item =>
      requestedByQr.get(item.qr_code) > item.available_qty
    );
    if (oversoldItem) {
      return setError(`The selected selling units exceed the ${oversoldItem.available_qty} ${oversoldItem.base_unit} in stock for ${oversoldItem.sku}.`);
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
              quantity: item.quantity,
              package_option_id: item.package_option_id
            })),
            location_id: locationId
          })
        });
        if (response.status === 401) {
          router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
          return;
        }
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not complete this sales bill.");
        setSuccess(`Sales bill ${result.invoice.invoice_number} completed. Total ₹${Number(result.invoice.total_amount).toFixed(2)}.`);
        setCompletedInvoice(result.invoice);
        setCart([]);
        router.push(`/sales-bills/${result.invoice.id}`);
      } catch (checkoutError) {
        setError(checkoutError.message || "Could not complete this sales bill.");
      } finally {
        setSubmitting(false);
      }
  };

  const getItemTotalCents = item =>
    Math.round(Number(item.selling_price) * 100) * item.quantity;
  const getItemBaseQty = item => item.quantity * item.units_per_sale_unit;
  const cartTotal = cart.reduce((total, item) => total + getItemTotalCents(item), 0) / 100;

  const updateSellingUnit = (item, packageOptionId) => {
    const option = packageOptionId === ''
      ? null
      : item.pack_options.find(candidate => String(candidate.id) === packageOptionId);
    if (packageOptionId !== '' && !option) {
      setError('The selected selling unit is no longer available. Reload the page and try again.');
      return;
    }
    const unitsPerSaleUnit = Number(option?.units_per_pack || 1);
    const otherBaseUnits = cart
      .filter(row => row.qr_code === item.qr_code && row.line_key !== item.line_key)
      .reduce((sum, row) => sum + getItemBaseQty(row), 0);
    const maxQuantity = Math.floor((item.available_qty - otherBaseUnits) / unitsPerSaleUnit);
    if (maxQuantity < 1) {
      setError(`There is not enough remaining stock for ${option?.pack_name || item.base_unit}.`);
      return;
    }
    setError('');
    setCart(current => current.map(row => row.line_key === item.line_key
      ? {
          ...row,
          package_option_id: option?.id ?? null,
          sale_unit_label: option?.pack_name || item.base_unit,
          units_per_sale_unit: unitsPerSaleUnit,
          quantity: Math.min(row.quantity, maxQuantity),
          selling_price: Number(option?.effective_selling_price ?? item.base_selling_price)
        }
      : row
    ));
  };

  const addAlternativeUnitLine = item => {
    const usedBaseUnits = cart
      .filter(row => row.qr_code === item.qr_code)
      .reduce((sum, row) => sum + getItemBaseQty(row), 0);
    if (usedBaseUnits >= item.available_qty) {
      setError(`No unallocated ${item.base_unit} remain for another ${item.sku} line.`);
      return;
    }
    setError('');
    setCart(current => [...current, {
      ...item,
      line_key: `${item.qr_code}-${cartKeyRef.current++}`,
      package_option_id: null,
      sale_unit_label: item.base_unit,
      units_per_sale_unit: 1,
      quantity: 1,
      selling_price: item.base_selling_price
    }]);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 text-gray-900">
      <div>
        <h1 className="text-2xl font-black text-blue-600">QR checkout</h1>
        <p className="mt-1 text-xs text-gray-500">Scan a variation QR, choose its base unit or a configured pack, and enter the selling quantity. Stock is always deducted in base units when the bill is completed.</p>
      </div>

      <div className="space-y-3 rounded-xl border bg-white p-4">
        <label className="block text-xs font-bold text-gray-600">
          Selling location
          <select
            required
            value={locationId}
            disabled={locationsLoading}
            onChange={event => {
              setLocationId(event.target.value);
              setCart([]);
              setError('');
            }}
            className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm font-semibold text-gray-900"
          >
            <option value="">{locationsLoading ? 'Loading locations…' : 'Choose the store / counter selling this stock'}</option>
            {locations.map(location => (
              <option key={location.id} value={location.id}>
                {location.parent_location_name} / {location.location_name} · {location.location_code}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-3">
        <form
          onSubmit={event => { event.preventDefault(); void addQrCode(); }}
          className="flex min-w-0 flex-1 flex-col gap-2 min-[380px]:flex-row"
        >
          <input
            ref={inputRef}
            value={qrCode}
            onChange={event => setQrCode(event.target.value)}
            disabled={!locationId}
            inputMode="numeric"
            placeholder="Scan or enter 11+ digit QR code"
            className="min-w-0 flex-1 rounded-lg border p-3 font-mono text-sm"
          />
          <Button
            type="submit"
            variant="primary"
            fullWidth={false}
            disabled={!locationId}
            className="shrink-0 whitespace-nowrap"
          >
            Add item
          </Button>
        </form>
        <Button
          type="button"
          variant="success"
          fullWidth={false}
          disabled={!locationId}
          className="shrink-0 whitespace-nowrap"
          onClick={() => { setError(''); setCameraOpen(true); }}
        >
          Scan with camera
        </Button>
        </div>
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
                  <th className="p-3">Selling unit / quantity</th>
                  <th className="p-3 text-right">Price per selling unit</th>
                  <th className="p-3 text-right">Line total</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {cart.map(item => (
                  <tr key={item.line_key}>
                    <td className="p-3">
                      <div className="font-bold">{item.product_name}</div>
                      <div className="text-xs text-gray-500">{item.brand_name} · {item.sku}</div>
                    </td>
                    <td className="p-3 font-mono text-xs">{item.qr_code}<div className="text-gray-400">FIFO batch allocation</div></td>
                    <td className="p-3">
                      <select
                        value={item.package_option_id ?? ''}
                        onChange={event => updateSellingUnit(item, event.target.value)}
                        aria-label={`Selling unit for ${item.sku}`}
                        className="mb-2 w-full min-w-32 rounded border bg-white p-2 text-xs"
                      >
                        <option value="">{item.base_unit} (base unit)</option>
                        {item.pack_options.map(option => (
                          <option key={option.id} value={option.id}>
                            {option.pack_name} · {option.units_per_pack} {item.base_unit}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        max={Math.floor((
                          item.available_qty - cart
                            .filter(row => row.qr_code === item.qr_code && row.line_key !== item.line_key)
                            .reduce((sum, row) => sum + getItemBaseQty(row), 0)
                        ) / item.units_per_sale_unit)}
                        step="1"
                        required
                        aria-label={`Quantity for ${item.sku}`}
                        value={item.quantity}
                        onChange={event => setCart(current => current.map(row => row.line_key === item.line_key
                          ? { ...row, quantity: Number(event.target.value) || 1 }
                          : row
                        ))}
                        className="w-20 rounded border p-2 text-right font-mono"
                      />
                      <span className="ml-2 text-xs font-semibold">{item.sale_unit_label}</span>
                      <div className="text-[10px] text-gray-400">{getItemBaseQty(item)} {item.base_unit} deducted · {Math.floor(item.available_qty / item.units_per_sale_unit)} selling unit(s) available</div>
                    </td>
                    <td className="p-3 text-right font-mono">₹{Number(item.selling_price).toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold">₹{(getItemTotalCents(item) / 100).toFixed(2)}</td>
                    <td className="p-3">
                      <button type="button" onClick={() => addAlternativeUnitLine(item)} className="mb-2 block text-xs font-bold text-blue-700">
                        Add another unit line
                      </button>
                      <button type="button" onClick={() => setCart(current => current.filter(row => row.line_key !== item.line_key))} className="text-xs font-bold text-red-600">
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

      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/ledger/returns" className="font-bold text-blue-600 hover:underline">Customer return</Link>
        {role === "admin" && (
          <>
            <Link href="/ledger/supplier-returns" className="font-bold text-blue-600 hover:underline">Return to supplier</Link>
            <Link href="/ledger/history" className="font-bold text-blue-600 hover:underline">View stock ledger</Link>
          </>
        )}
      </div>
    </div>
  );
}
