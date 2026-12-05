BEGIN;
CREATE FUNCTION public.sales_material_save_example(p_id uuid, p_data jsonb, p_values uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.sales_material_examples%ROWTYPE;
BEGIN
 IF p_values IS NULL OR array_position(p_values,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid attribute list' USING ERRCODE='23514'; END IF;
 IF p_id IS NULL THEN
 INSERT INTO public.sales_material_examples (grade_id,title,description,identification_notes,purchasing_notes,selling_notes,quality_notes,status,is_active,sort_order)
 VALUES ((p_data->>'grade_id')::uuid,p_data->>'title',p_data->>'description',p_data->>'identification_notes',p_data->>'purchasing_notes',p_data->>'selling_notes',p_data->>'quality_notes',p_data->>'status',(p_data->>'is_active')::boolean,(p_data->>'sort_order')::integer) RETURNING * INTO r;
 ELSE
 UPDATE public.sales_material_examples SET grade_id=(p_data->>'grade_id')::uuid,title=p_data->>'title',description=p_data->>'description',identification_notes=p_data->>'identification_notes',purchasing_notes=p_data->>'purchasing_notes',selling_notes=p_data->>'selling_notes',quality_notes=p_data->>'quality_notes',status=p_data->>'status',is_active=(p_data->>'is_active')::boolean,sort_order=(p_data->>'sort_order')::integer WHERE id=p_id RETURNING * INTO r;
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
