export type PrinterMode = 'LABEL' | 'RECEIPT';

export interface LabelItem {
  productName: string;
  sku: string;
  barcode: string;
  mrp: number | string;
  sizeOrSpec?: string;
  copies?: number; // For printing multiple labels of the same batch
}

// X/Y positions in printer dots (203 DPI, approximately 8 dots/mm). Origin
// (0,0) is the TOP-LEFT corner of the 2in x 1in label.
export interface LabelLayout {
  nameX: number;
  nameY: number;
  barcodeX: number;
  barcodeY: number;
  skuX: number;
  skuY: number;
  mrpX: number;
  mrpY: number;
}

export const LABEL_SIZE_MM = { width: 50.8, height: 25.4 };
export const LABEL_DOTS = { width: 406, height: 203 }; // 2in x 1in @ 203 DPI

// Fields that can be placed on the movable label canvas.
export type LabelFieldKey =
  | 'product_name'
  | 'brand_name'
  | 'sku'
  | 'specifications'
  | 'category'
  | 'subcategory'
  | 'custom_text'
  | 'location'
  | 'starting_price'
  | 'available_qty'
  | 'qr_code';

export const LABEL_FIELD_ORDER: LabelFieldKey[] = [
  'product_name',
  'brand_name',
  'sku',
  'specifications',
  'category',
  'subcategory',
  'custom_text',
  'location',
  'starting_price',
  'available_qty',
  'qr_code',
];

// Generic per-field X/Y positions (printer dots, top-left origin).
// Keyed by field key; specifications use key `spec:<name>` per field.
export type LabelPositions = Record<string, { x: number; y: number }>;

export type LabelFontFamily = 'sans' | 'mono' | 'serif';

export interface LabelFieldStyle {
  fontSize: number;      // px / dots (e.g., 8 to 28)
  fontFamily: LabelFontFamily;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  padding: number;       // px / dots around the element (0 to 16)
  qrSize?: number;       // Requested QR graphic size in dots; TSPL output uses 50 to 150-dot steps
}

// Keyed by field key (`product_name`, `qr_code`, `spec:size`, etc.)
export type LabelStyles = Record<string, Partial<LabelFieldStyle>>;

// Full item passed to the field-driven designer / builder.
export interface LabelDesignItem {
  productName: string;
  brandName?: string;
  sku: string;
  specs?: Record<string, string>;
  enabledSpecKeys?: string[];
  specsText?: string;
  categoryName?: string;
  subcategoryName?: string;
  customText?: string;
  customTexts?: string[];
  location?: string;
  price?: number | string;
  qty?: number | string;
  qrData: string;
}

export const DEFAULT_LABEL_LAYOUT: LabelLayout = {
  nameX: 16,
  nameY: 12,
  barcodeX: 16,
  barcodeY: 44,
  skuX: 16,
  skuY: 156,
  mrpX: 255,
  mrpY: 156,
};

export interface ReceiptLineItem {
  name: string;
  qty: number;
  price: number;
  lineTotal?: number;
}

export interface ReceiptPayload {
  shopName?: string;
  address?: string;
  phone?: string;
  gstin?: string;
  invoiceNo: string;
  date: string;
  items: ReceiptLineItem[];
  discount?: number;
  grandTotal: number;
}
