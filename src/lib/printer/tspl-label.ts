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
  LABEL_SIZE_MM,
} from './types';
import {
  customTextDefaultPosition,
  DEFAULT_LABEL_POSITIONS,
  getLabelQrAvailableDots,
  getLabelQrSize,
  getLabelQrModuleCount,
  getLabelQrTextFontSize,
  mapLabelTsplFont,
  resolveLabelFieldStyle,
  specDefaultPosition,
} from './label-layout';

function getStyle(key: string, styles?: LabelStyles): LabelFieldStyle {
  return resolveLabelFieldStyle(key, styles);
}

function pushStyledText(lines: string[], x: number, y: number, rawText: string, style: LabelFieldStyle) {
  const safeText = rawText.replace(/[\r\n]+/g, ' ').replace(/"/g, "'");
  if (!safeText) return;
  const { font, xm, ym, charW, charH } = mapLabelTsplFont(style.fontSize);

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
    `SIZE ${LABEL_SIZE_MM.width} mm, ${LABEL_SIZE_MM.height} mm`,
    'GAP 3 mm, 0 mm',
    'SPEED 3',
    'DENSITY 9',
    'DIRECTION 1',
    'REFERENCE 0,0',
    'CLS',
  ];

  const order = LABEL_FIELD_ORDER.filter((f) => enabledFields.includes(f));
  for (const field of order) {
    const pos = positions[field] || DEFAULT_LABEL_POSITIONS[field] || { x: 16, y: 16 };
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
    } else if (field === 'category' && item.categoryName) {
      pushStyledText(lines, x, y, String(item.categoryName), st);
    } else if (field === 'subcategory' && item.subcategoryName) {
      pushStyledText(lines, x, y, String(item.subcategoryName), st);
    } else if (field === 'custom_text') {
      const customTexts = item.customTexts || (item.customText ? [item.customText] : []);
      customTexts.forEach((text, index) => {
        const key = `custom_text:${index}`;
        const customPos = positions[key] || customTextDefaultPosition(index);
        const customStyle = getStyle(key, resolvedStyles);
        const customPad = customStyle.padding ?? 2;
        pushStyledText(
          lines,
          customPos.x + customPad,
          customPos.y + customPad,
          String(text).slice(0, 80),
          customStyle
        );
      });
    } else if (field === 'location' && item.location) {
      pushStyledText(lines, x, y, String(item.location), st);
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
          const p = positions[specKey] || specDefaultPosition(idx);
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
      const qrText = String(item.qrData).replace(/"/g, "'");
      const availableDots = getLabelQrAvailableDots(pos, pad);
      const actualQrDots = getLabelQrSize(st.qrSize || 80, qrText, availableDots);
      const moduleCount = getLabelQrModuleCount(qrText);
      const cellWidth = actualQrDots / moduleCount;

      lines.push(`QRCODE ${x},${y},M,${cellWidth},A,0,"${qrText}"`);

      // Center numeric ID directly below QR code using selected ID font size & bold/underline
      const qrTextStyle = {
        ...st,
        fontSize: getLabelQrTextFontSize(st.fontSize, actualQrDots, qrText.length),
      };
      const { charW, xm } = mapLabelTsplFont(qrTextStyle.fontSize);
      const textWidthDots = qrText.length * charW * xm;
      const centeredTextX = Math.max(0, Math.round(x + (actualQrDots - textWidthDots) / 2));
      const textY = y + actualQrDots + 3;
      pushStyledText(lines, centeredTextX, textY, qrText, qrTextStyle);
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
    `SIZE ${LABEL_SIZE_MM.width} mm, ${LABEL_SIZE_MM.height} mm`,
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