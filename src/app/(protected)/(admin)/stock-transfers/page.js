'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorFromResponse } from '@/lib/client-error';

const emptyData = { locations: [], stock: [], history: [] };

function formatLocation(row, locationType) {
  const parent = locationType === 'from'
    ? row.from_parent_name
    : row.to_parent_name;
  const name = locationType === 'from'
    ? row.from_location_name
    : row.to_location_name;
  return parent ? `${parent} / ${name}` : name;
}

export default function StockTransfersPage() {
  const [data, setData] = useState(emptyData);
  const [fromLocationId, setFromLocationId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [variationId, setVariationId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [packOptionId, setPackOptionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fetchData = useCallback(async () => {
    const response = await fetch('/api/stock-transfers', { cache: 'no-store' });
    if (!response.ok) throw await errorFromResponse(response, 'Could not load location stock.');
    return response.json();
  }, []);

  useEffect(() => {
    let active = true;
    fetchData()
      .then(result => {
        if (active) setData(result);
      })
      .catch(loadError => {
        if (active) setError(loadError.message || 'Could not load location stock.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [fetchData]);

  const sourceStock = data.stock.filter(row =>
    String(row.location_id) === fromLocationId
  );
  const variations = useMemo(() => {
    const byVariation = new Map();
    for (const row of sourceStock) {
      const current = byVariation.get(row.variation_id);
      if (current) {
        current.available_qty += Number(row.on_hand_qty);
      } else {
        byVariation.set(row.variation_id, {
          variation_id: row.variation_id,
          product_name: row.product_name,
          sku: row.sku,
          qr_code: row.qr_code,
          specs: row.specs || {},
          base_unit: row.base_unit || 'units',
          pack_options: row.pack_options || [],
          available_qty: Number(row.on_hand_qty)
        });
      }
    }
    return [...byVariation.values()].sort((a, b) => a.product_name.localeCompare(b.product_name) || a.sku.localeCompare(b.sku));
  }, [sourceStock]);
  const selectedVariation = variations.find(row => String(row.variation_id) === variationId);
  const availableBatches = sourceStock.filter(row =>
    String(row.variation_id) === variationId
  );
  const selectedBatch = availableBatches.find(row => String(row.batch_id) === batchId);
  const selectedAvailableQuantity = selectedBatch
    ? Number(selectedBatch.on_hand_qty)
    : selectedVariation?.available_qty || 0;
  const selectedPackOption = selectedVariation?.pack_options.find(
    option => String(option.id) === packOptionId
  );
  const unitsPerTransferUnit = Number(selectedPackOption?.units_per_pack || 1);
  const availableTransferQuantity = Math.floor(selectedAvailableQuantity / unitsPerTransferUnit);

  const submitTransfer = async event => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/stock-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_location_id: fromLocationId,
          to_location_id: toLocationId,
          variation_id: variationId,
          batch_id: batchId || null,
          pack_option_id: packOptionId || null,
          quantity
        })
      });
      if (!response.ok) throw await errorFromResponse(response, 'The transfer could not be completed.');
      const result = await response.json();
      const movedDescription = result.units_per_sale_unit > 1
        ? `${result.requested_quantity} ${result.unit_label} (${result.base_quantity} ${result.base_unit})`
        : `${result.base_quantity} ${result.base_unit}`;
      setNotice(`Transfer #${result.transfer_id} completed: ${movedDescription} moved.`);
      setQuantity('');
      setBatchId('');
      setPackOptionId('');
      setData(await fetchData());
    } catch (transferError) {
      setError(transferError.message || 'The transfer could not be completed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 text-gray-900">
      <header className="border-b pb-4">
        <p className="text-xs font-black uppercase tracking-widest text-blue-600">Inventory operations</p>
        <h1 className="mt-1 text-2xl font-black sm:text-3xl">Location stock & transfers</h1>
        <p className="mt-1 max-w-3xl text-sm text-gray-600">
          Transfer a variation between sub-locations. The QR stays the same and each source batch remains traceable.
        </p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <form onSubmit={submitTransfer} className="space-y-4 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-black">Transfer stock</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="block text-sm font-semibold text-gray-700">
            Current location
            <select required value={fromLocationId} onChange={event => {
              setFromLocationId(event.target.value);
              setVariationId('');
              setBatchId('');
              setPackOptionId('');
              setQuantity('');
            }} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm">
              <option value="">Select source sub-location</option>
              {data.locations.map(location => (
                <option key={location.id} value={location.id}>{location.display_name} · {location.location_code}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            Destination location
            <select required value={toLocationId} onChange={event => setToLocationId(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm">
              <option value="">Select destination sub-location</option>
              {data.locations.filter(location => String(location.id) !== fromLocationId).map(location => (
                <option key={location.id} value={location.id}>{location.display_name} · {location.location_code}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="block text-sm font-semibold text-gray-700 md:col-span-2">
            Variation / SKU
            <select required value={variationId} onChange={event => {
              setVariationId(event.target.value);
              setBatchId('');
              setPackOptionId('');
              setQuantity('');
            }} disabled={!fromLocationId} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm disabled:bg-gray-100">
              <option value="">Select in-stock variation</option>
              {variations.map(variation => (
                <option key={variation.variation_id} value={variation.variation_id}>
                  {variation.product_name} · {variation.sku} · {variation.available_qty} {variation.base_unit} available
                </option>
              ))}
            </select>
            {selectedVariation && <span className="mt-1 block text-xs font-normal text-gray-500">QR: {selectedVariation.qr_code} · inventory is tracked in {selectedVariation.base_unit}.</span>}
          </label>
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-gray-700">
              Transfer unit
              <select
                value={packOptionId}
                onChange={event => {
                  setPackOptionId(event.target.value);
                  setQuantity('');
                }}
                disabled={!selectedVariation}
                className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm disabled:bg-gray-100"
              >
                <option value="">{selectedVariation?.base_unit || 'Base unit'}</option>
                {(selectedVariation?.pack_options || []).map(option => (
                  <option key={option.id} value={option.id}>{option.pack_name} · {option.units_per_pack} {selectedVariation.base_unit}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold text-gray-700">
              Quantity to transfer
              <input required type="number" min="1" max={availableTransferQuantity || undefined} step="1" value={quantity} onChange={event => setQuantity(event.target.value)} disabled={!variationId} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm disabled:bg-gray-100" />
              <span className="mt-1 block text-xs font-normal text-gray-500">
                {availableTransferQuantity} {selectedPackOption?.pack_name || selectedVariation?.base_unit || 'units'} available
                {selectedVariation && ` · ${selectedAvailableQuantity} ${selectedVariation.base_unit} in stock`}
              </span>
            </label>
          </div>
        </div>
        {variationId && (
          <label className="block max-w-2xl text-sm font-semibold text-gray-700">
            Batch selection
            <select value={batchId} onChange={event => setBatchId(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm">
              <option value="">Automatically use oldest available batch(es)</option>
              {availableBatches.map(batch => (
                <option key={batch.batch_id} value={batch.batch_id}>
                  {batch.source_batch_number} · {batch.on_hand_qty} {selectedVariation?.base_unit} available · received {new Date(batch.received_date).toLocaleDateString()}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" disabled={submitting || loading || !variations.length} className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
          {submitting ? 'Transferring…' : 'Transfer stock'}
        </button>
      </form>

      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="border-b p-4">
          <h2 className="font-black">Stock by location</h2>
          <p className="mt-1 text-xs text-gray-500">Each row is a stock lot at its current sub-location.</p>
        </div>
        {loading ? <p className="p-5 text-sm text-gray-500">Loading stock…</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr><th className="p-3">Location</th><th className="p-3">Product / SKU</th><th className="p-3">Batch</th><th className="p-3 text-right">Quantity</th></tr>
              </thead>
              <tbody className="divide-y">
                {data.stock.map(row => (
                  <tr key={row.batch_id}>
                    <td className="p-3"><span className="font-mono font-bold text-blue-700">{row.location_code}</span><span className="mt-0.5 block text-xs text-gray-500">{row.parent_location_name} / {row.location_name}</span></td>
                    <td className="p-3"><span className="font-semibold">{row.product_name}</span><span className="mt-0.5 block font-mono text-xs text-gray-500">{row.sku}</span></td>
                    <td className="p-3 font-mono text-xs">{row.source_batch_number}</td>
                    <td className="p-3 text-right font-bold">{row.on_hand_qty} {row.base_unit || 'units'}</td>
                  </tr>
                ))}
                {data.stock.length === 0 && <tr><td colSpan="4" className="p-6 text-center text-sm text-gray-500">No stock is currently assigned to a sub-location.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="border-b p-4"><h2 className="font-black">Recent transfers</h2></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[42rem] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr><th className="p-3">Transfer</th><th className="p-3">Variation</th><th className="p-3">From</th><th className="p-3">To</th><th className="p-3 text-right">Quantity</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.history.map(row => (
                <tr key={row.id}>
                  <td className="p-3"><span className="font-bold">#{row.id}</span><span className="mt-0.5 block text-xs text-gray-500">{new Date(row.created_at).toLocaleString()}</span></td>
                  <td className="p-3"><span className="font-semibold">{row.product_name}</span><span className="mt-0.5 block font-mono text-xs text-gray-500">{row.sku}</span></td>
                  <td className="p-3 text-xs">{formatLocation(row, 'from')}</td>
                  <td className="p-3 text-xs">{formatLocation(row, 'to')}</td>
                  <td className="p-3 text-right font-bold">{row.quantity} {row.base_unit || 'units'}</td>
                </tr>
              ))}
              {data.history.length === 0 && <tr><td colSpan="5" className="p-6 text-center text-sm text-gray-500">No stock transfers yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
