BEGIN;
CREATE TABLE public.sales_pricing_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 grade_id uuid NOT NULL REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
 description text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order>=0),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,grade_id)
);
CREATE UNIQUE INDEX sales_pricing_profile_name_unique ON public.sales_pricing_profiles(grade_id,lower(btrim(name)));
CREATE TABLE public.sales_pricing_profile_attributes (
 profile_id uuid NOT NULL REFERENCES public.sales_pricing_profiles(id) ON DELETE RESTRICT,
 attribute_value_id uuid NOT NULL REFERENCES public.sales_material_attribute_values(id) ON DELETE RESTRICT,
 PRIMARY KEY(profile_id,attribute_value_id)
);
CREATE TABLE public.sales_pricing_profile_examples (
 profile_id uuid NOT NULL,
 example_id uuid NOT NULL UNIQUE,
 grade_id uuid NOT NULL,
 PRIMARY KEY(profile_id,example_id),
 FOREIGN KEY(profile_id,grade_id) REFERENCES public.sales_pricing_profiles(id,grade_id) ON DELETE RESTRICT
);
ALTER TABLE public.sales_material_examples ADD CONSTRAINT sales_material_examples_id_grade_unique UNIQUE(id,grade_id);
ALTER TABLE public.sales_pricing_profile_examples ADD FOREIGN KEY(example_id,grade_id) REFERENCES public.sales_material_examples(id,grade_id) ON DELETE RESTRICT;
CREATE TABLE public.sales_pricing_guidance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 profile_id uuid NOT NULL REFERENCES public.sales_pricing_profiles(id) ON DELETE RESTRICT,
 effective_date date NOT NULL,
 buy_low numeric(12,4), buy_high numeric(12,4),
 sell_low numeric(12,4), sell_high numeric(12,4),
 price_basis text NOT NULL DEFAULT 'unspecified' CHECK(price_basis IN ('unspecified','pickup','delivered')),
 notes text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(buy_low,sell_low)>0),
 CHECK((buy_low IS NULL AND buy_high IS NULL) OR (buy_low IS NOT NULL AND buy_high IS NOT NULL AND buy_low<=buy_high)),
 CHECK((sell_low IS NULL AND sell_high IS NULL) OR (sell_low IS NOT NULL AND sell_high IS NOT NULL AND sell_low<=sell_high)),
 CHECK(buy_low <> 'NaN'::numeric AND buy_high <> 'NaN'::numeric),
 CHECK(sell_low <> 'NaN'::numeric AND sell_high <> 'NaN'::numeric)
);
CREATE INDEX sales_pricing_guidance_history_idx ON public.sales_pricing_guidance(profile_id,effective_date DESC,created_at DESC,id DESC);
CREATE TABLE public.sales_pricing_observations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 profile_id uuid NOT NULL REFERENCES public.sales_pricing_profiles(id) ON DELETE RESTRICT,
 source_type text NOT NULL CHECK(source_type IN ('transaction','market_benchmark','supplier_quote','customer_quote')),
 side text NOT NULL CHECK(side IN ('buy','sell')),
 observed_date date NOT NULL,
 price_cents_per_lb numeric(12,4) NOT NULL CHECK(price_cents_per_lb <> 'NaN'::numeric),
 weight_lbs numeric(14,3) CHECK(weight_lbs>0 AND weight_lbs <> 'NaN'::numeric),
 price_basis text NOT NULL DEFAULT 'unspecified' CHECK(price_basis IN ('unspecified','pickup','delivered')),
 source_reference text NOT NULL DEFAULT '',
 external_system text,
 external_record_id text,
 notes text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((external_system IS NULL AND external_record_id IS NULL) OR (external_system IS NOT NULL AND external_record_id IS NOT NULL AND btrim(external_system)<>'' AND btrim(external_record_id)<>'')),
 CHECK(source_type <> 'supplier_quote' OR side='buy'),
 CHECK(source_type <> 'customer_quote' OR side='sell')
);
CREATE UNIQUE INDEX sales_pricing_observation_external_unique ON public.sales_pricing_observations(external_system,external_record_id,side) WHERE external_record_id IS NOT NULL;
CREATE INDEX sales_pricing_observation_history_idx ON public.sales_pricing_observations(profile_id,observed_date DESC);
CREATE INDEX sales_pricing_attribute_value_idx ON public.sales_pricing_profile_attributes(attribute_value_id);
CREATE FUNCTION public.sales_pricing_attribute_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE gid uuid; mode text; active boolean;
BEGIN
 PERFORM 1 FROM public.sales_pricing_profiles WHERE id=NEW.profile_id FOR UPDATE;
 SELECT g.id,g.selection_type,g.is_active AND v.is_active INTO gid,mode,active FROM public.sales_material_attribute_values v JOIN public.sales_material_attribute_groups g ON g.id=v.attribute_group_id WHERE v.id=NEW.attribute_value_id FOR SHARE OF g,v;
 IF NOT FOUND OR NOT active THEN RAISE EXCEPTION 'Attribute group and value must be active' USING ERRCODE='23514'; END IF;
 IF mode='single' AND EXISTS(SELECT 1 FROM public.sales_pricing_profile_attributes a JOIN public.sales_material_attribute_values v ON v.id=a.attribute_value_id WHERE a.profile_id=NEW.profile_id AND v.attribute_group_id=gid AND a.attribute_value_id<>NEW.attribute_value_id) THEN RAISE EXCEPTION 'Only one value allowed for this group' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_pricing_attribute_validate BEFORE INSERT ON public.sales_pricing_profile_attributes FOR EACH ROW EXECUTE FUNCTION public.sales_pricing_attribute_guard();
CREATE FUNCTION public.sales_pricing_taxonomy_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='sales_material_attribute_groups' THEN
  IF NEW.selection_type='single' AND OLD.selection_type<>NEW.selection_type AND EXISTS(SELECT a.profile_id FROM public.sales_pricing_profile_attributes a JOIN public.sales_material_attribute_values v ON v.id=a.attribute_value_id WHERE v.attribute_group_id=NEW.id GROUP BY a.profile_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Pricing profiles contain multiple values for this group' USING ERRCODE='23514'; END IF;
 ELSE
  IF NEW.attribute_group_id<>OLD.attribute_group_id AND EXISTS(SELECT 1 FROM public.sales_pricing_profile_attributes WHERE attribute_value_id=OLD.id) THEN RAISE EXCEPTION 'Cannot move an attribute assigned to pricing profiles' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_pricing_group_guard BEFORE UPDATE OF selection_type ON public.sales_material_attribute_groups FOR EACH ROW EXECUTE FUNCTION public.sales_pricing_taxonomy_guard();
CREATE TRIGGER sales_pricing_value_guard BEFORE UPDATE OF attribute_group_id ON public.sales_material_attribute_values FOR EACH ROW EXECUTE FUNCTION public.sales_pricing_taxonomy_guard();
CREATE FUNCTION public.sales_pricing_profile_grade_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.grade_id<>OLD.grade_id THEN RAISE EXCEPTION 'Create a new profile to change grade' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_pricing_grade_guard BEFORE UPDATE OF grade_id ON public.sales_pricing_profiles FOR EACH ROW EXECUTE FUNCTION public.sales_pricing_profile_grade_guard();
CREATE TRIGGER sales_pricing_profiles_updated BEFORE UPDATE ON public.sales_pricing_profiles FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
CREATE TRIGGER sales_pricing_observations_updated BEFORE UPDATE ON public.sales_pricing_observations FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sales_pricing_profiles','sales_pricing_profile_attributes','sales_pricing_profile_examples','sales_pricing_guidance','sales_pricing_observations'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',t);
  EXECUTE format('GRANT SELECT, INSERT ON public.%I TO service_role',t);
 END LOOP;
END $$;
GRANT UPDATE ON public.sales_pricing_profiles,public.sales_pricing_observations TO service_role;
GRANT DELETE ON public.sales_pricing_profile_attributes,public.sales_pricing_profile_examples TO service_role;
COMMIT;
