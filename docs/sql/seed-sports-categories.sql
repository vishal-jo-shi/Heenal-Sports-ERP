INSERT INTO public.category_master (category_name)
VALUES ('Footwear'), ('Apparel')
ON CONFLICT DO NOTHING;

INSERT INTO public.subcategory_master (category_id, subcategory_name)
SELECT category.id, examples.subcategory_name
FROM (
    VALUES
        ('Footwear', 'Sneakers / Athletic'),
        ('Footwear', 'Lifestyle / Casual'),
        ('Apparel', 'Tops / T-Shirts'),
        ('Apparel', 'Outerwear')
) AS examples(category_name, subcategory_name)
JOIN public.category_master category
    ON LOWER(category.category_name) = LOWER(examples.category_name)
ON CONFLICT DO NOTHING;
