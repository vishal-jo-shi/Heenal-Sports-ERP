'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import QrCodeImage from '@/components/QrCodeImage';
import { useUserRole } from '@/components/UserRoleContext';
import Skeleton, { TableBodySkeleton } from '@/components/Skeleton';
import { usePrinter } from '@/lib/printer/PrinterContext';
import { buildLabelTspl } from '@/lib/printer/tspl-label';
import LabelDesigner from '@/components/printer/LabelDesigner';
import LabelPreview from '@/components/printer/LabelPreview';
import { errorFromResponse, messageForClientFailure } from '@/lib/client-error';

const emptyFilters = {
  search: '',
  sku: '',
  brandId: '',
  categoryId: '',
  subcategoryId: '',
  locationId: '',
  stockStatus: ''
};

function formatPriceRange(minimum, maximum) {
  if (minimum === null || minimum === undefined) return '—';
  const min = Number(minimum);
  const max = Number(maximum ?? minimum);
  if (min === max) return `₹${min.toFixed(2)}`;
  return `₹${min.toFixed(2)}–₹${max.toFixed(2)}`;
}

export default function Dashboard() {
  const { role, userEmail } = useUserRole();
  const router = useRouter();
  const { setMode, printPayload, printer } = usePrinter();
  const isAdmin = role === 'admin';
  const [inventory, setInventory] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [filterOptions, setFilterOptions] = useState({ brands: [], categories: [], subcategories: [], locations: [] });
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState(role === 'manager' ? 'variation' : 'batch');
  const [labelPositions, setLabelPositions] = useState({});
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [editingItem, setEditingItem] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editSpecRows, setEditSpecRows] = useState([]);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingBatchId, setDeletingBatchId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteNotice, setDeleteNotice] = useState('');
  const [qrItem, setQrItem] = useState(null);
  const [qrRows, setQrRows] = useState([]);
  const [qrError, setQrError] = useState('');
  const [labelOptions, setLabelOptions] = useState({
    product_name: true,
    brand_name: false,
    sku: true,
    specifications: true,
    category: false,
    subcategory: false,
    custom_text: false,
    location: false,
    starting_price: false,
    available_qty: false,
    qr_code: true
  });
  const [labelSpecKeys, setLabelSpecKeys] = useState({});
  const [customLabelTexts, setCustomLabelTexts] = useState(['']);
  const [selectedLabelLocationId, setSelectedLabelLocationId] = useState('');
  const [labelStyles, setLabelStyles] = useState({});
  const [selectedQrRow, setSelectedQrRow] = useState(null);
  const [printRows, setPrintRows] = useState([]);
  const [copyCount, setCopyCount] = useState(1);

  useEffect(() => {
    let cancelled = false;

    const loadStock = async () => {
      try {
      const searchParams = new URLSearchParams({ page: String(page), viewMode });
      for (const [key, value] of Object.entries(appliedFilters)) {
        if (value.trim()) searchParams.set(key, value.trim());
      }
      const maxAttempts = 3;
      let lastError = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (cancelled) return;
        try {
          const response = await fetch(`/api/inventory?${searchParams.toString()}`, { cache: 'no-store' });
          if (response.status === 401) {
            setLoadError('Your session is no longer valid. Sending you back to sign in.');
            router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
            return;
          }
          if (!response.ok) {
            throw await errorFromResponse(response, `Inventory request failed with status ${response.status}.`);
          }
          const data = await response.json();
          if (cancelled) return;
          setInventory(Array.isArray(data.products) ? data.products : []);
          setTotalPages(data.totalPages || 1);
          setTotalCount(data.totalCount || 0);
          if (data.masters) setFilterOptions(data.masters);
          setLoadError('');
          return;
        } catch (error) {
          if (cancelled) return;
          lastError = error;
          const detail = messageForClientFailure(error, 'Inventory could not be loaded. Please try again.');
          const canRetry = error?.retryable !== false && attempt < maxAttempts && error?.status !== 400;
          if (!canRetry) {
            console.error('Inventory load error:', error);
            setLoadError(detail);
            return;
          }
          await new Promise(resolve => setTimeout(resolve, 700 * attempt));
        }
      }

      if (!cancelled && lastError) {
        setLoadError(messageForClientFailure(lastError, 'Inventory could not be loaded. Please try again.'));
      }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadStock();
    return () => {
      cancelled = true;
    };
  }, [page, viewMode, appliedFilters, reloadKey, router]);

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    setLoading(true);
    setLoadError('');
    setPage(1);
    setAppliedFilters({ ...filters, search: filters.search.trim(), sku: filters.sku.trim() });
  };

  const clearFilters = () => {
    setFilters({ ...emptyFilters });
    setAppliedFilters({ ...emptyFilters });
    setLoading(true);
    setLoadError('');
    setPage(1);
  };

  const changePage = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    setLoading(true);
    setLoadError('');
    setPage(nextPage);
  };

  const changeViewMode = (nextMode) => {
    if (nextMode === viewMode) return;
    setViewMode(nextMode);
    setLoading(true);
    setLoadError('');
    setPage(1);
  };

  const updateFilter = (key, value) => {
    setFilters(current => ({
      ...current,
      [key]: value,
      ...(key === 'categoryId' ? { subcategoryId: '' } : {})
    }));
  };

  const openEdit = (item) => {
    const dates = item.dates_meta || {};
    const specs = typeof item.specs === 'string' ? JSON.parse(item.specs) : (item.specs || {});
    setEditingItem(item);
    setEditForm({
      product_name: item.product_name || '',
      brand_id: String(item.brand_id || ''),
      category_id: String(item.category_id || ''),
      subcategory_id: String(item.subcategory_id || ''),
      sku: item.sku || '',
      qr_code: item.qr_code || '',
      specs,
      supplier_manufacturer: item.supplier_manufacturer || '',
      cost_price: item.cost_price ?? '',
      selling_price: item.selling_price ?? '',
      mrp: item.mrp ?? '',
      location_id: String(item.location_id || ''),
      warranty_expiry: dates.warranty_expiry || '',
      expiration_date: dates.expiration_date || ''
    });
    setEditSpecRows(
      Object.entries(specs).map(([key, value]) => ({ key, value: String(value ?? '') }))
    );
    if (Object.keys(specs).length === 0) setEditSpecRows([{ key: '', value: '' }]);
    setEditError('');
  };

  const handleEditSubmit = async (event) => {
    event.preventDefault();
    if (!editingItem || !editForm) return;
    setSavingEdit(true);
    setEditError('');
    try {
      const specs = {};
      for (const row of editSpecRows) {
        const key = row.key.trim();
        const value = row.value.trim();
        if (!key || !value) continue;
        if (Object.keys(specs).some(existingKey => existingKey.toLowerCase() === key.toLowerCase())) {
          throw new Error(`Specification key "${key}" is listed more than once.`);
        }
        specs[key] = value;
      }
      const qr = String(editForm.qr_code || '').trim();
      if (qr && !/^\d{11}$/.test(qr)) {
        throw new Error('QR code must be exactly 11 digits.');
      }
      const response = await fetch('/api/inventory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editForm,
          qr_code: qr,
          product_id: editingItem.product_id,
          variant_id: editingItem.variant_id,
          batch_id: editingItem.batch_id,
          specs
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update this product.');
      setEditingItem(null);
      setEditForm(null);
      setReloadKey(key => key + 1);
    } catch (error) {
      setEditError(error.message || 'Could not update this product.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteBatch = async item => {
    const quantity = Number(item.on_hand_qty) || 0;
    const confirmed = window.confirm(
      `Delete batch ${item.batch_number} for ${item.product_name} (${item.sku}) at ${item.location_display || 'its current location'}? This permanently removes ${quantity} unit(s) from stock. Batches with sales, returns, transfers, or serialized-stock history cannot be deleted.`
    );
    if (!confirmed) return;

    setDeletingBatchId(item.batch_id);
    setDeleteError('');
    setDeleteNotice('');
    try {
      const response = await fetch('/api/inventory', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batch_id: item.batch_id,
          expected_on_hand_qty: quantity
        })
      });
      if (!response.ok) throw await errorFromResponse(response, 'Could not delete the batch.');
      setDeleteNotice(
        `Batch ${item.batch_number} was deleted. ${quantity} unit(s) were removed from inventory.`
      );
      setReloadKey(key => key + 1);
    } catch (deleteError) {
      setDeleteError(deleteError.message || 'Could not delete the batch.');
    } finally {
      setDeletingBatchId(null);
    }
  };

  const openQrLabels = (item) => {
    const sharedSpecs = typeof item.shared_specs === 'string' ? JSON.parse(item.shared_specs) : (item.shared_specs || {});
    const variationSpecs = typeof item.specs === 'string' ? JSON.parse(item.specs) : (item.specs || {});
    const specs = { ...sharedSpecs, ...variationSpecs };
    const row = {
      variant_id: item.variant_id,
      sku: item.sku,
      qr_code: item.qr_code,
      specs,
      base_unit: item.base_unit || 'units',
      selling_price: item.selling_price,
      starting_price: item.selling_price,
      available_qty: item.on_hand_qty ?? item.available_qty ?? 0
    };
    setQrItem(item);
    setQrRows([row]);
    setSelectedQrRow(row);
    setPrintRows([]);
    setCopyCount(1);
    setQrError('');
    const locationCodes = String(item.location_display || '')
      .split(',')
      .map(code => code.trim())
      .filter(Boolean);
    const matchingLocations = filterOptions.locations.filter(location =>
      location.parent_location_id !== null && locationCodes.includes(location.location_code)
    );
    const initialLocationId = item.location_id
      ? String(item.location_id)
      : matchingLocations.length === 1
        ? String(matchingLocations[0].id)
        : '';
    setSelectedLabelLocationId(initialLocationId);
    setCustomLabelTexts(['']);
    setLabelOptions(current => ({ ...current, location: Boolean(initialLocationId) }));
    const specificationKeys = Object.keys(specs);
    setLabelSpecKeys(Object.fromEntries(specificationKeys.map(key => [key, true])));
  };

  const handlePrintSelection = async () => {
    if (!selectedQrRow) return;
    const copies = Math.max(1, Number(copyCount) || 1);
    const enabledFields = Object.keys(labelOptions).filter((key) => labelOptions[key]);
    const specs = typeof selectedQrRow.specs === 'string' ? JSON.parse(selectedQrRow.specs) : (selectedQrRow.specs || {});
    const enabledSpecKeys = Object.keys(specs).filter((key) => labelSpecKeys[key] !== false);
    const specsText = enabledSpecKeys
      .map((key) => `${key}: ${specs[key]}`)
      .join(' | ');
    const selectedLocation = filterOptions.locations.find(location =>
      String(location.id) === selectedLabelLocationId
    );
    const locationCode = selectedLocation?.location_code || '';
    if (printer) {
      const designItem = {
        productName: qrItem?.product_name || '',
        brandName: qrItem?.brand_name || '',
        sku: selectedQrRow.sku || '',
        specs,
        enabledSpecKeys,
        specsText,
        categoryName: qrItem?.category_name || '',
        subcategoryName: qrItem?.subcategory_name || '',
        customTexts: customLabelTexts,
        location: locationCode,
        price: selectedQrRow.selling_price ?? '',
        qty: selectedQrRow.available_qty ?? '',
        qrData: selectedQrRow.qr_code || '',
      };
      const tspl = buildLabelTspl(designItem, enabledFields, labelPositions, copies, labelStyles);
      const modeChanged = await setMode('LABEL');
      if (modeChanged) await printPayload(tspl);
      return;
    }
    // Fallback: browser print of the visual sticker.
    const nextPrintRows = Array.from({ length: copies }, () => ({
      ...selectedQrRow,
      custom_texts: customLabelTexts,
      location_code: locationCode,
      category_name: qrItem?.category_name || '',
      subcategory_name: qrItem?.subcategory_name || '',
    }));
    setPrintRows(nextPrintRows);
    setTimeout(() => window.print(), 50);
  };

  const safeInventory = Array.isArray(inventory) ? inventory : [];
  const qrLocationCodes = String(qrItem?.location_display || '')
    .split(',')
    .map(code => code.trim())
    .filter(Boolean);
  const labelLocationOptions = filterOptions.locations.filter(location =>
    location.parent_location_id !== null &&
    (qrLocationCodes.length === 0 || qrLocationCodes.includes(location.location_code))
  );

  return (
    <div className="space-y-6 text-gray-900">

      {/* Header Metric Wrapper Layout */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-4 gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-blue-600 tracking-tight">
            {isAdmin ? 'Enterprise Master Registry' : 'Available Sports Inventory'}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            {isAdmin
              ? '4-Layer Serialized Batch & Variant Processing Desk'
              : 'Browse in-stock products, then scan their QR codes at checkout.'}
          </p>
        </div>
        {!isAdmin && (
          <Link href="/ledger" className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700">
            Start QR sale
          </Link>
        )}
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-bold">Inventory could not be loaded</p>
          <p className="mt-1 leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setLoadError('');
              setReloadKey(key => key + 1);
            }}
            className="mt-3 rounded-lg bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800"
          >
            Try again
          </button>
        </div>
      )}
      {deleteError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{deleteError}</div>}
      {deleteNotice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{deleteNotice}</div>}

      {isAdmin && <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3">
        <span className="mr-2 text-xs font-bold text-gray-500">Display inventory:</span>
        <button
          type="button"
          aria-pressed={viewMode === 'batch'}
          onClick={() => changeViewMode('batch')}
          className={`rounded-lg px-3 py-2 text-xs font-bold ${viewMode === 'batch' ? 'bg-blue-600 text-white' : 'border bg-white text-gray-600'}`}
        >
          Batch-wise
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'variation'}
          onClick={() => changeViewMode('variation')}
          className={`rounded-lg px-3 py-2 text-xs font-bold ${viewMode === 'variation' ? 'bg-blue-600 text-white' : 'border bg-white text-gray-600'}`}
        >
          Product / variation-wise
        </button>
        <span className="ml-auto text-[11px] text-gray-500">
          {viewMode === 'batch' ? 'One row per stock batch' : 'One row per variation; quantities totalled across batches'}
        </span>
      </div>
      }

      <form onSubmit={handleFilterSubmit} className="space-y-3 rounded-xl border bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-bold text-gray-500">
            Search inventory
            <input
              type="search"
              placeholder={isAdmin ? "Product, brand, batch, supplier..." : "Product, brand, or SKU..."}
              value={filters.search}
              onChange={e => updateFilter('search', e.target.value)}
              className="mt-1.5 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            />
          </label>
          <label className="text-xs font-bold text-gray-500">
            SKU
            <input
              type="search"
              placeholder="Filter by SKU"
              value={filters.sku}
              onChange={e => updateFilter('sku', e.target.value)}
              className="mt-1.5 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            />
          </label>
          <label className="text-xs font-bold text-gray-500">
            Brand
            <select
              value={filters.brandId}
              onChange={e => updateFilter('brandId', e.target.value)}
              className="mt-1.5 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All brands</option>
              {filterOptions.brands.map(brand => (
                <option key={brand.id} value={brand.id}>{brand.brand_name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-gray-500">
            Category
            <select
              value={filters.categoryId}
              onChange={e => updateFilter('categoryId', e.target.value)}
              className="mt-1.5 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All categories</option>
              {filterOptions.categories.map(category => (
                <option key={category.id} value={category.id}>{category.category_name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-gray-500">
            Subcategory
            <select
              value={filters.subcategoryId}
              onChange={e => updateFilter('subcategoryId', e.target.value)}
              className="mt-1.5 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All subcategories</option>
              {filterOptions.subcategories
                .filter(subcategory => !filters.categoryId || String(subcategory.category_id) === filters.categoryId)
                .map(subcategory => (
                  <option key={subcategory.id} value={subcategory.id}>
                    {subcategory.category_name} / {subcategory.subcategory_name}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-xs font-bold text-gray-500">
            Location
            <select
              value={filters.locationId}
              onChange={e => updateFilter('locationId', e.target.value)}
              className="mt-1.5 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All locations</option>
              {filterOptions.locations.map(location => (
                <option key={location.id} value={location.id}>
                  {location.parent_location_id === null
                    ? `Warehouse / counter: ${location.location_name}`
                    : `↳ ${location.display_name} · ${location.location_code}`}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-bold text-gray-500">
            Stock level
            <select
              value={filters.stockStatus}
              onChange={e => updateFilter('stockStatus', e.target.value)}
              className="mt-1.5 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900 outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">All stock levels</option>
              <option value="in-stock">In stock</option>
              <option value="low-stock">Low stock (1–5)</option>
              <option value="out-of-stock">Out of stock</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-700">
            Apply filters
          </button>
          <button type="button" onClick={clearFilters} className="rounded-lg border px-5 py-2.5 text-sm font-semibold text-gray-600 transition hover:bg-gray-50">
            Clear
          </button>
          <span className="ml-auto text-xs text-gray-500">
            {loading ? (
              <Skeleton className="inline-block h-3 w-24 align-middle" />
            ) : (
              <>{totalCount} matching {totalCount === 1 ? 'record' : 'records'}</>
            )}
          </span>
        </div>
      </form>

      {/* Main Table Layout View */}
      <div className="bg-white rounded-xl border overflow-hidden shadow-xs relative">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-500">
            <thead className="text-xs uppercase bg-gray-50 border-b text-gray-600 font-bold">
              <tr>
                <th className="px-3 py-3.5 sm:px-6">SKU / Matrix Variant</th>
                <th className="px-3 py-3.5 sm:px-6">{isAdmin ? (viewMode === 'batch' ? 'Logistics Lot Info' : 'Stock batches') : 'Product stock'}</th>
                <th className="px-3 py-3.5 sm:px-6">Warehouse Storage Node</th>
                <th className="px-3 py-3.5 text-right sm:px-6">{!isAdmin ? 'Selling price / base unit' : viewMode === 'batch' ? 'Batch pricing / base unit' : 'Price ranges / base unit'}</th>
                <th className="px-3 py-3.5 text-right sm:px-6">Live stock</th>
                <th className="px-3 py-3.5 sm:px-6">Actions</th>
              </tr>
            </thead>
            {loading ? (
              <TableBodySkeleton rows={5} columns={6} className="divide-y text-gray-900" />
            ) : (
            <tbody className="divide-y text-gray-900">
              {safeInventory.length === 0 ? (
                <tr>
                  <td colSpan="6" className={`px-6 py-10 text-center text-sm ${loadError ? 'text-red-600' : 'text-gray-400'}`}>
                    {loadError || 'No synchronized records found.'}
                  </td>
                </tr>
              ) : (
                safeInventory.map(item => {
                  const meta = item.dates_meta || {};
                  const dateType = meta.warranty_expiry ? 'Warranty' : (meta.expiration_date ? 'Expiry' : 'Warranty');
                  const dateValue = meta.warranty_expiry || meta.expiration_date || 'No Expiry Set';

                  const sharedSpecs = typeof item.shared_specs === 'string' ? JSON.parse(item.shared_specs) : (item.shared_specs || {});
                  const variationSpecs = typeof item.specs === 'string' ? JSON.parse(item.specs) : (item.specs || {});
                  const specsObj = { ...sharedSpecs, ...variationSpecs };
                  const specsString = Object.entries(specsObj)
                    .map(([key, val]) => `${key}: ${val}`)
                    .join(' | ');
                  return (
                    <tr key={`${item.variant_id}:${item.batch_id ?? 'summary'}`} className="hover:bg-gray-50/50 transition">
                      {/* Column 1: SKU & Relational Catalog Identity */}
                      <td className="px-6 py-4">
                        <div className="font-extrabold text-blue-600 font-mono text-xs tracking-wide">{item.sku}</div>
                        <div className="font-bold text-sm text-gray-900 mt-0.5">{item.product_name}</div>
                        <div className="text-[10px] uppercase font-bold text-gray-400 tracking-wider mt-0.5">
                          🏭 {item.brand_name || 'Generic Layer'}
                        </div>
                        {item.category_name && (
                          <div className="text-[10px] text-gray-500 mt-0.5">
                            Category: {item.category_name}{item.subcategory_name ? ` / ${item.subcategory_name}` : ''}
                          </div>
                        )}
                        {specsString && (
                          <div className="text-[10px] text-gray-500 font-medium italic mt-1 bg-gray-50 px-2 py-0.5 rounded border border-gray-100 inline-block">
                            {specsString}
                          </div>
                        )}
                      </td>

                      {/* Column 2: Wholesale Lots Assignment */}
                      <td className="px-6 py-4 font-mono text-xs font-bold text-gray-700">
                        {!isAdmin ? (
                          <span className={Number(item.on_hand_qty) > 0 ? 'text-green-700' : 'text-gray-400'}>
                            {Number(item.on_hand_qty) > 0 ? 'Available to sell' : 'Out of stock'}
                          </span>
                        ) : viewMode === 'variation' ? (
                          <span>{Number(item.batch_count) || 0} {Number(item.batch_count) === 1 ? 'batch' : 'batches'}</span>
                        ) : item.batch_number ? (
                          <div>
                            <div className="bg-gray-100 px-2 py-0.5 rounded inline-block text-gray-800">{item.batch_number}</div>
                            <div className="text-[10px] text-gray-400 font-normal font-sans mt-1">Vendor: {item.supplier_manufacturer}</div>
                          </div>
                        ) : (
                          <span className="text-gray-300 font-normal">No batches</span>
                        )}
                      </td>

                      {/* Column 3: Relational Warehouse Location Codes */}
                      <td className="px-6 py-4 text-xs text-gray-600">
                        {viewMode === 'variation' ? (
                          item.location_display ? (
                            <span className="font-bold text-blue-600 font-mono">📍 {item.location_display}</span>
                          ) : <span className="text-gray-400">No assigned location</span>
                        ) : item.batch_number ? (
                          <div>
                            <div className="font-bold text-blue-600 font-mono bg-blue-50/60 px-2 py-0.5 rounded border border-blue-100 inline-block">
                              📍 {item.location_display || 'UNASSIGNED'}
                            </div>
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                                dateType === 'Expiry'
                                  ? 'bg-red-50 text-red-600 border border-red-200'
                                  : 'bg-orange-50 text-orange-600 border border-orange-200'
                              }`}>
                                {dateType}
                              </span>
                              <span className="font-mono font-bold text-gray-700">{dateValue}</span>
                            </div>
                          </div>
                        ) : '--'}
                      </td>

                      {/* Column 4: Pricing Matrix Snapshots */}
                      <td className="px-6 py-4 text-right font-mono text-xs">
                        {isAdmin && viewMode === 'variation' ? (
                          <div>
                            <div className="text-gray-400">Cost: {formatPriceRange(item.cost_price, item.max_cost_price)}</div>
                            <div className="font-bold text-blue-700 mt-0.5">Price: ₹{Number(item.selling_price).toFixed(2)} / {item.base_unit || 'unit'}</div>
                            <div className="font-extrabold text-gray-900 mt-0.5">MRP: {formatPriceRange(item.mrp, item.max_mrp)}</div>
                          </div>
                        ) : isAdmin ? (
                          <div>
                            {item.batch_number && <div className="text-gray-400">Cost: ₹{Number(item.cost_price).toFixed(2)}</div>}
                            <div className="font-bold text-blue-700 mt-0.5">Price: ₹{parseFloat(item.selling_price).toFixed(2)} / {item.base_unit || 'unit'}</div>
                            {item.batch_number && <div className="font-extrabold text-gray-900 mt-0.5">MRP: ₹{Number(item.mrp).toFixed(2)}</div>}
                          </div>
                        ) : (
                          <div className="font-bold text-blue-700">Price: ₹{Number(item.selling_price).toFixed(2)} / {item.base_unit || 'unit'}</div>
                        )}
                      </td>

                      {/* Column 5: Quantities Allocations */}
                      <td className="px-6 py-4 text-right">
                        {Number(item.on_hand_qty) > 0 || (viewMode === 'variation' && Number(item.on_hand_qty) === 0) ? (
                          <span className={`font-mono font-bold px-2.5 py-1 rounded text-xs ${
                            item.on_hand_qty <= 5
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-green-50 text-green-800 border border-green-200'
                          }`}>
                            {item.on_hand_qty} {item.base_unit || 'units'}
                          </span>
                        ) : (
                          <span className="text-gray-300 text-xs">No stock</span>
                        )}
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex flex-col items-stretch gap-1.5 min-w-[130px]">
                          {isAdmin ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100 active:scale-[0.98]"
                              >
                                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                                Update product
                              </button>
                              <button
                                type="button"
                                onClick={() => openQrLabels(item)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                              >
                                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0 0v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 19h4m1-14h9V4h-9v5zm0 16h9v-5h-9v5z" /></svg>
                                Details & QR labels
                              </button>
                              {viewMode === 'batch' && item.batch_id != null && (
                                <button
                                  type="button"
                                  disabled={deletingBatchId !== null}
                                  onClick={() => handleDeleteBatch(item)}
                                  className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {deletingBatchId === item.batch_id ? 'Deleting…' : 'Delete batch'}
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openQrLabels(item)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-700 transition hover:bg-gray-50 active:scale-[0.98]"
                            >
                              Print QR
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            )}
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-3 text-xs sm:px-4">
          <span className="text-gray-500">Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => changePage(page - 1)}
              disabled={loading || page <= 1}
              className="rounded-lg border px-3 py-1.5 font-semibold text-gray-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => changePage(page + 1)}
              disabled={loading || page >= totalPages}
              className="rounded-lg border px-3 py-1.5 font-semibold text-gray-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>

        {isAdmin && editingItem && editForm && (
          <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/40 p-4 print:hidden">
            <form onSubmit={handleEditSubmit} className="my-auto max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-gray-900">Update product</h2>
                  <p className="text-xs text-gray-500">Catalog and variation price changes apply across all batches; batch details apply only to the selected batch. Historical snapshots remain unchanged.</p>
                </div>
                <button type="button" onClick={() => setEditingItem(null)} className="text-sm font-bold text-gray-500">Close</button>
              </div>
              {editError && <p className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{editError}</p>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-gray-500">Product name
                  <input required value={editForm.product_name} onChange={e => setEditForm({ ...editForm, product_name: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900" />
                </label>
                <label className="text-xs font-bold text-gray-500">Brand
                  <select required value={editForm.brand_id} onChange={e => setEditForm({ ...editForm, brand_id: e.target.value })} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900">
                    <option value="">Select brand</option>
                    {filterOptions.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.brand_name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-gray-500">Main category
                  <select required value={editForm.category_id} onChange={e => setEditForm({ ...editForm, category_id: e.target.value, subcategory_id: '' })} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900">
                    <option value="">Select category</option>
                    {filterOptions.categories.map(category => <option key={category.id} value={category.id}>{category.category_name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-gray-500">Subcategory
                  <select required value={editForm.subcategory_id} onChange={e => setEditForm({ ...editForm, subcategory_id: e.target.value })} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900">
                    <option value="">Select subcategory</option>
                    {filterOptions.subcategories
                      .filter(subcategory => String(subcategory.category_id) === editForm.category_id)
                      .map(subcategory => <option key={subcategory.id} value={subcategory.id}>{subcategory.subcategory_name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-gray-500">SKU
                  <input required value={editForm.sku} onChange={e => setEditForm({ ...editForm, sku: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm font-normal text-gray-900" />
                </label>
                <label className="text-xs font-bold text-gray-500">Variation QR code (11 digits)
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={11}
                    placeholder="e.g. 12345678901"
                    value={editForm.qr_code}
                    onChange={e => setEditForm({ ...editForm, qr_code: e.target.value.replace(/\D/g, '').slice(0, 11) })}
                    className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm font-normal text-gray-900"
                  />
                  <span className="mt-1 block text-[10px] font-normal text-gray-500">Update the QR code for this variation. Leave unchanged to keep the current code.</span>
                </label>
              </div>
              <label className="block text-xs font-bold text-gray-500">
                {editingItem.has_variable_prices
                  ? `Variation selling price per ${editingItem.base_unit || 'base unit'} (₹)`
                  : `Shared product selling price per ${editingItem.base_unit || 'base unit'} (₹)`}
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editForm.selling_price}
                  onChange={e => setEditForm({ ...editForm, selling_price: e.target.value })}
                  className="mt-1 w-full rounded-lg border p-2.5 font-mono text-sm font-normal text-gray-900"
                />
                <span className="mt-1 block text-[10px] font-normal text-gray-500">
                  {editingItem.has_variable_prices
                    ? 'This price applies to this variation across all batches.'
                    : 'Changing this price updates every variation of this product; only use shared pricing when their base units match.'}
                </span>
              </label>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-gray-500">Variation specifications</h3>
                  <button
                    type="button"
                    onClick={() => setEditSpecRows(rows => [...rows, { key: '', value: '' }])}
                    className="text-xs font-bold text-blue-600"
                  >
                    + Add specification
                  </button>
                </div>
                {editSpecRows.map((row, index) => (
                  <div key={index} className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-[1fr_1fr_auto]">
                    <input
                      value={row.key}
                      onChange={event => setEditSpecRows(rows => rows.map((entry, rowIndex) =>
                        rowIndex === index ? { ...entry, key: event.target.value } : entry
                      ))}
                      placeholder="Key (e.g. Size)"
                      className="w-full rounded-lg border p-2 text-sm"
                    />
                    <input
                      value={row.value}
                      onChange={event => setEditSpecRows(rows => rows.map((entry, rowIndex) =>
                        rowIndex === index ? { ...entry, value: event.target.value } : entry
                      ))}
                      placeholder="Value (e.g. UK 8)"
                      className="w-full rounded-lg border p-2 text-sm"
                    />
                    <button
                      type="button"
                      aria-label={`Remove specification ${index + 1}`}
                      onClick={() => setEditSpecRows(rows => rows.length === 1 ? [{ key: '', value: '' }] : rows.filter((_, rowIndex) => rowIndex !== index))}
                      className="rounded-md border px-3 font-bold text-red-600"
                    >
                      −
                    </button>
                  </div>
                ))}
              </div>
              {editingItem.batch_id ? (
                <>
                  <div className="border-t pt-3">
                    <h3 className="mb-3 text-xs font-black uppercase text-gray-500">Batch {editingItem.batch_number}</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="text-xs font-bold text-gray-500">Supplier
                        <input required value={editForm.supplier_manufacturer} onChange={e => setEditForm({ ...editForm, supplier_manufacturer: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900" />
                      </label>
                      <label className="text-xs font-bold text-gray-500">Warehouse location
                        <select required value={editForm.location_id} onChange={e => setEditForm({ ...editForm, location_id: e.target.value })} className="mt-1 w-full rounded-lg border bg-white p-2.5 text-sm font-normal text-gray-900">
                          <option value="">Select location</option>
                          {filterOptions.locations.filter(location => location.parent_location_id !== null).map(location => (
                            <option key={location.id} value={location.id}>{location.display_name} · {location.location_code}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs font-bold text-gray-500">Cost price
                        <input type="number" min="0" step="0.01" required value={editForm.cost_price} onChange={e => setEditForm({ ...editForm, cost_price: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900" />
                      </label>
                      <label className="text-xs font-bold text-gray-500">MRP
                        <input type="number" min="0" step="0.01" required value={editForm.mrp} onChange={e => setEditForm({ ...editForm, mrp: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900" />
                      </label>
                      <label className="text-xs font-bold text-gray-500">Warranty expiry
                        <input type="date" value={editForm.warranty_expiry} onChange={e => setEditForm({ ...editForm, warranty_expiry: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900" />
                      </label>
                      <label className="text-xs font-bold text-gray-500">Product expiry
                        <input type="date" value={editForm.expiration_date} onChange={e => setEditForm({ ...editForm, expiration_date: e.target.value })} className="mt-1 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900" />
                      </label>
                    </div>
                  </div>
                  <p className="text-[11px] text-amber-700">Stock quantity is not editable here; it is managed on the batch by QR variation.</p>
                </>
              ) : viewMode === 'variation' ? (
                <p className="text-xs text-gray-500">Variation-wise view updates shared catalog details and selling price. Switch to Batch-wise to edit a specific batch&apos;s cost, MRP, location, supplier, or dates.</p>
              ) : (
                <p className="text-xs text-gray-500">This SKU has no batch yet. Only its catalog details will be updated.</p>
              )}
              <div className="flex justify-end gap-2 border-t pt-3">
                <button type="button" onClick={() => setEditingItem(null)} className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-600">Cancel</button>
                <button type="submit" disabled={savingEdit} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                  {savingEdit ? 'Saving…' : 'Save updates'}
                </button>
              </div>
            </form>
          </div>
        )}

        {qrItem && (
          <div className="qr-print-overlay fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/40 p-3 sm:p-4 print:fixed print:inset-0 print:bg-white print:p-0">
            <div className="my-auto max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-5 print:my-0 print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:shadow-none">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-black text-gray-900">Product details & QR labels</h2>
                  <p className="text-xs text-gray-500">{qrItem.product_name} · {qrItem.sku}</p>
                </div>
                <div className="qr-print-controls flex gap-3 print:hidden">
                  <button type="button" onClick={handlePrintSelection} disabled={!selectedQrRow} className="text-sm font-bold text-blue-600 disabled:opacity-40">Print</button>
                  <button type="button" onClick={() => setQrItem(null)} className="text-sm font-bold text-gray-500">Close</button>
                </div>
              </div>
              {!qrError && qrRows.length > 0 && (
                <div className="qr-print-controls mt-4 rounded-lg border bg-gray-50 p-3 print:hidden">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex-1">
                      <h3 className="text-xs font-bold text-gray-700">Variation</h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-blue-600 bg-blue-50 px-2.5 py-1.5 text-[10px] font-bold text-blue-700">
                          {selectedQrRow?.sku}
                        </span>
                        <span className="font-mono text-[11px] text-gray-600">{selectedQrRow?.qr_code}</span>
                      </div>
                    </div>
                    <label className="text-[10px] font-bold uppercase tracking-wide text-gray-600">
                      Copies
                      <input
                        type="number"
                        min="1"
                        max="20"
                        value={copyCount}
                        onChange={e => setCopyCount(Math.max(1, Number(e.target.value) || 1))}
                        className="mt-1 w-20 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm font-normal text-gray-900"
                      />
                    </label>
                  </div>
                  {selectedQrRow && (
                    <div className="mt-3 border-t pt-3">
                      <h3 className="mb-2 text-xs font-bold text-gray-700">Label layout (drag to move · 50×25mm)</h3>
                      <LabelDesigner
                        item={{
                          productName: qrItem?.product_name || '',
                          brandName: qrItem?.brand_name || '',
                          sku: selectedQrRow.sku || '',
                          specs: typeof selectedQrRow.specs === 'string' ? JSON.parse(selectedQrRow.specs) : (selectedQrRow.specs || {}),
                          enabledSpecKeys: Object.keys(
                            typeof selectedQrRow.specs === 'string' ? JSON.parse(selectedQrRow.specs) : (selectedQrRow.specs || {})
                          ).filter((key) => labelSpecKeys[key] !== false),
                          price: selectedQrRow.selling_price ?? '',
                          qty: selectedQrRow.available_qty ?? '',
                          qrData: selectedQrRow.qr_code || '',
                          categoryName: qrItem?.category_name || '',
                          subcategoryName: qrItem?.subcategory_name || '',
                          customTexts: customLabelTexts,
                          location: filterOptions.locations.find(location =>
                            String(location.id) === selectedLabelLocationId
                          )?.location_code || '',
                        }}
                        enabledFields={Object.keys(labelOptions).filter((key) => labelOptions[key])}
                        positions={labelPositions}
                        onPositionsChange={setLabelPositions}
                        styles={labelStyles}
                        onStylesChange={setLabelStyles}
                        copies={copyCount}
                        onCopiesChange={setCopyCount}
                      />
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t pt-3 sm:grid-cols-2">
                    <div className="block text-xs font-semibold text-gray-700">
                      <div className="flex items-center justify-between gap-2">
                        <span>Custom label text</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomLabelTexts(current => [...current, '']);
                            setLabelOptions(current => ({ ...current, custom_text: true }));
                          }}
                          className="rounded border bg-white px-2 py-1 text-[11px] font-bold text-blue-700"
                        >
                          Add text
                        </button>
                      </div>
                      <div className="mt-1 space-y-2">
                        {customLabelTexts.map((text, index) => (
                          <div key={index} className="flex gap-2">
                            <input
                              type="text"
                              maxLength={80}
                              value={text}
                              onChange={event => {
                                const value = event.target.value;
                                setCustomLabelTexts(current => current.map((entry, entryIndex) =>
                                  entryIndex === index ? value : entry
                                ));
                                if (value) {
                                  setLabelOptions(current => ({ ...current, custom_text: true }));
                                }
                              }}
                              placeholder={`Custom text ${index + 1}`}
                              className="min-w-0 flex-1 rounded-lg border bg-white px-2.5 py-2 text-sm font-normal text-gray-900"
                            />
                            {customLabelTexts.length > 1 && (
                              <button
                                type="button"
                                disabled={index !== customLabelTexts.length - 1}
                                onClick={() => setCustomLabelTexts(current => current.slice(0, -1))}
                                aria-label={`Remove custom text ${index + 1}`}
                                className="rounded border px-2 text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    <label className="block text-xs font-semibold text-gray-700">
                      Product location
                      <select
                        value={selectedLabelLocationId}
                        onChange={event => {
                          setSelectedLabelLocationId(event.target.value);
                          if (event.target.value) {
                            setLabelOptions(current => ({ ...current, location: true }));
                          }
                        }}
                        className="mt-1 w-full rounded-lg border bg-white px-2.5 py-2 text-sm font-normal text-gray-900"
                      >
                        <option value="">Select a sub-location</option>
                        {labelLocationOptions.map(location => (
                          <option key={location.id} value={location.id}>
                            {location.display_name} · {location.location_code}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <h3 className="mt-3 text-xs font-bold text-gray-700">Sticker fields</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    {[
                      ['product_name', 'Product name'],
                      ['brand_name', 'Brand'],
                      ['sku', 'SKU'],
                      ['specifications', 'Specifications'],
                      ['category', 'Category'],
                      ['subcategory', 'Subcategory'],
                      ['custom_text', 'Custom text'],
                      ['location', 'Location'],
                      ['starting_price', 'Selling price'],
                      ['available_qty', 'Available quantity']
                    ].map(([field, label]) => (
                      <label key={field} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={labelOptions[field]}
                          onChange={event => setLabelOptions(current => ({ ...current, [field]: event.target.checked }))}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                  {labelOptions.specifications && Object.keys(labelSpecKeys).length > 0 && (
                    <div className="mt-3 border-t pt-2">
                      <p className="text-[11px] font-semibold text-gray-500">Choose specification fields</p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs">
                        {Object.entries(labelSpecKeys).map(([key, checked]) => (
                          <label key={key} className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={event => setLabelSpecKeys(current => ({ ...current, [key]: event.target.checked }))}
                            />
                            {key}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="mt-2 text-[10px] text-gray-500">The QR code and its numeric value are always printed.</p>
                </div>
              )}
              {qrError ? <p className="mt-4 text-sm text-red-600">{qrError}</p> : (
                <div className="qr-print-sticker-list hidden print:block mt-4 space-y-2">
                  {(() => {
                    const previewRows = printRows.length > 0 ? printRows : (selectedQrRow ? [selectedQrRow] : []);
                    if (previewRows.length === 0) {
                      return <p className="text-sm text-gray-500">No variation selected.</p>;
                    }
                    return previewRows.map((row, index) => {
                    const specs = typeof row.specs === 'string' ? JSON.parse(row.specs) : (row.specs || {});
                    return (
                      <div key={`${row.qr_code}-${index}`} className="qr-label qr-tspl-print">
                        <LabelPreview
                          item={{
                            productName: qrItem.product_name || '',
                            brandName: qrItem.brand_name || '',
                            sku: row.sku || '',
                            specs,
                            enabledSpecKeys: Object.keys(specs).filter(key => labelSpecKeys[key] !== false),
                            categoryName: row.category_name || qrItem.category_name || '',
                            subcategoryName: row.subcategory_name || qrItem.subcategory_name || '',
                            customTexts: row.custom_texts || [],
                            location: row.location_code || '',
                            price: row.starting_price ?? row.selling_price ?? '',
                            qty: row.available_qty ?? '',
                            qrData: row.qr_code || '',
                          }}
                          enabledFields={Object.keys(labelOptions).filter(key => labelOptions[key])}
                          positions={labelPositions}
                          styles={labelStyles}
                          physicalSize
                        />
                      </div>
                    );
                    });
                  })()}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
