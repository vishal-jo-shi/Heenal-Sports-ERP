import { PrinterMode } from './types';

// Common Bluetooth LE printer service + characteristic UUIDs.
// acceptAllDevices is used so ANY nearby printer shows in the picker; these
// services are requested as optional so we can write to whichever the device exposes.
const PRINTER_SERVICES = [
  '00001101-0000-1000-8000-00805f9b34fb', // Legacy PeriPeri service UUID used by the earlier printer flow
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISS / ESC-POS (most thermal printers)
  '000018f0-0000-1000-8000-00805f9b34fb', // Generic printer service
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000180a-0000-1000-8000-00805f9b34fb', // Device Information
  'battery_service',
];

export interface ConnectedPrinter {
  device: any;
  writeCharacteristic: any;
  name: string;
}

// Raw binary commands for PeriPeri 3-inch (20-80mm) Bluetooth/USB thermal printers
export function getModeSwitchPayload(mode: PrinterMode): string {
  if (mode === 'LABEL') {
    // Switch to TSPL Label Mode + auto-detect 50x25mm sticker gap
    return '\x1F\x1B\x1F\xFC\x01\x02\x03\x33\r\nGAPDETECT\r\n';
  }
  // Switch to ESC/POS Receipt Mode
  return '\x1F\x1B\x1F\xFC\x01\x02\x03\x44\r\n';
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' &&
    typeof (navigator as any).bluetooth?.requestDevice === 'function';
}

export async function findWritablePrinterCharacteristic(server: any): Promise<any | null> {
  for (const uuid of PRINTER_SERVICES) {
    try {
      const service = await server.getPrimaryService(uuid);
      const characteristics = await service.getCharacteristics();
      const writable = characteristics.find(
        (characteristic: any) =>
          characteristic.properties.write || characteristic.properties.writeWithoutResponse
      );
      if (writable) return writable;
    } catch {
      // Service is absent or not available to this browser permission.
    }
  }

  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      const characteristics = await service.getCharacteristics();
      const writable = characteristics.find(
        (characteristic: any) =>
          characteristic.properties.write || characteristic.properties.writeWithoutResponse
      );
      if (writable) return writable;
    }
  } catch {
    // The device may not permit enumerating its remaining services.
  }

  return null;
}

/**
 * Opens the browser's Bluetooth device picker so the user can select a nearby
 * printer, connects to it, and locates a writable characteristic.
 * Throws a readable error if the user cancels or no writable channel exists.
 */
export async function connectBluetoothPrinter(): Promise<ConnectedPrinter> {
  if (!isWebBluetoothSupported()) {
    throw new Error('Web Bluetooth is not supported in this browser. Use Chrome/Edge on Android, Windows or macOS.');
  }

  let device: any;
  try {
    device = await (navigator as any).bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICES,
    });
  } catch (err: any) {
    if (err && err.name === 'NotFoundError') {
      throw new Error(
        'No Bluetooth LE printer was selected or found. Turn Bluetooth on, keep the printer nearby and discoverable, then try again. Classic Bluetooth (SPP-only) printers are not visible to Web Bluetooth.'
      );
    }
    throw err;
  }

  if (!device.gatt) {
    throw new Error('The selected device does not support Bluetooth LE printer connections.');
  }
  const server = await device.gatt.connect();
  const writeCharacteristic = await findWritablePrinterCharacteristic(server);
  if (!writeCharacteristic) {
    device.gatt.disconnect();
    throw new Error(
      'The selected printer connected but does not expose a supported writable BLE service. Confirm its BLE printing mode is enabled; Bluetooth Classic (SPP-only) models need a vendor app or print bridge.'
    );
  }

  const name = device.name || 'Bluetooth Printer';

  return { device, writeCharacteristic, name };
}

/** Encode a string (with raw ESC/POS bytes) to an ArrayBuffer. */
function encodePayload(payload: string): ArrayBuffer {
  const bytes = new Uint8Array(payload.length);
  for (let i = 0; i < payload.length; i++) {
    bytes[i] = payload.charCodeAt(i) & 0xff;
  }
  return bytes.buffer;
}

/** Write raw bytes to a connected printer over GATT (chunked to MTU). */
export async function sendToConnectedPrinter(
  printer: ConnectedPrinter,
  payload: string
): Promise<void> {
  const buffer = encodePayload(payload);
  const bytes = new Uint8Array(buffer);
  const chunkSize = 180; // safe for default BLE MTU (23 bytes -> use 180 for 2MB MTU)

  for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
    const chunk = bytes.slice(offset, offset + chunkSize);
    const char = printer.writeCharacteristic;
    if (char.properties.writeWithoutResponse) {
      await char.writeValueWithoutResponse(chunk);
    } else {
      await char.writeValue(chunk);
    }
    // small delay to let the printer buffer drain
    await new Promise((r) => setTimeout(r, 20));
  }
}

/**
 * Android RawBT fallback (classic Bluetooth). Used only when Web Bluetooth is
 * unavailable. On desktop/iOS this triggers the browser print dialog.
 */
export function sendRawBluetooth(payload: string): { sent: boolean; fallbackUsed: boolean } {
  if (isAndroidDevice()) {
    const bytes = new Uint8Array(payload.length);
    for (let i = 0; i < payload.length; i++) {
      bytes[i] = payload.charCodeAt(i) & 0xff;
    }
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    window.location.href = `rawbt:base64,${base64}`;
    return { sent: true, fallbackUsed: false };
  }

  // Desktop / iOS fallback
  window.print();
  return { sent: false, fallbackUsed: true };
}