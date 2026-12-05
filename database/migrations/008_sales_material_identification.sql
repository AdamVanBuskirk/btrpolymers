BEGIN;
CREATE TABLE public.sales_material_identification_definitions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL UNIQUE CHECK (code=upper(btrim(code)) AND char_length(code) BETWEEN 1 AND 50),
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
 category text NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 100),
 description text NOT NULL DEFAULT '',
 input_type text NOT NULL CHECK (input_type IN ('single','multiple','number','range','text')),
 options text[] NOT NULL DEFAULT '{}',
 unit text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order>=0),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((input_type IN ('single','multiple') AND cardinality(options)>0) OR (input_type NOT IN ('single','multiple') AND cardinality(options)=0)),
 CHECK (array_position(options,NULL) IS NULL)
);
CREATE TABLE public.sales_material_identification_observations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 definition_id uuid NOT NULL REFERENCES public.sales_material_identification_definitions(id) ON DELETE RESTRICT,
 grade_id uuid REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 example_id uuid REFERENCES public.sales_material_examples(id) ON DELETE RESTRICT,
 value jsonb NOT NULL,
 source_type text NOT NULL DEFAULT 'unknown' CHECK (source_type IN ('unknown','reference','observation','supplier','documentation','laboratory')),
 source_reference text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (num_nonnulls(grade_id,example_id)=1)
);
CREATE UNIQUE INDEX sales_material_identification_grade_unique ON public.sales_material_identification_observations(grade_id,definition_id) WHERE grade_id IS NOT NULL;
CREATE UNIQUE INDEX sales_material_identification_example_unique ON public.sales_material_identification_observations(example_id,definition_id) WHERE example_id IS NOT NULL;
CREATE INDEX sales_material_identification_definition_idx ON public.sales_material_identification_observations(definition_id);
CREATE FUNCTION public.sales_material_identification_validate() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE d public.sales_material_identification_definitions%ROWTYPE;
BEGIN
 SELECT * INTO STRICT d FROM public.sales_material_identification_definitions WHERE id=NEW.definition_id FOR SHARE;
 IF NOT d.is_active THEN
   IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Definition is inactive' USING ERRCODE='23514'; END IF;
   IF NEW.definition_id IS DISTINCT FROM OLD.definition_id OR NEW.value IS DISTINCT FROM OLD.value OR NEW.grade_id IS DISTINCT FROM OLD.grade_id OR NEW.example_id IS DISTINCT FROM OLD.example_id THEN RAISE EXCEPTION 'Definition is inactive' USING ERRCODE='23514'; END IF;
 END IF;
 CASE d.input_type
 WHEN 'single' THEN
  IF jsonb_typeof(NEW.value)<>'string' OR NOT ((NEW.value #>> '{}')=ANY(d.options)) THEN RAISE EXCEPTION 'Invalid single selection' USING ERRCODE='23514'; END IF;
 WHEN 'multiple' THEN
  IF jsonb_typeof(NEW.value)<>'array' THEN RAISE EXCEPTION 'Expected selection array' USING ERRCODE='23514'; END IF;
  IF jsonb_array_length(NEW.value)=0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.value) x WHERE jsonb_typeof(x)<>'string' OR NOT ((x #>> '{}')=ANY(d.options))) OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(NEW.value) x)<>jsonb_array_length(NEW.value) THEN RAISE EXCEPTION 'Invalid multiple selection' USING ERRCODE='23514'; END IF;
 WHEN 'number' THEN
  IF jsonb_typeof(NEW.value)<>'number' THEN RAISE EXCEPTION 'Expected numeric value' USING ERRCODE='23514'; END IF;
 WHEN 'range' THEN
  IF jsonb_typeof(NEW.value)<>'object' OR NOT (NEW.value ? 'min' AND NEW.value ? 'max') OR jsonb_typeof(NEW.value->'min')<>'number' OR jsonb_typeof(NEW.value->'max')<>'number' THEN RAISE EXCEPTION 'Expected numeric min and max' USING ERRCODE='23514'; END IF;
  IF (NEW.value->>'min')::numeric>(NEW.value->>'max')::numeric THEN RAISE EXCEPTION 'Minimum exceeds maximum' USING ERRCODE='23514'; END IF;
 WHEN 'text' THEN
  IF jsonb_typeof(NEW.value)<>'string' OR char_length(btrim(NEW.value #>> '{}')) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Invalid text value' USING ERRCODE='23514'; END IF;
 END CASE;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_material_identification_validate BEFORE INSERT OR UPDATE ON public.sales_material_identification_observations FOR EACH ROW EXECUTE FUNCTION public.sales_material_identification_validate();
CREATE FUNCTION public.sales_material_identification_definition_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF (NEW.input_type IS DISTINCT FROM OLD.input_type OR NEW.unit IS DISTINCT FROM OLD.unit OR NOT (NEW.options @> OLD.options)) AND EXISTS (SELECT 1 FROM public.sales_material_identification_observations WHERE definition_id=OLD.id) THEN RAISE EXCEPTION 'Cannot change type, unit or remove options from a used definition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_material_identification_definition_guard BEFORE UPDATE ON public.sales_material_identification_definitions FOR EACH ROW EXECUTE FUNCTION public.sales_material_identification_definition_guard();
ALTER TABLE public.sales_material_examples ADD COLUMN identification_confidence text NOT NULL DEFAULT 'unknown' CHECK (identification_confidence IN ('unknown','suspected','supplier_reported','documentation_supported','laboratory_confirmed'));
ALTER TABLE public.sales_material_examples ADD COLUMN identification_evidence text NOT NULL DEFAULT '';
CREATE TRIGGER sales_material_identification_definitions_updated BEFORE UPDATE ON public.sales_material_identification_definitions FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
CREATE TRIGGER sales_material_identification_observations_updated BEFORE UPDATE ON public.sales_material_identification_observations FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
ALTER TABLE public.sales_material_identification_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_material_identification_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_material_identification_definitions,public.sales_material_identification_observations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.sales_material_identification_definitions,public.sales_material_identification_observations TO service_role;
INSERT INTO public.sales_material_identification_definitions(code,name,category,input_type,options,unit,sort_order) VALUES
('TRANSPARENCY','Transparency','Visual','single',ARRAY['Transparent','Translucent','Opaque'],'',10),
('GLOSS','Gloss','Visual','single',ARRAY['Glossy','Semi-gloss','Matte'],'',20),
('APPEARANCE','Surface appearance','Visual','text','{}','',30),
('STRESS_WHITENING','Stress whitening','Visual','single',ARRAY['Present','Absent'],'',40),
('TEXTURE','Texture','Tactile','multiple',ARRAY['Smooth','Rough','Waxy','Rubbery','Grainy'],'',50),
('HARDNESS','Hardness','Tactile','text','{}','',60),
('FLEXIBILITY','Flexibility','Mechanical','single',ARRAY['Rigid','Semi-rigid','Flexible'],'',70),
('ELASTICITY','Elasticity','Mechanical','single',ARRAY['Low','Moderate','High'],'',80),
('STRETCH','Stretch behavior','Mechanical','text','{}','',90),
('TEAR','Tear behavior','Mechanical','text','{}','',100),
('FRACTURE','Fracture behavior','Mechanical','text','{}','',110),
('DENSITY','Measured density','Density','number','{}','g/cm³',120),
('DENSITY_RANGE','Typical density range','Density','range','{}','g/cm³',130),
('FLOAT_SINK','Float/sink in water','Density','single',ARRAY['Floats','Sinks','Variable'],'',140),
('MELTING_RANGE','Melting range','Thermal','range','{}','°C',150),
('GLASS_TRANSITION','Glass transition temperature','Thermal','number','{}','°C',160),
('SOFTENING','Softening behavior','Thermal','text','{}','',170),
('MFR','Melt mass-flow rate','Processing','number','{}','g/10 min',180),
('MFR_CONDITIONS','Melt flow test conditions','Processing','text','{}','',190),
('PROCESS_TEMP','Processing temperature range','Processing','range','{}','°C',200),
('PROCESS_BEHAVIOR','Processing behavior','Processing','text','{}','',210),
('VERIFICATION','Verification methods','Verification','multiple',ARRAY['Supplier documentation','Resin markings','FTIR','DSC','Density testing','Other laboratory testing'],'',220);
COMMIT;
