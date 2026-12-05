BEGIN;

ALTER TABLE public.variations
    ADD COLUMN IF NOT EXISTS selling_price NUMERIC(10, 2) NOT NULL DEFAULT 0.00;

CREATE TABLE IF NOT EXISTS public.app_schema_migrations (
    migration_key VARCHAR(100) PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$
DECLARE
    migration_rows INTEGER;
    has_batch_selling_price BOOLEAN;
BEGIN
    INSERT INTO public.app_schema_migrations (migration_key)
    VALUES ('move-batch-selling-price-to-variation-v1')
    ON CONFLICT (migration_key) DO NOTHING;
    GET DIAGNOSTICS migration_rows = ROW_COUNT;

    SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'batches'
          AND column_name = 'selling_price'
    ) INTO has_batch_selling_price;

    IF migration_rows > 0 AND has_batch_selling_price THEN
        EXECUTE $backfill$
            UPDATE public.variations v
            SET selling_price = (
                SELECT CASE WHEN b.selling_price > 0 THEN b.selling_price ELSE b.mrp END
                FROM public.batches b
                WHERE b.variation_id = v.id
                ORDER BY b.received_date DESC, b.created_at DESC, b.id DESC
                LIMIT 1
            )
            WHERE v.selling_price = 0
              AND EXISTS (
                SELECT 1
                FROM public.batches b
                WHERE b.variation_id = v.id
                  AND (b.selling_price > 0 OR b.mrp > 0)
              )
        $backfill$;
    ELSIF migration_rows > 0 THEN
        UPDATE public.variations v
        SET selling_price = (
            SELECT b.mrp
            FROM public.batches b
            WHERE b.variation_id = v.id
            ORDER BY b.received_date DESC, b.created_at DESC, b.id DESC
            LIMIT 1
        )
        WHERE v.selling_price = 0
          AND EXISTS (
            SELECT 1
            FROM public.batches b
            WHERE b.variation_id = v.id AND b.mrp > 0
          );
    END IF;

    ALTER TABLE public.batches DROP COLUMN IF EXISTS selling_price;
END;
$$;

COMMIT;

SELECT id, sku, selling_price FROM public.variations ORDER BY sku;
