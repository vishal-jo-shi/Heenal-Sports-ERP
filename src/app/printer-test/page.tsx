'use client';

import { useState } from 'react';
import PrinterModal from '@/components/printer/PrinterModal';
import PrinterMenuButton from '@/components/printer/PrinterMenuButton';
import { PrinterProvider } from '@/lib/printer/PrinterContext';
import { LabelItem, PrinterMode, ReceiptPayload } from '@/lib/printer/types';

const SAMPLE_LABELS: LabelItem[] = [
  {
    productName: 'SG English Willow Bat',
    sku: 'BAT-SG-01',
    barcode: '890123456789',
    mrp: 4500,
    sizeOrSpec: 'SH',
    copies: 5,
  },
  {
    productName: 'Nike Dri-FIT Jersey',
    sku: 'NIKE-JER-02',
    barcode: '890123456790',
    mrp: 1299,
    sizeOrSpec: 'M',
    copies: 2,
  },
];

const SAMPLE_RECEIPT: ReceiptPayload = {
  shopName: 'HEENAL SPORTS',
  address: 'Udaipur, Rajasthan',
  phone: '9876543210',
  gstin: '08AABCS1234F1Z5',
  invoiceNo: 'INV-2026-0001',
  date: '05-12-2026',
  items: [
    { name: 'SG English Willow Bat', qty: 1, price: 4500 },
    { name: 'Nike Dri-FIT Jersey', qty: 2, price: 1299 },
  ],
  discount: 100,
  grandTotal: 6998,
};

export default function PrinterTestPage() {
  const [mode, setMode] = useState<PrinterMode>('LABEL');
  const [showModal, setShowModal] = useState(false);

  return (
    <PrinterProvider>
      <div className="mx-auto max-w-xl space-y-6 p-4 sm:p-8">
        <header className="flex items-start justify-between gap-3 border-b pb-4">
          <div>
            <h1 className="text-2xl font-black text-blue-600">Printer Module Test</h1>
            <p className="text-xs text-gray-500 mt-1">
              Standalone test for PeriPeri 3&quot; label (50×25mm TSPL) + receipt (80mm ESC/POS).
              Not connected to inventory/invoice yet.
            </p>
          </div>
          <PrinterMenuButton />
        </header>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode('LABEL')}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold transition ${
            mode === 'LABEL' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'
          }`}
        >
          Label (TSPL)
        </button>
        <button
          type="button"
          onClick={() => setMode('RECEIPT')}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold transition ${
            mode === 'RECEIPT' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'
          }`}
        >
          Receipt (ESC/POS)
        </button>
      </div>

      <button
        type="button"
        onClick={() => setShowModal(true)}
        className="w-full rounded-lg bg-black px-6 py-3 text-sm font-bold text-white"
      >
        Open Printer Modal ({mode})
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
          <div className="w-full max-w-md my-auto">
            <PrinterModal
              defaultMode={mode}
              labels={mode === 'LABEL' ? SAMPLE_LABELS : []}
              receipt={mode === 'RECEIPT' ? SAMPLE_RECEIPT : undefined}
              onClose={() => setShowModal(false)}
            />
          </div>
        </div>
      )}

      <div className="rounded-lg border bg-gray-50 p-4 text-xs text-gray-600 space-y-1">
        <p className="font-bold text-gray-800">How to test:</p>
        <p>1. Use the printer icon (top-right) to connect a nearby Bluetooth printer.</p>
        <p>2. Tap &quot;Open Printer Modal&quot; to design a label / receipt.</p>
        <p>3. Switch Label/Receipt mode, drag fields, set copies, then Print.</p>
      </div>
      </div>
    </PrinterProvider>
  );
}