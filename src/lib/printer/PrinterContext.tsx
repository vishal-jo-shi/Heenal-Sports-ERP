'use client';

import { createContext, useContext, useState, useCallback, ReactNode, useEffect } from 'react';
import {
  connectBluetoothPrinter,
  sendToConnectedPrinter,
  isWebBluetoothSupported,
  ConnectedPrinter,
  getModeSwitchPayload,
} from './bluetooth-bridge';
import { PrinterMode } from './types';

interface PrinterContextValue {
  printer: ConnectedPrinter | null;
  mode: PrinterMode;
  connecting: boolean;
  printing: boolean;
  supported: boolean;
  lastMessage: string;
  connect: () => Promise<void>;
  disconnect: () => void;
  setMode: (mode: PrinterMode) => Promise<void>;
  printPayload: (payload: string) => Promise<void>;
  clearMessage: () => void;
}

const PrinterContext = createContext<PrinterContextValue | null>(null);

export function PrinterProvider({ children }: { children: ReactNode }) {
  const [printer, setPrinter] = useState<ConnectedPrinter | null>(null);
  const [mode, setModeState] = useState<PrinterMode>('RECEIPT');
  const [connecting, setConnecting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [lastMessage, setLastMessage] = useState('');
  const supported = isWebBluetoothSupported();

  const connect = useCallback(async () => {
    setConnecting(true);
    setLastMessage('');
    try {
      const connected = await connectBluetoothPrinter();
      setPrinter(connected);
      setLastMessage(`Connected to "${connected.name}".`);
    } catch (err: any) {
      setLastMessage(err?.message || 'Could not connect to the printer.');
    } finally {
      setConnecting(false);
    }
  }, []);

  // Auto-connect in the background when the browser already has a paired
  // device (getDevices). No picker dialog is shown on repeat visits.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!isWebBluetoothSupported() || !(navigator as any).bluetooth?.getDevices) return;
      try {
        const devices = await (navigator as any).bluetooth.getDevices();
        if (cancelled || !devices?.length) return;
        for (const dev of devices) {
          if (dev.gatt) {
            const server = await dev.gatt.connect().catch(() => null);
            if (!server) continue;
            let writeCharacteristic: any = null;
            for (const uuid of [
              '49535343-fe7d-4ae5-8fa9-9fafd205e455',
              '000018f0-0000-1000-8000-00805f9b34fb',
            ]) {
              try {
                const service = await server.getPrimaryService(uuid);
                const chars = await service.getCharacteristics();
                for (const c of chars) {
                  if (c.properties.write || c.properties.writeWithoutResponse) { writeCharacteristic = c; break; }
                }
              } catch (_) {}
              if (writeCharacteristic) break;
            }
            if (!writeCharacteristic) {
              const services = await server.getPrimaryServices().catch(() => []);
              for (const svc of services) {
                const chars = await svc.getCharacteristics().catch(() => []);
                for (const c of chars) {
                  if (c.properties.write || c.properties.writeWithoutResponse) { writeCharacteristic = c; break; }
                }
                if (writeCharacteristic) break;
              }
            }
            if (writeCharacteristic && !cancelled) {
              setPrinter({ device: dev, writeCharacteristic, name: dev.name || 'Bluetooth Printer' });
              setLastMessage(`Auto-connected to "${dev.name || 'Bluetooth Printer'}".`);
              return;
            }
          }
        }
      } catch (_) {
        // Auto-connect is best-effort; ignore errors.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const disconnect = useCallback(() => {
    if (printer?.device?.gatt?.connected) {
      printer.device.gatt.disconnect();
    }
    setPrinter(null);
    setLastMessage('Printer disconnected.');
  }, [printer]);

  const setMode = useCallback(async (next: PrinterMode) => {
    setModeState(next);
    if (printer) {
      try {
        await sendToConnectedPrinter(printer, getModeSwitchPayload(next));
      } catch (_) {}
    }
  }, [printer]);

  const printPayload = useCallback(async (payload: string) => {
    if (!printer) {
      setLastMessage('No printer connected. Use the printer icon in the top bar to connect.');
      return;
    }
    setPrinting(true);
    setLastMessage('');
    try {
      await sendToConnectedPrinter(printer, payload);
      setLastMessage('Sent to printer.');
    } catch (err: any) {
      setLastMessage(err?.message || 'Print failed.');
    } finally {
      setPrinting(false);
    }
  }, [printer]);

  const clearMessage = useCallback(() => setLastMessage(''), []);

  return (
    <PrinterContext.Provider
      value={{
        printer,
        mode,
        connecting,
        printing,
        supported,
        lastMessage,
        connect,
        disconnect,
        setMode,
        printPayload,
        clearMessage,
      }}
    >
      {children}
    </PrinterContext.Provider>
  );
}

export function usePrinter() {
  const ctx = useContext(PrinterContext);
  if (!ctx) throw new Error('usePrinter must be used within a PrinterProvider');
  return ctx;
}