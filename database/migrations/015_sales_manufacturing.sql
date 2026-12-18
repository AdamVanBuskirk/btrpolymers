BEGIN;
-- Manufacturing and downstream market knowledge; no changes to existing records.
CREATE TABLE public.sales_manufacturing_processes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-Z][A-Z0-9_]*$'),
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 200),
 overview text NOT NULL DEFAULT '', equipment text NOT NULL DEFAULT '',
 finished_products text NOT NULL DEFAULT '', scrap_generation text NOT NULL DEFAULT '',
 purchasing_notes text NOT NULL DEFAULT '', selling_notes text NOT NULL DEFAULT '',
 quality_notes text NOT NULL DEFAULT '', qualification_notes text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0), is_active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
-- Map detailed process profiles to existing broad PROCESS taxonomy values.
CREATE TABLE public.sales_manufacturing_process_attributes (
 process_id uuid NOT NULL REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 attribute_value_id uuid NOT NULL REFERENCES public.sales_material_attribute_values(id) ON DELETE RESTRICT,
 PRIMARY KEY(process_id,attribute_value_id)
);
CREATE FUNCTION public.sales_manufacturing_attribute_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.sales_material_attribute_values v JOIN public.sales_material_attribute_groups g ON g.id=v.attribute_group_id WHERE v.id=NEW.attribute_value_id AND g.code='PROCESS') THEN
 RAISE EXCEPTION 'Manufacturing mapping requires a PROCESS attribute' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_manufacturing_attribute_validate BEFORE INSERT OR UPDATE ON public.sales_manufacturing_process_attributes FOR EACH ROW EXECUTE FUNCTION public.sales_manufacturing_attribute_guard();
CREATE TABLE public.sales_manufacturing_process_grades (
 process_id uuid NOT NULL REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 grade_id uuid NOT NULL REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 notes text NOT NULL DEFAULT '', PRIMARY KEY(process_id,grade_id)
);
CREATE TABLE public.sales_manufacturing_process_questions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), process_id uuid NOT NULL REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 side text NOT NULL CHECK(side IN ('buy','sell','both')),
 question text NOT NULL CHECK(btrim(question)<>''), rationale text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0), is_active boolean NOT NULL DEFAULT true,
 UNIQUE(process_id,question)
);
CREATE TABLE public.sales_scrap_streams (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), process_id uuid NOT NULL REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 code text NOT NULL CHECK(code ~ '^[A-Z][A-Z0-9_]*$'), name text NOT NULL CHECK(btrim(name)<>''),
 description text NOT NULL DEFAULT '', generation_notes text NOT NULL DEFAULT '', quality_notes text NOT NULL DEFAULT '',
 handling_notes text NOT NULL DEFAULT '', sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 is_active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(process_id,code)
);
-- A stream can contain several possible grades; each pathway selects one explicitly.
CREATE TABLE public.sales_scrap_stream_grades (
 scrap_stream_id uuid NOT NULL REFERENCES public.sales_scrap_streams(id) ON DELETE RESTRICT,
 grade_id uuid NOT NULL REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 notes text NOT NULL DEFAULT '', PRIMARY KEY(scrap_stream_id,grade_id)
);
CREATE TABLE public.sales_scrap_stream_forms (
 scrap_stream_id uuid NOT NULL REFERENCES public.sales_scrap_streams(id) ON DELETE RESTRICT,
 attribute_value_id uuid NOT NULL REFERENCES public.sales_material_attribute_values(id) ON DELETE RESTRICT,
 PRIMARY KEY(scrap_stream_id,attribute_value_id)
);
CREATE FUNCTION public.sales_scrap_form_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.sales_material_attribute_values v JOIN public.sales_material_attribute_groups g ON g.id=v.attribute_group_id WHERE v.id=NEW.attribute_value_id AND g.code='FORM') THEN
 RAISE EXCEPTION 'Scrap mapping requires a FORM attribute' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_scrap_form_validate BEFORE INSERT OR UPDATE ON public.sales_scrap_stream_forms FOR EACH ROW EXECUTE FUNCTION public.sales_scrap_form_guard();
CREATE TABLE public.sales_end_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE CHECK(code ~ '^[A-Z][A-Z0-9_]*$'),
 name text NOT NULL CHECK(btrim(name)<>''), description text NOT NULL DEFAULT '',
 destination_process_id uuid REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 is_active boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sales_selling_streams (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scrap_stream_id uuid NOT NULL, grade_id uuid NOT NULL,
 application_id uuid NOT NULL REFERENCES public.sales_end_applications(id) ON DELETE RESTRICT,
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-Z][A-Z0-9_]*$'), name text NOT NULL CHECK(btrim(name)<>''),
 buyer_type text NOT NULL DEFAULT '', processing_notes text NOT NULL DEFAULT '', commercial_notes text NOT NULL DEFAULT '',
 validation_status text NOT NULL DEFAULT 'potential' CHECK(validation_status IN ('potential','qualified','proven')),
 validation_notes text NOT NULL DEFAULT '', validated_at timestamptz,
 is_active boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(scrap_stream_id,grade_id) REFERENCES public.sales_scrap_stream_grades(scrap_stream_id,grade_id) ON DELETE RESTRICT,
 CHECK(validation_status='potential' OR (btrim(validation_notes)<>'' AND validated_at IS NOT NULL))
);
CREATE TABLE public.sales_selling_stream_requirements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), selling_stream_id uuid NOT NULL REFERENCES public.sales_selling_streams(id) ON DELETE RESTRICT,
 category text NOT NULL CHECK(category IN ('identity','properties','contamination','color','processing','packaging','commercial','regulatory','other')),
 requirement text NOT NULL CHECK(btrim(requirement)<>''), notes text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0)
);
CREATE TABLE public.sales_selling_stream_pricing_profiles (
 selling_stream_id uuid NOT NULL REFERENCES public.sales_selling_streams(id) ON DELETE RESTRICT,
 pricing_profile_id uuid NOT NULL REFERENCES public.sales_pricing_profiles(id) ON DELETE RESTRICT,
 PRIMARY KEY(selling_stream_id,pricing_profile_id)
);
CREATE FUNCTION public.sales_selling_pricing_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.sales_selling_streams s JOIN public.sales_pricing_profiles p ON p.grade_id=s.grade_id WHERE s.id=NEW.selling_stream_id AND p.id=NEW.pricing_profile_id) THEN RAISE EXCEPTION 'Pricing profile grade must match selling stream' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_selling_pricing_validate BEFORE INSERT OR UPDATE ON public.sales_selling_stream_pricing_profiles FOR EACH ROW EXECUTE FUNCTION public.sales_selling_pricing_guard();
CREATE FUNCTION public.sales_selling_grade_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.grade_id<>OLD.grade_id AND EXISTS (SELECT 1 FROM public.sales_selling_stream_pricing_profiles WHERE selling_stream_id=OLD.id) THEN RAISE EXCEPTION 'Remove pricing links before changing grade' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_selling_grade_validate BEFORE UPDATE OF grade_id ON public.sales_selling_streams FOR EACH ROW EXECUTE FUNCTION public.sales_selling_grade_guard();
-- Media can be private uploaded assets or reviewed external references. No assets uploaded by this migration.
CREATE TABLE public.sales_manufacturing_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 process_id uuid REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 scrap_stream_id uuid REFERENCES public.sales_scrap_streams(id) ON DELETE RESTRICT,
 media_type text NOT NULL CHECK(media_type IN ('image','video')),
 subject_type text NOT NULL CHECK(subject_type IN ('equipment','finished_product','scrap','diagram','other')),
 storage_path text UNIQUE, external_url text,
 caption text NOT NULL DEFAULT '', alt_text text NOT NULL DEFAULT '',
 provenance text NOT NULL CHECK(provenance IN ('btr_original','original_illustration','licensed','external_reference')),
 source_url text, credit text NOT NULL DEFAULT '', license_notes text NOT NULL DEFAULT '',
 is_active boolean NOT NULL DEFAULT false, sort_order integer NOT NULL DEFAULT 0 CHECK(sort_order>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(process_id,scrap_stream_id)=1), CHECK(num_nonnulls(storage_path,external_url)=1),
 CHECK(storage_path IS NULL OR btrim(storage_path)<>''), CHECK(external_url IS NULL OR external_url ~ '^https://[^[:space:]]+$'),
 CHECK(provenance NOT IN ('licensed','external_reference') OR (source_url IS NOT NULL AND btrim(license_notes)<>''))
);
CREATE TABLE public.sales_industry_terms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), term text NOT NULL CHECK(btrim(term)<>''), definition text NOT NULL CHECK(btrim(definition)<>''),
 is_active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sales_industry_terms_unique ON public.sales_industry_terms(lower(btrim(term)));
CREATE TABLE public.sales_manufacturing_process_terms (
 process_id uuid NOT NULL REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
 term_id uuid NOT NULL REFERENCES public.sales_industry_terms(id) ON DELETE RESTRICT, PRIMARY KEY(process_id,term_id)
);
CREATE INDEX sales_manufacturing_grades_reverse_idx ON public.sales_manufacturing_process_grades(grade_id);
CREATE INDEX sales_manufacturing_attributes_reverse_idx ON public.sales_manufacturing_process_attributes(attribute_value_id);
CREATE INDEX sales_scrap_grades_reverse_idx ON public.sales_scrap_stream_grades(grade_id);
CREATE INDEX sales_scrap_forms_reverse_idx ON public.sales_scrap_stream_forms(attribute_value_id);
CREATE INDEX sales_selling_grade_idx ON public.sales_selling_streams(grade_id);
CREATE INDEX sales_selling_scrap_idx ON public.sales_selling_streams(scrap_stream_id);
CREATE INDEX sales_selling_application_idx ON public.sales_selling_streams(application_id);
CREATE INDEX sales_selling_pricing_reverse_idx ON public.sales_selling_stream_pricing_profiles(pricing_profile_id);
CREATE INDEX sales_selling_requirements_idx ON public.sales_selling_stream_requirements(selling_stream_id);
CREATE INDEX sales_manufacturing_media_process_idx ON public.sales_manufacturing_media(process_id);
CREATE INDEX sales_manufacturing_media_scrap_idx ON public.sales_manufacturing_media(scrap_stream_id);
CREATE INDEX sales_end_application_process_idx ON public.sales_end_applications(destination_process_id);
CREATE INDEX sales_manufacturing_terms_reverse_idx ON public.sales_manufacturing_process_terms(term_id);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sales_manufacturing_processes','sales_manufacturing_process_attributes','sales_manufacturing_process_grades','sales_manufacturing_process_questions','sales_scrap_streams','sales_scrap_stream_grades','sales_scrap_stream_forms','sales_end_applications','sales_selling_streams','sales_selling_stream_requirements','sales_selling_stream_pricing_profiles','sales_manufacturing_media','sales_industry_terms','sales_manufacturing_process_terms'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',t);
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO service_role',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['sales_manufacturing_process_attributes','sales_manufacturing_process_grades','sales_manufacturing_process_questions','sales_scrap_stream_grades','sales_scrap_stream_forms','sales_selling_stream_requirements','sales_selling_stream_pricing_profiles','sales_manufacturing_media','sales_manufacturing_process_terms'] LOOP
 EXECUTE format('GRANT DELETE ON public.%I TO service_role',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['sales_manufacturing_processes','sales_scrap_streams','sales_end_applications','sales_selling_streams','sales_manufacturing_media','sales_industry_terms'] LOOP
 EXECUTE format('CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at()',t);
 END LOOP;
END; $$;
REVOKE ALL ON FUNCTION public.sales_manufacturing_attribute_guard(), public.sales_scrap_form_guard(), public.sales_selling_pricing_guard(), public.sales_selling_grade_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_manufacturing_attribute_guard(), public.sales_scrap_form_guard(), public.sales_selling_pricing_guard(), public.sales_selling_grade_guard() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
