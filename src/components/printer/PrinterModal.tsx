'use client';

import { useState } from 'react';
import { LabelItem, PrinterMode, ReceiptPayload, LabelFieldKey, LabelPositions, LABEL_FIELD_ORDER } from '@/lib/printer/types';
import { buildLabelTspl } from '@/lib/printer/tspl-label';
import { buildEscPosReceipt } from '@/lib/printer/escpos-receipt';
import {
  getModeSwitchPayload,
  connectBluetoothPrinter,
  sendToConnectedPrinter,
  isWebBluetoothSupported,
  ConnectedPrinter,
} from '@/lib/printer/bluetooth-bridge';
import LabelDesigner from './LabelDesigner';
import ReceiptPreview from './ReceiptPreview';

interface PrinterModalProps {
  defaultMode: PrinterMode;
  labels?: LabelItem[];
  receipt?: ReceiptPayload;
  onClose?: () => void;
}

export default function PrinterModal({
  defaultMode,
  labels = [],
  receipt,
  onClose,
}: PrinterModalProps) {
  const [mode, setMode] = useState<PrinterMode>(defaultMode);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [printer, setPrinter] = useState<ConnectedPrinter | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [labelPositions, setLabelPositions] = useState<LabelPositions>({});
  const [labelCopies, setLabelCopies] = useState<number>(labels[0]?.copies || 1);
  const [enabledFields, setEnabledFields] = useState<LabelFieldKey[]>([...LABEL_FIELD_ORDER]);

  const handleConnect = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setConnecting(true);
    try {
      const connected = await connectBluetoothPrinter();
      setPrinter(connected);
      setStatusMsg(`Connected to "${connected.name}". Now choose a mode below.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not connect to the printer.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    if (printer?.device?.gatt?.connected) {
      printer.device.gatt.disconnect();
    }
    setPrinter(null);
    setStatusMsg('Printer disconnected.');
  };

  const handleModeSwitch = async (targetMode: PrinterMode) => {
    setMode(targetMode);
    setErrorMsg('');
    if (!printer) {
      setStatusMsg('Connect a printer first, then switch mode.');
      return;
    }
    try {
      await sendToConnectedPrinter(printer, getModeSwitchPayload(targetMode));
      setStatusMsg(
        targetMode === 'LABEL'
          ? 'Sent Label Mode (TSPL) + Gap Calibration to printer.'
          : 'Sent Receipt Mode (ESC/POS) to printer.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Mode switch failed.');
    }
  };

  const handlePrint = async () => {
    setErrorMsg('');
    if (!printer) {
      setErrorMsg('Connect a nearby Bluetooth printer first.');
      return;
    }
    setPrinting(true);
    try {
      if (mode === 'LABEL' && labels.length > 0) {
        const first = labels[0];
        const designItem = {
          productName: first.productName,
          brandName: '',
          sku: first.sku,
          specsText: first.sizeOrSpec || '',
          price: first.mrp,
          qty: '',
          qrData: first.barcode,
        };
        await sendToConnectedPrinter(printer, buildLabelTspl(designItem, enabledFields, labelPositions, labelCopies));
        setStatusMsg(`Sent ${labelCopies} label(s) to printer.`);
      } else if (mode === 'RECEIPT' && receipt) {
        await sendToConnectedPrinter(printer, buildEscPosReceipt(receipt));
        setStatusMsg(`Sent Receipt #${receipt.invoiceNo} to printer.`);
      } else {
        setErrorMsg('Nothing to print for this mode.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Print failed.');
    } finally {
      setPrinting(false);
    }
  };

  const bluetoothSupported = isWebBluetoothSupported();

  return (
    <div className="p-4 bg-white border rounded-xl shadow-md max-w-md mx-auto space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-base text-gray-900">PeriPeri 3&quot; Thermal Print</h3>
        {onClose && (
          <button onClick={onClose} className="text-xs text-gray-500 hover:text-black">
            Close
          </button>
        )}
      </div>

      {/* Step 0: Connect nearby Bluetooth printer */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          Step 0: Connect a nearby printer (Bluetooth)
        </p>
        {!bluetoothSupported && (
          <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded p-2">
            Web Bluetooth not supported here. Use Chrome/Edge on Android, Windows or macOS.
          </p>
        )}
        {printer ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-green-300 bg-green-50 p-2.5">
            <span className="text-xs font-semibold text-green-800 truncate">
              ● {printer.name}
            </span>
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-xs font-bold text-red-600 hover:underline"
            >
              Disconnect
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting || !bluetoothSupported}
            className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-xs font-bold disabled:opacity-50"
          >
            {connecting ? 'Searching for printers…' : 'Connect Bluetooth Printer'}
          </button>
        )}
      </div>

      {/* Step 1: Hardware Mode Switch */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          Step 1: Switch Printer Mode (if changing rolls)
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleModeSwitch('LABEL')}
            disabled={!printer}
            className={`py-2 px-3 rounded-lg text-xs font-semibold border transition disabled:opacity-50 ${
              mode === 'LABEL'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-gray-50 text-gray-700 border-gray-300'
            }`}
          >
            Label Mode (50×25mm)
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('RECEIPT')}
            disabled={!printer}
            className={`py-2 px-3 rounded-lg text-xs font-semibold border transition disabled:opacity-50 ${
              mode === 'RECEIPT'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-gray-50 text-gray-700 border-gray-300'
            }`}
          >
            Receipt Mode (80mm)
          </button>
        </div>
      </div>

      {/* Step 2: Live Designer / Preview */}
      <div className="bg-gray-100 p-4 rounded-lg flex flex-col items-center gap-3 max-h-[420px] overflow-y-auto">
        {mode === 'LABEL' && labels.length > 0 && (
          <div className="w-full space-y-3">
            <div className="flex flex-wrap gap-2">
              {LABEL_FIELD_ORDER.map((f) => (
                <label key={f} className="flex items-center gap-1 text-[11px] font-semibold text-gray-600">
                  <input
                    type="checkbox"
                    checked={enabledFields.includes(f)}
                    onChange={(e) =>
                      setEnabledFields((prev) =>
                        e.target.checked ? [...prev, f] : prev.filter((x) => x !== f)
                      )
                    }
                  />
                  {f.replace(/_/g, ' ')}
                </label>
              ))}
            </div>
            <LabelDesigner
              item={{
                productName: labels[0].productName,
                brandName: '',
                sku: labels[0].sku,
                specsText: labels[0].sizeOrSpec || '',
                price: labels[0].mrp,
                qty: '',
                qrData: labels[0].barcode,
              }}
              enabledFields={enabledFields}
              positions={labelPositions}
              onPositionsChange={setLabelPositions}
              copies={labelCopies}
              onCopiesChange={setLabelCopies}
            />
          </div>
        )}
        {mode === 'RECEIPT' && receipt && <ReceiptPreview receipt={receipt} />}
      </div>

      {/* Step 3: Print */}
      <button
        type="button"
        onClick={handlePrint}
        disabled={!printer || printing}
        className="w-full py-3 bg-black text-white font-semibold rounded-lg text-sm active:scale-[0.99] transition disabled:opacity-50"
      >
        {printing
          ? 'Printing…'
          : mode === 'LABEL'
          ? `Print ${labelCopies} Sticker Label(s)`
          : 'Print 80mm Customer Receipt'}
      </button>

      {errorMsg && (
        <p className="text-xs text-center text-red-700 bg-red-50 p-2 rounded border border-red-200">
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p className="text-xs text-center text-gray-600 bg-gray-50 p-2 rounded border">
          {statusMsg}
        </p>
      )}
    </div>
  );
}