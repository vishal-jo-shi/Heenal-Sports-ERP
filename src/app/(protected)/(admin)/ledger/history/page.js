'use client';
import { useState, useEffect } from 'react';

export default function LedgerHistoryPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    fetch('/api/ledger/history')
      .then(res => {
        if (!res.ok) throw new Error(`Ledger request failed with status ${res.status}.`);
        return res.json();
      })
      .then(data => {
        setLogs(data.logs || []);
        setLoading(false);
      })
      .catch(err => {
        console.error("Failed loading transaction audit ledger logs:", err);
        setLoadError("Transaction history could not be loaded. Check the database connection and try again.");
        setLoading(false);
      });
  }, []);

  const safeLogs = Array.isArray(logs) ? logs : [];

  return (
    <div className="space-y-6 text-gray-900">
      
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-blue-600 tracking-tight">Immutable Operations Ledger</h1>
        <p className="text-xs text-gray-500 mt-0.5">Event-sourced cryptographic data snapshots — Permanent Audit Trail</p>
      </div>

      {/* Main Timeline Grid View */}
      <div className="bg-white rounded-xl border overflow-hidden shadow-xs relative">
        {loading && (
          <div className="p-10 text-center font-semibold text-blue-600 text-sm">
            Extracting Cloud Ledger Snapshots...
          </div>
        )}

        {!loading && loadError ? (
          <div className="p-10 text-center text-red-600 text-sm">{loadError}</div>
        ) : !loading && safeLogs.length === 0 ? (
          <div className="p-10 text-center text-gray-400 text-sm">
            No transaction events logged yet.
          </div>
        ) : !loading && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-500">
              <thead className="text-xs uppercase bg-gray-50 border-b text-gray-600 font-bold">
                <tr>
                  <th className="px-6 py-3.5">Timestamp</th>
                  <th className="px-6 py-3.5">Action Type</th>
                  <th className="px-6 py-3.5">Variation QR code</th>
                  <th className="px-6 py-3.5">Snapshot Characteristics</th>
                  <th className="px-6 py-3.5">Sales bill / line</th>
                  <th className="px-6 py-3.5 text-right">Cost</th>
                  <th className="px-6 py-3.5 text-right">Selling price</th>
                </tr>
              </thead>
              <tbody className="divide-y text-gray-900 font-sans">
                {safeLogs.map((log) => {
                  const specsObj = typeof log.specs_snapshot === 'string' 
                    ? JSON.parse(log.specs_snapshot) 
                    : (log.specs_snapshot || {});
                  const specsString = Object.entries(specsObj)
                    .map(([key, val]) => `${key}: ${val}`)
                    .join(' | ');

                  const formattedDate = new Date(log.created_at).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short'
                  });

                  return (
                    <tr key={log.id} className="hover:bg-gray-50/50 transition">
                      
                      {/* Column 1: Accurate Localized Timestamp */}
                      <td className="px-6 py-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                        {formattedDate}
                      </td>

                      {/* Column 2: Operation Action Type Badge */}
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                          log.transaction_type === 'OUT' 
                            ? 'bg-red-50 text-red-600 border border-red-100' 
                            : 'bg-green-50 text-green-600 border border-green-100'
                        }`}>
                          {log.transaction_type === 'OUT'
                            ? 'SALE'
                            : log.transaction_type === 'SUPPLIER_RETURN'
                              ? 'SUPPLIER RETURN'
                              : 'CUSTOMER RETURN'}
                        </span>
                      </td>

                      {/* Column 3: Scanned variation QR code */}
                      <td className="px-6 py-4 font-mono text-xs font-bold text-gray-800 whitespace-nowrap">
                        {log.scanned_barcode}
                      </td>

                      {/* Column 4: Product snapshot parameters copy-by-value */}
                      <td className="px-6 py-4 max-w-[280px]">
                        <div className="font-extrabold text-gray-900 text-sm truncate">{log.product_name_snapshot}</div>
                        <div className="text-[10px] text-gray-400 font-bold uppercase mt-0.5 tracking-wide">
                          {log.brand_snapshot} | Lot: <span className="font-mono">{log.batch_number_snapshot}</span>
                        </div>
                        <div className="text-[10px] font-mono text-blue-600 font-semibold mt-1">
                          SKU: {log.sku_snapshot} {specsString && `(${specsString})`}
                        </div>
                      </td>

                      <td className="px-6 py-4 whitespace-nowrap text-xs">
                        {log.invoice_number ? (
                          <a href={`/sales-bills/${log.invoice_id}`} className="font-bold text-blue-600">
                            {log.invoice_number} · #{log.line_number}
                          </a>
                        ) : '--'}
                      </td>

                      {/* Column 5: Saved wholesale valuation price metrics */}
                      <td className="px-6 py-4 text-right font-mono text-xs text-gray-400 whitespace-nowrap">
                        ₹{parseFloat(log.cost_price_snapshot).toFixed(2)}
                      </td>

                      {/* Invoice-line selling price, captured with the transaction */}
                      <td className="px-6 py-4 text-right font-mono text-sm font-black text-gray-900 whitespace-nowrap">
                        ₹{parseFloat(log.selling_price_snapshot).toFixed(2)}
                      </td>

                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
