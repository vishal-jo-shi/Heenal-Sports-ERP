'use client';

import { createContext, useContext, useState, useCallback, ReactNode, useEffect, useRef } from 'react';
import {
  connectBluetoothPrinter,
  findWritablePrinterCharacteristic,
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
  menuOpen: boolean;
  lastMessage: string;
  setMenuOpen: (open: boolean) => void;
  connect: () => Promise<void>;
  disconnect: () => void;
  setMode: (mode: PrinterMode) => Promise<boolean>;
  printPayload: (payload: string) => Promise<boolean>;
  clearMessage: () => void;
}

const PrinterContext = createContext<PrinterContextValue | null>(null);

export function PrinterProvider({ children }: { children: ReactNode }) {
  const [printer, setPrinter] = useState<ConnectedPrinter | null>(null);
  const [mode, setModeState] = useState<PrinterMode>('RECEIPT');
  const [connecting, setConnecting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [lastMessage, setLastMessage] = useState('');
  const [menuOpen, setMenuOpenState] = useState(false);
  const userConnectActive = useRef(false);
  const printerRef = useRef(printer);
  const supported = isWebBluetoothSupported();

  useEffect(() => {
    printerRef.current = printer;
  }, [printer]);

  useEffect(() => {
    const device = printer?.device;
    if (!device) return undefined;

    const handleDisconnect = () => {
      if (printerRef.current?.device !== device) return;
      printerRef.current = null;
      setPrinter((current) => current?.device === device ? null : current);
      setLastMessage('Printer disconnected. Reconnect from the top bar to continue printing.');
    };

    device.addEventListener('gattserverdisconnected', handleDisconnect);
    return () => device.removeEventListener('gattserverdisconnected', handleDisconnect);
  }, [printer]);

  const connect = useCallback(async () => {
    userConnectActive.current = true;
    setConnecting(true);
    setLastMessage('');
    try {
      const connected = await connectBluetoothPrinter();
      printerRef.current = connected;
      setPrinter(connected);
      setLastMessage(`Connected to "${connected.name}".`);
    } catch (err: any) {
      setLastMessage(err?.message || 'Could not connect to the printer.');
    } finally {
      userConnectActive.current = false;
      setConnecting(false);
    }
  }, []);

  const setMenuOpen = useCallback((open: boolean) => setMenuOpenState(open), []);

  // Reconnect only to devices the user previously authorized. Retrying when
  // Bluetooth becomes available or the page returns avoids requiring a reload.
  useEffect(() => {
    let cancelled = false;
    let autoConnecting = false;
    const bluetooth = (navigator as any).bluetooth;
    if (!supported || typeof bluetooth?.getDevices !== 'function') return undefined;

    const reconnectAuthorizedDevice = async () => {
      if (
        cancelled ||
        autoConnecting ||
        userConnectActive.current ||
        printerRef.current ||
        document.visibilityState === 'hidden'
      ) return;
      autoConnecting = true;
      try {
        if (typeof bluetooth.getAvailability === 'function' && !(await bluetooth.getAvailability())) return;
        const devices = await bluetooth.getDevices();
        for (const dev of devices) {
          if (cancelled || userConnectActive.current || printerRef.current) return;
          if (!dev.gatt) continue;
          const server = dev.gatt.connected ? dev.gatt : await dev.gatt.connect().catch(() => null);
          if (!server) continue;
          const writeCharacteristic = await findWritablePrinterCharacteristic(server);
          if (!writeCharacteristic) continue;
          if (cancelled || userConnectActive.current || printerRef.current) return;
          const connectedPrinter = {
            device: dev,
            writeCharacteristic,
            name: dev.name || 'Bluetooth Printer',
          };
          printerRef.current = connectedPrinter;
          setPrinter(connectedPrinter);
          setLastMessage(`Auto-connected to "${connectedPrinter.name}".`);
          return;
        }
      } catch (_) {
        // A user-triggered connection provides actionable errors.
      } finally {
        autoConnecting = false;
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void reconnectAuthorizedDevice();
    };
    const handleAvailabilityChange = () => void reconnectAuthorizedDevice();

    void reconnectAuthorizedDevice();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    bluetooth.addEventListener?.('availabilitychanged', handleAvailabilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      bluetooth.removeEventListener?.('availabilitychanged', handleAvailabilityChange);
    };
  }, [supported]);

  const disconnect = useCallback(() => {
    if (printer?.device?.gatt?.connected) {
      printer.device.gatt.disconnect();
    }
    printerRef.current = null;
    setPrinter(null);
    setLastMessage('Printer disconnected.');
  }, [printer]);

  const setMode = useCallback(async (next: PrinterMode) => {
    setModeState(next);
    if (printer) {
      setLastMessage('');
      try {
        await sendToConnectedPrinter(printer, getModeSwitchPayload(next));
        setLastMessage(next === 'LABEL' ? 'Printer switched to label mode.' : 'Printer switched to receipt mode.');
        return true;
      } catch (err: any) {
        setLastMessage(err?.message || 'Could not switch the printer mode.');
        return false;
      }
    } else {
      setLastMessage(next === 'LABEL'
        ? 'Label mode selected. Connect a printer to apply it.'
        : 'Receipt mode selected. Connect a printer to apply it.');
      return false;
    }
  }, [printer]);

  const printPayload = useCallback(async (payload: string) => {
    if (!printer) {
      setLastMessage('No printer connected. Use the printer icon in the top bar to connect.');
      return false;
    }
    setPrinting(true);
    setLastMessage('');
    try {
      await sendToConnectedPrinter(printer, payload);
      setLastMessage('Sent to printer.');
      return true;
    } catch (err: any) {
      setLastMessage(err?.message || 'Print failed.');
      return false;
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
        menuOpen,
        lastMessage,
        setMenuOpen,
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