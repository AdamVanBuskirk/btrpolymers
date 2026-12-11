BEGIN;
ALTER TABLE public.sales_material_example_media
 ALTER COLUMN storage_path DROP NOT NULL,
 ALTER COLUMN size_bytes DROP NOT NULL,
 ALTER COLUMN mime_type DROP NOT NULL,
 ADD COLUMN external_url text,
 ADD COLUMN embed_provider text CHECK (embed_provider IN ('youtube','vimeo')),
 ADD CONSTRAINT sales_material_media_source_check CHECK (
 (external_url IS NULL AND storage_path IS NOT NULL AND size_bytes IS NOT NULL AND mime_type IS NOT NULL AND embed_provider IS NULL)
 OR (external_url IS NOT NULL AND external_url LIKE 'https://%' AND char_length(external_url)<=4096 AND storage_path IS NULL AND size_bytes IS NULL AND mime_type IS NULL AND (embed_provider IS NULL OR media_type='video'))
 );
COMMIT;
