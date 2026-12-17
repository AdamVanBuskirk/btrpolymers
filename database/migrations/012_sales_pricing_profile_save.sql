BEGIN;
CREATE FUNCTION public.sales_pricing_save_profile(p_id uuid,p_data jsonb,p_values uuid[],p_examples uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r public.sales_pricing_profiles%ROWTYPE;
BEGIN
 IF p_values IS NULL OR p_examples IS NULL OR array_position(p_values,NULL) IS NOT NULL OR array_position(p_examples,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid assignments' USING ERRCODE='23514'; END IF;
 IF p_id IS NULL THEN
 INSERT INTO public.sales_pricing_profiles(grade_id,name,description,sort_order,is_active) VALUES ((p_data->>'grade_id')::uuid,p_data->>'name',p_data->>'description',(p_data->>'sort_order')::integer,(p_data->>'is_active')::boolean) RETURNING * INTO r;
 ELSE
 UPDATE public.sales_pricing_profiles SET grade_id=(p_data->>'grade_id')::uuid,name=p_data->>'name',description=p_data->>'description',sort_order=(p_data->>'sort_order')::integer,is_active=(p_data->>'is_active')::boolean WHERE id=p_id RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found' USING ERRCODE='P0002'; END IF;
 END IF;
 DELETE FROM public.sales_pricing_profile_attributes WHERE profile_id=r.id AND NOT(attribute_value_id=ANY(p_values));
 INSERT INTO public.sales_pricing_profile_attributes(profile_id,attribute_value_id) SELECT r.id,v FROM (SELECT DISTINCT unnest(p_values) v) x WHERE NOT EXISTS(SELECT 1 FROM public.sales_pricing_profile_attributes WHERE profile_id=r.id AND attribute_value_id=x.v);
 DELETE FROM public.sales_pricing_profile_examples WHERE profile_id=r.id AND NOT(example_id=ANY(p_examples));
 INSERT INTO public.sales_pricing_profile_examples(profile_id,example_id,grade_id) SELECT r.id,v,r.grade_id FROM (SELECT DISTINCT unnest(p_examples) v) x WHERE NOT EXISTS(SELECT 1 FROM public.sales_pricing_profile_examples WHERE profile_id=r.id AND example_id=x.v);
 RETURN to_jsonb(r)||jsonb_build_object('attribute_value_ids',to_jsonb(p_values),'example_ids',to_jsonb(p_examples));
END; $$;
REVOKE ALL ON FUNCTION public.sales_pricing_save_profile(uuid,jsonb,uuid[],uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sales_pricing_save_profile(uuid,jsonb,uuid[],uuid[]) TO service_role;
COMMIT;
