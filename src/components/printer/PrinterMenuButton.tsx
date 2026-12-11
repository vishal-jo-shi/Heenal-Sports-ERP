'use client';

import { usePrinter } from '@/lib/printer/PrinterContext';

export default function PrinterMenuButton() {
  const {
    printer,
    mode,
    connecting,
    supported,
    lastMessage,
    menuOpen,
    setMenuOpen,
    connect,
    disconnect,
    setMode,
  } = usePrinter();

  const connected = Boolean(printer);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen(!menuOpen)}
        aria-label={connected ? `Printer settings: ${printer?.name} connected` : 'Connect printer'}
        aria-expanded={menuOpen}
        title={connected ? `Printer: ${printer?.name}` : 'Connect printer'}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
          connected
            ? 'border-green-300 bg-green-50 text-green-700'
            : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
        }`}
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6" />
        </svg>
        {/* status dot */}
        <span
          className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${
            connected ? 'bg-green-500' : 'bg-gray-300'
          }`}
        />
      </button>

      {menuOpen && (
        <>
          {/* backdrop to close */}
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border bg-white p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-gray-900">Printer</h3>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="text-xs text-gray-400 hover:text-gray-700"
              >
                ✕
              </button>
            </div>

            {/* Connection */}
            {!supported && (
              <p className="mb-2 rounded border border-red-200 bg-red-50 p-2 text-[11px] text-red-600">
                Web Bluetooth not supported. Use Chrome/Edge.
              </p>
            )}

            {connected ? (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-green-300 bg-green-50 p-2.5">
                <span className="truncate text-xs font-semibold text-green-800">
                  ● {printer?.name}
                </span>
                <button
                  type="button"
                  onClick={disconnect}
                  className="text-xs font-bold text-red-600 hover:underline"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={connect}
                disabled={connecting || !supported}
                className="mb-3 w-full rounded-lg bg-blue-600 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {connecting ? 'Searching for printers…' : 'Connect Bluetooth Printer'}
              </button>
            )}

            {/* Mode switch */}
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              Mode
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('LABEL')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  mode === 'LABEL'
                    ? 'border-blue-800 bg-blue-800 text-white'
                    : 'border-blue-200 bg-blue-100 text-blue-700 hover:bg-blue-200'
                }`}
              >
                Label (TSPL)
              </button>
              <button
                type="button"
                onClick={() => setMode('RECEIPT')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                  mode === 'RECEIPT'
                    ? 'border-blue-800 bg-blue-800 text-white'
                    : 'border-blue-200 bg-blue-100 text-blue-700 hover:bg-blue-200'
                }`}
              >
                Receipt (ESC/POS)
              </button>
            </div>

            {lastMessage && (
              <p className="mt-3 rounded border bg-gray-50 p-2 text-[11px] text-gray-600">
                {lastMessage}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}