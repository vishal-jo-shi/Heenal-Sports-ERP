'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  LabelDesignItem,
  LabelFieldKey,
  LabelPositions,
  LabelFieldStyle,
  LabelStyles,
  LabelFontFamily,
  LABEL_DOTS,
  LABEL_FIELD_ORDER,
} from '@/lib/printer/types';
import {
  DEFAULT_LABEL_POSITIONS,
  customTextDefaultPosition,
  getLabelQrAvailableDots,
  getLabelQrMinimum,
  getLabelQrMaximum,
  getLabelQrSize,
  getLabelQrTextFontSize,
  getLabelQrModuleCount,
  resolveLabelFieldStyle,
  specDefaultPosition,
} from '@/lib/printer/label-layout';

const STORAGE_KEY_POS = 'periperi_label_positions_v2';
const STORAGE_KEY_STYLES = 'periperi_label_styles_v2';
const STORAGE_KEY_COPIES = 'periperi_label_copies_v2';

interface LabelDesignerProps {
  item: LabelDesignItem;
  enabledFields: LabelFieldKey[];
  positions: LabelPositions;
  onPositionsChange: (positions: LabelPositions) => void;
  styles?: LabelStyles;
  onStylesChange?: (styles: LabelStyles) => void;
  onCopiesChange: (copies: number) => void;
  copies: number;
}

const FIELD_LABEL: Record<string, string> = {
  product_name: 'Product name',
  brand_name: 'Brand',
  sku: 'SKU',
  specifications: 'Specifications',
  category: 'Category',
  subcategory: 'Subcategory',
  custom_text: 'Custom text',
  location: 'Location',
  starting_price: 'Price',
  available_qty: 'Qty',
  qr_code: 'QR code',
};

const specKey = (name: string) => `spec:${name}`;
const LABEL_CANVAS_WIDTH = LABEL_DOTS.width;
const LABEL_CANVAS_HEIGHT = LABEL_DOTS.height;

export function resolveFieldStyle(key: string, styles?: LabelStyles): LabelFieldStyle {
  return resolveLabelFieldStyle(key, styles);
}

function QrBox({ data, size }: { data: string; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current && data) {
      QRCode.toCanvas(ref.current, data, {
        width: size,
        margin: 0,
        errorCorrectionLevel: 'M',
      }).catch(() => {});
    }
  }, [data, size]);
  return <canvas ref={ref} width={size} height={size} style={{ display: 'block' }} />;
}

function fontCss(family: LabelFontFamily) {
  if (family === 'mono') return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  if (family === 'serif') return 'Georgia, Cambria, "Times New Roman", Times, serif';
  return 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
}

function textStyleCss(st: LabelFieldStyle): React.CSSProperties {
  return {
    fontSize: `${st.fontSize}px`,
    fontFamily: fontCss(st.fontFamily),
    fontWeight: st.bold ? 700 : 400,
    fontStyle: st.italic ? 'italic' : 'normal',
    textDecoration: st.underline ? 'underline' : 'none',
    lineHeight: 1.15,
    whiteSpace: 'nowrap',
    display: 'block',
  };
}

function fieldContent(
  item: LabelDesignItem,
  field: LabelFieldKey,
  st: LabelFieldStyle,
  qrMaximumDots = 150
): React.ReactNode {
  switch (field) {
    case 'product_name':
      return <span style={textStyleCss(st)}>{item.productName}</span>;
    case 'brand_name':
      return <span style={textStyleCss(st)}>{item.brandName || '—'}</span>;
    case 'sku':
      return <span style={textStyleCss(st)}>{item.sku}</span>;
    case 'category':
      return <span style={textStyleCss(st)}>{item.categoryName || ''}</span>;
    case 'subcategory':
      return <span style={textStyleCss(st)}>{item.subcategoryName || ''}</span>;
    case 'location':
      return <span style={textStyleCss(st)}>{item.location || ''}</span>;
    case 'starting_price':
      return <span style={textStyleCss(st)}>Rs.{item.price ?? '—'}</span>;
    case 'available_qty':
      return <span style={textStyleCss(st)}>Qty:{item.qty ?? '—'}</span>;
    case 'qr_code': {
      const qrTextLength = item.qrData?.length || 0;
      const qrPx = getLabelQrSize(st.qrSize || 80, item.qrData || '', qrMaximumDots);
      const qrTextStyle = {
        ...st,
        fontSize: getLabelQrTextFontSize(st.fontSize, qrPx, qrTextLength),
      };
      return (
        <div className="flex flex-col items-center" style={{ width: qrPx }}>
          {item.qrData ? (
            <QrBox data={item.qrData} size={qrPx} />
          ) : (
            <div style={{ width: qrPx, height: qrPx }} className="border border-dashed border-gray-300 bg-white" />
          )}
          <span
            style={{
              ...textStyleCss(qrTextStyle),
              marginTop: '2px',
              width: qrPx,
              textAlign: 'center',
            }}
          >
            {item.qrData}
          </span>
        </div>
      );
    }
    default:
      return null;
  }
}

/**
 * Single source of truth for label elements. Used by BOTH the interactive
 * designer canvas and the fixed LabelPreview so layout == preview == print.
 */
export function buildCanvasElements(
  item: LabelDesignItem,
  enabledFields: LabelFieldKey[],
  styles?: LabelStyles,
  positions: LabelPositions = {}
): CanvasElement[] {
  const elements: CanvasElement[] = [];
  const visibleFields = LABEL_FIELD_ORDER.filter((f) => enabledFields.includes(f));

  for (const field of visibleFields) {
    if (field === 'specifications') continue;
    if (field === 'custom_text') {
      const customTexts = item.customTexts || (item.customText ? [item.customText] : []);
      customTexts.forEach((text, index) => {
        if (!text.trim()) return;
        const key = `custom_text:${index}`;
        const st = resolveFieldStyle(key, styles);
        elements.push({
          key,
          label: `Custom text ${index + 1}`,
          fallback: customTextDefaultPosition(index),
          style: st,
          content: <span style={textStyleCss(st)}>{text}</span>,
        });
      });
      continue;
    }
    const st = resolveFieldStyle(field, styles);
    const position = positions[field] || DEFAULT_LABEL_POSITIONS[field] || { x: 16, y: 16 };
    const qrMaximumDots =
      field === 'qr_code'
        ? getLabelQrAvailableDots(position, st.padding ?? 2)
        : 150;
    elements.push({
      key: field,
      label: FIELD_LABEL[field],
      fallback: DEFAULT_LABEL_POSITIONS[field] || { x: 16, y: 16 },
      style: st,
      content: fieldContent(item, field, st, qrMaximumDots),
    });
  }

  if (enabledFields.includes('specifications')) {
    if (item.specs && Object.keys(item.specs).length > 0) {
      const enabled =
        item.enabledSpecKeys && item.enabledSpecKeys.length > 0
          ? item.enabledSpecKeys
          : Object.keys(item.specs);
      enabled.forEach((name, i) => {
        if (item.specs?.[name] == null || item.specs?.[name] === '') return;
        const key = specKey(name);
        const st = resolveFieldStyle(key, styles);
        elements.push({
          key,
          label: name,
          fallback: specDefaultPosition(i),
          style: st,
          content: (
            <span style={textStyleCss(st)}>
              {name}: {String(item.specs?.[name])}
            </span>
          ),
        });
      });
    } else if (item.specsText) {
      const st = resolveFieldStyle('specifications', styles);
      elements.push({
        key: 'specifications',
        label: 'specifications',
        fallback: DEFAULT_LABEL_POSITIONS.specifications,
        style: st,
        content: <span style={textStyleCss(st)}>{item.specsText}</span>,
      });
    }
  }

  return elements;
}

interface CanvasElement {
  key: string;
  label: string;
  fallback: { x: number; y: number };
  style: LabelFieldStyle;
  content: React.ReactNode;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export default function LabelDesigner({
  item,
  enabledFields,
  positions,
  onPositionsChange,
  styles: controlledStyles,
  onStylesChange,
  onCopiesChange,
  copies,
}: LabelDesignerProps) {
  const dragRef = useRef<{
    field: string;
    startX: number;
    startY: number;
    ox: number;
    oy: number;
    elW: number;
    elH: number;
    group?: Array<{ field: string; x: number; y: number; width: number; height: number }>;
  } | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const [canvasScale, setCanvasScale] = useState(1);

  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [draggingField, setDraggingField] = useState<string | null>(null);
  const [moveAllFields, setMoveAllFields] = useState(false);
  const [internalStyles, setInternalStyles] = useState<LabelStyles>({});
  const hydratedRef = useRef(false);
  const accountSettingsLoadedRef = useRef(false);
  const accountSettingsSignatureRef = useRef<string | null>(null);
  const accountSaveTimerRef = useRef<number | null>(null);
  const [accountSyncStatus, setAccountSyncStatus] = useState('Loading account layout…');
  const [accountSyncing, setAccountSyncing] = useState(false);

  const activeStyles = controlledStyles ?? internalStyles;
  const currentSettingsRef = useRef({ positions, styles: activeStyles });

  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return undefined;
    const updateScale = () => {
      setCanvasScale(Math.min(1, Math.max(0.1, container.clientWidth / LABEL_CANVAS_WIDTH)));
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    currentSettingsRef.current = { positions, styles: activeStyles };
  }, [positions, activeStyles]);

  const updateStyles = (next: LabelStyles) => {
    if (!controlledStyles) setInternalStyles(next);
    onStylesChange?.(next);
    try {
      localStorage.setItem(STORAGE_KEY_STYLES, JSON.stringify(next));
    } catch {}
  };

  const saveLayoutToAccount = useCallback(async (nextPositions: LabelPositions, nextStyles: LabelStyles) => {
    setAccountSyncing(true);
    setAccountSyncStatus('Syncing layout…');
    try {
      const response = await fetch('/api/label-design-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positions: nextPositions, styles: nextStyles }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'The layout could not be synced.');
      }
      accountSettingsSignatureRef.current = JSON.stringify({
        positions: nextPositions,
        styles: nextStyles,
      });
      setAccountSyncStatus('Layout synced to your account');
    } catch (error) {
      setAccountSyncStatus(
        `Sync failed: ${error instanceof Error ? error.message : 'Please try again.'}`
      );
    } finally {
      setAccountSyncing(false);
    }
  }, []);

  const handleAccountSync = () => {
    if (accountSaveTimerRef.current !== null) {
      window.clearTimeout(accountSaveTimerRef.current);
      accountSaveTimerRef.current = null;
    }
    void saveLayoutToAccount(positions, activeStyles);
  };

  // Restore saved positions, styles, and copies on mount
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    let restoreTimer;
    try {
      const savedPos = localStorage.getItem(STORAGE_KEY_POS);
      if (savedPos && Object.keys(positions).length === 0) {
        const parsed = JSON.parse(savedPos);
        if (parsed && typeof parsed === 'object') {
          if (parsed.custom_text && !parsed['custom_text:0']) {
            parsed['custom_text:0'] = parsed.custom_text;
          }
          onPositionsChange(parsed);
        }
      }
      const savedStyles = localStorage.getItem(STORAGE_KEY_STYLES);
      if (savedStyles) {
        const parsed = JSON.parse(savedStyles);
        if (parsed && typeof parsed === 'object') {
          if (parsed.custom_text && !parsed['custom_text:0']) {
            parsed['custom_text:0'] = parsed.custom_text;
          }
          restoreTimer = window.setTimeout(() => {
            setInternalStyles(parsed);
            onStylesChange?.(parsed);
          }, 0);
        }
      }
      const savedCopies = localStorage.getItem(STORAGE_KEY_COPIES);
      if (savedCopies) {
        const num = parseInt(savedCopies, 10);
        if (!Number.isNaN(num) && num >= 1 && num <= 50) onCopiesChange(num);
      }
    } catch {}
    return () => {
      if (restoreTimer) window.clearTimeout(restoreTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadAccountLayout = async () => {
      try {
        const response = await fetch('/api/label-design-settings', { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || 'The account layout could not be loaded.');
        }
        if (cancelled) return;

        accountSettingsLoadedRef.current = true;
        if (result.settings) {
          const accountPositions = result.settings.positions as LabelPositions;
          const accountStyles = result.settings.styles as LabelStyles;
          accountSettingsSignatureRef.current = JSON.stringify({
            positions: accountPositions,
            styles: accountStyles,
          });
          onPositionsChange(accountPositions);
          if (!controlledStyles) setInternalStyles(accountStyles);
          onStylesChange?.(accountStyles);
          try {
            localStorage.setItem(STORAGE_KEY_POS, JSON.stringify(accountPositions));
            localStorage.setItem(STORAGE_KEY_STYLES, JSON.stringify(accountStyles));
          } catch {}
          setAccountSyncStatus('Loaded layout from your account');
        } else {
          accountSettingsSignatureRef.current = JSON.stringify(currentSettingsRef.current);
          setAccountSyncStatus('Not synced yet — use Sync layout to share with your devices');
        }
      } catch (error) {
        if (!cancelled) {
          setAccountSyncStatus(
            `Account sync unavailable: ${error instanceof Error ? error.message : 'Using this device only.'}`
          );
        }
      }
    };

    void loadAccountLayout();
    return () => {
      cancelled = true;
    };
  // The account layout is read once per designer mount; controlledStyles changes
  // when this effect applies the returned account settings.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPositionsChange, onStylesChange]);

  // Persist positions & copies whenever they change
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEY_POS, JSON.stringify(positions));
    } catch {}
  }, [positions]);

  useEffect(() => {
    if (!hydratedRef.current || !accountSettingsLoadedRef.current) return undefined;
    const signature = JSON.stringify({ positions, styles: activeStyles });
    if (signature === accountSettingsSignatureRef.current) return undefined;
    if (accountSaveTimerRef.current !== null) {
      window.clearTimeout(accountSaveTimerRef.current);
    }
    accountSaveTimerRef.current = window.setTimeout(() => {
      void saveLayoutToAccount(positions, activeStyles);
    }, 700);
    return () => {
      if (accountSaveTimerRef.current !== null) {
        window.clearTimeout(accountSaveTimerRef.current);
        accountSaveTimerRef.current = null;
      }
    };
  }, [positions, activeStyles, saveLayoutToAccount]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEY_COPIES, String(copies));
    } catch {}
  }, [copies]);

  // Single source of truth: same element list used by the LabelPreview
  const elements = buildCanvasElements(item, enabledFields, activeStyles, positions);

  const getPos = (el: CanvasElement) => positions[el.key] || el.fallback;

  // Keep selectedField valid if a checkbox is unchecked
  const activeKey =
    selectedField && elements.some((e) => e.key === selectedField)
      ? selectedField
      : elements[0]?.key || null;

  const activeElement = elements.find((e) => e.key === activeKey) || null;
  const activeQrMaxDots = activeElement?.key === 'qr_code'
    ? getLabelQrAvailableDots(
        positions[activeElement.key] || activeElement.fallback,
        activeElement.style.padding ?? 2
      )
    : 150;
  const activeQrMinimum = activeElement?.key === 'qr_code'
    ? getLabelQrMinimum(item.qrData || '', activeQrMaxDots)
    : 40;
  const activeQrSize = activeElement?.key === 'qr_code'
    ? getLabelQrSize(activeElement.style.qrSize || 80, item.qrData || '', activeQrMaxDots)
    : 80;
  const activeQrMaximum = activeElement?.key === 'qr_code'
    ? getLabelQrMaximum(item.qrData || '', activeQrMaxDots)
    : 150;
  const activeFontSize = activeElement?.key === 'qr_code'
    ? getLabelQrTextFontSize(activeElement.style.fontSize, activeQrSize, item.qrData?.length || 0)
    : activeElement?.style.fontSize || 10;

  const patchSelectedStyle = (patch: Partial<LabelFieldStyle>) => {
    if (!activeKey) return;
    const current = resolveFieldStyle(activeKey, activeStyles);
    updateStyles({
      ...activeStyles,
      [activeKey]: { ...current, ...patch },
    });
  };

  const handleDown =
    (key: string, fallback: { x: number; y: number }) =>
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture?.(e.pointerId);
      const p = positions[key] || fallback;
      const group = moveAllFields
        ? elements.map((element) => {
            const node = Array.from(
              canvasContainerRef.current?.querySelectorAll<HTMLElement>('[data-label-field]') || []
            ).find((candidate) => candidate.dataset.labelField === element.key);
            const elementPosition = getPos(element);
            return {
              field: element.key,
              ...elementPosition,
              width: Math.max(node?.offsetWidth || 40, node?.scrollWidth || 40),
              height: Math.max(node?.offsetHeight || 16, node?.scrollHeight || 16),
            };
          })
        : undefined;
      dragRef.current = {
        field: key,
        startX: e.clientX,
        startY: e.clientY,
        ox: p.x,
        oy: p.y,
        elW: el.offsetWidth || 40,
        elH: el.offsetHeight || 16,
        group,
      };
      setSelectedField(key);
      setDraggingField(key);
    };

  const handleMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.group) {
      const minX = Math.max(...d.group.map((field) => -field.x));
      const maxX = Math.min(...d.group.map((field) => LABEL_DOTS.width - field.x - field.width));
      const minY = Math.max(...d.group.map((field) => -field.y));
      const maxY = Math.min(...d.group.map((field) => LABEL_DOTS.height - field.y - field.height));
      const deltaX = minX <= maxX
        ? clamp(Math.round((e.clientX - d.startX) / canvasScale), minX, maxX)
        : 0;
      const deltaY = minY <= maxY
        ? clamp(Math.round((e.clientY - d.startY) / canvasScale), minY, maxY)
        : 0;
      const nextPositions = { ...positions };
      d.group.forEach((field) => {
        nextPositions[field.field] = { x: field.x + deltaX, y: field.y + deltaY };
      });
      onPositionsChange(nextPositions);
      return;
    }
    const nx = Math.round(clamp(d.ox + (e.clientX - d.startX) / canvasScale, 0, Math.max(0, LABEL_DOTS.width - d.elW)));
    const ny = Math.round(clamp(d.oy + (e.clientY - d.startY) / canvasScale, 0, Math.max(0, LABEL_DOTS.height - d.elH)));
    onPositionsChange({ ...positions, [d.field]: { x: nx, y: ny } });
  };

  const handleUp = () => {
    dragRef.current = null;
    setDraggingField(null);
  };

  const handleReset = () => {
    onPositionsChange({});
    updateStyles({});
    try {
      localStorage.removeItem(STORAGE_KEY_POS);
      localStorage.removeItem(STORAGE_KEY_STYLES);
    } catch {}
  };

  const stepBtn =
    'h-6 w-6 rounded-lg border border-gray-300 bg-white text-sm font-bold text-gray-700 hover:bg-gray-100';
  const numInput = 'w-12 rounded border bg-white px-1 py-0.5 text-center text-xs';

  return (
    <div className="space-y-3">
      {/* Top bar: copies, reset & origin */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1.5 font-medium text-gray-700">
          Copies
          <input
            type="number"
            min={1}
            max={50}
            value={copies}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              onCopiesChange(Number.isNaN(n) ? 1 : clamp(n, 1, 50));
            }}
            className={numInput}
          />
        </label>
        <button
          type="button"
          aria-pressed={moveAllFields}
          onClick={() => setMoveAllFields((enabled) => !enabled)}
          className={`rounded border px-2 py-1 font-medium ${
            moveAllFields
              ? 'border-blue-600 bg-blue-600 text-white'
              : 'bg-white text-gray-700 hover:bg-gray-100'
          }`}
        >
          {moveAllFields ? 'Move all: ON' : 'Move all fields'}
        </button>
        <button
          type="button"
          onClick={handleAccountSync}
          disabled={accountSyncing}
          className="rounded border bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
        >
          {accountSyncing ? 'Syncing…' : 'Sync layout'}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="rounded border bg-white px-2 py-1 font-medium text-gray-700 hover:bg-gray-100"
        >
          Reset Layout &amp; Styles
        </button>
        <span className="text-gray-500">Auto-saved · 406×203 dots (2×1 in / 50.8×25.4mm)</span>
      </div>
      <p className="text-xs text-gray-500" role="status">{accountSyncStatus}</p>

      {/* Element style & size toolbar */}
      {activeElement && (
        <div className="flex flex-wrap items-center gap-3 rounded border bg-gray-50 px-3 py-2 text-xs">
          <span className="rounded bg-blue-600 px-2 py-0.5 font-semibold text-white">
            {activeElement.label}
          </span>

          {/* QR size (only for QR code) */}
          {activeElement.key === 'qr_code' && (
            <div className="flex items-center gap-1">
              <span className="font-medium text-gray-700">QR Size</span>
              <button
                type="button"
                disabled={activeQrSize <= activeQrMinimum}
                className={stepBtn}
                onClick={() =>
                  patchSelectedStyle({
                    qrSize: clamp(
                      activeQrSize - getLabelQrModuleCount(item.qrData || ''),
                      activeQrMinimum,
                      activeQrMaximum
                    ),
                  })
                }
              >
                −
              </button>
              <input
                type="number"
                min={activeQrMinimum}
                max={activeQrMaximum}
                step={getLabelQrModuleCount(item.qrData || '')}
                value={activeQrSize}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  if (!Number.isNaN(n)) {
                    patchSelectedStyle({ qrSize: clamp(n, activeQrMinimum, activeQrMaximum) });
                  }
                }}
                className={numInput}
              />
              <button
                type="button"
                disabled={activeQrSize >= activeQrMaximum}
                className={stepBtn}
                onClick={() =>
                  patchSelectedStyle({
                    qrSize: clamp(
                      activeQrSize + getLabelQrModuleCount(item.qrData || ''),
                      activeQrMinimum,
                      activeQrMaximum
                    ),
                  })
                }
              >
                +
              </button>
            </div>
          )}

          {/* Font size */}
          <div className="flex items-center gap-1">
            <span className="font-medium text-gray-700">
              {activeElement.key === 'qr_code' ? 'ID Size' : 'Size'}
            </span>
            <button
              type="button"
              className={stepBtn}
              onClick={() => patchSelectedStyle({ fontSize: clamp(activeFontSize - 1, 6, 40) })}
            >
              −
            </button>
            <input
              type="number"
              min={6}
              max={40}
              value={activeFontSize}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (!Number.isNaN(n)) patchSelectedStyle({ fontSize: clamp(n, 6, 40) });
              }}
              className={numInput}
            />
            <button
              type="button"
              className={stepBtn}
              onClick={() => patchSelectedStyle({ fontSize: clamp(activeFontSize + 1, 6, 40) })}
            >
              +
            </button>
          </div>

          {/* Font family */}
          <select
            value={activeElement.style.fontFamily}
            onChange={(e) => patchSelectedStyle({ fontFamily: e.target.value as LabelFontFamily })}
            className="rounded border bg-white px-1.5 py-0.5 text-xs font-medium text-gray-700"
            title="Font family"
          >
            <option value="sans">Sans</option>
            <option value="mono">Mono</option>
            <option value="serif">Serif</option>
          </select>

          {/* Bold / Italic / Underline */}
          <div className="flex overflow-hidden rounded border bg-white">
            <button
              type="button"
              onClick={() => patchSelectedStyle({ bold: !activeElement.style.bold })}
              className={`px-2 py-0.5 text-xs font-bold transition ${
                activeElement.style.bold ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100'
              }`}
              title="Bold"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => patchSelectedStyle({ italic: !activeElement.style.italic })}
              className={`border-x px-2 py-0.5 text-xs italic transition ${
                activeElement.style.italic ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100'
              }`}
              title="Italic"
            >
              I
            </button>
            <button
              type="button"
              onClick={() => patchSelectedStyle({ underline: !activeElement.style.underline })}
              className={`px-2 py-0.5 text-xs underline transition ${
                activeElement.style.underline ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100'
              }`}
              title="Underline"
            >
              U
            </button>
          </div>

          {/* Padding */}
          <label className="flex items-center gap-1 font-medium text-gray-700">
            Pad
            <input
              type="number"
              min={0}
              max={16}
              value={activeElement.style.padding}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (!Number.isNaN(n)) patchSelectedStyle({ padding: clamp(n, 0, 16) });
              }}
              className={numInput}
            />
          </label>
        </div>
      )}

      {/* Single interactive canvas (WYSIWYG — no duplicate preview) */}
      <div>
        <p className="mb-1 text-xs text-gray-500">
          Label Canvas (click an item to style/resize · drag to move
          {moveAllFields ? ' all visible fields together' : ''})
        </p>
        <div
          ref={canvasContainerRef}
          className="mx-auto w-full max-w-[406px] overflow-hidden"
          style={{ height: LABEL_CANVAS_HEIGHT * canvasScale }}
        >
          <div
            onPointerDown={() => setSelectedField(null)}
            className="relative select-none overflow-hidden bg-white outline outline-2 outline-dashed outline-gray-500"
            style={{
              width: LABEL_DOTS.width,
              height: LABEL_DOTS.height,
              transform: `scale(${canvasScale})`,
              transformOrigin: 'top left',
            }}
          >
          {/* 40-dot alignment grid */}
          {Array.from({ length: 9 }).map((_, i) => (
            <div
              key={`v${i}`}
              className="absolute bottom-0 top-0 border-l border-gray-100"
              style={{ left: (i + 1) * 40 }}
            />
          ))}
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={`h${i}`}
              className="absolute left-0 right-0 border-t border-gray-100"
              style={{ top: (i + 1) * 40 }}
            />
          ))}

          {elements.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-400">
              Select fields below to place them on the label
            </div>
          )}

          {elements.map((el) => {
            const p = getPos(el);
            const isSelected = activeKey === el.key;
            const isDragging =
              (moveAllFields && draggingField !== null) || draggingField === el.key;
            return (
              <div
                key={el.key}
                data-label-field={el.key}
                onPointerDown={handleDown(el.key, el.fallback)}
                onPointerMove={handleMove}
                onPointerUp={handleUp}
                onPointerCancel={handleUp}
                className={`absolute cursor-move border text-black transition-colors ${
                  isDragging
                    ? 'z-20 border-blue-600 bg-blue-50/90'
                    : isSelected
                    ? 'z-10 border-blue-500 bg-blue-50/40'
                    : 'border-transparent hover:border-gray-400'
                }`}
                style={{
                  left: p.x,
                  top: p.y,
                  padding: `${el.style.padding}px`,
                  touchAction: 'none',
                }}
                title={`${el.label} — click to resize/style, drag to move (X:${p.x}, Y:${p.y})`}
              >
                {el.content}
              </div>
            );
          })}

          {draggingField && (
            <div className="pointer-events-none absolute bottom-1 right-1 z-30 rounded bg-blue-600 px-1.5 py-0.5 font-mono text-[10px] text-white">
              {(() => {
                const el = elements.find((e) => e.key === draggingField);
                if (!el) return '';
                const pp = getPos(el);
                return `X:${pp.x} Y:${pp.y}`;
              })()}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Position & size summary */}
      <div className="grid grid-cols-1 gap-x-6 text-xs text-gray-600 sm:grid-cols-2">
        {elements.map((el) => {
          const p = getPos(el);
          const isSelected = activeKey === el.key;
          return (
            <button
              key={el.key}
              type="button"
              onClick={() => setSelectedField(el.key)}
              className={`flex justify-between border-b py-0.5 text-left ${
                isSelected ? 'font-bold text-blue-600' : ''
              }`}
            >
              <span>{el.label}</span>
              <span className="font-mono">
                {el.key === 'qr_code'
                  ? `${getLabelQrSize(
                      el.style.qrSize || 80,
                      item.qrData || '',
                      getLabelQrAvailableDots(
                        positions[el.key] || el.fallback,
                        el.style.padding ?? 2
                      )
                    )} dots`
                  : `${el.style.fontSize}px`} · {p.x},{p.y}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}