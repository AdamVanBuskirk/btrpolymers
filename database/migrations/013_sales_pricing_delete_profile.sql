BEGIN;
CREATE FUNCTION public.sales_pricing_delete_profile(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.sales_pricing_profiles WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found' USING ERRCODE='P0002'; END IF;
 IF EXISTS(SELECT 1 FROM public.sales_pricing_guidance WHERE profile_id=p_id) OR EXISTS(SELECT 1 FROM public.sales_pricing_observations WHERE profile_id=p_id) THEN RAISE EXCEPTION 'Profile has pricing history' USING ERRCODE='23503'; END IF;
 DELETE FROM public.sales_pricing_profile_attributes WHERE profile_id=p_id;
 DELETE FROM public.sales_pricing_profile_examples WHERE profile_id=p_id;
 DELETE FROM public.sales_pricing_profiles WHERE id=p_id;
END; $$;
REVOKE ALL ON FUNCTION public.sales_pricing_delete_profile(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sales_pricing_delete_profile(uuid) TO service_role;
COMMIT;
