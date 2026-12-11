import QRCode from 'qrcode';
import { LABEL_DOTS, LabelFieldStyle, LabelPositions, LabelStyles } from './types';

export const DEFAULT_LABEL_POSITIONS: LabelPositions = {
  product_name: { x: 16, y: 12 },
  brand_name: { x: 16, y: 36 },
  sku: { x: 16, y: 56 },
  specifications: { x: 16, y: 76 },
  category: { x: 16, y: 96 },
  subcategory: { x: 16, y: 114 },
  custom_text: { x: 16, y: 132 },
  location: { x: 200, y: 156 },
  starting_price: { x: 16, y: 174 },
  available_qty: { x: 200, y: 174 },
  qr_code: { x: 280, y: 42 },
};

export const DEFAULT_LABEL_FIELD_STYLES: Record<string, LabelFieldStyle> = {
  product_name: { fontSize: 13, fontFamily: 'sans', bold: true, italic: false, underline: false, padding: 2 },
  brand_name: { fontSize: 11, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  sku: { fontSize: 11, fontFamily: 'mono', bold: false, italic: false, underline: false, padding: 2 },
  specifications: { fontSize: 10, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  category: { fontSize: 10, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  subcategory: { fontSize: 10, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  custom_text: { fontSize: 10, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  location: { fontSize: 10, fontFamily: 'mono', bold: true, italic: false, underline: false, padding: 2 },
  starting_price: { fontSize: 13, fontFamily: 'sans', bold: true, italic: false, underline: false, padding: 2 },
  available_qty: { fontSize: 11, fontFamily: 'sans', bold: false, italic: false, underline: false, padding: 2 },
  qr_code: { fontSize: 10, fontFamily: 'mono', bold: true, italic: false, underline: false, padding: 2, qrSize: 80 },
};

export function specDefaultPosition(index: number) {
  return { x: 16, y: 76 + index * 18 };
}

export function customTextDefaultPosition(index: number) {
  return { x: 16, y: 132 + index * 14 };
}

export function mapLabelTsplFont(fontSize: number) {
  if (fontSize <= 11) {
    return { font: '1', xm: 1, ym: 1, charW: 8, charH: 12 };
  }
  if (fontSize <= 16) {
    return { font: '2', xm: 1, ym: 1, charW: 12, charH: 20 };
  }
  if (fontSize <= 22) {
    return { font: '3', xm: 1, ym: 1, charW: 16, charH: 24 };
  }
  return { font: '2', xm: 2, ym: 2, charW: 24, charH: 40 };
}

export function getLabelQrModuleCount(qrText: string) {
  return qrText ? QRCode.create(qrText, { errorCorrectionLevel: 'M' }).modules.size : 21;
}

export function getLabelQrAvailableDots(position: { x: number; y: number }, padding: number) {
  const x = position.x + padding;
  const y = position.y + padding;
  const qrTextHeight = mapLabelTsplFont(10).charH;
  return Math.max(
    0,
    Math.min(
      LABEL_DOTS.width - x,
      LABEL_DOTS.height - y - 3 - qrTextHeight
    )
  );
}

export function getLabelQrMinimum(qrText: string, maximumDots: number) {
  const moduleCount = getLabelQrModuleCount(qrText);
  const maximumModuleWidth = Math.min(6, Math.max(1, Math.floor(maximumDots / moduleCount)));
  const requiredModuleWidth = Math.ceil((qrText.length * mapLabelTsplFont(10).charW) / moduleCount);
  const moduleWidth = Math.min(maximumModuleWidth, Math.max(1, requiredModuleWidth));
  return moduleWidth * moduleCount;
}

export function getLabelQrMaximum(qrText: string, maximumDots: number) {
  const moduleCount = getLabelQrModuleCount(qrText);
  return Math.min(6, Math.max(1, Math.floor(maximumDots / moduleCount))) * moduleCount;
}

export function getLabelQrSize(requestedSize: number, qrText: string, maximumDots: number) {
  const moduleCount = getLabelQrModuleCount(qrText);
  const maximumModuleWidth = Math.min(6, Math.max(1, Math.floor(maximumDots / moduleCount)));
  const minimumDots = getLabelQrMinimum(qrText, maximumDots);
  const minimumModuleWidth = Math.ceil(minimumDots / moduleCount);
  const requestedModuleWidth = Math.round(requestedSize / moduleCount);
  const moduleWidth = Math.min(maximumModuleWidth, Math.max(minimumModuleWidth, requestedModuleWidth));
  return moduleWidth * moduleCount;
}

export function getLabelQrTextFontSize(fontSize: number, qrSize: number, qrTextLength: number) {
  const availableCharWidth = qrTextLength > 0 ? qrSize / qrTextLength : qrSize;
  const requestedFont = mapLabelTsplFont(fontSize);
  if (requestedFont.charW * requestedFont.xm <= availableCharWidth) return fontSize;

  if (mapLabelTsplFont(11).charW <= availableCharWidth) return Math.min(fontSize, 11);
  return 10;
}

export function resolveLabelFieldStyle(key: string, styles?: LabelStyles): LabelFieldStyle {
  const defaultKey = key.startsWith('spec:')
    ? 'specifications'
    : key.startsWith('custom_text:')
      ? 'custom_text'
      : key;
  const fallback = DEFAULT_LABEL_FIELD_STYLES.sku;
  const base = DEFAULT_LABEL_FIELD_STYLES[defaultKey] || fallback;
  return { ...base, ...(styles?.[key] || {}) };
}
