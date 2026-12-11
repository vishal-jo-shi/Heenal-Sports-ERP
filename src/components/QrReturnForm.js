'use client';
import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import Button from '@/components/Button';

export default function QrReturnForm({ type }) {
  const [qrCode, setQrCode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [locations, setLocations] = useState([]);
  const [locationId, setLocationId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef(null);

  const isSupplierReturn = type === 'SUPPLIER';

  useEffect(() => {
    if (!isSupplierReturn) return undefined;
    let active = true;
    fetch('/api/locations', { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Could not load stock locations.');
        return response.json();
      })
      .then(data => {
        if (!active) return;
        const options = Array.isArray(data.locations) ? data.locations : [];
        setLocations(options);
        if (options.length === 1) setLocationId(String(options[0].id));
      })
      .catch(locationError => {
        if (active) setError(locationError.message || 'Could not load stock locations.');
      });
    return () => {
      active = false;
    };
  }, [isSupplierReturn]);

  useEffect(() => {
    if (!cameraOpen || !videoRef.current) return;
    let active = true;
    let controls;
    const reader = new BrowserMultiFormatReader();
    reader.decodeFromVideoDevice(undefined, videoRef.current, result => {
      if (!active || !result) return;
      setQrCode(result.getText().trim());
      setCameraOpen(false);
    }).then(scannerControls => {
      controls = scannerControls;
      if (!active) controls.stop();
    }).catch(scanError => {
      if (!active) return;
      console.error('Camera QR scanner failed:', scanError);
      setError('Could not start the camera. Check permission and use HTTPS or localhost.');
      setCameraOpen(false);
    });
    return () => {
      active = false;
      controls?.stop();
    };
  }, [cameraOpen]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch('/api/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qr_code: qrCode,
          quantity: Number(quantity),
          invoice_number: invoiceNumber,
          location_id: locationId,
          returnType: type
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not process return.');
      setMessage(isSupplierReturn
        ? `${result.quantity} ${result.base_unit || 'base unit'} of ${qrCode} recorded as returned to supplier.`
        : `${result.quantity} ${result.base_unit || 'base unit'} of ${qrCode} returned against sales bill ${invoiceNumber}.`);
      setQrCode('');
      setQuantity('1');
      setInvoiceNumber('');
    } catch (submitError) {
      setError(submitError.message || 'Could not process return.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 rounded-xl border bg-white p-4 text-gray-900 sm:p-6">
      <div>
        <h1 className="text-xl font-black text-blue-600 sm:text-2xl">
          {isSupplierReturn ? 'Return stock to supplier' : 'Customer return'}
        </h1>
        <p className="mt-1 text-xs text-gray-500">
          {isSupplierReturn
            ? 'Scan a variation QR and enter the number of base units to return. Stock is removed oldest batch first.'
            : 'Enter the original sales bill number because a variation QR is shared by every unit of that SKU. Return quantity is entered in base units.'}
        </p>
      </div>
      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{message}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isSupplierReturn && (
          <label className="block text-xs font-bold text-gray-500">
            Original sales bill number
            <input
              required
              value={invoiceNumber}
              onChange={event => setInvoiceNumber(event.target.value)}
              placeholder="e.g. BILL-2026-000123 (older bill numbers also work)"
              className="mt-1.5 w-full rounded-lg border p-3 font-mono text-sm"
            />
          </label>
        )}
        {isSupplierReturn && (
          <label className="block text-xs font-bold text-gray-500">
            Current stock location
            <select
              required
              value={locationId}
              onChange={event => setLocationId(event.target.value)}
              className="mt-1.5 w-full rounded-lg border bg-white p-3 text-sm"
            >
              <option value="">Choose location</option>
              {locations.map(location => (
                <option key={location.id} value={location.id}>
                  {location.parent_location_name} / {location.location_name} · {location.location_code}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-xs font-bold text-gray-500">
          Variation QR code
          <input
            required
            autoFocus
            inputMode="numeric"
            pattern="[0-9]{11,20}"
            value={qrCode}
            onChange={event => setQrCode(event.target.value)}
            placeholder="Scan or enter 11+ digit QR code"
            className="mt-1.5 w-full rounded-lg border p-3 font-mono text-sm"
          />
        </label>
        <label className="block text-xs font-bold text-gray-500">
          Quantity (base units)
          <input
            required
            type="number"
            min="1"
            max="1000"
            step="1"
            value={quantity}
            onChange={event => setQuantity(event.target.value)}
            className="mt-1.5 w-full rounded-lg border p-3 font-mono text-sm"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant={isSupplierReturn ? 'primary' : 'success'} disabled={submitting}>
            {submitting ? 'Processing…' : isSupplierReturn ? 'Confirm supplier return' : 'Accept customer return'}
          </Button>
          <Button
            type="button"
            variant="primary"
            fullWidth={false}
            className="whitespace-nowrap"
            onClick={() => { setError(''); setCameraOpen(true); }}
          >
            Scan QR with camera
          </Button>
        </div>
      </form>
      {cameraOpen && (
        <div className="rounded-xl bg-black p-3">
          <video ref={videoRef} className="mx-auto max-h-80 w-full rounded-lg" />
          <button type="button" onClick={() => setCameraOpen(false)} className="mt-3 rounded-lg px-4 py-2 text-sm font-bold">
            Close camera
          </button>
        </div>
      )}
    </div>
  );
}
