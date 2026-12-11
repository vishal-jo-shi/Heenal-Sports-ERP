import { z } from 'zod';

const positiveIntegerIdQuery = z.string().refine(
  value => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)),
  'Must be a positive whole-number ID.'
);

export const inventoryFiltersSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  viewMode: z.enum(['batch', 'variation']).default('batch'),
  search: z.string().trim().max(100).optional(),
  sku: z.string().trim().max(50).optional(),
  brandId: positiveIntegerIdQuery.optional(),
  categoryId: positiveIntegerIdQuery.optional(),
  subcategoryId: positiveIntegerIdQuery.optional(),
  locationId: positiveIntegerIdQuery.optional(),
  stockStatus: z.enum(['in-stock', 'low-stock', 'out-of-stock']).optional(),
});

export const createProductSchema = z.object({
  product_name: z.string().min(1).max(255),
  brand_id: z.string().uuid(),
  category_id: z.string().uuid(),
  subcategory_id: z.string().uuid(),
  sku: z.string().min(1).max(100),
  qr_code: z.string().regex(/^\d{11}$/, "QR code must be exactly 11 digits"),
  specs: z.record(z.string()).optional(),
  supplier_manufacturer: z.string().max(255).optional(),
  cost_price: z.coerce.number().nonnegative(),
  selling_price: z.coerce.number().nonnegative(),
  mrp: z.coerce.number().nonnegative(),
  location_id: z.string().uuid(),
  warranty_expiry: z.string().date().optional().nullable(),
  expiration_date: z.string().date().optional().nullable(),
  is_new_catalog_item: z.boolean().default(true),
  initial_qty: z.coerce.number().int().positive().optional(),
  initial_batch_number: z.string().max(50).optional(),
});

export const updateProductSchema = z.object({
  product_id: z.string().uuid(),
  variant_id: z.string().uuid().optional(),
  batch_id: z.string().uuid().optional(),
  product_name: z.string().min(1).max(255).optional(),
  brand_id: z.string().uuid().optional(),
  category_id: z.string().uuid().optional(),
  subcategory_id: z.string().uuid().optional(),
  sku: z.string().min(1).max(100).optional(),
  qr_code: z.string().regex(/^\d{11}$/, "QR code must be exactly 11 digits").optional().or(z.literal("")),
  specs: z.record(z.string()).optional(),
  supplier_manufacturer: z.string().max(255).optional(),
  cost_price: z.coerce.number().nonnegative().optional(),
  selling_price: z.coerce.number().nonnegative().optional(),
  mrp: z.coerce.number().nonnegative().optional(),
  location_id: z.string().uuid().optional(),
  warranty_expiry: z.string().date().optional().nullable(),
  expiration_date: z.string().date().optional().nullable(),
});

export const mastersSchema = z.object({
  type: z.enum(['brand', 'location', 'category', 'subcategory']),
  name: z.string().min(1).max(150),
  parent_id: z.string().uuid().optional(),
  facility_name: z.string().max(150).optional(),
  zone_aisle: z.string().max(50).optional(),
  shelf_bin: z.string().max(50).optional(),
  tax_hsn_code: z.string().max(50).optional(),
  category_id: z.string().uuid().optional(),
});

export const returnsSchema = z.object({
  qr_code: z.string().min(11).max(20).regex(/^\d+$/),
  legacyBarcode: z.string().min(11).max(20).regex(/^\d+$/).optional(),
  quantity: z.coerce.number().int().positive(),
  invoice_number: z.string().min(1).max(100).optional(),
  returnType: z.enum(['CUSTOMER', 'SUPPLIER']),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(6),
  confirmPassword: z.string().min(6),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

export const mastersQuerySchema = z.object({
  type: z.enum(['brand', 'location', 'category', 'subcategory']).optional(),
});

export function validate(schema) {
  return async (request) => {
    try {
      const body = await request.json();
      const result = schema.safeParse(body);
      if (!result.success) {
        return { error: result.error.flatten().fieldErrors, status: 400 };
      }
      return { data: result.data };
    } catch (e) {
      return { error: { _errors: ['Invalid JSON body'] }, status: 400 };
    }
  };
}

export function validateQuery(schema) {
  return (searchParams) => {
    const params = Object.fromEntries(searchParams.entries());
    const result = schema.safeParse(params);
    if (!result.success) {
      const fieldErrors = result.error.flatten().fieldErrors;
      const message = Object.entries(fieldErrors)
        .flatMap(([field, messages]) => messages.map(detail => `${field}: ${detail}`))
        .join(' ');
      return { error: message || 'Invalid query parameters.', status: 400 };
    }
    return { data: result.data };
  };
}