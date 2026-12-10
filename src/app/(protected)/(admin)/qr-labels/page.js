'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Package, Search, Printer, Wifi, WifiOff, Settings, Barcode, Camera, Download, Bluetooth, BluetoothConnected, BluetoothOff, Usb, RefreshCw, AlertCircle, CheckCircle2, Zap, Power, Loader2, X, Check, TriangleAlert, HelpCircle } from 'lucide-react';
import QrCodeImage from '@/components/QrCodeImage';
import ButtonV2 from '@/components/ButtonV2';
import { errorFromResponse, messageForClientFailure } from '@/lib/client-error';

const EMPTY_LABEL_FIELDS = {
  product_name: true,
  brand_name: true,
  sku: true,
  specifications: true,
  starting_price: true,
  available_qty: false,
  qr_code: true,
  shop_logo: true,
  sport_logo: false,
};

const SPORT_LOGOS = [
  { id: 'nike', name: 'Nike', icon: '✓' },
  { id: 'puma', name: 'Puma', icon: '🐆' },
  { id: 'adidas', name: 'Adidas', icon: '☰' },
  { id: 'reebok', name: 'Reebok', icon: 'Δ' },
  { id: 'none', name: 'None', icon: '✕' },
];

const PRINTER_SERVICES = {
  bluetooth: [
    '000018f0-0000-1000-8000-00805f9b34fb',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '0000180a-0000-1000-8000-00805f9b34fb',
  ],
  usb: {
    classCode: 0x07,
    subclassCode: 0x01,
    protocolCode: 0x02,
  }
};

function PrinterList({ printers, selectedPrinter, setSelectedPrinter, getConnectionIcon, getStatusIcon, onTestConnection, onRemove }) {
  if (printers.length === 0) {
    return (
      <p className="text-xs text-gray-500 text-center py-4">
        No printers connected. Click Bluetooth/USB/Network to discover.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {printers.map(p => (
        <label key={p.id} className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition ${selectedPrinter?.id === p.id ? 'bg-blue-50 border-blue-300' : 'border-gray-200 hover:bg-gray-50'}`}>
          <input
            type="radio"
            name="printer"
            checked={selectedPrinter?.id === p.id}
            onChange={() => setSelectedPrinter(p)}
            className="text-blue-600 focus:ring-blue-500"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm truncate">{p.name}</span>
              <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${p.type === 'label' ? 'bg-purple-100 text-purple-700' : 'bg-green-100 text-green-700'}`}>
                {p.type === 'label' ? 'Label' : 'Receipt'}
              </span>
              <span className={`ml-auto text-[10px] font-medium ${p.status === 'connected' ? 'text-green-600' : p.status === 'unknown' ? 'text-amber-600' : 'text-red-600'}`}>
                {p.status === 'connected' ? '● Connected' : p.status === 'unknown' ? '? Unknown' : '○ Disconnected'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-gray-500">
              {getConnectionIcon(p)}
              <span>{p.driver}</span>
              {p.batteryLevel !== null && (
                <>
                  <svg className="w-3 h-3 text-green-600" fill="currentColor" viewBox="0 0 24 24"><path d="M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33V8h4.08V20h1.85V8h4.08v-2.67C17.4 4.6 16.8 4 16.07 4H15.67zM13 14.27V20h-2v-5.73h-2V20H8v-5.73H6.73c-.22 0-.4-.18-.4-.4 0-.22.18-.4.4-.4h10.54c.22 0 .4.18.4.4 0 .22-.18.4-.4.4H13z"/></svg>
                  <span>{p.batteryLevel}%</span>
                </>
              )}
              {p.serialNumber && <span>SN: {p.serialNumber}</span>}
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onTestConnection(p); }}
              className="text-xs rounded border px-2 py-1 text-gray-600 hover:bg-gray-50"
            >
              {p.status === 'connected' ? 'Test' : 'Connect'}
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRemove(p.id); }}
              className="text-xs rounded border px-2 py-1 text-red-600 hover:bg-red-50"
            >
              Remove
            </button>
          </div>
        </label>
      ))}
    </div>
  );
}

function ConnectionIcon({ printer }) {
  if (printer.connection === 'bluetooth') return <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>;
  if (printer.connection === 'usb') return <svg className="w-4 h-4 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>;
  return <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.904 10.236-3.904 14.142 0" /></svg>;
}

function StatusIcon({ printer }) {
  if (printer.status === 'connected') return <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
  if (printer.status === 'unknown') return <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>;
  return <svg className="w-4 h-4 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
}

export default function QrLabelGeneratorPage() {
  const router = useRouter();
  const [variations, setVariations] = useState([]);
  const [masters, setMasters] = useState({ brands: [], categories: [], subcategories: [], locations: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [scannedQrCode, setScannedQrCode] = useState('');
  const [selectedVariation, setSelectedVariation] = useState(null);

  const [labelFields, setLabelFields] = useState({
    product_name: true,
    brand_name: true,
    sku: true,
    specifications: true,
    starting_price: true,
    available_qty: false,
    qr_code: true,
    shop_logo: true,
    sport_logo: false,
  });
  const [labelSpecKeys, setLabelSpecKeys] = useState({});
  const [selectedSportLogo, setSelectedSportLogo] = useState('none');
  const [copies, setCopies] = useState(1);
  const [labelOrientation, setLabelOrientation] = useState('landscape');

  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState(null);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState('');
  const [bluetoothSupported, setBluetoothSupported] = useState(false);
  const [usbSupported, setUsbSupported] = useState(false);

  const [printingLabel, setPrintingLabel] = useState(false);
  const [printingReceipt, setPrintingReceipt] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const videoRef = useRef(null);
  const scannerRef = useRef(null);

  const [previewMode, setPreviewMode] = useState('label');

  useEffect(() => {
    setBluetoothSupported('bluetooth' in navigator);
    setUsbSupported('usb' in navigator);

    fetch('/api/inventory', { cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw await errorFromResponse(res, `Inventory request failed with status ${res.status}.`);
        return res.json();
      })
      .then(data => {
        setVariations(data.catalog || []);
        setMasters(data.masters || { brands: [], categories: [], subcategories: [], locations: [] });
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed loading inventory for label generator:', err);
        setError(messageForClientFailure(err, 'Could not load product data. Please refresh and try again.'));
        setLoading(false);
      });
  }, []);

  const handleSearch = useCallback(async (qrCode) => {
    if (!qrCode.trim()) return;
    setError('');
    setScannedQrCode(qrCode.trim());
    try {
      const response = await fetch(`/api/qr-codes?qr_code=${encodeURIComponent(qrCode.trim())}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'QR code not found.');
      setSelectedVariation(result.item);
      const specs = typeof result.item.specs === 'string' ? JSON.parse(result.item.specs) : (result.item.specs || {});
      setLabelSpecKeys(Object.fromEntries(Object.keys(specs).map(key => [key, true])));
      setSuccess(`Found: ${result.item.product_name} (${result.item.sku})`);
    } catch (err) {
      setError(err.message || 'Could not find variation.');
    }
  }, []);

  const handleSelectFromList = (variation) => {
    setSelectedVariation(variation);
    setSearchQuery(variation.sku);
    setScannedQrCode('');
    const specs = typeof variation.specs === 'string' ? JSON.parse(variation.specs) : (variation.specs || {});
    setLabelSpecKeys(Object.fromEntries(Object.keys(specs).map(key => [key, true])));
    setSuccess(`Selected: ${variation.product_name} (${variation.sku})`);
  };

  const handleToggleField = (key) => {
    setLabelFields(current => ({ ...current, [key]: !current[key] }));
  };

  const handleToggleSpecKey = (key) => {
    setLabelSpecKeys(current => ({ ...current, [key]: !current[key] }));
  };

  const discoverBluetoothPrinters = useCallback(async () => {
    if (!bluetoothSupported) {
      setDiscoveryError('Web Bluetooth API not supported. Use Chrome/Edge on Android/Windows/macOS.');
      return;
    }
    setIsDiscovering(true);
    setDiscoveryError('');
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [
          { services: ['00001101-0000-1000-8000-00805f9b34fb', '000018f0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455', '0000180a-0000-1000-8000-00805f9b34fb'] },
          { namePrefix: 'PeriPeri' },
          { namePrefix: 'Peri' },
          { namePrefix: 'TSL' },
          { namePrefix: 'Label' },
          { namePrefix: 'Printer' },
        ],
        optionalServices: ['00001101-0000-1000-8000-00805f9b34fb', '000018f0-0000-1000-8000-00805f9b34fb', '49535343-fe7d-4ae5-8fa9-9fafd205e455', '0000180a-0000-1000-8000-00805f9b34fb'],
      });
      const gatt = await device.gatt.connect();
      const services = await gatt.getPrimaryServices();
      let printerType = 'label';
      let driver = 'Unknown';
      for (const service of services) {
        if (service.uuid.includes('18f0') || service.uuid.includes('180a')) driver = 'ESC/POS';
        if (service.uuid.includes('49535343')) { driver = 'ESC/POS'; printerType = 'label'; }
        if (service.uuid === '00001101-0000-1000-8000-00805f9b34fb') { driver = 'TSL (SPP)'; printerType = 'label'; }
      }
      const name = device.name || 'Unknown Printer';
      if (name.toLowerCase().includes('peri') || name.toLowerCase().includes('tsl')) {
        printerType = 'label'; driver = 'TSL';
      }
      const printerInfo = {
        id: `bt-${device.id}`,
        name: `${name} (Bluetooth)`,
        type: printerType,
        status: 'connected',
        driver,
        connection: 'bluetooth',
        device,
        gatt,
        batteryLevel: null,
      };
      try {
        const batteryService = await gatt.getPrimaryService('battery_service');
        const batteryChar = await batteryService.getCharacteristic('battery_level');
        const batteryValue = await batteryChar.readValue();
        printerInfo.batteryLevel = batteryValue.getUint8(0);
      } catch (e) {}
      setPrinters(prev => prev.some(p => p.id === printerInfo.id) ? prev : [...prev, printerInfo]);
      setSelectedPrinter(printerInfo);
      setSuccess(`Connected to ${name} via Bluetooth (${driver})`);
      device.addEventListener('gattserverdisconnected', () => {
        setPrinters(prev => prev.map(p => p.id === printerInfo.id ? { ...p, status: 'disconnected' } : p));
        if (selectedPrinter?.id === printerInfo.id) setSelectedPrinter(null);
        setError(`${name} disconnected. Power may be off or out of range.`);
      });
    } catch (err) {
      if (err.name === 'NotFoundError') setDiscoveryError('No printer selected. Make sure printer is powered on and in pairing mode.');
      else if (err.name === 'SecurityError') setDiscoveryError('Bluetooth permission denied. Allow Bluetooth access in browser settings.');
      else setDiscoveryError(`Bluetooth error: ${err.message}`);
      console.error('Bluetooth discovery error:', err);
    } finally {
      setIsDiscovering(false);
    }
  }, [bluetoothSupported, selectedPrinter]);

  const discoverUsbPrinters = useCallback(async () => {
    if (!usbSupported) {
      setDiscoveryError('Web USB API not supported. Use Chrome/Edge.');
      return;
    }
    setIsDiscovering(true);
    setDiscoveryError('');
    try {
      const device = await navigator.usb.requestDevice({
        filters: [{ classCode: 0x07 }],
      });
      await device.open();
      await device.selectConfiguration(1);
      const interfaces = device.configuration.interfaces;
      let printerInterface = null;
      for (const iface of interfaces) {
        if (iface.interfaceClass === 0x07) { printerInterface = iface; break; }
      }
      if (!printerInterface) throw new Error('No printer interface found on device');
      await device.claimInterface(printerInterface.interfaceNumber);
      const manufacturerName = device.manufacturerName ? await device.getStringDescriptor(device.manufacturerName) : 'Unknown';
      const productName = device.productName ? await device.getStringDescriptor(device.productName) : 'USB Printer';
      const serialNumber = device.serialNumber ? await device.getStringDescriptor(device.serialNumber) : '';
      const name = `${manufacturerName} ${productName}`.trim();
      let printerType = 'label';
      let driver = 'ESC/POS';
      if (name.toLowerCase().includes('peri') || name.toLowerCase().includes('tsl')) {
        printerType = 'label'; driver = 'TSL';
      }
      const printerInfo = {
        id: `usb-${device.productId}-${device.vendorId}`,
        name: `${name} (USB)`,
        type: printerType,
        status: 'connected',
        driver,
        connection: 'usb',
        device,
        vendorId: device.vendorId,
        productId: device.productId,
        serialNumber,
      };
      setPrinters(prev => prev.some(p => p.id === printerInfo.id) ? prev : [...prev, printerInfo]);
      setSelectedPrinter(printerInfo);
      setSuccess(`Connected to ${name} via USB (${driver})`);
    } catch (err) {
      if (err.name === 'NotFoundError') setDiscoveryError('No USB printer selected. Make sure printer is plugged in and powered on.');
      else if (err.name === 'SecurityError') setDiscoveryError('USB permission denied. Allow USB access in browser settings.');
      else setDiscoveryError(`USB error: ${err.message}`);
      console.error('USB discovery error:', err);
    } finally {
      setIsDiscovering(false);
    }
  }, [usbSupported]);

  const addNetworkPrinter = useCallback(async () => {
    const ip = prompt('Enter printer IP address:');
    if (!ip) return;
    const port = prompt('Enter port (default 9100):', '9100') || '9100';
    const printerInfo = {
      id: `net-${ip}-${port}`,
      name: `Network Printer ${ip}:${port}`,
      type: 'label',
      status: 'unknown',
      driver: 'ESC/POS (Raw TCP)',
      connection: 'network',
      ip,
      port: parseInt(port),
    };
    setPrinters(prev => prev.some(p => p.id === printerInfo.id) ? prev : [...prev, printerInfo]);
    setSelectedPrinter(printerInfo);
    setSuccess(`Added network printer ${ip}:${port}. Connection will be tested on print.`);
  }, []);

  const removePrinter = (printerId) => {
    setPrinters(prev => prev.filter(p => p.id !== printerId));
    if (selectedPrinter?.id === printerId) setSelectedPrinter(null);
  };

  const testPrinterConnection = async (printer) => {
    if (printer.connection === 'bluetooth' && printer.gatt) {
      try {
        if (!printer.gatt.connected) await printer.gatt.connect();
        setPrinters(prev => prev.map(p => p.id === printer.id ? { ...p, status: 'connected' } : p));
        setSuccess(`${printer.name} is connected and ready.`);
      } catch (err) {
        setPrinters(prev => prev.map(p => p.id === printer.id ? { ...p, status: 'disconnected' } : p));
        setError(`${printer.name} connection failed: ${err.message}. Check power and range.`);
      }
    } else if (printer.connection === 'usb' && printer.device) {
      try {
        if (!printer.device.opened) {
          await printer.device.open();
          await printer.device.selectConfiguration(1);
          const interfaces = printer.device.configuration.interfaces;
          for (const iface of interfaces) {
            if (iface.interfaceClass === 0x07) {
              await printer.device.claimInterface(iface.interfaceNumber);
              break;
            }
          }
        }
        setPrinters(prev => prev.map(p => p.id === printer.id ? { ...p, status: 'connected' } : p));
        setSuccess(`${printer.name} is connected and ready.`);
      } catch (err) {
        setPrinters(prev => prev.map(p => p.id === printer.id ? { ...p, status: 'disconnected' } : p));
        setError(`${printer.name} connection failed: ${err.message}. Check USB cable and power.`);
      }
    } else if (printer.connection === 'network') {
      setError('Network printer test requires backend proxy. Not directly testable from browser.');
    }
  };

  const handlePrintLabel = async () => {
    if (!selectedVariation) { setError('Select a product variation first.'); return; }
    if (!selectedPrinter) { setError('Select a printer first.'); return; }
    setError('');
    setPrintingLabel(true);
    try {
      if (selectedPrinter.connection === 'bluetooth' && selectedPrinter.gatt) {
        await printViaBluetooth(selectedPrinter, selectedVariation, labelFields, labelSpecKeys, sportLogo, copies, 'label');
      } else if (selectedPrinter.connection === 'usb' && selectedPrinter.device) {
        await printViaUSB(selectedPrinter, selectedVariation, labelFields, labelSpecKeys, sportLogo, copies, 'label');
      } else if (selectedPrinter.connection === 'network') {
        await printViaNetwork(selectedPrinter, selectedVariation, labelFields, labelSpecKeys, sportLogo, copies, 'label');
      } else {
        throw new Error('Printer not connected or unsupported connection type');
      }
      setSuccess(`Label sent to ${selectedPrinter.name} (${copies} copy${copies > 1 ? 'ies' : ''}).`);
    } catch (err) {
      setError(err.message || 'Failed to print label.');
    } finally {
      setPrintingLabel(false);
    }
  };

  const handlePrintReceipt = async () => {
    if (!selectedVariation) { setError('Select a product variation first.'); return; }
    if (!selectedPrinter) { setError('Select a printer first.'); return; }
    setError('');
    setPrintingReceipt(true);
    try {
      if (selectedPrinter.connection === 'bluetooth' && selectedPrinter.gatt) {
        await printViaBluetooth(selectedPrinter, selectedVariation, labelFields, labelSpecKeys, sportLogo, copies, 'receipt');
      } else if (selectedPrinter.connection === 'usb' && selectedPrinter.device) {
        await printViaUSB(selectedPrinter, selectedVariation, labelFields, labelSpecKeys, sportLogo, copies, 'receipt');
      } else if (selectedPrinter.connection === 'network') {
        await printViaNetwork(selectedPrinter, selectedVariation, labelFields, labelSpecKeys, sportLogo, copies, 'receipt');
      } else {
        throw new Error('Printer not connected or unsupported connection type');
      }
      setSuccess(`Receipt sent to ${selectedPrinter.name} (${copies} copy${copies > 1 ? 'ies' : ''}).`);
    } catch (err) {
      setError(err.message || 'Failed to print receipt.');
    } finally {
      setPrintingReceipt(false);
    }
  };

  // Real Bluetooth printing - writes TSL/ESC/POS to GATT characteristic
  // PeriPeri specific: uses Bluetooth SPP (Serial Port Profile) UUID 00001101-0000-1000-8000-00805f9b34fb
  const printViaBluetooth = async (printer, variation, fields, specKeys, sportLogo, copies, type) => {
    if (!printer.gatt?.connected) {
      await printer.gatt.connect();
    }
    
    const isPeriPeri = printer.name?.toLowerCase().includes('periperi') || printer.name?.toLowerCase().includes('peri');
    let writeChar = null;
    
    // PeriPeri uses SPP (Serial Port Profile) - standard UUID
    const periPeriUUIDs = [
      '00001101-0000-1000-8000-00805f9b34fb',  // Standard SPP (Serial Port Profile)
      '000018f0-0000-1000-8000-00805f9b34fb',  // Some PeriPeri models
      '49535343-fe7d-4ae5-8fa9-9fafd205e455',  // ESC/POS
    ];
    
    // First try PeriPeri-specific UUIDs
    for (const uuid of periPeriUUIDs) {
      try {
        const service = await printer.gatt.getPrimaryService(uuid);
        const chars = await service.getCharacteristics();
        for (const char of chars) {
          if (char.properties.write || char.properties.writeWithoutResponse) {
            writeChar = char;
            console.log(`Found PeriPeri write characteristic: ${uuid}`);
            break;
          }
        }
        if (writeChar) break;
      } catch (e) {
        // Service not found, try next
      }
    }
    
    // Fallback: search all services for writable characteristic
    if (!writeChar) {
      const services = await printer.gatt.getPrimaryServices();
      for (const service of services) {
        const chars = await service.getCharacteristics();
        for (const char of chars) {
          if (char.properties.write || char.properties.writeWithoutResponse) {
            writeChar = char;
            console.log(`Found writable characteristic on service: ${service.uuid}`);
            break;
          }
        }
        if (writeChar) break;
      }
    }
    
    if (!writeChar) {
      throw new Error('Could not find writable characteristic on PeriPeri printer. Ensure printer is in SPP mode and paired.');
    }
    
    const encoder = new TextEncoder();
    const data = type === 'label' 
      ? generateTslLabel(variation, fields, specKeys, sportLogo, labelOrientation, copies)
      : generateEscPosReceipt(variation, fields, specKeys, sportLogo, copies);
    
    // Split into chunks (MTU typically 20-512 bytes) - PeriPeri SPP works well with 180-200 byte chunks
    const chunkSize = isPeriPeri ? 180 : 180;
    const bytes = encoder.encode(data);
    
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.slice(i, i + chunkSize);
      // Use writeWithoutResponse for faster streaming to PeriPeri
      const useWriteWithoutResponse = writeChar.properties.writeWithoutResponse && isPeriPeri;
      if (useWriteWithoutResponse) {
        await writeChar.writeValueWithoutResponse(chunk.buffer);
      } else {
        await writeChar.writeValue(chunk.buffer);
      }
      // Small delay to avoid overwhelming printer buffer - PeriPeri needs slightly more time
      await new Promise(r => setTimeout(r, isPeriPeri ? 80 : 50));
    }
  };

  // Real USB printing - writes to bulk endpoint
  const printViaUSB = async (printer, variation, fields, specKeys, sportLogo, copies, type) => {
    if (!printer.device.opened) {
      await printer.device.open();
      await printer.device.selectConfiguration(1);
      const interfaces = printer.device.configuration.interfaces;
      for (const iface of interfaces) {
        if (iface.interfaceClass === 0x07) {
          await printer.device.claimInterface(iface.interfaceNumber);
          break;
        }
      }
    }
    
    const data = type === 'label' 
      ? generateTslLabel(variation, fields, specKeys, sportLogo, labelOrientation, copies)
      : generateEscPosReceipt(variation, fields, specKeys, sportLogo, copies);
    
    const encoder = new TextEncoder();
    const bytes = encoder.encode(data);
    
    // Find bulk OUT endpoint
    const interfaces = printer.device.configuration.interfaces;
    for (const iface of interfaces) {
      if (iface.interfaceClass === 0x07) {
        for (const endpoint of iface.endpoints) {
          if (endpoint.direction === 'out' && endpoint.type === 'bulk') {
            const chunkSize = 512;
            for (let i = 0; i < bytes.length; i += chunkSize) {
              const chunk = bytes.slice(i, i + chunkSize);
              await printer.device.transferOut(endpoint.endpointNumber, chunk);
              await new Promise(r => setTimeout(r, 30));
            }
            return;
          }
        }
      }
    }
    throw new Error('Could not find bulk OUT endpoint on USB printer');
  };

  // Network printing - requires backend proxy (not directly possible from browser)
  const printViaNetwork = async (printer, variation, fields, specKeys, sportLogo, copies, type) => {
    if (!printer.ip || !printer.port) {
      throw new Error('Network printer IP/port not configured');
    }
    // Browser cannot do raw TCP - send to backend proxy
    const data = type === 'label' 
      ? generateTslLabel(variation, fields, specKeys, sportLogo, labelOrientation, copies)
      : generateEscPosReceipt(variation, fields, specKeys, sportLogo, copies);
    
    const response = await fetch('/api/printer/network-print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ip: printer.ip,
        port: printer.port,
        data,
        type,
      }),
    });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || 'Network print failed');
  };

  // Client-side TSL label generation
  const generateTslLabel = (variation, fields, specKeys, sportLogo, orientation, copies) => {
    const specs = typeof variation.specs === 'string' ? JSON.parse(variation.specs) : (variation.specs || {});
    const lines = [];
    for (let i = 0; i < copies; i++) {
      lines.push('^XA');
      lines.push('^FO20,20^ADN,24,12^FDHeenal Sports^FS');
      let y = 50;
      if (fields.shop_logo) { lines.push(`^FO20,${y}^ADN,18,10^FD🏪 Sports Inventory^FS`); y += 25; }
      if (fields.sport_logo && sportLogo && sportLogo !== 'none') { const logos = { nike: '✓ Nike', puma: '🐆 Puma', adidas: '☰ Adidas', reebok: 'Δ Reebok' }; lines.push(`^FO20,${y}^ADN,18,10^FD${logos[sportLogo] || ''}^FS`); y += 25; }
      if (fields.product_name && variation.product_name) { lines.push(`^FO20,${y}^ADN,24,14^FD${variation.product_name}^FS`); y += 30; }
      if (fields.brand_name && variation.brand_name) { lines.push(`^FO20,${y}^ADN,16,10^FD${variation.brand_name}^FS`); y += 22; }
      if (fields.sku && variation.sku) { lines.push(`^FO20,${y}^ADN,18,10^FDSKU: ${variation.sku}^FS`); y += 22; }
      if (fields.specifications && specKeys) { Object.entries(specKeys).forEach(([key, checked]) => { if (!checked) return; const val = specs[key]; if (val !== undefined && val !== null && val !== '') { lines.push(`^FO20,${y}^ADN,14,10^FD${key}: ${val}^FS`); y += 18; } }); }
      if (fields.starting_price && variation.selling_price !== null) { lines.push(`^FO20,${y}^ADN,20,12^FD₹${Number(variation.selling_price).toFixed(2)}^FS`); y += 25; }
      if (fields.available_qty && variation.on_hand_qty !== undefined) { lines.push(`^FO20,${y}^ADN,14,10^FDQty: ${variation.on_hand_qty}^FS`); y += 20; }
      if (fields.qr_code) { lines.push(`^FO130,20^BCN,60,Y,N,N^FD${variation.qr_code}^FS`); if (fields.sku) { lines.push(`^FO130,90^ADN,12,8^FD${variation.qr_code}^FS`); } }
      lines.push('^XZ');
    }
    return lines.join('\n');
  };

  // Client-side ESC/POS receipt generation
  const generateEscPosReceipt = (variation, fields, specKeys, sportLogo, copies) => {
    const specs = typeof variation.specs === 'string' ? JSON.parse(variation.specs) : (variation.specs || {});
    const lines = [];
    const ESC = '\x1B';
    const GS = '\x1D';
    for (let i = 0; i < copies; i++) {
      lines.push(`${ESC}@`);
      lines.push(`${ESC}a\x01`);
      lines.push(`${ESC}!\x30`);
      lines.push('Heenal Sports\n');
      lines.push(`${ESC}!\x00`);
      lines.push('Sports Shop · QR Inventory\n');
      lines.push('------------------------\n');
      lines.push(`${ESC}a\x00`);
      if (fields.product_name && variation.product_name) { lines.push(`${ESC}!\x10`); lines.push(`${variation.product_name}\n`); lines.push(`${ESC}!\x00`); }
      if (fields.brand_name && variation.brand_name) { lines.push(`${variation.brand_name}\n`); }
      if (fields.sku && variation.sku) { lines.push(`SKU: ${variation.sku}\n`); }
      if (fields.specifications && specKeys) { Object.entries(specKeys).forEach(([key, checked]) => { if (!checked) return; const val = specs[key]; if (val !== undefined && val !== null && val !== '') { lines.push(`${key}: ${val}\n`); } }); }
      if (fields.starting_price && variation.selling_price !== null) { lines.push(`Price: ₹${Number(variation.selling_price).toFixed(2)}\n`); }
      if (fields.available_qty && variation.on_hand_qty !== undefined) { lines.push(`Qty: ${variation.on_hand_qty}\n`); }
      lines.push('------------------------\n');
      lines.push('Variation QR:\n');
      if (fields.qr_code) { const qrData = variation.qr_code; lines.push(`${GS}(k\x04\x00\x31\x41\x32\x00\x00`); lines.push(`${GS}(k\x03\x00\x31\x43\x04`); lines.push(`${GS}(k\x03\x00\x31\x44\x06`); const dataLen = qrData.length + 3; const pL = dataLen & 0xFF; const pH = (dataLen >> 8) & 0xFF; lines.push(`${GS}(k${String.fromCharCode(pL)}${String.fromCharCode(pH)}\x31\x50\x30${qrData}`); lines.push(`${GS}(k\x03\x00\x31\x51\x30`); }
      lines.push('\n');
      lines.push(`${ESC}a\x01`);
      lines.push('Thank you for shopping!\n');
      lines.push('Visit us again\n\n\n');
      lines.push(`${ESC}d\x05`);
    }
    return lines.join('');
  };

  const startScanner = useCallback(() => {
    if (!videoRef.current) return;
    setIsScanning(true);
    setScanError('');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      .then(stream => {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
        const reader = new (window.BrowserMultiFormatReader || window.ZXing.BrowserMultiFormatReader)();
        scannerRef.current = reader;
        reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
          if (!result) return;
          const scanned = result.getText().trim();
          if (scanned) { stopScanner(); handleSearch(scanned); }
        }).catch(err => { setScanError('Camera scan failed: ' + err.message); stopScanner(); });
      })
      .catch(err => { setScanError('Camera access denied: ' + err.message); setIsScanning(false); });
  }, [handleSearch]);

  const stopScanner = () => {
    if (videoRef.current?.srcObject) { videoRef.current.srcObject.getTracks().forEach(t => t.stop()); videoRef.current.srcObject = null; }
    if (scannerRef.current) { scannerRef.current.reset(); scannerRef.current = null; }
    setIsScanning(false);
  };

  useEffect(() => { return () => stopScanner(); }, []);

  const filteredVariations = variations.filter(v =>
    v.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
    v.product_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    v.qr_code?.includes(searchQuery) ||
    (v.brand_name && v.brand_name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const safeVariations = Array.isArray(variations) ? variations : [];

  const getConnectionIcon = (printer) => {
    if (printer.connection === 'bluetooth') return <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg>;
    if (printer.connection === 'usb') return <svg className="w-4 h-4 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>;
    return <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.904 10.236-3.904 14.142 0" /></svg>;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 text-gray-900 px-3 sm:px-6 lg:px-8">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-black text-blue-600 tracking-tight">QR Label Generator</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            50×25mm labels · Real printer detection (Bluetooth/USB/Network) · Receipt default, Label secondary
          </p>
        </div>
        <button onClick={() => router.push('/')} className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50">
          Back to Dashboard
        </button>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{success}</p>}
      {discoveryError && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">{discoveryError}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border rounded-xl p-4 shadow-2xs">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-3">Find Variation</h3>
            <div className="space-y-3">
              <div className="relative">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                <input
                  type="search"
                  placeholder="Search SKU, name, QR code, brand..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSearch(searchQuery)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border bg-gray-50 text-sm outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleSearch(searchQuery)} disabled={!searchQuery.trim() || loading} className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Search</button>
                <button onClick={isScanning ? stopScanner : startScanner} disabled={loading} className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold transition ${isScanning ? 'bg-red-600 text-white' : 'bg-green-600 text-white'}`}>
                  <svg className="inline w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h.93M9 7h6m0 10v-3m-3 3h.01" /></svg>
                  {isScanning ? 'Stop Scan' : 'Scan QR'}
                </button>
              </div>
              {isScanning && (
                <div className="relative aspect-video bg-black rounded-lg overflow-hidden">
                  <video ref={videoRef} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-32 h-32 border-2 border-blue-400 rounded-lg shadow-lg shadow-blue-400/50" />
                  </div>
                  {scanError && <div className="absolute bottom-2 left-2 right-2 bg-red-900/90 text-white text-xs p-2 rounded">{scanError}</div>}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border rounded-xl p-4 shadow-2xs">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-3 flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6" /></svg>
              Printer Connection
            </h3>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <ButtonV2
                onClick={discoverBluetoothPrinters}
                disabled={isDiscovering || !bluetoothSupported}
                loading={isDiscovering}
                active={false}
                variant={bluetoothSupported ? "primary" : "outline"}
                size="sm"
                fullWidth
                className="flex flex-col items-center gap-1 p-3"
              >
                <Bluetooth className="w-5 h-5" />
                <span className="text-xs font-bold">Bluetooth</span>
                {!bluetoothSupported && <span className="text-[9px] text-red-500">Unsupported</span>}
              </ButtonV2>
              <ButtonV2
                onClick={discoverUsbPrinters}
                disabled={isDiscovering || !usbSupported}
                loading={isDiscovering}
                variant={usbSupported ? "primary" : "outline"}
                size="sm"
                fullWidth
                className="flex flex-col items-center gap-1 p-3"
              >
                <Usb className="w-5 h-5" />
                <span className="text-xs font-bold">USB</span>
                {!usbSupported && <span className="text-[9px] text-red-500">Unsupported</span>}
              </ButtonV2>
              <ButtonV2
                onClick={addNetworkPrinter}
                disabled={isDiscovering}
                loading={isDiscovering}
                variant="success"
                size="sm"
                fullWidth
                className="flex flex-col items-center gap-1 p-3"
              >
                <Wifi className="w-5 h-5" />
                <span className="text-xs font-bold">Network</span>
              </ButtonV2>
            </div>
            {isDiscovering && <div className="flex items-center gap-2 text-xs text-blue-600 mb-3"><Loader2 className="w-4 h-4 animate-spin" /><span>Discovering printers...</span></div>}
            <PrinterList
              printers={printers}
              selectedPrinter={selectedPrinter}
              setSelectedPrinter={setSelectedPrinter}
              getConnectionIcon={(p) => p.connection === 'bluetooth' ? <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" /></svg> : p.connection === 'usb' ? <svg className="w-4 h-4 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg> : <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.904 10.236-3.904 14.142 0" /></svg>}
              getStatusIcon={(p) => p.status === 'connected' ? <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> : p.status === 'unknown' ? <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg> : <svg className="w-4 h-4 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
              onTestConnection={testPrinterConnection}
              onRemove={removePrinter}
            />
            <div className="mt-3 flex gap-2">
              <button onClick={() => setSelectedPrinter(printers.find(p => p.type === 'receipt') || printers[0])} className="flex-1 text-xs rounded border px-2 py-1 text-gray-600 hover:bg-gray-50">Default Receipt (ESC/POS)</button>
              <button onClick={() => setSelectedPrinter(printers.find(p => p.type === 'label') || printers[0])} className="flex-1 text-xs rounded border px-2 py-1 text-gray-600 hover:bg-gray-50">Label Printer (TSL)</button>
            </div>
            {!bluetoothSupported && <p className="mt-3 text-[10px] text-red-600 bg-red-50 rounded p-2">⚠️ Web Bluetooth not supported. Use Chrome/Edge on Android, Windows, macOS, or ChromeOS.</p>}
            {!usbSupported && <p className="mt-3 text-[10px] text-red-600 bg-red-50 rounded p-2">⚠️ Web USB not supported. Use Chrome/Edge.</p>}

            {/* Bluetooth Printer Troubleshooting */}
            <details className="mt-3 group">
              <summary className="flex items-center gap-2 cursor-pointer text-xs font-bold text-blue-700 hover:text-blue-900">
                <HelpCircle className="w-4 h-4" />
                <span>Bluetooth Printer Troubleshooting</span>
                <svg className="ml-auto w-4 h-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
              </summary>
              <div className="mt-2 p-3 bg-blue-50 rounded-lg border border-blue-100 space-y-2 text-[10px] text-blue-900">
                <p className="font-bold">Printer not responding? Check these:</p>
                <ul className="list-disc list-inside space-y-1">
                  <li><strong>Power:</strong> Printer is ON and battery charged (not in sleep mode)</li>
                  <li><strong>Pairing mode:</strong> Hold printer&apos;s pair button 3-5 sec until LED blinks fast</li>
                  <li><strong>Not paired elsewhere:</strong> Unpair from phone/PC first (Bluetooth settings → Forget device)</li>
                  <li><strong>Range:</strong> Keep printer within 2-3 meters of computer</li>
                  <li><strong>Browser permission:</strong> Click 🔒 in address bar → Bluetooth → Allow</li>
                  <li><strong>Chrome flags:</strong> Enable <code>chrome://flags/#enable-experimental-web-platform-features</code></li>
                  <li><strong>PeriPeri/TSL specific:</strong> Some models need <code>000018f0-0000-1000-8000-00805f9b34fb</code> service UUID</li>
                  <li><strong>Restart:</strong> Power cycle printer, then retry</li>
                </ul>
                <p className="mt-2 text-[9px] text-blue-600">
                  <strong>Still not working?</strong> Try USB cable instead (more reliable) or check printer manual for &quot;SPP mode&quot; / &quot;Bluetooth SPP&quot; setting.
                </p>
              </div>
            </details>
          </div>

          <div className="bg-white border rounded-xl p-4 shadow-2xs">
            <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-3">Variations ({safeVariations.length})</h3>
            {loading ? <p className="text-xs text-gray-500">Loading...</p> : (
              <div className="max-h-96 overflow-y-auto space-y-2">
                {filteredVariations.length === 0 ? <p className="text-xs text-gray-500 text-center py-4">No variations match your search.</p> : (
                  filteredVariations.map(v => (
                    <button key={v.qr_code || v.variant_id} type="button" onClick={() => handleSelectFromList(v)} className={`flex items-center gap-3 rounded-lg border p-3 text-left transition ${selectedVariation?.qr_code === v.qr_code ? 'bg-blue-50 border-blue-200' : 'border-gray-200 hover:bg-gray-50'}`}>
                      <div className="flex-1 min-w-0">
                        <div className="font-mono font-bold text-xs text-gray-900">{v.sku}</div>
                        <div className="text-[10px] text-gray-500 truncate">{v.product_name}</div>
                        <div className="text-[10px] font-mono text-blue-600 mt-0.5">{v.qr_code}</div>
                      </div>
                      <div className="w-10 h-10 flex-shrink-0 rounded border">{v.qr_code && <QrCodeImage value={v.qr_code} size={40} className="rounded" />}</div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          {!selectedVariation ? (
            <div className="bg-gray-50 rounded-xl p-12 text-center border border-dashed border-gray-200 lg:col-span-8">
              <div className="text-4xl mb-3">🏷️</div>
              <p className="text-gray-500 text-sm">Search or scan a QR code, or select a variation from the list to design its label.</p>
              <p className="text-xs text-gray-400 mt-2">Connect a printer (Bluetooth/USB/Network) first, then select a variation.</p>
            </div>
          ) : (
            <>
              <div className="bg-white border rounded-xl p-4 shadow-2xs">
                <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-3 flex items-center justify-between">
                  Label Designer (50×25mm)
                  <div className="flex gap-2">
                    <select value={labelOrientation} onChange={e => setLabelOrientation(e.target.value)} className="text-xs rounded border px-2 py-1 bg-gray-50">
                      <option value="landscape">Landscape (50×25mm)</option>
                      <option value="portrait">Portrait (25×50mm)</option>
                    </select>
                    <select value={previewMode} onChange={e => setPreviewMode(e.target.value)} className="text-xs rounded border px-2 py-1 bg-gray-50">
                      <option value="label">Label Preview</option>
                      <option value="receipt">Receipt Preview</option>
                    </select>
                  </div>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs mb-3">
                  {['product_name','Product Name'],['brand_name','Brand'],['sku','SKU'],['specifications','Specifications'],['starting_price','Selling Price'],['available_qty','Available Qty'],['qr_code','QR Code'],['shop_logo','Shop Header'],['sport_logo','Sport Logo'].map(([key,label]) => (
                    <label key={key} className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={Boolean(labelFields[key])} onChange={() => handleToggleField(key)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                      {label}
                    </label>
                  ))}
                </div>
                {labelFields.specifications && Object.keys(labelSpecKeys||{}).length>0 && (
                  <div className="mt-3 border-t pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-2">Specification Fields</p>
                    <div className="flex flex-wrap gap-3">
                      {Object.entries(labelSpecKeys).map(([key,checked]) => (
                        <label key={key} className="flex items-center gap-1 cursor-pointer">
                          <input type="checkbox" checked={Boolean(checked)} onChange={() => handleToggleSpecKey(key)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                          {key}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                {labelFields.sport_logo && (
                  <div className="mt-3 border-t pt-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-2">Sport Logo</p>
                    <div className="flex gap-2 flex-wrap">
                      {SPORT_LOGOS.map(logo => (
                        <label key={logo.id} className={`flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer transition ${selectedSportLogo===logo.id?'bg-blue-50 border-blue-300':'border-gray-200 hover:bg-gray-50'}`}>
                          <input type="radio" name="sportLogo" checked={selectedSportLogo===logo.id} onChange={()=>setSelectedSportLogo(logo.id)} className="text-blue-600" />
                          <span style={{fontSize:'12px'}}>{logo.icon}</span>
                          <span className="text-xs font-medium">{logo.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-3 flex items-center gap-3">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Copies</label>
                  <input type="number" min="1" max="50" value={copies} onChange={e=>setCopies(Math.max(1,Number(e.target.value)||1))} className="w-20 rounded border px-2 py-1 text-xs" />
                </div>
              </div>
              <div className="bg-white border rounded-xl p-4 shadow-2xs">
                <h3 className="text-xs font-black uppercase tracking-widest text-gray-400 mb-3">Preview</h3>
                <div className="border border-gray-200 rounded-lg p-4 bg-gray-50 min-h-[120px] flex flex-col items-center justify-center gap-4">
                  {previewMode === 'label' ? (
                    <div style={{transform:'scale(1.5)',transformOrigin:'top center'}}>
                      {generateLabelLayout(selectedVariation, labelFields, labelSpecKeys, selectedSportLogo)}
                    </div>
                  ) : (
                    <div className="w-full max-w-xs bg-white border rounded p-4" style={{transform:'scale(1.2)',transformOrigin:'top center'}}>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-white font-black text-xs"><svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6" /></svg></div>
                        <div><p className="text-xs font-black uppercase tracking-widest text-blue-600">Heenal Sports</p><p className="text-[10px] text-gray-500">Sports Shop · QR Inventory</p></div>
                      </div>
                      <div className="border-t border-b py-2 my-2"><p className="font-bold text-sm">{selectedVariation.product_name}</p><p className="text-xs text-gray-500">{selectedVariation.brand_name} · {selectedVariation.sku}</p><p className="font-mono text-xs text-blue-600 mt-1">{selectedVariation.qr_code}</p></div>
                      <div className="flex justify-between text-sm"><span>Qty: {selectedVariation.on_hand_qty ?? 0}</span><span className="font-bold">₹{Number(selectedVariation.selling_price).toFixed(2)}</span></div>
                      <div className="mt-3 flex items-center justify-center gap-2 text-xs text-gray-500"><QrCodeImage value={selectedVariation.qr_code} size={48} className="rounded" /><span>Thank you for shopping!</span></div>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <ButtonV2
                  onClick={handlePrintLabel}
                  disabled={!selectedPrinter||selectedPrinter.type!=='label'||selectedPrinter.status!=='connected'}
                  variant="primary"
                  loading={printingLabel}
                  className="flex-1 min-w-[200px]"
                >
                  <Printer className="inline w-4 h-4 mr-1" />
                  Print Label ({copies}x)
                </ButtonV2>
                <ButtonV2
                  onClick={handlePrintReceipt}
                  disabled={!selectedPrinter||selectedPrinter.status!=='connected'}
                  variant="success"
                  loading={printingReceipt}
                  className="flex-1 min-w-[200px]"
                >
                  <Download className="inline w-4 h-4 mr-1" />
                  Print Receipt ({copies}x)
                </ButtonV2>
              </div>
              {!selectedPrinter && <p className="text-xs text-red-600 bg-red-50 rounded-lg p-2">No printer selected. Connect a printer first.</p>}
              {selectedPrinter&&selectedPrinter.status!=='connected'&&<p className="text-xs text-amber-600 bg-amber-50 rounded-lg p-2">⚠️ {selectedPrinter.name} is {selectedPrinter.status}. Click &quot;Connect&quot; or check power/Bluetooth/USB cable.</p>}
              {selectedPrinter?.type!=='label'&&selectedVariation&&selectedPrinter?.status==='connected'&&<p className="text-xs text-amber-600 bg-amber-50 rounded-lg p-2">⚠️ Label printing works best with a label printer (TSL). Current: {selectedPrinter.name} ({selectedPrinter.driver})</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function generateLabelLayout(variation, fields, specKeys, sportLogo) {
  const specs = typeof variation.specs === 'string' ? JSON.parse(variation.specs) : (variation.specs || {});
  const mm = 3.7795275591;
  const width = 50 * mm;
  const height = 25 * mm;
  const leftWidth = width * 0.7;
  const rightWidth = width * 0.3;
  let leftContent = [];
  let y = 2 * mm;
  if (fields.shop_logo) { leftContent.push(<div key="shop" style={{fontWeight:900,fontSize:'7px',color:'#1e3a8a',marginBottom:'1px'}}>Heenal Sports</div>); y+=3*mm; }
  if (fields.sport_logo && sportLogo!=='none') { const logo=SPORT_LOGOS.find(l=>l.id===sportLogo); leftContent.push(<div key="sportlogo" style={{display:'flex',alignItems:'center',gap:'2px',marginBottom:'2px'}}><span style={{fontSize:'10px'}}>{logo?.icon}</span><span style={{fontWeight:700,fontSize:'7px',color:'#1e3a8a'}}>{logo?.name}</span></div>); y+=3*mm; }
  if (fields.product_name && variation.product_name) { leftContent.push(<div key="pname" style={{fontWeight:800,fontSize:'8px',color:'#111827',marginBottom:'1px',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{variation.product_name}</div>); y+=3.5*mm; }
  if (fields.brand_name && variation.brand_name) { leftContent.push(<div key="brand" style={{fontSize:'6px',color:'#6b7280',marginBottom:'1px'}}>{variation.brand_name}</div>); y+=2.5*mm; }
  if (fields.sku && variation.sku) { leftContent.push(<div key="sku" style={{fontFamily:'monospace',fontSize:'6px',fontWeight:700,color:'#1e3a8a',marginBottom:'1px'}}>SKU: {variation.sku}</div>); y+=2.5*mm; }
  if (fields.specifications && specKeys) { Object.entries(specKeys).forEach(([key,checked])=>{ if(!checked)return; const val=specs[key]; if(val!==undefined&&val!==null&&val!==''){ leftContent.push(<div key={key} style={{fontSize:'5.5px',color:'#374151',marginBottom:'1px'}}>{key}: {val}</div>); y+=2.2*mm; } }); }
  if (fields.starting_price && variation.selling_price!==null) { leftContent.push(<div key="price" style={{fontWeight:800,fontSize:'7px',color:'#059669',marginBottom:'1px'}}>₹{Number(variation.selling_price).toFixed(2)}</div>); y+=2.5*mm; }
  if (fields.available_qty && variation.on_hand_qty!==undefined) { leftContent.push(<div key="qty" style={{fontSize:'5.5px',color:'#6b7280'}}>Qty: {variation.on_hand_qty}</div>); }
  const qrSize = rightWidth * 0.9;
  return (
    <div style={{width:`${width}px`,height:`${height}px`,border:'1px solid #d1d5db',borderRadius:'4px',padding:`${2*mm}px`,boxSizing:'border-box',display:'flex',flexDirection:'row',fontFamily:'"IBM Plex Sans",system-ui,sans-serif',background:'#fff',position:'relative'}}>
      <div style={{width:`${leftWidth}px`,display:'flex',flexDirection:'column',justifyContent:'flex-start',paddingRight:'4px'}}>{leftContent}</div>
      {fields.qr_code && <div style={{width:`${rightWidth}px`,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:'2px',borderLeft:'1px dashed #e5e7eb',paddingLeft:'4px'}}><QrCodeImage value={variation.qr_code} size={qrSize} className="rounded" />{fields.sku&&<div style={{fontFamily:'monospace',fontSize:'5px',color:'#6b7280',textAlign:'center',wordBreak:'break-all'}}>{variation.qr_code}</div>}</div>}
    </div>
  );
}