'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Package, Receipt, Printer, CheckCircle2, AlertCircle, Loader2, Download, Plus, Minus, Trash2, QrCode } from 'lucide-react';
import QRCode from 'qrcode';

const PRINT_BRIDGE_URL = process.env.NEXT_PUBLIC_PRINT_BRIDGE_URL || 'http://localhost:4000';

const LABEL_DEFAULTS = {
  productName: '',
  qrData: '',
  price: '',
  qty: '1',
};

const RECEIPT_DEFAULTS = {
  shopName: 'Heenal Sports',
  shopTagline: 'Sports Shop · QR Inventory',
  items: [{ name: '', qty: '1', price: '', qrData: '' }],
  footerText: 'Thank you for shopping!\nVisit us again',
  includeQr: true,
};

const MM_TO_PX = 3.7795275591; // 96 DPI

export default function PrintStudioPage() {
  const [mode, setMode] = useState('label');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [bridgeStatus, setBridgeStatus] = useState('checking');

  // Label Form
  const [labelForm, setLabelForm] = useState(LABEL_DEFAULTS);
  const [labelPreviewKey, setLabelPreviewKey] = useState(0);

  // Receipt Form
  const [receiptForm, setReceiptForm] = useState(RECEIPT_DEFAULTS);
  const [receiptPreviewKey, setReceiptPreviewKey] = useState(0);

  // Refs for QR code canvas rendering
  const labelQrRef = useRef(null);
  const receiptQrRef = useRef(null);

  // Check print bridge status
  useEffect(() => {
    const checkBridge = async () => {
      try {
        const res = await fetch(`${PRINT_BRIDGE_URL}/api/status`, { method: 'GET', signal: AbortSignal.timeout(3000) });
        if (res.ok) setBridgeStatus('connected');
        else setBridgeStatus('disconnected');
      } catch {
        setBridgeStatus('disconnected');
      }
    };
    checkBridge();
    const interval = setInterval(checkBridge, 10000);
    return () => clearInterval(interval);
  }, []);

  // Render QR code for label preview
  useEffect(() => {
    if (labelQrRef.current && labelForm.qrData) {
      QRCode.toCanvas(labelQrRef.current, labelForm.qrData, {
        width: 80,
        margin: 0,
        errorCorrectionLevel: 'M',
      }).catch(e => console.error('QR code generation failed:', e));
    }
  }, [labelForm.qrData, labelPreviewKey, labelQrRef]);

  // Render QR code for receipt preview
  useEffect(() => {
    const itemWithQr = receiptForm.items.find(i => i.qrData);
    if (receiptQrRef.current && itemWithQr?.qrData) {
      QRCode.toCanvas(receiptQrRef.current, itemWithQr.qrData, {
        width: 80,
        margin: 0,
        errorCorrectionLevel: 'M',
      }).catch(e => console.error('QR code generation failed:', e));
    }
  }, [receiptForm.items, receiptPreviewKey, receiptQrRef]);

  // Label Form Handlers
  const updateLabelForm = (field, value) => {
    setLabelForm(prev => ({ ...prev, [field]: value }));
    setLabelPreviewKey(k => k + 1);
  };

  // Receipt Form Handlers
  const updateReceiptField = (field, value) => {
    setReceiptForm(prev => ({ ...prev, [field]: value }));
    setReceiptPreviewKey(k => k + 1);
  };

  const updateReceiptItem = (index, field, value) => {
    setReceiptForm(prev => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };
      return { ...prev, items };
    });
    setReceiptPreviewKey(k => k + 1);
  };

  const addReceiptItem = () => {
    setReceiptForm(prev => ({ ...prev, items: [...prev.items, { name: '', qty: '1', price: '', qrData: '' }] }));
    setReceiptPreviewKey(k => k + 1);
  };

  const removeReceiptItem = (index) => {
    if (receiptForm.items.length <= 1) return;
    setReceiptForm(prev => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
    setReceiptPreviewKey(k => k + 1);
  };

  // Calculate receipt total
  const receiptTotal = receiptForm.items.reduce((sum, item) => {
    const qty = parseFloat(item.qty) || 0;
    const price = parseFloat(item.price) || 0;
    return sum + qty * price;
  }, 0);

  // Print Handler
  const handlePrint = async () => {
    setLoading(true);
    setResult(null);

    const payload = mode === 'label'
      ? { mode: 'label', data: labelForm }
      : { mode: 'receipt', data: receiptForm };

    try {
      const response = await fetch(`${PRINT_BRIDGE_URL}/print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || data.error || 'Print failed');
      }

      setResult({ success: true, message: data.message || 'Print job sent successfully!' });
    } catch (err) {
      setResult({ success: false, message: err instanceof Error ? err.message : 'Failed to connect to print bridge. Is it running on localhost:4000?' });
    } finally {
      setLoading(false);
    }
  };

  const clearResult = () => setResult(null);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-3 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-black text-blue-600 tracking-tight">Print Studio</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Design and print QR code labels (2×1 in TSPL) or receipts (80mm ESC/POS) via PeriPeri printer.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`flex items-center gap-1.5 text-xs font-bold ${bridgeStatus === 'connected' ? 'text-green-600' : 'text-red-600'}`}>
            {bridgeStatus === 'checking' && <Loader2 className="w-4 h-4 animate-spin" />}
            {bridgeStatus === 'connected' && <CheckCircle2 className="w-4 h-4" />}
            {bridgeStatus === 'disconnected' && <AlertCircle className="w-4 h-4" />}
            Print Bridge: {bridgeStatus === 'checking' ? 'Checking…' : bridgeStatus === 'connected' ? 'Connected' : 'Offline'}
          </span>
        </div>
      </header>

      {result && (
        <div className={`rounded-lg border p-3 text-sm ${result.success ? 'border-green-200 bg-green-50 text-green-700' : 'border-red-200 bg-red-50 text-red-700'} flex items-center justify-between`}>
          <span>{result.message}</span>
          <button onClick={clearResult} className="text-xs font-bold underline">Dismiss</button>
        </div>
      )}

      {/* Mode Toggle */}
      <div className="bg-white border rounded-xl p-4 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-400">Print Mode</h3>
        </div>
        <div className="flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={() => setMode('label')}
            className={`flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-bold transition ${
              mode === 'label'
                ? 'bg-blue-600 text-white shadow-lg'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <QrCode className="w-5 h-5" />
            <span>QR Label Mode (TSPL)</span>
            <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded">2×1 in</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('receipt')}
            className={`flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-bold transition ${
              mode === 'receipt'
                ? 'bg-green-600 text-white shadow-lg'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <Receipt className="w-5 h-5" />
            <span>Receipt Mode (ESC/POS)</span>
            <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded">80mm</span>
          </button>
        </div>
      </div>

      {/* QR Label Designer */}
      {mode === 'label' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Form */}
          <div className="bg-white border rounded-xl p-4 shadow-2xs space-y-4">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
              <QrCode className="w-4 h-4" />
              QR Label Designer (2×1 in TSPL)
            </h3>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-gray-500">
                Product Name
                <input
                  type="text"
                  value={labelForm.productName}
                  onChange={e => updateLabelForm('productName', e.target.value)}
                  placeholder="e.g., Nike Air Zoom Pegasus 40"
                  className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500"
                />
              </label>

              <label className="block text-xs font-bold text-gray-500">
                QR Code Data (SKU / UPI / URL)
                <input
                  type="text"
                  value={labelForm.qrData}
                  onChange={e => updateLabelForm('qrData', e.target.value)}
                  placeholder="e.g., NIKE-AZP-40-001 or upi://pay?pa=..."
                  className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm font-mono outline-none focus:ring-1 focus:ring-blue-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-gray-500">
                  Price (₹)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={labelForm.price}
                    onChange={e => updateLabelForm('price', e.target.value)}
                    placeholder="2999.00"
                    className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm font-mono outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </label>
                <label className="block text-xs font-bold text-gray-500">
                  Quantity
                  <input
                    type="number"
                    min="1"
                    max="999"
                    value={labelForm.qty}
                    onChange={e => updateLabelForm('qty', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm font-mono outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Right: Live Preview */}
          <div className="bg-white border rounded-xl p-4 shadow-2xs">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-4 flex items-center gap-2">
              <span className="w-4 h-4" style={{background:'linear-gradient(45deg,currentColor,currentColor)',mask:'url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 22%22 fill=%22currentColor%22)%3Cpath d=%22M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 16H6V5h12v14z%22/%3E%3C/svg%3E")'}} />
              Live Preview (2×1 in @ 96 DPI)
            </h3>
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 bg-gray-50 relative">
              {/* Preview container: 2in × 1in = 192px × 96px at 96 DPI */}
              <div
                className="relative mx-auto border border-gray-400 bg-white shadow-inner"
                style={{
                  width: `${50.8 * MM_TO_PX}px`,
                  height: `${25.4 * MM_TO_PX}px`,
                  position: 'relative',
                }}
              >
                {/* Shop Header */}
                <div className="absolute top-1 left-1 right-1 text-center">
                  <div className="text-[7px] font-black uppercase tracking-widest text-blue-600">Heenal Sports</div>
                  <div className="text-[5px] text-gray-500">Sports Shop · QR Inventory</div>
                </div>

                {/* Product Name */}
                <div className="absolute top-16 left-1 right-1 text-center truncate">
                  <div className="text-[8px] font-black text-gray-900">{labelForm.productName || 'Product Name'}</div>
                </div>

                {/* QR Code - Center */}
                <div className="absolute left-1/2 -translate-x-1/2 top-24" style={{ width: '80px', height: '80px' }}>
                  {labelForm.qrData ? (
                    <canvas ref={labelQrRef} width={80} height={80} style={{ display: 'block', margin: '0 auto' }} />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center border border-dashed border-gray-300 bg-gray-50">
                      <span className="text-[6px] text-gray-400">QR Code Preview</span>
                    </div>
                  )}
                </div>

                {/* Price (bottom right) */}
                <div className="absolute bottom-3 right-1 text-right">
                  <div className="text-[9px] font-black text-green-700">
                    ₹{labelForm.price ? parseFloat(labelForm.price).toFixed(2) : '2999.00'}
                  </div>
                </div>

                {/* Qty (bottom left) */}
                <div className="absolute bottom-3 left-1">
                  <div className="text-[6px] text-gray-500">Qty: {labelForm.qty || '1'}</div>
                </div>

                {/* Dimensions label */}
                <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[5px] text-gray-400">
                  2in × 1in
                </div>
              </div>
            </div>

            <div className="mt-4 text-center">
              <span className="text-[10px] text-gray-500">
                Preview rendered at 96 DPI (1mm = 3.78px). Actual print size: 2in × 1in (50.8×25.4mm).
                TSPL QRCODE command will be used for native QR rendering on printer.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Builder */}
      {mode === 'receipt' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Form */}
          <div className="bg-white border rounded-xl p-4 shadow-2xs space-y-4">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
              <Receipt className="w-4 h-4" />
              Receipt Builder (80mm ESC/POS)
            </h3>

            {/* Shop Header */}
            <div className="space-y-3 border-t pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">Shop Header</h4>
              <label className="block text-xs font-bold text-gray-500">
                Shop Name
                <input
                  type="text"
                  value={receiptForm.shopName}
                  onChange={e => updateReceiptField('shopName', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500"
                />
              </label>
              <label className="block text-xs font-bold text-gray-500">
                Tagline
                <input
                  type="text"
                  value={receiptForm.shopTagline}
                  onChange={e => updateReceiptField('shopTagline', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500"
                />
              </label>
            </div>

            {/* Items List */}
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">Items</h4>
                <button
                  type="button"
                  onClick={addReceiptItem}
                  className="text-xs font-bold text-blue-600 flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Item
                </button>
              </div>

              {receiptForm.items.map((item, index) => (
                <div key={index} className="border rounded-lg p-3 bg-gray-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-500">Item {index + 1}</span>
                    {receiptForm.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeReceiptItem(index)}
                        className="text-red-500 hover:text-red-700"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <label className="block text-[10px] font-bold text-gray-500">
                      Name
                      <input
                        type="text"
                        value={item.name}
                        onChange={e => updateReceiptItem(index, 'name', e.target.value)}
                        placeholder="Product name"
                        className="mt-1 w-full rounded border bg-white p-1.5 text-xs outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <label className="block text-[10px] font-bold text-gray-500">
                      Qty
                      <input
                        type="number"
                        min="1"
                        value={item.qty}
                        onChange={e => updateReceiptItem(index, 'qty', e.target.value)}
                        className="mt-1 w-full rounded border bg-white p-1.5 text-xs text-right font-mono outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <label className="block text-[10px] font-bold text-gray-500">
                      Price (₹)
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.price}
                        onChange={e => updateReceiptItem(index, 'price', e.target.value)}
                        className="mt-1 w-full rounded border bg-white p-1.5 text-xs text-right font-mono outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <label className="block text-[10px] font-bold text-gray-500">
                      QR Data (optional)
                      <input
                        type="text"
                        value={item.qrData || ''}
                        onChange={e => updateReceiptItem(index, 'qrData', e.target.value)}
                        placeholder="UPI / Invoice URL"
                        className="mt-1 w-full rounded border bg-white p-1.5 text-xs font-mono outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                  </div>

                  <div className="text-right text-xs font-bold text-green-700">
                    Line Total: ₹{(parseFloat(item.qty) || 0) * (parseFloat(item.price) || 0)}.00
                  </div>
                </div>
              ))}

              <div className="border-t pt-2 text-right text-sm font-bold text-gray-900">
                Grand Total: ₹{receiptTotal.toFixed(2)}
              </div>
            </div>

            {/* Footer & QR Option */}
            <div className="space-y-3 border-t pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">Footer & QR Code</h4>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={receiptForm.includeQr}
                  onChange={e => updateReceiptField('includeQr', e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-medium text-gray-700">Include QR code at bottom (first item with QR data)</span>
              </label>
              <label className="block text-xs font-bold text-gray-500">
                Footer Text
                <textarea
                  value={receiptForm.footerText}
                  onChange={e => updateReceiptField('footerText', e.target.value)}
                  rows={3}
                  className="mt-1.5 w-full rounded-lg border bg-gray-50 p-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500 resize-none"
                />
              </label>
            </div>
          </div>

          {/* Right: Live Preview */}
          <div className="bg-white border rounded-xl p-4 shadow-2xs">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-4 flex items-center gap-2">
              <span className="w-4 h-4" style={{background:'linear-gradient(45deg,currentColor,currentColor)',mask:'url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22currentColor%22)%3Cpath d=%22M20 3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2h-2V5h2v14z%22/%3E%3C/svg%3E")'}} />
              Live Preview (80mm × auto-height @ 96 DPI)
            </h3>
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-4 bg-gray-50 relative">
              {/* 80mm = ~302px at 96 DPI */}
              <div
                className="relative mx-auto border border-gray-400 bg-white shadow-inner font-mono text-xs"
                style={{
                  width: `${80 * MM_TO_PX}px`,
                  minHeight: '200px',
                  padding: '8px',
                  position: 'relative',
                }}
              >
                {/* Shop Header */}
                <div className="text-center border-b border-dashed pb-2 mb-2">
                  <div className="text-[9px] font-black uppercase tracking-widest text-gray-900">{receiptForm.shopName}</div>
                  <div className="text-[6px] text-gray-500">{receiptForm.shopTagline}</div>
                </div>

                {/* Items */}
                <div className="space-y-1">
                  {receiptForm.items.map((item, index) => (
                    <div key={index} className="flex justify-between gap-2">
                      <div className="flex-1 truncate text-[7px]">
                        {item.name || `Item ${index + 1}`}
                      </div>
                      <div className="text-[7px] text-right whitespace-nowrap text-gray-600">
                        {item.qty} × ₹{parseFloat(item.price || '0').toFixed(2)}
                      </div>
                      <div className="text-[7px] font-bold text-right whitespace-nowrap text-gray-900">
                        ₹{(parseFloat(item.qty) || 0) * (parseFloat(item.price) || 0)}.00
                      </div>
                    </div>
                  ))}
                </div>

                {/* QR Code at bottom (if enabled and item has QR data) */}
                {receiptForm.includeQr && receiptForm.items.some(i => i.qrData) && (
                  <div className="mt-3 mb-2 text-center">
                    <div className="inline-block p-2 bg-white">
                      <canvas ref={receiptQrRef} width={80} height={80} style={{ display: 'block', margin: '0 auto' }} />
                    </div>
                    <div className="text-[5px] text-gray-500 mt-1">
                      {receiptForm.items.find(i => i.qrData)?.qrData}
                    </div>
                  </div>
                )}

                {/* Total */}
                <div className="border-t border-dashed pt-2 mt-2">
                  <div className="flex justify-between text-[8px] font-bold">
                    <span>TOTAL</span>
                    <span>₹{receiptTotal.toFixed(2)}</span>
                  </div>
                </div>

                {/* Footer */}
                <div className="mt-3 text-center text-[6px] text-gray-500 whitespace-pre-line">
                  {receiptForm.footerText}
                </div>

                {/* Cut line indicator */}
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 text-[6px] text-gray-400">
                  <span>✂</span> <span>Cut</span> <span>✂</span>
                </div>
              </div>
            </div>

            <div className="mt-4 text-center">
              <span className="text-[10px] text-gray-500">
                Preview rendered at 96 DPI (1mm = 3.78px). Actual print width: 80mm. Height auto-expands.
                ESC/POS QR code (GS ( k) will be used if QR data provided.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Print Button */}
      <div className="bg-white border rounded-xl p-4 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Printer className="w-6 h-6 text-blue-600" />
            <div>
              <p className="font-bold text-gray-900">Ready to Print</p>
              <p className="text-xs text-gray-500">
                {mode === 'label'
                  ? `QR Label: "${labelForm.productName}" (${labelForm.qty}x) — TSPL QRCODE`
                  : `Receipt: ${receiptForm.items.length} item(s), Total ₹${receiptTotal.toFixed(2)} — ESC/POS`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            disabled={loading || bridgeStatus !== 'connected'}
            className={`flex-1 sm:w-auto rounded-lg px-8 py-3 text-sm font-bold transition ${
              loading
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                : bridgeStatus !== 'connected'
                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                : mode === 'label'
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-green-600 text-white hover:bg-green-700'
            }`}
          >
            {loading ? (
              <>
                <Loader2 className="inline w-5 h-5 animate-spin mr-2" />
                Sending to Printer…
              </>
            ) : (
              <>
                <Download className="inline w-5 h-5 mr-2" />
                Print Now ({mode === 'label' ? 'TSPL QRCODE' : 'ESC/POS'})
              </>
            )}
          </button>
        </div>

        {bridgeStatus !== 'connected' && (
          <p className="mt-3 text-xs text-amber-600 bg-amber-50 rounded-lg p-2">
            ⚠️ Print bridge not connected. Start the print bridge server on localhost:4000.
          </p>
        )}
      </div>
    </div>
  );
}