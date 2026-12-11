'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorFromResponse } from '@/lib/client-error';

const emptyProduct = {
  product_name: '',
  brand_id: '',
  category_id: '',
  subcategory_id: '',
  description: '',
  has_variable_prices: false,
  default_selling_price: ''
};

function SpecificationFields({ label, rows, setRows }) {
  const updateRow = (index, key, value) => {
    setRows(current => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, [key]: value } : row
    ));
  };

  return (
    <fieldset className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <legend className="text-sm font-bold text-gray-700">{label}</legend>
        <button
          type="button"
          onClick={() => setRows(current => [...current, { key: '', value: '' }])}
          className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
        >
          Add field
        </button>
      </div>
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input
            value={row.key}
            onChange={event => updateRow(index, 'key', event.target.value)}
            placeholder="Name (e.g. Material)"
            aria-label={`${label} name ${index + 1}`}
            className="min-w-0 rounded-lg border p-2.5 text-sm"
          />
          <input
            value={row.value}
            onChange={event => updateRow(index, 'value', event.target.value)}
            placeholder="Value"
            aria-label={`${label} value ${index + 1}`}
            className="min-w-0 rounded-lg border p-2.5 text-sm"
          />
          <button
            type="button"
            onClick={() => setRows(current => current.length === 1
              ? [{ key: '', value: '' }]
              : current.filter((_, rowIndex) => rowIndex !== index))}
            aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
            className="rounded-lg border px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50"
          >
            Remove
          </button>
        </div>
      ))}
    </fieldset>
  );
}

function PackOptionFields({ rows, setRows, baseUnit }) {
  const updateRow = (index, key, value) => {
    setRows(current => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, [key]: value } : row
    ));
  };

  return (
    <fieldset className="space-y-2 rounded-lg border bg-gray-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-bold text-gray-700">Optional pack sizes</legend>
        <button
          type="button"
          onClick={() => setRows(current => [...current, { pack_name: '', units_per_pack: '', selling_price: '' }])}
          className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
        >
          Add pack size
        </button>
      </div>
      {rows.map((row, index) => (
        <div key={row.id || index} className="grid grid-cols-1 gap-2 rounded-lg bg-white p-2 sm:grid-cols-[1fr_0.7fr_0.8fr_auto]">
          <input
            required
            maxLength={80}
            value={row.pack_name}
            onChange={event => updateRow(index, 'pack_name', event.target.value)}
            placeholder="Pack label (e.g. Box of 12)"
            aria-label={`Pack label ${index + 1}`}
            className="min-w-0 rounded-lg border p-2 text-sm"
          />
          <label className="text-[11px] font-semibold text-gray-500">
            {baseUnit || 'Base units'} per pack
            <input
              required
              type="number"
              min="2"
              step="1"
              value={row.units_per_pack}
              onChange={event => updateRow(index, 'units_per_pack', event.target.value)}
              aria-label={`Base units per pack ${index + 1}`}
              className="mt-1 w-full rounded-lg border p-2 text-sm font-normal text-gray-900"
            />
          </label>
          <label className="text-[11px] font-semibold text-gray-500">
            Pack price (₹, optional)
            <input
              type="number"
              min="0"
              step="0.01"
              value={row.selling_price}
              onChange={event => updateRow(index, 'selling_price', event.target.value)}
              aria-label={`Pack selling price ${index + 1}`}
              className="mt-1 w-full rounded-lg border p-2 text-sm font-normal text-gray-900"
            />
          </label>
          <button
            type="button"
            onClick={() => setRows(current => current.filter((_, rowIndex) => rowIndex !== index))}
            aria-label={`Remove pack size ${index + 1}`}
            className="rounded-lg border px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50"
          >
            Remove
          </button>
        </div>
      ))}
      <p className="text-xs text-gray-500">
        Blank pack price uses base-unit price × pack size. Removing a pack option disables it for new activity; past bills keep their snapshots.
      </p>
    </fieldset>
  );
}

function toSpecificationObject(rows) {
  const result = {};
  for (const row of rows) {
    const key = row.key.trim();
    const value = row.value.trim();
    if (!key && !value) continue;
    if (!key || !value) throw new Error('Complete both the name and value for each specification.');
    if (Object.keys(result).some(existing => existing.toLowerCase() === key.toLowerCase())) {
      throw new Error(`Specification "${key}" is listed more than once.`);
    }
    result[key] = value;
  }
  return result;
}

export default function ProductCatalogPage() {
  const [catalog, setCatalog] = useState({ products: [], variations: [], masters: { brands: [], categories: [], subcategories: [] } });
  const [productForm, setProductForm] = useState(emptyProduct);
  const [sharedSpecRows, setSharedSpecRows] = useState([{ key: '', value: '' }]);
  const [variationForm, setVariationForm] = useState({ product_id: '', sku: '', qr_code: '', selling_price: '', base_unit: 'units' });
  const [variationSpecRows, setVariationSpecRows] = useState([{ key: '', value: '' }]);
  const [variationPackOptions, setVariationPackOptions] = useState([]);
  const [editingUnitVariation, setEditingUnitVariation] = useState(null);
  const [unitForm, setUnitForm] = useState({ base_unit: 'units', pack_options: [], confirm_existing_base_unit: false });
  const [loading, setLoading] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);
  const [savingVariation, setSavingVariation] = useState(false);
  const [deletingVariationId, setDeletingVariationId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fetchCatalog = useCallback(async () => {
    const response = await fetch('/api/products', { cache: 'no-store' });
    if (!response.ok) throw await errorFromResponse(response, 'Could not load the product catalog.');
    return response.json();
  }, []);

  const loadCatalog = useCallback(async (preferredProductId = '') => {
    const data = await fetchCatalog();
    setCatalog(data);
    setVariationForm(current => ({
      ...current,
      product_id: preferredProductId || current.product_id || String(data.products[0]?.id || '')
    }));
  }, [fetchCatalog]);

  useEffect(() => {
    let active = true;
    fetchCatalog()
      .then(data => {
        if (!active) return;
        setCatalog(data);
        setVariationForm(current => ({
          ...current,
          product_id: current.product_id || String(data.products[0]?.id || '')
        }));
      })
      .catch(loadError => {
        if (active) setError(loadError.message || 'Could not load the product catalog.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [fetchCatalog]);

  const selectedProduct = useMemo(
    () => catalog.products.find(product => String(product.id) === variationForm.product_id),
    [catalog.products, variationForm.product_id]
  );
  const productVariations = catalog.variations.filter(
    variation => String(variation.product_id) === variationForm.product_id
  );
  const availableSubcategories = catalog.masters.subcategories.filter(
    subcategory => String(subcategory.category_id) === productForm.category_id
  );

  const createProduct = async event => {
    event.preventDefault();
    setSavingProduct(true);
    setError('');
    setNotice('');
    try {
      const body = {
        type: 'product',
        ...productForm,
        default_selling_price: productForm.has_variable_prices
          ? null
          : productForm.default_selling_price,
        shared_specs: toSpecificationObject(sharedSpecRows)
      };
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!response.ok) throw await errorFromResponse(response, 'Could not create the product.');
      const result = await response.json();
      await loadCatalog(String(result.product.id));
      setProductForm(emptyProduct);
      setSharedSpecRows([{ key: '', value: '' }]);
      setNotice(`Product "${result.product.product_name}" created. Add one or more variations, then receive stock.`);
    } catch (saveError) {
      setError(saveError.message || 'Could not create the product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const createVariation = async event => {
    event.preventDefault();
    setSavingVariation(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'variation',
          ...variationForm,
          specs: toSpecificationObject(variationSpecRows),
          pack_options: variationPackOptions
        })
      });
      if (!response.ok) throw await errorFromResponse(response, 'Could not create the variation.');
      const result = await response.json();
      await loadCatalog(String(result.variation.product_id));
      setVariationForm(current => ({ ...current, sku: '', qr_code: '', selling_price: '' }));
      setVariationSpecRows([{ key: '', value: '' }]);
      setVariationPackOptions([]);
      setNotice(`Variation ${result.variation.sku} created. Its QR identity is unchanged and ready for printing.`);
    } catch (saveError) {
      setError(saveError.message || 'Could not create the variation.');
    } finally {
      setSavingVariation(false);
    }
  };

  const openUnitEditor = variation => {
    setEditingUnitVariation(variation);
    setUnitForm({
      base_unit: variation.base_unit || 'units',
      confirm_existing_base_unit: false,
      pack_options: (variation.pack_options || []).map(option => ({
        id: option.id,
        pack_name: option.pack_name,
        units_per_pack: String(option.units_per_pack),
        selling_price: option.selling_price == null ? '' : String(option.selling_price)
      }))
    });
  };

  const saveUnitOptions = async event => {
    event.preventDefault();
    if (!editingUnitVariation) return;
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'unit-options',
          variation_id: editingUnitVariation.id,
          ...unitForm
        })
      });
      if (!response.ok) throw await errorFromResponse(response, 'Could not update the variation units.');
      await loadCatalog(String(editingUnitVariation.product_id));
      setEditingUnitVariation(null);
      setNotice(`Selling units updated for ${editingUnitVariation.sku}. Stock remains tracked in base units.`);
    } catch (saveError) {
      setError(saveError.message || 'Could not update the variation units.');
    }
  };

  const deleteVariation = async variation => {
    const confirmed = window.confirm(
      `Delete ${variation.sku} from ${selectedProduct.product_name}? This is only allowed when it has no batches, sales, returns, transfers, or serialized stock.`
    );
    if (!confirmed) return;

    setDeletingVariationId(variation.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/products', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'variation', variation_id: variation.id })
      });
      if (!response.ok) throw await errorFromResponse(response, 'Could not delete the variation.');
      setCatalog(current => ({
        ...current,
        products: current.products.map(product => String(product.id) === String(variation.product_id)
          ? { ...product, variation_count: Math.max(0, Number(product.variation_count) - 1) }
          : product),
        variations: current.variations.filter(item => item.id !== variation.id)
      }));
      setNotice(`Variation ${variation.sku} was deleted.`);
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete the variation.');
    } finally {
      setDeletingVariationId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 text-gray-900">
      <header className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-blue-600">Catalog management</p>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">Products and variations</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-600">
            Create the shared product record first, then add each sellable SKU. Stock and location are managed separately.
          </p>
        </div>
        <Link href="/add-product" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700">
          Receive or restock
        </Link>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {loading ? (
        <div className="rounded-xl border bg-white p-6 text-sm text-gray-500">Loading product catalog…</div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          <form onSubmit={createProduct} className="min-w-0 space-y-4 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
            <div>
              <h2 className="text-lg font-black">1. Create a product</h2>
              <p className="mt-1 text-xs text-gray-500">Enter details shared by all its variations. This does not create stock or a QR code.</p>
            </div>
            <label className="block text-sm font-semibold text-gray-700">
              Product name
              <input required maxLength={255} value={productForm.product_name} onChange={event => setProductForm(current => ({ ...current, product_name: event.target.value }))} className="mt-1 w-full rounded-lg border p-2.5 text-sm" placeholder="e.g. SG Club Cricket Bat" />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-gray-700">
                Brand
                <select required value={productForm.brand_id} onChange={event => setProductForm(current => ({ ...current, brand_id: event.target.value }))} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm">
                  <option value="">Select brand</option>
                  {catalog.masters.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.brand_name}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold text-gray-700">
                Category
                <select required value={productForm.category_id} onChange={event => setProductForm(current => ({ ...current, category_id: event.target.value, subcategory_id: '' }))} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm">
                  <option value="">Select category</option>
                  {catalog.masters.categories.map(category => <option key={category.id} value={category.id}>{category.category_name}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-sm font-semibold text-gray-700">
              Subcategory
              <select required value={productForm.subcategory_id} onChange={event => setProductForm(current => ({ ...current, subcategory_id: event.target.value }))} disabled={!productForm.category_id} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm disabled:bg-gray-100">
                <option value="">Select subcategory</option>
                {availableSubcategories.map(subcategory => <option key={subcategory.id} value={subcategory.id}>{subcategory.subcategory_name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold text-gray-700">
              Description or model/series (optional)
              <textarea maxLength={2000} rows={2} value={productForm.description} onChange={event => setProductForm(current => ({ ...current, description: event.target.value }))} className="mt-1 w-full rounded-lg border p-2.5 text-sm" />
            </label>
            <label className="flex items-start gap-3 rounded-lg border bg-gray-50 p-3 text-sm">
              <input
                type="checkbox"
                checked={productForm.has_variable_prices}
                onChange={event => setProductForm(current => ({
                  ...current,
                  has_variable_prices: event.target.checked
                }))}
                className="mt-0.5 h-4 w-4 accent-blue-600"
              />
              <span>
                <span className="block font-bold text-gray-800">Allow different prices for variations</span>
                <span className="mt-0.5 block text-xs font-normal text-gray-500">
                  When unchecked, every variation uses one shared product price.
                </span>
              </span>
            </label>
            {!productForm.has_variable_prices && (
              <label className="block text-sm font-semibold text-gray-700">
                Shared base-unit selling price (₹)
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={productForm.default_selling_price}
                  onChange={event => setProductForm(current => ({
                    ...current,
                    default_selling_price: event.target.value
                  }))}
                  className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm sm:max-w-xs"
                />
              </label>
            )}
            <SpecificationFields label="Shared specifications (optional)" rows={sharedSpecRows} setRows={setSharedSpecRows} />
            <button type="submit" disabled={savingProduct} className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
              {savingProduct ? 'Saving product…' : 'Create product'}
            </button>
          </form>

          <div className="min-w-0 space-y-5">
            <form onSubmit={createVariation} className="space-y-4 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
              <div>
                <h2 className="text-lg font-black">2. Add a variation</h2>
                <p className="mt-1 text-xs text-gray-500">A variation is a specific sellable SKU. The existing 11-digit QR format is retained.</p>
              </div>
              <label className="block text-sm font-semibold text-gray-700">
                Product
                <select required value={variationForm.product_id} onChange={event => setVariationForm(current => ({ ...current, product_id: event.target.value, selling_price: '' }))} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm">
                  <option value="">Select product</option>
                  {catalog.products.map(product => <option key={product.id} value={product.id}>{product.product_name} · {product.brand_name || 'No brand'}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-gray-700">
                  SKU
                  <input required maxLength={100} value={variationForm.sku} onChange={event => setVariationForm(current => ({ ...current, sku: event.target.value.toUpperCase() }))} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm" />
                </label>
                <label className="block text-sm font-semibold text-gray-700">
                  Variation QR (11 digits)
                  <input required inputMode="numeric" pattern="\d{11}" maxLength={11} value={variationForm.qr_code} onChange={event => setVariationForm(current => ({ ...current, qr_code: event.target.value.replace(/\D/g, '').slice(0, 11) }))} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm" />
                </label>
              </div>
              {selectedProduct?.has_variable_prices ? (
                <label className="block text-sm font-semibold text-gray-700">
                  Base-unit selling price (₹ per {variationForm.base_unit || 'unit'})
                  <input required type="number" min="0" step="0.01" value={variationForm.selling_price} onChange={event => setVariationForm(current => ({ ...current, selling_price: event.target.value }))} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm sm:max-w-xs" />
                </label>
              ) : selectedProduct?.default_selling_price != null ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                  Shared product price: <strong>₹{Number(selectedProduct.default_selling_price).toFixed(2)}</strong>. This variation will use the same price as the product&apos;s other variations.
                </p>
              ) : selectedProduct ? (
                <label className="block text-sm font-semibold text-gray-700">
                  Set shared base-unit selling price (₹)
                  <input required type="number" min="0" step="0.01" value={variationForm.selling_price} onChange={event => setVariationForm(current => ({ ...current, selling_price: event.target.value }))} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm sm:max-w-xs" />
                  <span className="mt-1 block text-xs font-normal text-gray-500">This legacy product has no price saved yet; the price entered here will become its shared price.</span>
                </label>
              ) : null}
              <label className="block text-sm font-semibold text-gray-700">
                Stock base unit
                <input
                  required
                  maxLength={50}
                  value={variationForm.base_unit}
                  onChange={event => setVariationForm(current => ({ ...current, base_unit: event.target.value }))}
                  className="mt-1 w-full rounded-lg border p-2.5 text-sm sm:max-w-xs"
                  placeholder="e.g. pairs, balls, pieces"
                />
                <span className="mt-1 block text-xs font-normal text-gray-500">Choose the single unit counted in stock. Use the plural label shown on inventory screens.</span>
              </label>
              <PackOptionFields rows={variationPackOptions} setRows={setVariationPackOptions} baseUnit={variationForm.base_unit} />
              <SpecificationFields label="Variation specifications (optional)" rows={variationSpecRows} setRows={setVariationSpecRows} />
              <button type="submit" disabled={savingVariation || !catalog.products.length} className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
                {savingVariation ? 'Saving variation…' : 'Add variation'}
              </button>
            </form>

            {selectedProduct && (
              <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
                <div className="border-b bg-gray-50 p-4">
                  <h2 className="font-black">{selectedProduct.product_name}</h2>
                  <p className="mt-1 text-xs text-gray-500">
                    {selectedProduct.brand_name || 'No brand'} · {selectedProduct.category_name || 'No category'} · {productVariations.length} variation(s)
                  </p>
                  <p className="mt-1 text-xs font-semibold text-gray-600">
                    {selectedProduct.has_variable_prices
                      ? 'Each variation can have a different selling price.'
                      : selectedProduct.default_selling_price != null
                        ? `Shared selling price: ₹${Number(selectedProduct.default_selling_price).toFixed(2)}`
                        : 'Shared product price will be set when you add the first variation.'}
                  </p>
                  {Object.keys(selectedProduct.shared_specs || {}).length > 0 && (
                    <p className="mt-2 text-xs text-gray-600">
                      Shared: {Object.entries(selectedProduct.shared_specs).map(([key, value]) => `${key}: ${value}`).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[40rem] text-left text-xs">
                    <thead className="bg-white text-gray-500">
                      <tr><th className="p-3">SKU</th><th className="p-3">Variation details</th><th className="p-3">QR</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">Actions</th></tr>
                    </thead>
                    <tbody className="divide-y">
                      {productVariations.map(variation => (
                        <tr key={variation.id}>
                          <td className="p-3 font-mono font-bold">{variation.sku}</td>
                          <td className="p-3 text-gray-600">
                            {Object.entries(variation.specs || {}).map(([key, value]) => `${key}: ${value}`).join(' · ') || '—'}
                            <span className="mt-1 block text-[11px] text-gray-500">Base unit: {variation.base_unit || 'units'}{variation.pack_options?.length ? ` · ${variation.pack_options.map(option => option.pack_name).join(', ')}` : ''}</span>
                          </td>
                          <td className="p-3 font-mono">{variation.qr_code}</td>
                          <td className="p-3 text-right">₹{Number(variation.selling_price).toFixed(2)} / {variation.base_unit || 'unit'}</td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() => openUnitEditor(variation)}
                              className="mr-2 rounded-lg border px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
                            >
                              Selling units
                            </button>
                            <button
                              type="button"
                              disabled={deletingVariationId === variation.id}
                              onClick={() => deleteVariation(variation)}
                              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {deletingVariationId === variation.id ? 'Deleting…' : 'Delete'}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {productVariations.length === 0 && <tr><td colSpan="5" className="p-4 text-center text-gray-500">No variations yet. Add the first sellable SKU above.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
      {editingUnitVariation && (
        <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <form onSubmit={saveUnitOptions} className="my-auto max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-black">Selling units · {editingUnitVariation.sku}</h2>
                <p className="text-xs text-gray-500">QR labels still identify this variation; staff select its selling unit after scanning.</p>
              </div>
              <button type="button" onClick={() => setEditingUnitVariation(null)} className="text-sm font-bold text-gray-500">Close</button>
            </div>
            <label className="block text-sm font-semibold text-gray-700">
              Stock base unit
              <input
                required
                maxLength={50}
                value={unitForm.base_unit}
                onChange={event => setUnitForm(current => ({ ...current, base_unit: event.target.value }))}
                className="mt-1 w-full rounded-lg border p-2.5 text-sm sm:max-w-sm"
              />
            </label>
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Stock quantities are not converted when this label changes. Verify existing batch quantities already represent the selected base unit before saving.
            </p>
            {unitForm.base_unit !== (editingUnitVariation.base_unit || 'units') && (
              <label className="flex items-start gap-2 text-xs font-semibold text-amber-900">
                <input
                  type="checkbox"
                  required
                  checked={unitForm.confirm_existing_base_unit}
                  onChange={event => setUnitForm(current => ({
                    ...current,
                    confirm_existing_base_unit: event.target.checked
                  }))}
                  className="mt-0.5 h-4 w-4 accent-amber-700"
                />
                I confirm existing stock is already counted in this base unit.
              </label>
            )}
            <PackOptionFields
              rows={unitForm.pack_options}
              setRows={rows => setUnitForm(current => ({
                ...current,
                pack_options: typeof rows === 'function' ? rows(current.pack_options) : rows
              }))}
              baseUnit={unitForm.base_unit}
            />
            <div className="flex justify-end gap-2 border-t pt-3">
              <button type="button" onClick={() => setEditingUnitVariation(null)} className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-600">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white">Save selling units</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
