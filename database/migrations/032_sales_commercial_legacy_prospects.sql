BEGIN;
-- Phase 7B: controlled imports only. No business data is created by this migration.
INSERT INTO public.sales_commercial_lead_sources(code,name,description)
VALUES ('legacy_prospect_list','Legacy Prospect List','Reviewed migration from the historical BDR worksheets')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.sales_commercial_legacy_prospect_snapshots (
 lead_id UUID PRIMARY KEY REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
 source_key TEXT UNIQUE NOT NULL CHECK(source_key ~ '^legacy-prospect-v1:[a-f0-9]{32}$'),
 source_kind TEXT NOT NULL CHECK(source_kind IN ('bdr_supplier','bdr_customer')),
 source_worksheet TEXT NOT NULL CHECK(char_length(source_worksheet) BETWEEN 1 AND 200),
 source_filename TEXT NOT NULL CHECK(char_length(source_filename) BETWEEN 1 AND 300),
 source_record INTEGER NOT NULL CHECK(source_record BETWEEN 2 AND 20000),
 snapshot_on DATE NOT NULL,
 milestone_rank INTEGER NOT NULL CHECK(milestone_rank BETWEEN 0 AND 3),
 imported_status TEXT NOT NULL CHECK(imported_status IN ('assigned','on_hold','disqualified')),
 imported_owner_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 imported_contact_id UUID REFERENCES public.sales_commercial_contacts(id) ON DELETE RESTRICT,
 contact_action TEXT NOT NULL CHECK(contact_action IN ('not_requested','missing_or_invalid','duplicate_review','created')),
 callback_on DATE,
 review_on DATE,
 reviewer_note TEXT NOT NULL DEFAULT '' CHECK(char_length(reviewer_note)<=4000),
 legacy_values JSONB NOT NULL CHECK(jsonb_typeof(legacy_values)='object'),
 raw_cells JSONB NOT NULL CHECK(jsonb_typeof(raw_cells)='array' AND jsonb_array_length(raw_cells)<=160),
 imported_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 imported_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 CHECK((imported_status='assigned')=(imported_owner_id IS NOT NULL)),
 CHECK((imported_status='assigned')=(callback_on IS NOT NULL)),
 CHECK((contact_action='created')=(imported_contact_id IS NOT NULL)),
 CHECK(octet_length(raw_cells::text)<=500000)
);
ALTER TABLE public.sales_commercial_legacy_prospect_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_commercial_legacy_prospect_snapshots FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.sales_commercial_legacy_prospect_snapshots TO service_role;

-- Shared identity normalization, not fuzzy matching. No automatic alias merges.
CREATE FUNCTION public.sales_commercial_legacy_normalized(v TEXT) RETURNS TEXT
 LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT lower(regexp_replace(btrim(v),'\s+',' ','g'))
$$;
CREATE FUNCTION public.sales_commercial_legacy_phone(v TEXT) RETURNS TEXT
 LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT CASE WHEN d ~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' THEN d WHEN d ~ '^1[2-9][0-9]{2}[2-9][0-9]{6}$' THEN right(d,10) ELSE '' END
 FROM (SELECT regexp_replace(v,'[^0-9]','','g') d) q
$$;
CREATE FUNCTION public.sales_commercial_legacy_domain(v TEXT) RETURNS TEXT
 LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT split_part(regexp_replace(lower(btrim(v)),'^https?://(www\.)?',''),'/',1)
$$;
CREATE FUNCTION public.sales_commercial_legacy_alias(v TEXT) RETURNS TEXT
 LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT btrim(regexp_replace(regexp_replace(lower(btrim(v)),'[^a-z0-9]+',' ','g'),'\s+(llc|inc|incorporated|corp|corporation|ltd|limited|co|company)\s*$',''))
$$;

CREATE FUNCTION public.sales_commercial_legacy_state(v TEXT) RETURNS TEXT
 LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT CASE public.sales_commercial_legacy_normalized(v)
 WHEN 'alabama' THEN 'AL'
 WHEN 'al' THEN 'AL'
 WHEN 'alaska' THEN 'AK'
 WHEN 'ak' THEN 'AK'
 WHEN 'arizona' THEN 'AZ'
 WHEN 'az' THEN 'AZ'
 WHEN 'arkansas' THEN 'AR'
 WHEN 'ar' THEN 'AR'
 WHEN 'california' THEN 'CA'
 WHEN 'ca' THEN 'CA'
 WHEN 'colorado' THEN 'CO'
 WHEN 'co' THEN 'CO'
 WHEN 'connecticut' THEN 'CT'
 WHEN 'ct' THEN 'CT'
 WHEN 'delaware' THEN 'DE'
 WHEN 'de' THEN 'DE'
 WHEN 'florida' THEN 'FL'
 WHEN 'fl' THEN 'FL'
 WHEN 'georgia' THEN 'GA'
 WHEN 'ga' THEN 'GA'
 WHEN 'hawaii' THEN 'HI'
 WHEN 'hi' THEN 'HI'
 WHEN 'idaho' THEN 'ID'
 WHEN 'id' THEN 'ID'
 WHEN 'illinois' THEN 'IL'
 WHEN 'il' THEN 'IL'
 WHEN 'indiana' THEN 'IN'
 WHEN 'in' THEN 'IN'
 WHEN 'iowa' THEN 'IA'
 WHEN 'ia' THEN 'IA'
 WHEN 'kansas' THEN 'KS'
 WHEN 'ks' THEN 'KS'
 WHEN 'kentucky' THEN 'KY'
 WHEN 'ky' THEN 'KY'
 WHEN 'louisiana' THEN 'LA'
 WHEN 'la' THEN 'LA'
 WHEN 'maine' THEN 'ME'
 WHEN 'me' THEN 'ME'
 WHEN 'maryland' THEN 'MD'
 WHEN 'md' THEN 'MD'
 WHEN 'massachusetts' THEN 'MA'
 WHEN 'ma' THEN 'MA'
 WHEN 'michigan' THEN 'MI'
 WHEN 'mi' THEN 'MI'
 WHEN 'minnesota' THEN 'MN'
 WHEN 'mn' THEN 'MN'
 WHEN 'mississippi' THEN 'MS'
 WHEN 'ms' THEN 'MS'
 WHEN 'missouri' THEN 'MO'
 WHEN 'mo' THEN 'MO'
 WHEN 'montana' THEN 'MT'
 WHEN 'mt' THEN 'MT'
 WHEN 'nebraska' THEN 'NE'
 WHEN 'ne' THEN 'NE'
 WHEN 'nevada' THEN 'NV'
 WHEN 'nv' THEN 'NV'
 WHEN 'new hampshire' THEN 'NH'
 WHEN 'nh' THEN 'NH'
 WHEN 'new jersey' THEN 'NJ'
 WHEN 'nj' THEN 'NJ'
 WHEN 'new mexico' THEN 'NM'
 WHEN 'nm' THEN 'NM'
 WHEN 'new york' THEN 'NY'
 WHEN 'ny' THEN 'NY'
 WHEN 'north carolina' THEN 'NC'
 WHEN 'nc' THEN 'NC'
 WHEN 'north dakota' THEN 'ND'
 WHEN 'nd' THEN 'ND'
 WHEN 'ohio' THEN 'OH'
 WHEN 'oh' THEN 'OH'
 WHEN 'oklahoma' THEN 'OK'
 WHEN 'ok' THEN 'OK'
 WHEN 'oregon' THEN 'OR'
 WHEN 'or' THEN 'OR'
 WHEN 'pennsylvania' THEN 'PA'
 WHEN 'pa' THEN 'PA'
 WHEN 'rhode island' THEN 'RI'
 WHEN 'ri' THEN 'RI'
 WHEN 'south carolina' THEN 'SC'
 WHEN 'sc' THEN 'SC'
 WHEN 'south dakota' THEN 'SD'
 WHEN 'sd' THEN 'SD'
 WHEN 'tennessee' THEN 'TN'
 WHEN 'tn' THEN 'TN'
 WHEN 'texas' THEN 'TX'
 WHEN 'tx' THEN 'TX'
 WHEN 'utah' THEN 'UT'
 WHEN 'ut' THEN 'UT'
 WHEN 'vermont' THEN 'VT'
 WHEN 'vt' THEN 'VT'
 WHEN 'virginia' THEN 'VA'
 WHEN 'va' THEN 'VA'
 WHEN 'washington' THEN 'WA'
 WHEN 'wa' THEN 'WA'
 WHEN 'west virginia' THEN 'WV'
 WHEN 'wv' THEN 'WV'
 WHEN 'wisconsin' THEN 'WI'
 WHEN 'wi' THEN 'WI'
 WHEN 'wyoming' THEN 'WY'
 WHEN 'wy' THEN 'WY'
 WHEN 'district of columbia' THEN 'DC'
 WHEN 'dc' THEN 'DC'
 ELSE '' END
$$;

CREATE FUNCTION public.sales_commercial_import_legacy_prospects(p_actor UUID,p_rows JSONB,p_apply BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 r JSONB; results JSONB:='[]'::JSONB; today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
BEGIN
 -- Defense in depth: even service-role callers must supply an active admin.
 PERFORM 1 FROM public.sales_users WHERE id=p_actor AND is_active AND role='admin' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_apply IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR
    jsonb_array_length(p_rows) NOT BETWEEN 1 AND (CASE WHEN p_apply THEN 15 ELSE 50 END) THEN
   RAISE EXCEPTION 'Invalid import batch' USING ERRCODE='23514';
 END IF;
 IF p_apply THEN
   -- Serialize identity/ownership/lead/pipeline writes during a short batch.
   -- NOWAIT avoids waiting behind normal users; preview and retry instead.
   LOCK TABLE public.sales_commercial_companies,public.sales_commercial_facilities,
     public.sales_commercial_accounts,public.sales_commercial_account_ownership,
     public.sales_commercial_relationships,public.sales_commercial_leads,
     public.sales_commercial_handoffs,public.sales_commercial_targets,
     public.sales_commercial_opportunities,public.sales_commercial_contacts,
     public.sales_commercial_contact_facilities IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  DECLARE
   c public.sales_commercial_companies%ROWTYPE; f public.sales_commercial_facilities%ROWTYPE;
   a public.sales_commercial_accounts%ROWTYPE; l public.sales_commercial_leads%ROWTYPE;
   old_snapshot public.sales_commercial_legacy_prospect_snapshots%ROWTYPE;
   v_key TEXT:=r->>'key'; v_scope_key TEXT; v_name TEXT:=btrim(r->>'company'); v_city TEXT:=btrim(r->>'city');
   v_state TEXT:=r->>'state'; v_phone TEXT:=coalesce(r->>'phone',''); v_website TEXT:=coalesce(r->>'website','');
   v_status TEXT:=r->>'status'; v_priority TEXT:=r->>'priority'; v_kind TEXT:=r->>'kind';
   v_owner UUID; v_reason_id UUID; v_source UUID; v_assignment UUID; v_contact UUID; v_dm UUID;
   v_snapshot DATE; v_callback DATE; v_review DATE; v_rank INTEGER; v_record INTEGER;
   v_count INTEGER; v_reason TEXT; v_plan JSONB; v_lead JSONB; v_industry TEXT; v_action TEXT:='not_requested';
   v_contact_name TEXT:=coalesce(r->>'contact',''); v_email TEXT:=coalesce(r->>'contact_email','');
   v_contact_phone TEXT:=coalesce(r->>'contact_phone',''); v_contact_digits TEXT;
   v_phone_action TEXT:='none'; v_reference TEXT; v_materials JSONB:='[]'::JSONB; v_qnotes TEXT; v_fingerprint TEXT;
  BEGIN
   v_owner:=(r->>'owner_id')::UUID; v_reason_id:=(r->>'reason_id')::UUID;
   v_snapshot:=(r->>'snapshot_on')::DATE; v_callback:=(r->>'callback_on')::DATE; v_review:=(r->>'review_on')::DATE;
   v_rank:=(r->>'milestone_rank')::INTEGER; v_record:=(r->>'record')::INTEGER;
   IF v_key IS NULL OR v_key !~ '^[A-Za-z0-9:_-]{1,100}$' OR
     coalesce(char_length(v_name),0) NOT BETWEEN 1 AND 200 OR coalesce(char_length(v_city),0) NOT BETWEEN 1 AND 150 OR
     v_state IS NULL OR v_state NOT IN ('AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC') OR
     v_kind IS NULL OR v_kind NOT IN ('bdr_supplier','bdr_customer') OR
     v_status IS NULL OR v_status NOT IN ('assigned','on_hold','disqualified') OR
     v_priority IS NULL OR v_priority NOT IN ('low','normal','high') OR
     v_phone !~ '^([2-9][0-9]{2}[2-9][0-9]{6})?$' OR char_length(v_website)>2048 OR (v_website<>'' AND v_website !~ '^https?://') OR
     (v_status='assigned')<>(v_owner IS NOT NULL) OR (v_status='assigned')<>(v_callback IS NOT NULL) OR
     (v_status<>'assigned')<>(v_reason_id IS NOT NULL) OR (v_status<>'on_hold' AND v_review IS NOT NULL) OR
     v_snapshot IS NULL OR v_snapshot<DATE '1900-01-01' OR v_snapshot>today OR
     (v_callback IS NOT NULL AND v_callback NOT BETWEEN DATE '1900-01-01' AND DATE '2100-12-31') OR
     (v_review IS NOT NULL AND v_review NOT BETWEEN DATE '1900-01-01' AND DATE '2100-12-31') OR
     v_rank IS NULL OR v_rank NOT BETWEEN 0 AND 3 OR v_record IS NULL OR v_record NOT BETWEEN 2 AND 20000 OR
     coalesce(char_length(r->>'worksheet'),0) NOT BETWEEN 1 AND 200 OR coalesce(char_length(r->>'filename'),0) NOT BETWEEN 1 AND 300 OR
     jsonb_typeof(r->'legacy_values') IS DISTINCT FROM 'object' OR jsonb_typeof(r->'raw') IS DISTINCT FROM 'array' OR
     jsonb_array_length(r->'raw')>160 OR octet_length((r->'raw')::text)>500000 OR
     char_length(coalesce(r->>'notes',''))>10000 OR char_length(coalesce(r->>'reviewer_note',''))>4000 OR
     char_length(v_contact_name)>200 OR char_length(v_email)>320 OR char_length(v_contact_phone)>80 OR
     char_length(coalesce(r->>'contact_title',''))>200 OR char_length(coalesce(r->>'material',''))>2000 OR char_length(coalesce(r->>'frequency',''))>2000
   THEN v_reason:='Invalid normalized prospect row.'; END IF;
   -- Protect against mistaken source status even if an admin calls the API directly.
   IF v_reason IS NULL AND (
      lower(coalesce(r->'legacy_values'->>'priority',''))='ae taken over' OR
      lower(coalesce(r->'legacy_values'->>'progress','')) ~ 'warm transferred|appointment set' OR
      EXISTS(SELECT 1 FROM jsonb_array_elements(r->'raw') AS x(cell)
       WHERE public.sales_commercial_legacy_normalized(x.cell->>'header') IN ('transferred?','appointment set?','apointment set?')
         AND public.sales_commercial_legacy_normalized(x.cell->>'value') IN ('yes','true','1','checked'))
   ) THEN v_reason:='AE handoff evidence cannot return to BDR outreach.'; END IF;

   v_scope_key:='legacy-prospect-v1:'||md5(public.sales_commercial_legacy_normalized(v_name)||'|'||public.sales_commercial_legacy_normalized(v_city)||'|'||v_state);
   IF v_reason IS NULL THEN
    SELECT * INTO old_snapshot FROM public.sales_commercial_legacy_prospect_snapshots WHERE source_key=v_scope_key;
    IF FOUND THEN
     results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status','already_imported','message','A legacy snapshot already exists. No records changed.','lead_id',old_snapshot.lead_id));
     CONTINUE;
    END IF;
    SELECT id INTO v_source FROM public.sales_commercial_lead_sources WHERE code='legacy_prospect_list' AND is_active FOR SHARE;
    IF v_source IS NULL THEN v_reason:='Activate the Legacy Prospect List source in Lead Settings.'; END IF;
   END IF;
   IF v_reason IS NULL AND v_status='assigned' THEN
    PERFORM 1 FROM public.sales_users u JOIN public.sales_commercial_user_roles ur ON ur.user_id=u.id
    WHERE u.id=v_owner AND u.is_active AND ur.role_code='bdr' AND ur.is_active FOR SHARE OF u,ur;
    IF NOT FOUND THEN v_reason:='Select an active BDR owner.'; END IF;
   ELSIF v_reason IS NULL THEN
    PERFORM 1 FROM public.sales_commercial_lead_reasons WHERE id=v_reason_id AND disposition=v_status AND is_active FOR SHARE;
    IF NOT FOUND THEN v_reason:='Select an active reason for this disposition.'; END IF;
   END IF;
   IF v_reason IS NULL THEN
    SELECT count(*) INTO v_count FROM public.sales_commercial_companies x
     WHERE public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_name);
    IF v_count>1 THEN v_reason:='Multiple companies match the name.';
    ELSIF v_count=1 THEN
     SELECT * INTO c FROM public.sales_commercial_companies x
      WHERE public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_name);
     IF NOT c.is_active THEN v_reason:='Matching company is archived.';
     ELSIF v_website<>'' AND c.website<>'' AND public.sales_commercial_legacy_domain(v_website)<>public.sales_commercial_legacy_domain(c.website)
     THEN v_reason:='Matching company has a different website domain.'; END IF;
    ELSE
     IF EXISTS(SELECT 1 FROM public.sales_commercial_companies x WHERE
        public.sales_commercial_legacy_alias(x.name)=public.sales_commercial_legacy_alias(v_name)
        OR (x.legal_name<>'' AND public.sales_commercial_legacy_normalized(x.legal_name)=public.sales_commercial_legacy_normalized(v_name))
        OR (v_phone<>'' AND public.sales_commercial_legacy_phone(x.main_phone)=v_phone)
        OR (v_website<>'' AND x.website<>'' AND public.sales_commercial_legacy_domain(x.website)=public.sales_commercial_legacy_domain(v_website)))
        OR EXISTS(SELECT 1 FROM public.sales_commercial_facilities x WHERE v_phone<>'' AND public.sales_commercial_legacy_phone(x.main_phone)=v_phone)
     THEN v_reason:='Possible existing company under another name, phone or website. Resolve manually.'; END IF;
    END IF;
   END IF;
   IF v_reason IS NULL AND c.id IS NOT NULL THEN
    SELECT count(*) INTO v_count FROM public.sales_commercial_facilities x WHERE x.company_id=c.id AND x.country_code='US'
      AND public.sales_commercial_legacy_normalized(x.city)=public.sales_commercial_legacy_normalized(v_city) AND public.sales_commercial_legacy_state(x.state_region)=v_state;
    IF v_count>1 THEN v_reason:='Multiple facilities match this company and location.';
    ELSIF v_count=1 THEN
     SELECT * INTO f FROM public.sales_commercial_facilities x WHERE x.company_id=c.id AND x.country_code='US'
      AND public.sales_commercial_legacy_normalized(x.city)=public.sales_commercial_legacy_normalized(v_city) AND public.sales_commercial_legacy_state(x.state_region)=v_state;
     IF NOT f.is_active THEN v_reason:='Matching facility is archived.';
     ELSIF v_phone<>'' AND f.main_phone<>'' AND public.sales_commercial_legacy_phone(f.main_phone)<>v_phone THEN v_reason:='Existing facility telephone differs. Resolve manually.'; END IF;
    ELSIF EXISTS(SELECT 1 FROM public.sales_commercial_facilities x WHERE x.company_id=c.id AND
       (public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_city||', '||v_state)
       OR (v_phone<>'' AND public.sales_commercial_legacy_phone(x.main_phone)=v_phone)))
    THEN v_reason:='Possible existing plant with different location or state format. Resolve manually.';
    END IF;
    IF v_reason IS NULL AND f.id IS NOT NULL THEN
     SELECT * INTO a FROM public.sales_commercial_accounts x WHERE x.facility_id=f.id;
     IF a.id IS NOT NULL AND NOT a.is_active THEN v_reason:='Matching account scope is archived.'; END IF;
     IF v_reason IS NULL AND a.id IS NOT NULL THEN
      SELECT * INTO l FROM public.sales_commercial_leads x WHERE x.account_id=a.id;
      IF l.id IS NOT NULL THEN
       SELECT * INTO old_snapshot FROM public.sales_commercial_legacy_prospect_snapshots WHERE lead_id=l.id;
       IF FOUND THEN
        results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status','already_imported','message','This account already has a legacy snapshot. No records changed.','lead_id',l.id));
        CONTINUE;
       END IF;
       IF l.status<>'available' OR EXISTS(SELECT 1 FROM public.sales_commercial_lead_assignments x WHERE x.lead_id=l.id)
        OR EXISTS(SELECT 1 FROM public.sales_commercial_prospect_activities x WHERE x.lead_id=l.id)
        OR EXISTS(SELECT 1 FROM public.sales_commercial_lead_events x WHERE x.lead_id=l.id AND x.event_type<>'created')
        OR EXISTS(SELECT 1 FROM public.sales_commercial_prospect_qualifications x WHERE x.lead_id=l.id)
        OR EXISTS(SELECT 1 FROM public.sales_commercial_lead_projects x WHERE x.lead_id=l.id)
       THEN v_reason:='Existing lead has a disposition, assignment, project or work history. No overwrite is allowed.'; END IF;
      END IF;
     END IF;
    END IF;
    IF v_reason IS NULL AND EXISTS(
     SELECT 1 FROM public.sales_commercial_accounts x WHERE x.company_id=c.id AND (x.facility_id IS NULL OR x.facility_id=f.id)
      AND (EXISTS(SELECT 1 FROM public.sales_commercial_account_ownership o WHERE o.account_id=x.id AND o.ended_at IS NULL)
      OR EXISTS(SELECT 1 FROM public.sales_commercial_relationships o WHERE o.account_id=x.id AND o.is_active)
      OR (x.facility_id IS NULL AND EXISTS(SELECT 1 FROM public.sales_commercial_leads o WHERE o.account_id=x.id AND o.status<>'available'))
      OR EXISTS(SELECT 1 FROM public.sales_commercial_handoffs o WHERE o.account_id=x.id)
      OR EXISTS(SELECT 1 FROM public.sales_commercial_targets o WHERE o.account_id=x.id)
      OR EXISTS(SELECT 1 FROM public.sales_commercial_opportunities o WHERE o.account_id=x.id))
    ) THEN v_reason:='Existing corporate/facility relationship, owner or AE history. Resolve outside this importer.'; END IF;
   END IF;
   IF v_reason IS NULL AND v_status='assigned' THEN
     IF f.id IS NOT NULL AND btrim(f.main_phone)<>'' AND public.sales_commercial_legacy_phone(f.main_phone)='' THEN
      v_reason:='Existing facility telephone is unusable. Correct it manually.';
     ELSIF v_phone='' AND public.sales_commercial_legacy_phone(coalesce(f.main_phone,''))='' AND public.sales_commercial_legacy_phone(coalesce(c.main_phone,''))='' THEN
      v_reason:='Assigned prospects require a usable company/facility telephone.';
     ELSIF f.id IS NOT NULL AND btrim(f.main_phone)='' AND v_phone<>'' THEN
      v_phone_action:='fill_blank';
     END IF;
    END IF;
   IF v_reason IS NULL THEN
    SELECT name INTO v_industry FROM public.sales_commercial_industries WHERE is_active AND lower(btrim(name))=lower(btrim(coalesce(r->>'industry',''))) LIMIT 1;
    IF coalesce((r->>'contact_requested')::BOOLEAN,FALSE) AND v_status='assigned' THEN
     IF v_contact_name='' THEN v_action:='missing_or_invalid';
     ELSE
      v_contact_digits:=regexp_replace(v_contact_phone,'[^0-9]','','g');
      IF c.id IS NOT NULL AND EXISTS(SELECT 1 FROM public.sales_commercial_contacts x WHERE x.company_id=c.id AND
        (public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_contact_name)
        OR (v_email<>'' AND lower(btrim(x.email))=lower(v_email))
        OR (v_contact_digits<>'' AND v_contact_digits IN (regexp_replace(x.direct_phone,'[^0-9]','','g'),regexp_replace(x.mobile_phone,'[^0-9]','','g')))))
      THEN v_action:='duplicate_review'; ELSE v_action:='created'; END IF;
     END IF;
    END IF;
    v_fingerprint:=md5(((r-'expected')-'key')::text);
    v_plan:=jsonb_build_object('company_id',c.id,'facility_id',f.id,'account_id',a.id,'lead_id',l.id,'lead_version',l.version,
     'source_id',v_source,'reason_id',v_reason_id,'owner_id',v_owner,'status',v_status,'callback_on',v_callback,'review_on',v_review,
     'contact_action',v_action,'facility_phone_action',v_phone_action,'industry',v_industry,'fingerprint',v_fingerprint);
    -- Repeat exact matches and validate the same normalized data/review settings.
    -- A new company created by another row may require a fresh preview.
    IF p_apply AND r->'expected' IS DISTINCT FROM v_plan THEN v_reason:='Identity, source fields or import configuration changed. Run preflight again.'; END IF;
   END IF;
   IF v_reason IS NULL AND p_apply THEN
    v_reference:=left((r->>'worksheet')||' · CSV record '||v_record::TEXT||' · snapshot '||v_snapshot::TEXT,2000);
    IF c.id IS NULL THEN
     INSERT INTO public.sales_commercial_companies(name,website,industry,created_by,updated_by)
     VALUES(v_name,v_website,v_industry,p_actor,p_actor) RETURNING * INTO c;
    END IF;
    IF f.id IS NULL THEN
     INSERT INTO public.sales_commercial_facilities(company_id,name,city,state_region,country_code,main_phone,created_by,updated_by)
     VALUES(c.id,left(v_city||', '||v_state,200),v_city,v_state,'US',v_phone,p_actor,p_actor) RETURNING * INTO f;
    ELSIF v_phone_action='fill_blank' THEN
     UPDATE public.sales_commercial_facilities SET main_phone=v_phone,updated_by=p_actor WHERE id=f.id AND btrim(main_phone)='' RETURNING * INTO f;
    END IF;
    IF a.id IS NULL THEN
     INSERT INTO public.sales_commercial_accounts(company_id,facility_id,created_by,updated_by)
     VALUES(c.id,f.id,p_actor,p_actor) RETURNING * INTO a;
    END IF;
    IF l.id IS NULL THEN
     v_lead:=public.sales_commercial_create_lead(a.id,v_source,p_actor,v_kind='bdr_supplier',v_kind='bdr_customer',
      v_priority,coalesce(r->>'notes',''),v_scope_key,v_reference);
     SELECT * INTO l FROM public.sales_commercial_leads WHERE id=(v_lead->>'id')::UUID;
    ELSE
     -- Preserve existing notes and interest, explicitly add the reviewed source intent.
     v_lead:=public.sales_commercial_edit_lead(l.id,p_actor,l.version,l.supplier_interest OR v_kind='bdr_supplier',
      l.customer_interest OR v_kind='bdr_customer',v_priority,l.notes);
     SELECT * INTO l FROM public.sales_commercial_leads WHERE id=(v_lead->>'id')::UUID;
     PERFORM public.sales_commercial_add_lead_origin(l.id,v_source,p_actor,v_scope_key,v_reference);
    END IF;
    v_lead:=public.sales_commercial_transition_lead(l.id,p_actor,l.version,v_status,v_owner,v_reason_id,
      left('Reviewed legacy migration · '||coalesce(r->>'reviewer_note',''),2000),v_review);
    IF v_status='assigned' THEN
     SELECT id INTO v_assignment FROM public.sales_commercial_lead_assignments WHERE lead_id=l.id AND ended_at IS NULL;
     IF v_assignment IS NULL THEN RAISE EXCEPTION 'Assignment unavailable' USING ERRCODE='23514'; END IF;
     -- The actual import-time schedule event may have an overdue date from the legacy sheet.
     INSERT INTO public.sales_commercial_prospect_followups(id,lead_id,assignment_id,actor_user_id,next_call_on,reason)
     VALUES(gen_random_uuid(),l.id,v_assignment,p_actor,v_callback,'Initial callback from reviewed legacy migration');
     IF v_action='created' THEN
      INSERT INTO public.sales_commercial_contacts(company_id,name,job_title,email,direct_phone,created_by,updated_by)
      VALUES(c.id,v_contact_name,coalesce(r->>'contact_title',''),v_email,v_contact_phone,p_actor,p_actor) RETURNING id INTO v_contact;
      INSERT INTO public.sales_commercial_contact_facilities(contact_id,facility_id,company_id,created_by,updated_by)
      VALUES(v_contact,f.id,c.id,p_actor,p_actor);
      IF coalesce((r->>'decision_maker')::BOOLEAN,FALSE) THEN v_dm:=v_contact; END IF;
     END IF;
     IF coalesce(r->>'material','')<>'' OR coalesce(r->>'frequency','')<>'' OR coalesce(r->>'weight','')<>'' OR coalesce(r->>'volume','')<>'' THEN
      v_materials:=jsonb_build_array(jsonb_build_object('direction',CASE WHEN v_kind='bdr_supplier' THEN 'supplier' ELSE 'customer' END,
       'material',coalesce(r->>'material',''),'grade_id',NULL,'load_frequency',coalesce(r->>'frequency',''),'average_load_lbs',NULL,'monthly_lbs',NULL,
       'notes',left(concat_ws(E'\n','Imported draft; confirm material and units.',CASE WHEN coalesce(r->>'weight','')<>'' THEN 'Legacy load weight: '||(r->>'weight') END,CASE WHEN coalesce(r->>'volume','')<>'' THEN 'Legacy monthly capacity: '||(r->>'volume') END),2000)));
     END IF;
     IF v_dm IS NOT NULL OR jsonb_array_length(v_materials)>0 THEN
      INSERT INTO public.sales_commercial_prospect_qualifications(lead_id,revision,assignment_id,decision_maker_id,notes,materials,actor_user_id)
      VALUES(l.id,1,v_assignment,v_dm,'Imported legacy draft; verify before handoff.',v_materials,p_actor);
     END IF;
    END IF;
    INSERT INTO public.sales_commercial_legacy_prospect_snapshots(lead_id,source_key,source_kind,source_worksheet,source_filename,
     source_record,snapshot_on,milestone_rank,imported_status,imported_owner_id,imported_contact_id,contact_action,callback_on,review_on,
     reviewer_note,legacy_values,raw_cells,imported_by)
    VALUES(l.id,v_scope_key,v_kind,r->>'worksheet',r->>'filename',v_record,v_snapshot,v_rank,v_status,v_owner,v_contact,v_action,v_callback,v_review,
     coalesce(r->>'reviewer_note',''),r->'legacy_values',r->'raw',p_actor);
   END IF;
   results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status',CASE WHEN v_reason IS NOT NULL THEN 'review' WHEN p_apply THEN 'imported' ELSE 'ready' END,
    'message',coalesce(v_reason,CASE WHEN p_apply THEN 'Imported reviewed prospect.' WHEN l.id IS NOT NULL THEN 'Reuse untouched available lead.' WHEN a.id IS NOT NULL THEN 'Create lead on existing account.' WHEN f.id IS NOT NULL THEN 'Create account and lead on existing facility.' WHEN c.id IS NOT NULL THEN 'Create facility, account and lead.' ELSE 'Create company, facility, account and lead.' END),
    'plan',v_plan,'lead_id',l.id));
  EXCEPTION WHEN OTHERS THEN
   -- Each row is a subtransaction. A failed row never leaves a partial lead, assignment, contact or snapshot.
   results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status','review','message',
    CASE WHEN SQLSTATE IN ('23505','40001','55P03','40P01') THEN 'Concurrent or duplicate change. Run preflight again.' ELSE 'Row not imported (database code '||SQLSTATE||'). Review and retry.' END));
  END;
 END LOOP;
 RETURN results;
END;
$$;
REVOKE ALL ON FUNCTION public.sales_commercial_import_legacy_prospects(UUID,JSONB,BOOLEAN) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_import_legacy_prospects(UUID,JSONB,BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_legacy_normalized(TEXT),public.sales_commercial_legacy_phone(TEXT),public.sales_commercial_legacy_domain(TEXT),public.sales_commercial_legacy_alias(TEXT),public.sales_commercial_legacy_state(TEXT) FROM PUBLIC,anon,authenticated,service_role;

-- Preserve the highest known legacy milestone in the operational queue.
CREATE OR REPLACE VIEW public.sales_commercial_prospect_queue
WITH (security_invoker = true) AS
SELECT d.*, a.id AS assignment_id, a.assigned_at,
       q.revision AS qualification_revision, q.decision_maker_id,
       GREATEST(COALESCE(m.highest_milestone,0),COALESCE(legacy.milestone_rank,0)) AS highest_milestone,
       CASE GREATEST(COALESCE(m.highest_milestone,0),COALESCE(legacy.milestone_rank,0))
           WHEN 3 THEN 'qualifying_info' WHEN 2 THEN 'contact_answered'
           WHEN 1 THEN 'given_contact' ELSE 'new' END AS milestone,
       last_activity.id AS last_activity_id,
       last_activity.occurred_at AS last_activity_at,
       last_activity.disposition_name AS last_disposition,
       due.next_call_on,
       COALESCE(last_activity.needs_review,FALSE) OR COALESCE(last_outbound.needs_review,FALSE) AS needs_review,
       streak.unanswered_streak,
       CASE WHEN due.next_call_on < (now() AT TIME ZONE 'America/New_York')::DATE THEN 'overdue'
            WHEN due.next_call_on = (now() AT TIME ZONE 'America/New_York')::DATE THEN 'today'
            ELSE 'upcoming' END AS due_bucket,
       project.id AS project_id,project.name AS project_name,project.description AS project_description
FROM public.sales_commercial_lead_directory d
JOIN public.sales_commercial_lead_assignments a
    ON a.lead_id=d.id AND a.bdr_user_id=d.assigned_bdr_id AND a.ended_at IS NULL
LEFT JOIN public.sales_commercial_prospect_qualification_current q ON q.lead_id=d.id
LEFT JOIN public.sales_commercial_legacy_prospect_snapshots legacy ON legacy.lead_id=d.id
LEFT JOIN public.sales_commercial_lead_projects lp ON lp.lead_id=d.id
LEFT JOIN public.sales_commercial_prospect_projects project ON project.id=lp.project_id
LEFT JOIN LATERAL (
    SELECT max(x.milestone_rank) AS highest_milestone
    FROM public.sales_commercial_prospect_activity_current x WHERE x.lead_id=d.id
) m ON TRUE
LEFT JOIN LATERAL (
    SELECT x.* FROM public.sales_commercial_prospect_activity_current x
    WHERE x.assignment_id=a.id ORDER BY x.occurred_at DESC,x.id DESC LIMIT 1
) last_activity ON TRUE
LEFT JOIN LATERAL (
    SELECT x.* FROM public.sales_commercial_prospect_activity_current x
    WHERE x.assignment_id=a.id AND x.channel='outbound_call'
    ORDER BY x.occurred_at DESC,x.id DESC LIMIT 1
) last_outbound ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*)::INTEGER AS unanswered_streak
    FROM public.sales_commercial_prospect_activity_current x
    WHERE x.assignment_id=a.id AND x.channel='outbound_call' AND x.followup_mode='unanswered'
      AND NOT EXISTS (
           SELECT 1 FROM public.sales_commercial_prospect_activity_current y
           WHERE y.assignment_id=a.id AND y.channel='outbound_call' AND y.followup_mode<>'unanswered'
             AND (y.occurred_at,y.id)>(x.occurred_at,x.id)
      )
) streak ON TRUE
LEFT JOIN LATERAL (
    SELECT f.* FROM public.sales_commercial_prospect_followups f
    WHERE f.assignment_id=a.id ORDER BY f.created_at DESC,f.id DESC LIMIT 1
) last_followup ON TRUE
CROSS JOIN LATERAL (
    SELECT CASE WHEN last_followup.id IS NOT NULL AND
                   (last_activity.id IS NULL OR last_followup.created_at>=last_activity.occurred_at)
                THEN last_followup.next_call_on
           ELSE COALESCE(last_activity.next_call_on,(a.assigned_at AT TIME ZONE 'America/New_York')::DATE)
           END AS next_call_on
) due
WHERE d.status='assigned' AND d.scope_active AND d.assigned_bdr_eligible;


-- Never count legacy-achieved milestones again as new productivity.
CREATE OR REPLACE VIEW public.sales_commercial_analytics_first_milestones WITH(security_invoker=true) AS
 SELECT DISTINCT ON (a.lead_id,m.milestone_rank)
  a.lead_id,m.milestone_rank,a.bdr_user_id,a.occurred_at,a.id AS activity_id
 FROM public.sales_commercial_prospect_activity_current a
 LEFT JOIN public.sales_commercial_legacy_prospect_snapshots legacy ON legacy.lead_id=a.lead_id
 CROSS JOIN LATERAL (VALUES(1),(2),(3)) m(milestone_rank)
 WHERE a.milestone_rank>=m.milestone_rank AND m.milestone_rank>COALESCE(legacy.milestone_rank,0)
 ORDER BY a.lead_id,m.milestone_rank,a.occurred_at,a.id;


COMMIT;
