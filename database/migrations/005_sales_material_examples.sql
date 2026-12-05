BEGIN;
CREATE TABLE public.sales_material_examples (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 grade_id uuid NOT NULL REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
 description text NOT NULL DEFAULT '',
 identification_notes text NOT NULL DEFAULT '',
 purchasing_notes text NOT NULL DEFAULT '',
 selling_notes text NOT NULL DEFAULT '',
 quality_notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 is_active boolean NOT NULL DEFAULT true,
 sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sales_material_example_attributes (
 example_id uuid NOT NULL REFERENCES public.sales_material_examples(id) ON DELETE CASCADE,
 attribute_value_id uuid NOT NULL REFERENCES public.sales_material_attribute_values(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (example_id, attribute_value_id)
);
CREATE INDEX sales_material_examples_grade_idx ON public.sales_material_examples(grade_id,sort_order,title);
CREATE INDEX sales_material_example_attributes_value_idx ON public.sales_material_example_attributes(attribute_value_id);
CREATE TRIGGER sales_material_examples_updated BEFORE UPDATE ON public.sales_material_examples FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
-- Serialize changes to the selections of an example, and validate cardinality.
CREATE FUNCTION public.sales_material_example_attribute_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE group_id uuid; mode text; group_active boolean; value_active boolean;
BEGIN
 PERFORM 1 FROM public.sales_material_examples WHERE id = NEW.example_id FOR UPDATE;
 SELECT g.id,g.selection_type,g.is_active,v.is_active INTO group_id,mode,group_active,value_active
 FROM public.sales_material_attribute_values v JOIN public.sales_material_attribute_groups g ON g.id=v.attribute_group_id
 WHERE v.id=NEW.attribute_value_id FOR SHARE OF g,v;
 IF NOT FOUND OR NOT group_active OR NOT value_active THEN
  RAISE EXCEPTION 'Attribute group and value must be active' USING ERRCODE='23514';
 END IF;
 IF mode='single' AND EXISTS (
 SELECT 1 FROM public.sales_material_example_attributes a JOIN public.sales_material_attribute_values v ON v.id=a.attribute_value_id
 WHERE a.example_id=NEW.example_id AND v.attribute_group_id=group_id AND a.attribute_value_id<>NEW.attribute_value_id
 ) THEN RAISE EXCEPTION 'Only one value is allowed for this attribute group' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_material_example_attribute_validate BEFORE INSERT ON public.sales_material_example_attributes FOR EACH ROW EXECUTE FUNCTION public.sales_material_example_attribute_guard();
-- Assignments are replaced using delete/insert, not moved by update.
CREATE FUNCTION public.sales_material_example_attribute_no_update() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN RAISE EXCEPTION 'Replace attribute assignments instead of updating them' USING ERRCODE='23514'; END; $$;
CREATE TRIGGER sales_material_example_attribute_immutable BEFORE UPDATE ON public.sales_material_example_attributes FOR EACH ROW EXECUTE FUNCTION public.sales_material_example_attribute_no_update();
CREATE FUNCTION public.sales_material_group_selection_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF NEW.selection_type='single' AND OLD.selection_type<>NEW.selection_type AND EXISTS (
 SELECT a.example_id FROM public.sales_material_example_attributes a JOIN public.sales_material_attribute_values v ON v.id=a.attribute_value_id
 WHERE v.attribute_group_id=NEW.id GROUP BY a.example_id HAVING count(*)>1
 ) THEN RAISE EXCEPTION 'Existing examples contain multiple values for this group' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_material_group_selection_validate BEFORE UPDATE OF selection_type ON public.sales_material_attribute_groups FOR EACH ROW EXECUTE FUNCTION public.sales_material_group_selection_guard();
CREATE FUNCTION public.sales_material_value_group_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF NEW.attribute_group_id<>OLD.attribute_group_id AND EXISTS (SELECT 1 FROM public.sales_material_example_attributes WHERE attribute_value_id=OLD.id) THEN
 RAISE EXCEPTION 'Cannot move an assigned attribute value to another group' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_material_value_group_validate BEFORE UPDATE OF attribute_group_id ON public.sales_material_attribute_values FOR EACH ROW EXECUTE FUNCTION public.sales_material_value_group_guard();
ALTER TABLE public.sales_material_examples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_material_example_attributes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_material_examples, public.sales_material_example_attributes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sales_material_examples TO service_role;
GRANT SELECT, INSERT, DELETE ON public.sales_material_example_attributes TO service_role;
COMMIT;
