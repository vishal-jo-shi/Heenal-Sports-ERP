'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useUserRole } from '@/components/UserRoleContext';
import Skeleton, { TableBodySkeleton } from '@/components/Skeleton';
import { errorFromResponse } from '@/lib/client-error';

export default function SalesBillsPage() {
  const { role } = useUserRole();
  const todayOnly = role === 'manager';
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [bills, setBills] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const loadBills = async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ page: String(page) });
        if (search) params.set('search', search);
        const response = await fetch(`/api/invoices?${params.toString()}`);
        if (!response.ok) throw await errorFromResponse(response, 'Could not load sales bills.');
        const result = await response.json();
        if (!active) return;
        setBills(Array.isArray(result.bills) ? result.bills : []);
        setTotalPages(result.totalPages || 1);
        setTotalCount(result.totalCount || 0);
      } catch (loadError) {
        if (!active) return;
        console.error('Sales bill history request failed:', loadError);
        setBills([]);
        setTotalPages(1);
        setTotalCount(0);
        setError(loadError.message || 'Could not load sales bills.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadBills();
    return () => {
      active = false;
    };
  }, [page, search]);

  const submitSearch = event => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 text-gray-900">
      <header>
        <h1 className="text-2xl font-black text-blue-600">{todayOnly ? "Today's sales bills" : 'Sales bills'}</h1>
        <p className="mt-1 text-sm text-gray-500">
          {todayOnly
            ? 'Only bills created today. Search by bill number, product, brand, SKU, or variation QR code, then open or print a bill.'
            : 'Find a bill by bill number, product, brand, SKU, or variation QR code, then open or print its details.'}
        </p>
      </header>

      <form onSubmit={submitSearch} className="flex flex-wrap gap-2 rounded-xl border bg-white p-4">
        <label className="min-w-0 flex-1 text-xs font-bold text-gray-500">
          Search sales bills
          <input
            type="search"
            maxLength={100}
            value={searchInput}
            onChange={event => setSearchInput(event.target.value)}
            placeholder="Bill number, product, SKU, QR code..."
            className="mt-1.5 w-full rounded-lg border p-2.5 text-sm font-normal text-gray-900"
          />
        </label>
        <button type="submit" className="self-end rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white">
          Search
        </button>
        <button
          type="button"
          onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }}
          className="self-end rounded-lg border px-4 py-2.5 text-sm font-semibold text-gray-600"
        >
          Clear
        </button>
      </form>

      <section className="overflow-hidden rounded-xl border bg-white">
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-bold">{todayOnly ? "Today's bills" : "Sales bill history"}</h2>
          <span className="text-xs text-gray-500">
            {loading ? (
              <Skeleton className="inline-block h-3 w-24 align-middle" />
            ) : (
              <>{totalCount} matching {totalCount === 1 ? 'bill' : 'bills'}</>
            )}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="p-3">Bill number</th>
                <th className="p-3">Date</th>
                <th className="p-3 text-right">Lines</th>
                <th className="p-3 text-right">Base units</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3">Status</th>
                <th className="p-3">Details</th>
              </tr>
            </thead>
            {loading ? (
              <TableBodySkeleton rows={5} columns={7} cellClassName="p-3" />
            ) : error ? (
              <tbody>
                <tr><td colSpan="7" role="alert" className="p-8 text-center text-sm text-red-600">{error}</td></tr>
              </tbody>
            ) : bills.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan="7" className="p-8 text-center text-sm text-gray-500">
                    {search
                      ? 'No sales bills match this search.'
                      : todayOnly
                        ? 'No sales bills have been created today.'
                        : 'No sales bills have been created yet.'}
                  </td>
                </tr>
              </tbody>
            ) : (
              <tbody className="divide-y">
                {bills.map(bill => (
                  <tr key={bill.id} className="hover:bg-gray-50">
                    <td className="p-3 font-mono text-xs font-bold text-blue-700">{bill.invoice_number}</td>
                    <td className="p-3 whitespace-nowrap text-xs text-gray-600">
                      {new Date(bill.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                    <td className="p-3 text-right font-mono">{bill.line_count}</td>
                    <td className="p-3 text-right font-mono">{bill.unit_count}</td>
                    <td className="p-3 text-right font-mono font-bold">₹{Number(bill.total_amount).toFixed(2)}</td>
                    <td className="p-3 text-xs">{bill.status}</td>
                    <td className="p-3 whitespace-nowrap">
                      <Link href={`/sales-bills/${bill.id}`} className="font-bold text-blue-600 hover:underline">
                        View / print
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-xs text-gray-600">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => setPage(current => current - 1)}
              className="rounded border px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || page >= totalPages}
              onClick={() => setPage(current => current + 1)}
              className="rounded border px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
