BEGIN;

CREATE SCHEMA IF NOT EXISTS "public";

CREATE TABLE IF NOT EXISTS public.subcategory_master (
    id SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL
        REFERENCES public.category_master(id) ON DELETE CASCADE,
    subcategory_name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_subcategory_master_category_name
    ON public.subcategory_master (category_id, LOWER(subcategory_name));

ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS subcategory_id INTEGER;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'products_subcategory_id_fkey'
          AND conrelid = 'public.products'::regclass
    ) THEN
        ALTER TABLE public.products
            ADD CONSTRAINT products_subcategory_id_fkey
            FOREIGN KEY (subcategory_id)
            REFERENCES public.subcategory_master(id)
            ON DELETE SET NULL;
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_products_subcategory
    ON public.products (subcategory_id);

COMMIT;
