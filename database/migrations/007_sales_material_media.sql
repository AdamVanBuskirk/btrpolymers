BEGIN;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sales-material-media', 'sales-material-media', false, 52428800,
 ARRAY['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm'])
ON CONFLICT (id) DO UPDATE SET public=false, file_size_limit=EXCLUDED.file_size_limit, allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE TABLE public.sales_material_example_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 example_id uuid NOT NULL REFERENCES public.sales_material_examples(id) ON DELETE RESTRICT,
 storage_path text NOT NULL UNIQUE,
 original_filename text NOT NULL CHECK (char_length(original_filename) BETWEEN 1 AND 255),
 media_type text NOT NULL CHECK (media_type IN ('image','video')),
 mime_type text NOT NULL,
 size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 52428800),
 caption text NOT NULL DEFAULT '' CHECK (char_length(caption)<=2000),
 sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order>=0),
 is_primary boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (NOT is_primary OR media_type='image'),
 CHECK ((media_type='image' AND mime_type IN ('image/jpeg','image/png','image/webp')) OR
 (media_type='video' AND mime_type IN ('video/mp4','video/quicktime','video/webm'))),
 CHECK (split_part(storage_path,'/',1)=example_id::text AND split_part(storage_path,'/',2)<>'' AND split_part(storage_path,'/',3)='')
);
CREATE INDEX sales_material_example_media_order_idx ON public.sales_material_example_media(example_id,sort_order,id);
CREATE UNIQUE INDEX sales_material_example_media_primary_idx ON public.sales_material_example_media(example_id) WHERE is_primary;
CREATE TRIGGER sales_material_example_media_updated BEFORE UPDATE ON public.sales_material_example_media FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
ALTER TABLE public.sales_material_example_media ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_material_example_media FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_material_example_media TO service_role;
-- Restrictive policies also guard against existing broad permissive storage policies.
CREATE POLICY sales_material_media_no_direct_access ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
 USING (bucket_id <> 'sales-material-media') WITH CHECK (bucket_id <> 'sales-material-media');

CREATE FUNCTION public.sales_material_set_primary_media(p_example_id uuid,p_media_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 PERFORM 1 FROM public.sales_material_examples WHERE id=p_example_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Example not found' USING ERRCODE='P0002'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.sales_material_example_media WHERE id=p_media_id AND example_id=p_example_id AND media_type='image') THEN
 RAISE EXCEPTION 'Primary media must be an image belonging to this example' USING ERRCODE='23514'; END IF;
 UPDATE public.sales_material_example_media SET is_primary=false WHERE example_id=p_example_id AND is_primary AND id<>p_media_id;
 UPDATE public.sales_material_example_media SET is_primary=true WHERE id=p_media_id AND example_id=p_example_id;
END; $$;
REVOKE ALL ON FUNCTION public.sales_material_set_primary_media(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_material_set_primary_media(uuid,uuid) TO service_role;
COMMIT;
