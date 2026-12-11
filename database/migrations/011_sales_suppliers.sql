BEGIN;
CREATE TABLE public.sales_suppliers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 200 AND name=btrim(name)), city text NOT NULL DEFAULT '', state text NOT NULL DEFAULT '', website text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '', is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX sales_suppliers_name_unique ON public.sales_suppliers(lower(name));
ALTER TABLE public.sales_suppliers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_suppliers FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.sales_suppliers TO service_role;
CREATE TRIGGER sales_suppliers_updated BEFORE UPDATE ON public.sales_suppliers FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
ALTER TABLE public.sales_material_examples ADD COLUMN supplier_id uuid REFERENCES public.sales_suppliers(id) ON DELETE RESTRICT;
CREATE INDEX sales_examples_supplier_idx ON public.sales_material_examples(supplier_id);
CREATE FUNCTION public.sales_check_example_supplier() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.supplier_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF NEW.supplier_id IS NOT DISTINCT FROM OLD.supplier_id THEN RETURN NEW; END IF; END IF;
 PERFORM 1 FROM public.sales_suppliers WHERE id=NEW.supplier_id AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select an active supplier' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER sales_example_supplier_check BEFORE INSERT OR UPDATE OF supplier_id ON public.sales_material_examples FOR EACH ROW EXECUTE FUNCTION public.sales_check_example_supplier();
CREATE OR REPLACE FUNCTION public.sales_material_save_example(p_id uuid, p_data jsonb, p_values uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.sales_material_examples%ROWTYPE;
BEGIN
 IF p_values IS NULL OR array_position(p_values,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid attribute list' USING ERRCODE='23514'; END IF;
 IF p_id IS NULL THEN
 INSERT INTO public.sales_material_examples (supplier_id,grade_id,title,description,identification_notes,purchasing_notes,selling_notes,quality_notes,status,is_active,sort_order)
 VALUES ((p_data->>'supplier_id')::uuid,(p_data->>'grade_id')::uuid,p_data->>'title',p_data->>'description',p_data->>'identification_notes',p_data->>'purchasing_notes',p_data->>'selling_notes',p_data->>'quality_notes',p_data->>'status',(p_data->>'is_active')::boolean,(p_data->>'sort_order')::integer) RETURNING * INTO r;
 ELSE
 UPDATE public.sales_material_examples SET supplier_id=CASE WHEN p_data ? 'supplier_id' THEN (p_data->>'supplier_id')::uuid ELSE supplier_id END,grade_id=(p_data->>'grade_id')::uuid,title=p_data->>'title',description=p_data->>'description',identification_notes=p_data->>'identification_notes',purchasing_notes=p_data->>'purchasing_notes',selling_notes=p_data->>'selling_notes',quality_notes=p_data->>'quality_notes',status=p_data->>'status',is_active=(p_data->>'is_active')::boolean,sort_order=(p_data->>'sort_order')::integer WHERE id=p_id RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Example not found' USING ERRCODE='P0002'; END IF;
 END IF;
 DELETE FROM public.sales_material_example_attributes WHERE example_id=r.id AND NOT (attribute_value_id=ANY(p_values));
 INSERT INTO public.sales_material_example_attributes(example_id,attribute_value_id)
 SELECT r.id,v FROM (SELECT DISTINCT unnest(p_values) AS v) x
 WHERE NOT EXISTS (SELECT 1 FROM public.sales_material_example_attributes a WHERE a.example_id=r.id AND a.attribute_value_id=x.v);
 RETURN to_jsonb(r)||jsonb_build_object('attribute_value_ids',COALESCE((SELECT jsonb_agg(attribute_value_id ORDER BY attribute_value_id) FROM public.sales_material_example_attributes WHERE example_id=r.id),'[]'::jsonb));
END; $$;
REVOKE ALL ON FUNCTION public.sales_material_save_example(uuid,jsonb,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sales_material_save_example(uuid,jsonb,uuid[]) TO service_role;
COMMIT;
