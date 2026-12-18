BEGIN;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('sales-manufacturing-media','sales-manufacturing-media',false,10485760,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
-- Restrictive policies also prevent access through any existing broad permissive policies.
CREATE POLICY manufacturing_media_private ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (bucket_id <> 'sales-manufacturing-media') WITH CHECK (bucket_id <> 'sales-manufacturing-media');
COMMIT;
