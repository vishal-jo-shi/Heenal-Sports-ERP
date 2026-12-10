'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Button from "@/components/Button";
import { TableSkeleton, PageHeaderSkeleton, CardSkeleton } from '@/components/Skeleton';

export default function MasterRegistriesConsole() {
  const router = useRouter();
  const [dataGrid, setDataGrid] = useState({ brands: [], locations: [], categories: [], subcategories: [] });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('BRAND');

  const [brandForm, setBrandForm] = useState({ brand_name: '', company_entity_name: '', vendor_contact_email: '' });
  const [locForm, setLocForm] = useState({ location_name: '', parent_location_id: '' });
  const [locationLevel, setLocationLevel] = useState('parent');
  const [catForm, setCatForm] = useState({ category_name: '', tax_hsn_code: '' });
  const [subcategoryForm, setSubcategoryForm] = useState({ category_id: '', subcategory_name: '' });

  const [message, setMessage] = useState({ text: '', isError: false });
  const [editingId, setEditingId] = useState(null);

  const clearForms = () => {
    setBrandForm({ brand_name: '', company_entity_name: '', vendor_contact_email: '' });
    setLocForm({ location_name: '', parent_location_id: '' });
    setLocationLevel('parent');
    setCatForm({ category_name: '', tax_hsn_code: '' });
    setSubcategoryForm({ category_id: '', subcategory_name: '' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    clearForms();
  };

  const beginEdit = (row) => {
    setEditingId(row.id);
    setMessage({ text: '', isError: false });
    if (activeTab === 'BRAND') {
      setBrandForm({
        brand_name: row.brand_name || '',
        company_entity_name: row.company_entity_name || '',
        vendor_contact_email: row.vendor_contact_email || ''
      });
    } else if (activeTab === 'LOCATION') {
      setLocationLevel(row.parent_location_id ? 'sublocation' : 'parent');
      setLocForm({
        location_name: row.location_name || '',
        parent_location_id: row.parent_location_id ? String(row.parent_location_id) : ''
      });
    } else if (activeTab === 'CATEGORY') {
      setCatForm({
        category_name: row.category_name || '',
        tax_hsn_code: row.tax_hsn_code || ''
      });
    } else if (activeTab === 'SUBCATEGORY') {
      setSubcategoryForm({
        category_id: row.category_id ? String(row.category_id) : '',
        subcategory_name: row.subcategory_name || ''
      });
    }
  };

  const deleteMaster = async (id, label) => {
    if (!window.confirm(`Delete ${label}? Entries still used by products or stock will be blocked, except brands which are deactivated.`)) return;
    setMessage({ text: '', isError: false });
    try {
      const params = new URLSearchParams({ target_master: activeTab, id: String(id) });
      const response = await fetch(`/api/masters?${params.toString()}`, { method: 'DELETE' });
      if (response.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      if (response.status === 403) {
        setMessage({ text: 'You do not have permission to change master records.', isError: true });
        return;
      }
      const result = await response.json();
      if (!response.ok || result.error) {
        return setMessage({ text: result.error || 'Could not delete this master entry.', isError: true });
      }
      if (editingId === id) cancelEdit();
      setMessage({
        text: result.deactivated ? `${label} was deactivated because products still use it.` : `${label} deleted.`,
        isError: false
      });
      syncMasterRecords();
    } catch (error) {
      console.error('Failed to delete master data:', error);
      setMessage({ text: 'Could not delete the master entry. Check the connection and try again.', isError: true });
    }
  };

  const syncMasterRecords = () => {
    fetch('/api/masters')
      .then(async response => {
        if (response.status === 401) {
          router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
          return;
        }
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || `Master data request failed with status ${response.status}.`);
        }
        return data;
      })
      .then(data => {
        setDataGrid({
          brands: Array.isArray(data.brands) ? data.brands : [],
          locations: Array.isArray(data.locations) ? data.locations : [],
          categories: Array.isArray(data.categories) ? data.categories : [],
          subcategories: Array.isArray(data.subcategories) ? data.subcategories : []
        });
      })
      .catch(error => {
        console.error("Sync structural error:", error);
        setMessage({ text: error?.message || "Could not load master data. Check the database connection and try again.", isError: true });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { syncMasterRecords(); }, []);

  const handleMasterSubmit = async (e) => {
    e.preventDefault();
    setMessage({ text: '', isError: false });

    let payload = { target_master: activeTab };
    if (activeTab === 'BRAND') payload = { ...payload, ...brandForm };
    if (activeTab === 'LOCATION') payload = {
      ...payload,
      location_name: locForm.location_name,
      parent_location_id: locationLevel === 'sublocation' ? locForm.parent_location_id : null
    };
    if (activeTab === 'CATEGORY') payload = { ...payload, ...catForm };
    if (activeTab === 'SUBCATEGORY') payload = { ...payload, ...subcategoryForm };

    if (editingId) payload.id = editingId;

    try {
      const response = await fetch('/api/masters', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (response.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const result = await response.json();
      if (!response.ok || result.error) {
        return setMessage({ text: result.error || `Request failed with status ${response.status}.`, isError: true });
      }

      setMessage({
        text: editingId ? `${activeTab} entry updated.` : `${activeTab} entry created.`,
        isError: false
      });
      cancelEdit();
      syncMasterRecords();
    } catch (error) {
      console.error("Failed to save master data:", error);
      setMessage({ text: "Could not save the master entry. Check the connection and try again.", isError: true });
    }
  };

  return (
    <div className="space-y-6 text-gray-900 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-black text-blue-600 tracking-tight">Enterprise Infrastructure Masters</h1>
        <p className="text-xs text-gray-500 mt-0.5">Define core static business data validation entries to secure database referential integrity</p>
      </div>

      <div className="flex gap-4 overflow-x-auto border-b text-sm font-bold">
        {['BRAND', 'LOCATION', 'CATEGORY', 'SUBCATEGORY'].map(tab => (
          <button
            key={tab}
            onClick={() => { setActiveTab(tab); setMessage({ text: '', isError: false }); cancelEdit(); }}
            className={`shrink-0 pb-2.5 px-1 uppercase tracking-wider transition cursor-pointer ${activeTab === tab ? 'border-b-2 border-blue-600 text-blue-600' : 'text-gray-400 hover:text-gray-700'}`}
          >
            {tab} List
          </button>
        ))}
      </div>

      {message.text && (
        <div className={`p-3 text-xs font-bold rounded-xl border ${message.isError ? 'bg-red-50 text-red-700 border-red-200' : 'bg-green-50 text-green-700 border-green-200'}`}>
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border rounded-xl p-5 shadow-2xs h-fit">
          <h3 className="text-xs font-black uppercase text-gray-400 tracking-widest mb-4">
            {editingId ? 'Update entry' : 'Register New Property'}
          </h3>
          <form onSubmit={handleMasterSubmit} className="space-y-4">
            
            {activeTab === 'BRAND' && (
              <>
                <input
                  type="text"
                  placeholder="Brand Name (e.g. Adidas)"
                  required
                  value={brandForm.brand_name}
                  onChange={e => setBrandForm({ ...brandForm, brand_name: e.target.value })}
                  className="w-full p-2.5 border rounded-lg text-xs bg-gray-50 text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                />
                <input
                  type="text"
                  placeholder="Company Entity Name"
                  value={brandForm.company_entity_name}
                  onChange={e => setBrandForm({ ...brandForm, company_entity_name: e.target.value })}
                  className="w-full p-2.5 border rounded-lg text-xs bg-gray-50 text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                />
                <input
                  type="email"
                  placeholder="Vendor Corporate Email Address"
                  value={brandForm.vendor_contact_email}
                  onChange={e => setBrandForm({ ...brandForm, vendor_contact_email: e.target.value })}
                  className="w-full p-2.5 border rounded-lg text-xs bg-gray-50 text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                />
              </>
            )}

            {activeTab === 'LOCATION' && (
              <>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                  Location level
                  <select
                    value={locationLevel}
                    disabled={Boolean(editingId)}
                    onChange={event => setLocationLevel(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-xs font-bold text-gray-900 disabled:opacity-60"
                  >
                    <option value="parent">Higher-level location</option>
                    <option value="sublocation">Sub-location inside a parent</option>
                  </select>
                </label>
                {locationLevel === 'sublocation' && (
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Higher-level location
                    <select
                      required
                      disabled={Boolean(editingId)}
                      value={locForm.parent_location_id}
                      onChange={event => setLocForm({ ...locForm, parent_location_id: event.target.value })}
                      className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-xs text-gray-900 disabled:opacity-60"
                    >
                      <option value="">Choose warehouse or counter</option>
                      {dataGrid.locations
                        .filter(location => location.parent_location_id === null)
                        .map(location => (
                          <option key={location.id} value={location.id}>{location.location_name}</option>
                        ))}
                    </select>
                  </label>
                )}
                <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                  {locationLevel === 'parent' ? 'Warehouse / counter name' : 'Sub-location name'}
                  <input
                    type="text"
                    placeholder={locationLevel === 'parent' ? 'e.g. Central Warehouse Node' : 'e.g. Aisle 4 / Shelf B12'}
                    required
                    maxLength={150}
                    value={locForm.location_name}
                    onChange={event => setLocForm({ ...locForm, location_name: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-xs text-gray-900"
                  />
                </label>
                <p className="text-[10px] leading-relaxed text-gray-500">
                  Create a warehouse or retail counter first, then add shelves, aisles, racks, or bins beneath it.
                </p>
              </>
            )}

            {activeTab === 'CATEGORY' && (
              <>
                <input type="text" placeholder="Category Scope Title (e.g. Footwear)" required value={catForm.category_name} onChange={e => setCatForm({...catForm, category_name: e.target.value})} className="w-full p-2.5 border rounded-lg text-xs bg-gray-50 text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"/>
                <input type="text" placeholder="Custom Legal Tax HSN Coding Sequence" value={catForm.tax_hsn_code} onChange={e => setCatForm({...catForm, tax_hsn_code: e.target.value})} className="w-full p-2.5 border rounded-lg text-xs bg-gray-50 text-gray-900 font-mono focus:ring-1 focus:ring-blue-500 outline-none"/>
              </>
            )}

            {activeTab === 'SUBCATEGORY' && (
              <>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                  Parent Category
                  <select
                    required
                    value={subcategoryForm.category_id}
                    onChange={e => setSubcategoryForm({ ...subcategoryForm, category_id: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-xs text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                  >
                    <option value="">-- Choose Main Category --</option>
                    {dataGrid.categories.map(category => (
                      <option key={category.id} value={category.id}>{category.category_name}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                  Subcategory
                  <input
                    type="text"
                    placeholder="e.g. Sneakers / Athletic"
                    required
                    maxLength={100}
                    value={subcategoryForm.subcategory_name}
                    onChange={e => setSubcategoryForm({ ...subcategoryForm, subcategory_name: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-xs text-gray-900 focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                </label>
                <p className="text-[10px] leading-relaxed text-gray-500">
                  Examples: Footwear → Sneakers / Athletic; Apparel → Tops / T-Shirts.
                </p>
              </>
            )}

            <div className="flex gap-2">
              <Button type="submit" variant="primary">{editingId ? 'Save changes' : 'Create entry'}</Button>
              {editingId ? (
                <button type="button" onClick={cancelEdit} className="rounded-lg border px-4 py-2 text-xs font-bold text-gray-600">
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        </div>
                    {/* RIGHT COLUMN PANEL: LIVE ACTIVE REGISTRY DATA MATRIX VIEWER */}
        <div className="bg-white border rounded-xl overflow-hidden shadow-2xs md:col-span-2">
          {loading ? (
            <div className="p-6">
              <PageHeaderSkeleton />
              <CardSkeleton lines={2} />
              <div className="mt-4">
                <TableSkeleton rows={5} columns={4} />
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-gray-50 font-black uppercase text-gray-500 border-b">
                  {activeTab === 'BRAND' && (
                    <tr>
                      <th className="p-3">ID Key</th>
                      <th className="p-3">Brand Identifier</th>
                      <th className="p-3">Corporate Entity Name</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  )}
                  {activeTab === 'LOCATION' && (
                    <tr>
                      <th className="p-3">Location Code</th>
                      <th className="p-3">Level</th>
                      <th className="p-3">Location name</th>
                      <th className="p-3">Parent location</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  )}
                  {activeTab === 'CATEGORY' && (
                    <tr>
                      <th className="p-3">ID Key</th>
                      <th className="p-3">Category Title</th>
                      <th className="p-3">HSN Coding</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  )}
                  {activeTab === 'SUBCATEGORY' && (
                    <tr>
                      <th className="p-3">ID Key</th>
                      <th className="p-3">Parent Category</th>
                      <th className="p-3">Subcategory</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y text-gray-800 font-medium">
                  {activeTab === 'BRAND' && dataGrid.brands.map(b => (
                    <tr key={b.id} className="hover:bg-gray-50/50">
                      <td className="p-3 font-mono font-bold text-gray-400">#00{b.id}</td>
                      <td className="p-3 font-bold text-blue-600">{b.brand_name}</td>
                      <td className="p-3 text-gray-500">{b.company_entity_name || '--'}</td>
                      <td className="p-3 whitespace-nowrap">
                        <button type="button" onClick={() => beginEdit(b)} className="mr-3 font-bold text-blue-600">Edit</button>
                        <button type="button" onClick={() => deleteMaster(b.id, b.brand_name)} className="font-bold text-red-600">Delete</button>
                      </td>
                    </tr>
                  ))}
                  {activeTab === 'LOCATION' && dataGrid.locations.map(l => (
                    <tr key={l.id} className="hover:bg-gray-50/50">
                      <td className="p-3 font-mono font-bold text-blue-600 bg-gray-50/50">{l.unique_location_code}</td>
                      <td className="p-3 text-gray-700">{l.parent_location_id === null ? 'Warehouse / counter' : 'Sub-location'}</td>
                      <td className="p-3 font-semibold text-gray-900">{l.location_name}</td>
                      <td className="p-3 text-gray-500">{l.parent_location_name || '—'}</td>
                      <td className="p-3 whitespace-nowrap">
                        <button type="button" onClick={() => beginEdit(l)} className="mr-3 font-bold text-blue-600">Edit</button>
                        <button type="button" onClick={() => deleteMaster(l.id, l.location_name)} className="font-bold text-red-600">Delete</button>
                      </td>
                    </tr>
                  ))}
                  {activeTab === 'CATEGORY' && dataGrid.categories.map(c => (
                    <tr key={c.id} className="hover:bg-gray-50/50">
                      <td className="p-3 font-mono font-bold text-gray-400">#00{c.id}</td>
                      <td className="p-3 font-bold text-gray-900">{c.category_name}</td>
                      <td className="p-3 font-mono text-gray-500">{c.tax_hsn_code || '--'}</td>
                      <td className="p-3 whitespace-nowrap">
                        <button type="button" onClick={() => beginEdit(c)} className="mr-3 font-bold text-blue-600">Edit</button>
                        <button type="button" onClick={() => deleteMaster(c.id, c.category_name)} className="font-bold text-red-600">Delete</button>
                      </td>
                    </tr>
                  ))}
                  {activeTab === 'SUBCATEGORY' && dataGrid.subcategories.map(subcategory => (
                    <tr key={subcategory.id} className="hover:bg-gray-50/50">
                      <td className="p-3 font-mono font-bold text-gray-400">#00{subcategory.id}</td>
                      <td className="p-3 text-gray-700">{subcategory.category_name}</td>
                      <td className="p-3 font-bold text-blue-600">{subcategory.subcategory_name}</td>
                      <td className="p-3 whitespace-nowrap">
                        <button type="button" onClick={() => beginEdit(subcategory)} className="mr-3 font-bold text-blue-600">Edit</button>
                        <button type="button" onClick={() => deleteMaster(subcategory.id, subcategory.subcategory_name)} className="font-bold text-red-600">Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
