'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Button from "@/components/Button";
import { errorFromResponse, messageForClientFailure } from "@/lib/client-error";

export default function AddProductPage() {
  const router = useRouter();
  const [variationsList, setVariationsList] = useState([]);
  const [masters, setMasters] = useState({ brands: [], locations: [], categories: [], subcategories: [] });
  const [loading, setLoading] = useState(true);
  const [isNewItem] = useState(false);
  const [specRows, setSpecRows] = useState([{ key: '', value: '' }]);

  const [formFields, setFormFields] = useState({
    variant_id: '',
    product_name: '',
    brand_id: '',
    category_id: '',
    subcategory_id: '',
    sku: '',
    qr_code: '',
    pack_option_id: '',
    size: '',
    color: '',
    batch_number: '',
    supplier_manufacturer: '',
    quantity: '',
    cost_price: '',
    selling_price: '',
    mrp: '',
    location_id: '',
    warranty_expiry: '',
    expiration_date: ''
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetch('/api/inventory')
      .then(async res => {
        if (!res.ok) throw await errorFromResponse(res, `Inventory request failed with status ${res.status}.`);
        return res.json();
      })
      .then(data => {
        setVariationsList(data.catalog || []);
        setMasters(data.masters || { brands: [], locations: [], categories: [], subcategories: [] });
        setLoading(false);
      })
      .catch(err => {
        console.error("Failed syncing infrastructure inventory options:", err);
        setError(messageForClientFailure(err, "Could not load product and master data. Please refresh and try again."));
        setLoading(false);
      });
  }, []);

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setError(''); 
    setSuccess('');

    if (!isNewItem && !formFields.variant_id) return setError('Please choose an active stock SKU catalog record profile.');
    if (isNewItem && (!formFields.sku || !formFields.brand_id || !formFields.category_id || !formFields.subcategory_id)) {
      return setError('Please provide a unique SKU, Brand, Category, and Subcategory classification for the new product.');
    }
    if (isNewItem) {
      const qr = formFields.qr_code.trim();
      if (!/^\d{11}$/.test(qr)) {
        return setError('QR code must be exactly 11 digits.');
      }
    }

    const specs = {};
    for (const row of specRows) {
      const key = row.key.trim();
      const value = row.value.trim();
      if (!key || !value) continue;
      if (Object.keys(specs).some(existingKey => existingKey.toLowerCase() === key.toLowerCase())) {
        return setError(`Specification key "${key}" is listed more than once.`);
      }
      specs[key] = value;
    }

    const payload = {
      ...formFields,
      is_new_catalog_item: isNewItem,
      specs: isNewItem ? specs : {}
    };

    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        return setError(data.error || `Request failed with status ${res.status}.`);
      }

      const packMultiplier = Number(selectedVariation?.pack_options?.find(option =>
        String(option.id) === formFields.pack_option_id
      )?.units_per_pack || 1);
      setSuccess(`Shipment recorded: ${Number(formFields.quantity) * packMultiplier} ${selectedVariation?.base_unit || 'base units'} added to stock.`);
      setTimeout(() => router.push('/'), 1500);
    } catch (submitError) {
      console.error("Failed to register product shipment:", submitError);
      setError(messageForClientFailure(submitError, "Could not save the shipment. Check the connection and try again."));
    }
  };

  const selectedVariation = variationsList.find(
    item => String(item.variant_id) === formFields.variant_id
  );

  return (
    <div className="mx-auto mt-0 w-full max-w-xl rounded-xl border bg-white p-4 text-gray-900 shadow-2xs sm:mt-4 sm:p-8">
      <h1 className="text-xl sm:text-2xl font-black text-blue-600 mb-1">Process Inward Stock Batch</h1>
      <p className="text-xs text-gray-500 mb-4">Receive stock for an existing variation. Create the product and its variations separately in the catalog.</p>
      
      <div className="mb-6 flex flex-col gap-2 rounded-xl border border-blue-100 bg-blue-50/50 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-blue-900">Need a new item? Set up its product and variation before receiving stock.</p>
        <Link href="/products" className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700">
          Open product catalog
        </Link>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 text-xs font-semibold rounded border border-red-200">{error}</div>}
      {success && <div className="mb-4 p-3 bg-green-50 text-green-700 text-xs font-semibold rounded border border-green-200">{success}</div>}

      <form onSubmit={handleFormSubmit} className="space-y-4">
              {!isNewItem ? (
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Select Active SKU profile</label>
            <select required value={formFields.variant_id} onChange={e => setFormFields({...formFields, variant_id: e.target.value, pack_option_id: ''})} className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-bold outline-none focus:ring-1 focus:ring-blue-500">
              <option value="">{loading ? "Loading Catalog Layers..." : "-- Choose Product Variant SKU --"}</option>
              {variationsList.map(item => (
                <option key={item.variant_id} value={item.variant_id}>
                  {item.sku} — {item.product_name} [{item.brand_name || 'Generic'}] · ₹{Number(item.selling_price).toFixed(2)} / {item.base_unit || 'units'}
                  {item.category_name ? ` · ${item.category_name}${item.subcategory_name ? ` / ${item.subcategory_name}` : ''}` : ''}
                </option>
              ))}
            </select>
            {selectedVariation && (
              <p className="mt-1 text-[10px] text-gray-500">
                Selling price: ₹{Number(selectedVariation.selling_price).toFixed(2)} per {selectedVariation.base_unit || 'unit'}. Restocking does not change the product or variation price.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 p-4 bg-blue-50/40 rounded-xl border border-blue-100">
            <h3 className="text-xs font-bold text-blue-700 uppercase tracking-widest mb-1">Catalog Matrix Parameters</h3>
            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">New Item Name</label>
              <input type="text" placeholder="e.g. Pure Drive Tennis Racket" required={isNewItem} value={formFields.product_name} onChange={e => setFormFields({...formFields, product_name: e.target.value})} className="w-full p-2 rounded-lg border text-xs bg-white text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"/>
            </div>
            <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Brand Master Relation</label>
                <select required={isNewItem} value={formFields.brand_id} onChange={e => setFormFields({...formFields, brand_id: e.target.value})} className="w-full p-2 rounded-lg border text-xs bg-white text-gray-900 outline-none focus:ring-1 focus:ring-blue-500 font-bold">
                  <option value="">-- Select Brand --</option>
                  {masters.brands.map(b => <option key={b.id} value={b.id}>{b.brand_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Category Master Relation</label>
                <select required={isNewItem} value={formFields.category_id} onChange={e => setFormFields({...formFields, category_id: e.target.value, subcategory_id: ''})} className="w-full p-2 rounded-lg border text-xs bg-white text-gray-900 outline-none focus:ring-1 focus:ring-blue-500 font-bold">
                  <option value="">-- Select Category --</option>
                  {masters.categories.map(c => <option key={c.id} value={c.id}>{c.category_name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Subcategory</label>
              <select
                required={isNewItem}
                value={formFields.subcategory_id}
                onChange={e => setFormFields({ ...formFields, subcategory_id: e.target.value })}
                disabled={!formFields.category_id}
                className="w-full rounded-lg border bg-white p-2 text-xs font-bold text-gray-900 outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100"
              >
                <option value="">-- Select Subcategory --</option>
                {masters.subcategories
                  .filter(subcategory => String(subcategory.category_id) === formFields.category_id)
                  .map(subcategory => (
                    <option key={subcategory.id} value={subcategory.id}>{subcategory.subcategory_name}</option>
                  ))}
              </select>
              {formFields.category_id && !masters.subcategories.some(
                subcategory => String(subcategory.category_id) === formFields.category_id
              ) && (
                <p className="mt-1 text-[10px] text-amber-700">
                  Add a subcategory for this category in Infrastructure Masters first.
                </p>
              )}
            </div>
            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Create Unique SKU String</label>
              <input type="text" placeholder="e.g. BB-PD-16X19-BLUE" required={isNewItem} value={formFields.sku} onChange={e => setFormFields({...formFields, sku: e.target.value})} className="w-full p-2 rounded-lg border text-xs font-mono bg-white text-gray-900 outline-none uppercase focus:ring-1 focus:ring-blue-500"/>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Variation QR Code (11 digits)</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{11}"
                maxLength={11}
                placeholder="e.g. 12345678901"
                required={isNewItem}
                value={formFields.qr_code}
                onChange={e => setFormFields({...formFields, qr_code: e.target.value.replace(/\D/g, '').slice(0, 11)})}
                className="w-full p-2 rounded-lg border text-xs font-mono bg-white text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
              />
              <p className="mt-1 text-[10px] text-gray-500">Enter a unique 11-digit numeric QR code. This is printed on the product label and used at checkout.</p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">Variation specifications</label>
                <button
                  type="button"
                  onClick={() => setSpecRows(rows => [...rows, { key: '', value: '' }])}
                  className="rounded-md border border-blue-200 px-2 py-1 text-xs font-bold text-blue-700"
                >
                  + Add specification
                </button>
              </div>
              {specRows.map((row, index) => (
                <div key={index} className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-[1fr_1fr_auto]">
                  <input
                    value={row.key}
                    onChange={event => setSpecRows(rows => rows.map((entry, rowIndex) =>
                      rowIndex === index ? { ...entry, key: event.target.value } : entry
                    ))}
                    placeholder="Key (e.g. Size)"
                    className="w-full rounded-lg border bg-white p-2 text-xs"
                  />
                  <input
                    value={row.value}
                    onChange={event => setSpecRows(rows => rows.map((entry, rowIndex) =>
                      rowIndex === index ? { ...entry, value: event.target.value } : entry
                    ))}
                    placeholder="Value (e.g. UK 8)"
                    className="w-full rounded-lg border bg-white p-2 text-xs"
                  />
                  <button
                    type="button"
                    aria-label={`Remove specification ${index + 1}`}
                    onClick={() => setSpecRows(rows => rows.length === 1 ? [{ key: '', value: '' }] : rows.filter((_, rowIndex) => rowIndex !== index))}
                    className="rounded-md border px-3 text-sm font-bold text-red-600"
                  >
                    −
                  </button>
                </div>
              ))}
              <p className="text-[10px] text-gray-500">Empty key/value rows are ignored when saving.</p>
            </div>
          </div>
        )}

        <hr className="border-gray-100 my-2" />
        
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Batch Identifier Lot Code</label>
            <input type="text" placeholder="e.g. BCH-LOT-2026" required value={formFields.batch_number} onChange={e => setFormFields({...formFields, batch_number: e.target.value})} className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-mono uppercase outline-none focus:ring-1 focus:ring-blue-500"/>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Distributor Source Node</label>
            <input type="text" placeholder="e.g. Babolat Distribution" required value={formFields.supplier_manufacturer} onChange={e => setFormFields({...formFields, supplier_manufacturer: e.target.value})} className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 outline-none"/>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Quantity received</label>
            <input type="number" min="1" required value={formFields.quantity} onChange={e => setFormFields({...formFields, quantity: e.target.value})} className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-mono outline-none"/>
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Receiving unit</label>
            <select
              value={formFields.pack_option_id}
              onChange={e => setFormFields({ ...formFields, pack_option_id: e.target.value })}
              disabled={!selectedVariation}
              className="w-full rounded-xl border bg-gray-50 p-2.5 text-sm text-gray-900 disabled:bg-gray-100"
            >
              <option value="">{selectedVariation?.base_unit || 'Base unit'}</option>
              {(selectedVariation?.pack_options || []).map(option => (
                <option key={option.id} value={option.id}>{option.pack_name} · {option.units_per_pack} {selectedVariation.base_unit || 'units'}</option>
              ))}
            </select>
            {selectedVariation && formFields.quantity && (
              <p className="mt-1 text-[10px] text-blue-700">
                Adds {Number(formFields.quantity) * Number(selectedVariation.pack_options?.find(option => String(option.id) === formFields.pack_option_id)?.units_per_pack || 1)} {selectedVariation.base_unit || 'units'} to stock.
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Wholesale cost per {selectedVariation?.base_unit || 'base unit'} (₹)</label>
            <input type="number" step="0.01" required value={formFields.cost_price} onChange={e => setFormFields({...formFields, cost_price: e.target.value})} className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-mono outline-none"/>
          </div>
          {isNewItem && (
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Variation Selling Price per base unit (₹)</label>
              <input type="number" min="0" step="0.01" required value={formFields.selling_price} onChange={e => setFormFields({...formFields, selling_price: e.target.value})} className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-mono outline-none"/>
              <p className="mt-1 text-[10px] text-gray-400">Defaults to MRP; this price is shared by every batch of the variation.</p>
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Retail MRP per {selectedVariation?.base_unit || 'base unit'} (₹)</label>
            <input
              type="number"
              step="0.01"
              required
              value={formFields.mrp}
              onChange={e => setFormFields(current => ({
                ...current,
                mrp: e.target.value,
                selling_price: !current.selling_price || current.selling_price === current.mrp
                  ? e.target.value
                  : current.selling_price
              }))}
              className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-mono outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Existing warehouse location</label>
          <select
            required
            value={formFields.location_id}
            onChange={e => setFormFields({ ...formFields, location_id: e.target.value })}
            className="w-full p-2.5 border rounded-xl text-sm bg-gray-50 text-gray-900 font-bold outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">-- Choose Existing Location --</option>
            {masters.locations.filter(location => location.parent_location_id !== null).map(location => (
              <option key={location.id} value={location.id}>
                {location.display_name} · {location.location_code}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[10px] text-gray-500">Locations are managed in Infrastructure Masters. Select an existing location here.</p>
        </div>

        <div className="pt-2">
          <Button type="submit" variant="primary">Record received stock</Button>
        </div>
      </form>
    </div>
  );
}
