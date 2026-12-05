BEGIN;

CREATE TABLE IF NOT EXISTS public.app_schema_migrations (
    migration_key VARCHAR(100) PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.location_master
    ADD COLUMN IF NOT EXISTS parent_location_id INTEGER;
ALTER TABLE public.location_master
    ADD COLUMN IF NOT EXISTS location_name VARCHAR(150);
ALTER TABLE public.location_master
    ALTER COLUMN zone_aisle DROP NOT NULL;
ALTER TABLE public.location_master
    ALTER COLUMN shelf_bin DROP NOT NULL;

INSERT INTO public.location_master (
    facility_name, location_name, unique_location_code
)
SELECT DISTINCT ON (LOWER(BTRIM(facility_name)))
    CASE LOWER(BTRIM(facility_name))
        WHEN 'main warehouse' THEN 'Central Warehouse Node'
        WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
        WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
        ELSE LEFT(BTRIM(facility_name), 150)
    END,
    CASE LOWER(BTRIM(facility_name))
        WHEN 'main warehouse' THEN 'Central Warehouse Node'
        WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
        WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
        ELSE LEFT(BTRIM(facility_name), 150)
    END,
    'FAC-' || MD5(LOWER(CASE LOWER(BTRIM(facility_name))
        WHEN 'main warehouse' THEN 'Central Warehouse Node'
        WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
        WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
        ELSE LEFT(BTRIM(facility_name), 150)
    END))
FROM public.location_master
WHERE location_name IS NULL
  AND NULLIF(BTRIM(facility_name), '') IS NOT NULL
ORDER BY LOWER(BTRIM(facility_name)), BTRIM(facility_name)
ON CONFLICT (unique_location_code) DO NOTHING;

UPDATE public.location_master child
SET parent_location_id = parent.id,
    location_name = COALESCE(
        NULLIF(CONCAT_WS(' / ', NULLIF(BTRIM(child.zone_aisle), ''),
                         NULLIF(BTRIM(child.shelf_bin), '')), ''),
        child.unique_location_code
    )
FROM public.location_master parent
WHERE child.location_name IS NULL
  AND parent.location_name IS NOT NULL
  AND parent.parent_location_id IS NULL
  AND parent.unique_location_code = 'FAC-' || MD5(LOWER(CASE LOWER(BTRIM(child.facility_name))
      WHEN 'main warehouse' THEN 'Central Warehouse Node'
      WHEN 'front showroom' THEN 'Front Retail Showroom Counter'
      WHEN 'secondary vault' THEN 'High Valuation Secure Storage'
      ELSE LEFT(BTRIM(child.facility_name), 150)
  END));

INSERT INTO public.location_master (facility_name, location_name, unique_location_code)
SELECT defaults.location_name, defaults.location_name,
       'FAC-' || MD5(LOWER(defaults.location_name))
FROM (VALUES
    ('Central Warehouse Node'),
    ('Front Retail Showroom Counter')
) AS defaults(location_name)
WHERE NOT EXISTS (
    SELECT 1 FROM public.location_master existing
    WHERE existing.parent_location_id IS NULL
      AND LOWER(existing.location_name) = LOWER(defaults.location_name)
)
ON CONFLICT (unique_location_code) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'location_master_parent_location_id_fkey'
          AND conrelid = 'public.location_master'::regclass
    ) THEN
        ALTER TABLE public.location_master
            ADD CONSTRAINT location_master_parent_location_id_fkey
            FOREIGN KEY (parent_location_id)
            REFERENCES public.location_master(id)
            ON DELETE RESTRICT;
    END IF;
END;
$$;

ALTER TABLE public.location_master
    ALTER COLUMN location_name SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_location_master_parent
    ON public.location_master(parent_location_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_location_master_parent_name
    ON public.location_master(COALESCE(parent_location_id, 0), LOWER(location_name));

INSERT INTO public.app_schema_migrations (migration_key)
VALUES ('location-master-hierarchy-v1')
ON CONFLICT (migration_key) DO NOTHING;

COMMIT;
