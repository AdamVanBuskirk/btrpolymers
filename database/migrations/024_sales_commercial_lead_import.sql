BEGIN;

-- Preview and import are restricted to the authenticated server. Each
-- row is atomic: master records, account, lead, source and history.
-- Existing records are never updated or reassigned by the importer.
CREATE FUNCTION public.sales_commercial_import_facilities(
  p_actor UUID, p_rows JSONB, p_apply BOOLEAN DEFAULT FALSE
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r JSONB; results JSONB := '[]'::jsonb;
  v_row INTEGER; v_company UUID; v_facility UUID; v_account UUID; v_lead UUID; v_source UUID;
  v_count INTEGER; v_name TEXT; v_city TEXT; v_region TEXT; v_country TEXT; v_phone TEXT;
  v_site TEXT; v_domain TEXT; v_industry TEXT; v_priority TEXT; v_key TEXT;
  v_company_active BOOLEAN; v_facility_active BOOLEAN; v_existing_site TEXT; v_existing_phone TEXT;
  v_reason TEXT; v_created JSONB; v_plan JSONB;
BEGIN
  PERFORM public.sales_commercial_require_lead_manager(p_actor, FALSE);
  IF p_apply IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid import request' USING ERRCODE='23514';
  END IF;
  IF jsonb_array_length(p_rows) < 1 OR jsonb_array_length(p_rows) > (CASE WHEN p_apply THEN 25 ELSE 150 END) THEN
    RAISE EXCEPTION 'Import batch exceeds supported size' USING ERRCODE='23514';
  END IF;
  IF p_apply THEN
    -- Protect identity matching from concurrent master writes. NOWAIT
    -- avoids blocking normal work; the server can safely retry.
    LOCK TABLE public.sales_commercial_companies, public.sales_commercial_facilities IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_row := NULL;
    BEGIN
      v_row := (r->>'row_number')::integer;
      v_company := NULL; v_facility := NULL; v_account := NULL; v_lead := NULL; v_source := NULL;
      v_reason := NULL; v_plan := NULL;
      v_name := btrim(r->>'company'); v_city := btrim(r->>'city'); v_region := upper(btrim(r->>'region'));
      v_country := r->>'country'; v_phone := r->>'phone'; v_site := coalesce(r->>'website','');
      v_industry := r->>'industry'; v_priority := r->>'priority'; v_key := r->>'external_key';
      v_domain := split_part(regexp_replace(lower(v_site),'^https?://(www\.)?',''), '/', 1);
      IF v_row IS NULL OR v_row < 2 OR v_name IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 200
          OR v_city IS NULL OR char_length(v_city) NOT BETWEEN 1 AND 150
          OR v_region IS NULL OR char_length(v_region) NOT BETWEEN 1 AND 100
          OR v_country IS NULL OR v_country NOT IN ('US','CA','MX')
          OR v_phone IS NULL OR v_phone !~ '^([0-9]{10}|\+[0-9]{10,15})$'
          OR v_priority IS NULL OR v_priority NOT IN ('low','normal','high')
          OR v_key IS NULL OR v_key !~ '^pn-facility-v1:[a-f0-9]{64}$'
          OR char_length(v_site)>2048
          OR NOT ((coalesce((r->>'supplier')::boolean,FALSE)) OR (coalesce((r->>'customer')::boolean,FALSE)))
          OR char_length(coalesce(r->>'notes',''))>10000
          OR char_length(coalesce(r->>'source_reference',''))>2000 THEN
        v_reason := 'Invalid normalized row.';
      END IF;
      IF v_reason IS NULL THEN
        SELECT id INTO v_source FROM public.sales_commercial_lead_sources
          WHERE code=r->>'source_code' AND is_active;
        IF v_source IS NULL THEN v_reason := 'Mapped lead source is not active; configure it in Lead Settings.';
        ELSE
          SELECT lead_id INTO v_lead FROM public.sales_commercial_lead_origins
            WHERE source_id=v_source AND external_key=v_key;
          IF v_lead IS NOT NULL THEN v_reason := 'Already imported from this source.'; END IF;
        END IF;
      END IF;
      IF v_reason IS NULL THEN
        -- Exact, case-insensitive, whitespace-normalized names only.
        SELECT count(*) INTO v_count FROM public.sales_commercial_companies c
          WHERE lower(regexp_replace(btrim(c.name),'\s+',' ','g'))=lower(regexp_replace(v_name,'\s+',' ','g'))
            OR (c.legal_name<>'' AND lower(regexp_replace(btrim(c.legal_name),'\s+',' ','g'))=lower(regexp_replace(v_name,'\s+',' ','g')));
        IF v_count>1 THEN v_reason := 'Multiple companies match the name; review manually.';
        ELSIF v_count=1 THEN
          SELECT c.id,c.is_active,c.website INTO v_company,v_company_active,v_existing_site
          FROM public.sales_commercial_companies c
          WHERE lower(regexp_replace(btrim(c.name),'\s+',' ','g'))=lower(regexp_replace(v_name,'\s+',' ','g'))
            OR (c.legal_name<>'' AND lower(regexp_replace(btrim(c.legal_name),'\s+',' ','g'))=lower(regexp_replace(v_name,'\s+',' ','g')));
          IF NOT v_company_active THEN v_reason := 'Matching company is archived.';
          ELSIF v_domain<>'' AND v_existing_site<>'' AND v_domain<>split_part(regexp_replace(lower(v_existing_site),'^https?://(www\.)?',''), '/', 1)
            THEN v_reason := 'Matching company has a different website domain.'; END IF;
        ELSE
          -- A matching domain or phone under a different name is not an
          -- automatic merge. Leave it for a human to resolve.
          IF EXISTS (SELECT 1 FROM public.sales_commercial_companies c WHERE
            (v_domain<>'' AND c.website<>'' AND split_part(regexp_replace(lower(c.website),'^https?://(www\.)?',''), '/',1)=v_domain)
            OR (c.main_phone<>'' AND c.main_phone=v_phone))
            OR EXISTS (SELECT 1 FROM public.sales_commercial_facilities f WHERE f.main_phone<>'' AND f.main_phone=v_phone)
          THEN v_reason := 'Possible existing company under another name (domain or phone match).'; END IF;
        END IF;
      END IF;
      IF v_reason IS NULL AND v_company IS NOT NULL THEN
        SELECT count(*) INTO v_count FROM public.sales_commercial_facilities f
          WHERE f.company_id=v_company AND lower(regexp_replace(btrim(f.city),'\s+',' ','g'))=lower(regexp_replace(v_city,'\s+',' ','g'))
            AND upper(btrim(f.state_region))=v_region AND f.country_code=v_country;
        IF v_count>1 THEN v_reason := 'Multiple facilities match this company and location.';
        ELSIF v_count=1 THEN
          SELECT f.id,f.is_active,f.main_phone INTO v_facility,v_facility_active,v_existing_phone
          FROM public.sales_commercial_facilities f
          WHERE f.company_id=v_company AND lower(regexp_replace(btrim(f.city),'\s+',' ','g'))=lower(regexp_replace(v_city,'\s+',' ','g'))
            AND upper(btrim(f.state_region))=v_region AND f.country_code=v_country;
          IF NOT v_facility_active THEN v_reason := 'Matching facility is archived.';
          ELSIF v_existing_phone<>'' AND regexp_replace(v_existing_phone,'[^0-9+]','','g')<>v_phone
            THEN v_reason := 'Matching facility has a different phone; review manually.'; END IF;
        ELSIF EXISTS (SELECT 1 FROM public.sales_commercial_facilities f
          WHERE f.company_id=v_company AND (lower(f.name)=lower(left(v_city||', '||v_region,200))
            OR (f.main_phone<>'' AND f.main_phone=v_phone)))
          THEN v_reason := 'Possible existing facility with a different location.';
        END IF;
        IF v_reason IS NULL AND v_facility IS NOT NULL THEN
          SELECT a.id INTO v_account FROM public.sales_commercial_accounts a WHERE a.facility_id=v_facility;
          IF v_account IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM public.sales_commercial_accounts a WHERE a.id=v_account AND NOT a.is_active)
              THEN v_reason := 'Matching account scope is archived.';
            ELSE
              SELECT l.id INTO v_lead FROM public.sales_commercial_leads l WHERE l.account_id=v_account;
              IF v_lead IS NOT NULL THEN v_reason := 'Lead already exists for this facility.'; END IF;
            END IF;
          END IF;
        END IF;
      END IF;
      IF v_reason IS NULL AND v_company IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.sales_commercial_accounts a WHERE a.company_id=v_company AND a.is_active
          AND (a.facility_id IS NULL OR a.facility_id=v_facility)
          AND (EXISTS (SELECT 1 FROM public.sales_commercial_account_ownership o WHERE o.account_id=a.id AND o.ended_at IS NULL)
            OR EXISTS (SELECT 1 FROM public.sales_commercial_relationships rel WHERE rel.account_id=a.id AND rel.is_active))
      ) THEN v_reason := 'An existing commercial relationship or owner needs review before outreach.'; END IF;
      IF v_reason IS NULL AND v_industry IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.sales_commercial_industries WHERE name=v_industry AND is_active
      ) THEN v_industry := NULL; END IF;
      IF v_reason IS NULL THEN
        v_plan := jsonb_build_object('company_id',v_company,'facility_id',v_facility,'account_id',v_account,
          'industry',v_industry,'source_id',v_source);
        IF p_apply THEN
          -- An existing match chosen in preview must still match. A
          -- newly created company may safely be reused by a later row
          -- from the same batch/file if its identity still matches.
          IF jsonb_typeof(r->'expected') IS DISTINCT FROM 'object'
             OR (r->'expected'->>'company_id' IS NOT NULL AND r->'expected'->>'company_id' IS DISTINCT FROM v_company::text)
             OR (r->'expected'->>'facility_id' IS NOT NULL AND r->'expected'->>'facility_id' IS DISTINCT FROM v_facility::text)
             OR (r->'expected'->>'account_id' IS NOT NULL AND r->'expected'->>'account_id' IS DISTINCT FROM v_account::text)
             OR r->'expected'->>'source_id' IS DISTINCT FROM v_source::text
             OR r->'expected'->>'industry' IS DISTINCT FROM v_industry
             THEN v_reason := 'Match or configuration changed since preview. Preview again.';
          END IF;
          IF v_reason IS NULL THEN
            IF v_company IS NULL THEN
              INSERT INTO public.sales_commercial_companies(name,website,industry,created_by,updated_by)
              VALUES(v_name,v_site,v_industry,p_actor,p_actor) RETURNING id INTO v_company;
            END IF;
            IF v_facility IS NULL THEN
              INSERT INTO public.sales_commercial_facilities(company_id,name,city,state_region,country_code,main_phone,created_by,updated_by)
              VALUES(v_company,left(v_city||', '||v_region,200),v_city,v_region,v_country,v_phone,p_actor,p_actor)
              RETURNING id INTO v_facility;
            END IF;
            IF v_account IS NULL THEN
              INSERT INTO public.sales_commercial_accounts(company_id,facility_id,created_by,updated_by)
              VALUES(v_company,v_facility,p_actor,p_actor) ON CONFLICT DO NOTHING RETURNING id INTO v_account;
              IF v_account IS NULL THEN SELECT id INTO v_account FROM public.sales_commercial_accounts WHERE facility_id=v_facility; END IF;
            END IF;
            v_created := public.sales_commercial_create_lead(v_account,v_source,p_actor,
              (r->>'supplier')::boolean,(r->>'customer')::boolean,v_priority,r->>'notes',v_key,r->>'source_reference');
            v_lead := (v_created->>'id')::uuid;
          END IF;
        END IF;
      END IF;
      results := results || jsonb_build_array(jsonb_build_object('row_number',v_row,
        'status',CASE WHEN v_reason IS NOT NULL THEN 'review' WHEN p_apply THEN 'imported' ELSE 'ready' END,
        'message',coalesce(v_reason,CASE WHEN p_apply THEN 'Created available facility lead.' WHEN v_facility IS NOT NULL THEN 'Reuse existing facility.' WHEN v_company IS NOT NULL THEN 'Add facility to existing company.' ELSE 'Create company and facility.' END),
        'plan',v_plan,'lead_id',v_lead));
    EXCEPTION WHEN OTHERS THEN
      -- Subtransaction rolls back every write for the failed row.
      results := results || jsonb_build_array(jsonb_build_object('row_number',v_row,'status','review',
        'message',CASE WHEN SQLSTATE='23505' THEN 'Duplicate created concurrently; preview again.' ELSE 'Row could not be completed (database code '||SQLSTATE||'); review and retry.' END));
    END;
  END LOOP;
  RETURN results;
END;
$$;

REVOKE ALL ON FUNCTION public.sales_commercial_import_facilities(UUID,JSONB,BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_commercial_import_facilities(UUID,JSONB,BOOLEAN) TO service_role;
COMMIT;
