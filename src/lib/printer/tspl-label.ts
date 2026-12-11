import {
  LabelItem,
  LabelLayout,
  DEFAULT_LABEL_LAYOUT,
  LabelDesignItem,
  LabelFieldKey,
  LabelPositions,
  LabelStyles,
  LabelFieldStyle,
  LABEL_FIELD_ORDER,
} from './types';

const DEFAULT_POS: Record<string, { x: number; y: number }> = {
  product_name: { x: 16, y: 12 },
  brand_name: { x: 16, y: 36 },
  sku: { x: 16, y: 56 },
  specifications: { x: 16, y: 76 },
  custom_text: { x: 16, y: 112 },
  location: { x: 16, y: 132 },
  starting_price: { x: 16, y: 152 },
  available_qty: { x: 200, y: 152 },
  qr_code: { x: 280, y: 42 },
};

const DEFAULT_STYLES: Record<string, LabelFieldStyle> = {
  product_name: { fontSize: 13, fontFamily: 'sans', bold: true, italic: false, underline: false, padding: 2 },
  brand_name: { fontSize: 11, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  sku: { fontSize: 11, fontFamily: 'mono', bold: false, italic: false, underline: false, padding: 2 },
  specifications: { fontSize: 10, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  custom_text: { fontSize: 10, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  location: { fontSize: 10, fontFamily: 'mono', bold: true, italic: false, underline: false, padding: 2 },
  starting_price: { fontSize: 13, fontFamily: 'sans', bold: true, italic: false, underline: false, padding: 2 },
  available_qty: { fontSize: 11, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  qr_code: { fontSize: 10, fontFamily: 'mono', bold: true, italic: false, underline: false, padding: 2, qrSize: 80 },
};

function getStyle(key: string, styles?: LabelStyles): LabelFieldStyle {
  const base = key.startsWith('spec:') ? DEFAULT_STYLES.specifications : DEFAULT_STYLES[key] || DEFAULT_STYLES.sku;
  return { ...base, ...(styles?.[key] || {}) };
}

// Maps pixel fontSize (7..32) to closest TSPL built-in bitmap font + X/Y multiplier
function mapTsplFont(fontSize: number): { font: string; xm: number; ym: number; charW: number; charH: number } {
  if (fontSize <= 11) {
    // Font "1": 8x12 dots
    return { font: '1', xm: 1, ym: 1, charW: 8, charH: 12 };
  }
  if (fontSize <= 16) {
    // Font "2": 12x20 dots
    return { font: '2', xm: 1, ym: 1, charW: 12, charH: 20 };
  }
  if (fontSize <= 22) {
    // Font "3": 16x24 dots
    return { font: '3', xm: 1, ym: 1, charW: 16, charH: 24 };
  }
  // Font "2" scaled 2x: 24x40 dots
  return { font: '2', xm: 2, ym: 2, charW: 24, charH: 40 };
}

function pushStyledText(lines: string[], x: number, y: number, rawText: string, style: LabelFieldStyle) {
  const safeText = rawText.replace(/[\r\n]+/g, ' ').replace(/"/g, "'");
  if (!safeText) return;
  const { font, xm, ym, charW, charH } = mapTsplFont(style.fontSize);

  lines.push(`TEXT ${x},${y},"${font}",0,${xm},${ym},"${safeText}"`);
  // Simulate bold via 1-dot horizontal double-strike
  if (style.bold) {
    lines.push(`TEXT ${x + 1},${y},"${font}",0,${xm},${ym},"${safeText}"`);
  }
  // Draw underline bar beneath text
  if (style.underline) {
    const lineW = Math.max(8, safeText.length * charW * xm);
    const barY = y + charH + 1;
    lines.push(`BAR ${x},${barY},${lineW},2`);
  }
}

export function buildLabelTspl(
  item: LabelDesignItem,
  enabledFields: LabelFieldKey[],
  positions: LabelPositions,
  copies = 1,
  styles?: LabelStyles
): string {
  // Automatically read persisted styles if caller didn't pass them explicitly
  let resolvedStyles = styles;
  if (!resolvedStyles && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('periperi_label_styles_v2');
      if (saved) resolvedStyles = JSON.parse(saved);
    } catch {}
  }

  const lines: string[] = [
    'SIZE 50 mm, 25 mm',
    'GAP 3 mm, 0 mm',
    'SPEED 3',
    'DENSITY 9',
    'DIRECTION 1',
    'REFERENCE 0,0',
    'CLS',
  ];

  const order = LABEL_FIELD_ORDER.filter((f) => enabledFields.includes(f));
  for (const field of order) {
    const pos = positions[field] || DEFAULT_POS[field] || { x: 16, y: 16 };
    const st = getStyle(field, resolvedStyles);
    const pad = st.padding ?? 2;
    const x = pos.x + pad;
    const y = pos.y + pad;

    if (field === 'product_name') {
      pushStyledText(lines, x, y, String(item.productName).slice(0, 28), st);
    } else if (field === 'brand_name' && item.brandName) {
      pushStyledText(lines, x, y, String(item.brandName), st);
    } else if (field === 'sku') {
      pushStyledText(lines, x, y, String(item.sku), st);
    } else if (field === 'custom_text' && item.customText) {
      pushStyledText(lines, x, y, String(item.customText).slice(0, 80), st);
    } else if (field === 'location' && item.location) {
      pushStyledText(lines, x, y, `Location: ${String(item.location)}`, st);
    } else if (field === 'specifications') {
      if (item.specs && Object.keys(item.specs).length > 0) {
        const enabled =
          item.enabledSpecKeys && item.enabledSpecKeys.length > 0
            ? item.enabledSpecKeys
            : Object.keys(item.specs);
        enabled.forEach((name, idx) => {
          const value = item.specs?.[name];
          if (value == null || value === '') return;
          const specKey = `spec:${name}`;
          const p = positions[specKey] || { x: 16, y: 76 + idx * 18 };
          const specSt = getStyle(specKey, resolvedStyles);
          const sPad = specSt.padding ?? 2;
          pushStyledText(lines, p.x + sPad, p.y + sPad, `${name}: ${value}`, specSt);
        });
      } else if (item.specsText) {
        pushStyledText(lines, x, y, String(item.specsText), st);
      }
    } else if (field === 'starting_price' && item.price != null && item.price !== '') {
      pushStyledText(lines, x, y, `Rs.${item.price}`, st);
    } else if (field === 'available_qty' && item.qty != null && item.qty !== '') {
      pushStyledText(lines, x, y, `Qty:${item.qty}`, st);
    } else if (field === 'qr_code' && item.qrData) {
      const targetQrPx = st.qrSize || 80;
      // Convert desired pixel size (40..160) to TSPL cell width (2..6)
      const cellWidth = Math.min(6, Math.max(2, Math.round(targetQrPx / 25)));
      const actualQrDots = cellWidth * 25;
      const qrText = String(item.qrData).replace(/"/g, "'");

      lines.push(`QRCODE ${x},${y},M,${cellWidth},A,0,"${qrText}"`);

      // Center numeric ID directly below QR code using selected ID font size & bold/underline
      const { charW, xm } = mapTsplFont(st.fontSize);
      const textWidthDots = qrText.length * charW * xm;
      const centeredTextX = Math.max(0, Math.round(x + (actualQrDots - textWidthDots) / 2));
      const textY = y + actualQrDots + 3;
      pushStyledText(lines, centeredTextX, textY, qrText, st);
    }
  }

  lines.push(`PRINT 1,${Math.max(1, copies)}`, '');
  return lines.join('\r\n');
}

export function buildSingleTsplLabel(item: LabelItem, layout: LabelLayout = DEFAULT_LABEL_LAYOUT): string {
  const safeName = item.productName.replace(/"/g, "'").slice(0, 24);
  const specText = item.sizeOrSpec ? ` (${item.sizeOrSpec})` : '';
  const copies = Math.max(1, item.copies || 1);

  return [
    'SIZE 50 mm, 25 mm',
    'GAP 3 mm, 0 mm',
    'SPEED 3',
    'DENSITY 9',
    'DIRECTION 1',
    'REFERENCE 0,0',
    'CLS',
    `TEXT ${layout.nameX},${layout.nameY},"2",0,1,1,"${safeName}"`,
    `BARCODE ${layout.barcodeX},${layout.barcodeY},"128",68,1,0,2,2,"${item.barcode}"`,
    `TEXT ${layout.skuX},${layout.skuY},"2",0,1,1,"${item.sku}${specText}"`,
    `TEXT ${layout.mrpX},${layout.mrpY},"2",0,1,1,"Rs.${item.mrp}"`,
    `PRINT 1,${copies}`,
    '',
  ].join('\r\n');
}

export function buildBatchTsplLabels(items: LabelItem[], layout: LabelLayout = DEFAULT_LABEL_LAYOUT): string {
  return items.map((item) => buildSingleTsplLabel(item, layout)).join('');
}