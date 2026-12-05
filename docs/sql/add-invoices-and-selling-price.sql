BEGIN;

CREATE SCHEMA IF NOT EXISTS "public";

ALTER TABLE public.variations
    ADD COLUMN IF NOT EXISTS selling_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.transactions
    ALTER COLUMN transaction_type TYPE VARCHAR(30);

ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS selling_price_snapshot NUMERIC(10, 2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS invoice_line_id INTEGER;

ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.sales_invoices (
    id SERIAL PRIMARY KEY,
    invoice_number VARCHAR(50) UNIQUE,
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.sales_invoice_lines (
    id SERIAL PRIMARY KEY,
    invoice_id INTEGER NOT NULL
        REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
    line_number INTEGER NOT NULL,
    barcode VARCHAR(100) NOT NULL,
    product_id INTEGER REFERENCES public.products(id) ON DELETE SET NULL,
    variation_id INTEGER REFERENCES public.variations(id) ON DELETE SET NULL,
    batch_id INTEGER REFERENCES public.batches(id) ON DELETE SET NULL,
    product_name_snapshot VARCHAR(255) NOT NULL,
    brand_snapshot VARCHAR(150) NOT NULL,
    sku_snapshot VARCHAR(100) NOT NULL,
    specs_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    batch_number_snapshot VARCHAR(100) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    selling_price NUMERIC(10, 2) NOT NULL,
    cost_price_snapshot NUMERIC(10, 2) NOT NULL,
    mrp_snapshot NUMERIC(10, 2) NOT NULL,
    returned_quantity INTEGER NOT NULL DEFAULT 0,
    returned_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (invoice_id, line_number)
);

ALTER TABLE public.sales_invoice_lines
    ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.sales_invoice_lines
    ADD COLUMN IF NOT EXISTS returned_quantity INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.sales_invoice_lines
    ADD COLUMN IF NOT EXISTS returned_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.sales_invoice_lines
    DROP CONSTRAINT IF EXISTS sales_invoice_lines_quantity_check;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'sales_invoice_lines_quantity_positive_check'
          AND conrelid = 'public.sales_invoice_lines'::regclass
    ) THEN
        ALTER TABLE public.sales_invoice_lines
            ADD CONSTRAINT sales_invoice_lines_quantity_positive_check
            CHECK (quantity > 0 AND returned_quantity >= 0 AND returned_quantity <= quantity);
    END IF;
END;
$$;

ALTER TABLE public.sales_invoice_lines
    DROP CONSTRAINT IF EXISTS sales_invoice_lines_barcode_key;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'transactions_invoice_line_id_fkey'
          AND conrelid = 'public.transactions'::regclass
    ) THEN
        ALTER TABLE public.transactions
            ADD CONSTRAINT transactions_invoice_line_id_fkey
            FOREIGN KEY (invoice_line_id)
            REFERENCES public.sales_invoice_lines(id)
            ON DELETE SET NULL;
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_invoice
    ON public.sales_invoice_lines (invoice_id, line_number);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_barcode
    ON public.sales_invoice_lines (barcode);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_barcode_created
    ON public.sales_invoice_lines (barcode, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_invoice_line
    ON public.transactions (invoice_line_id);

COMMIT;
