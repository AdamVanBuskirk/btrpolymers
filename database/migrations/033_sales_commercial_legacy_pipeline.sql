-- Phase 7C: transactional import of reviewed legacy AE pipeline.
-- Requires 032. Installing this migration alone imports no business records.
BEGIN;
CREATE TABLE public.sales_commercial_legacy_pipeline_snapshots (
 account_id UUID PRIMARY KEY REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
 source_key TEXT UNIQUE NOT NULL CHECK(source_key ~ '^legacy-pipeline-v1:[a-f0-9]{32}$'),
 target_id UUID UNIQUE REFERENCES public.sales_commercial_targets(id) ON DELETE RESTRICT,
 opportunity_id UUID UNIQUE REFERENCES public.sales_commercial_opportunities(id) ON DELETE RESTRICT,
 source_kind TEXT NOT NULL CHECK(source_kind IN ('ae_targets','open','won','ongoing','lost')),
 source_worksheet TEXT NOT NULL CHECK(char_length(source_worksheet) BETWEEN 1 AND 200),
 source_filename TEXT NOT NULL CHECK(char_length(source_filename) BETWEEN 1 AND 300),
 source_record INTEGER NOT NULL CHECK(source_record BETWEEN 2 AND 20000),
 snapshot_on DATE NOT NULL,
 imported_owner_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 imported_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 imported_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 reviewed_settings JSONB NOT NULL CHECK(jsonb_typeof(reviewed_settings)='object'),
 legacy_values JSONB NOT NULL CHECK(jsonb_typeof(legacy_values)='object'),
 raw_cells JSONB NOT NULL CHECK(jsonb_typeof(raw_cells)='array' AND jsonb_array_length(raw_cells)<=160 AND octet_length(raw_cells::text)<=500000),
 bdr_evidence JSONB NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(bdr_evidence)='array' AND jsonb_array_length(bdr_evidence)<=15 AND octet_length(bdr_evidence::text)<=500000),
 reviewer_note TEXT NOT NULL DEFAULT '' CHECK(char_length(reviewer_note)<=4000),
 CHECK((target_id IS NOT NULL)<>(opportunity_id IS NOT NULL)),
 CHECK((target_id IS NOT NULL)=(source_kind='ae_targets'))
);
ALTER TABLE public.sales_commercial_legacy_pipeline_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_commercial_legacy_pipeline_snapshots FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.sales_commercial_legacy_pipeline_snapshots TO service_role;

-- Phase 4 only permits claims of available leads for an open target/opportunity.
-- Imported historical won/ongoing/lost records also must not leave an
-- available BDR lead. Allow this one additional verified-record condition.
CREATE OR REPLACE FUNCTION public.sales_commercial_ae_lead_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.status='ae_owned' AND NEW.status<>'ae_owned' THEN RAISE EXCEPTION 'AE-owned lead cannot return to BDR queue' USING ERRCODE='23514'; END IF;
  IF NEW.status='ae_owned' AND OLD.status<>'ae_owned' THEN
   IF OLD.status<>'available' OR NOT EXISTS(SELECT 1 FROM public.sales_commercial_targets t WHERE t.account_id=NEW.account_id AND t.status='open')
    AND NOT EXISTS(SELECT 1 FROM public.sales_commercial_opportunities o WHERE o.account_id=NEW.account_id AND o.status='open')
    AND NOT EXISTS(SELECT 1 FROM public.sales_commercial_legacy_pipeline_snapshots s WHERE s.account_id=NEW.account_id)
   THEN RAISE EXCEPTION 'Direct or reviewed legacy AE intake required' USING ERRCODE='23514'; END IF;
  END IF;
 ELSE
  IF NEW.status='ae_owned' THEN RAISE EXCEPTION 'Direct AE intake required' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.status IN ('available','assigned') THEN
  PERFORM 1 FROM public.sales_commercial_accounts WHERE id=NEW.account_id FOR SHARE;
  IF EXISTS(SELECT 1 FROM public.sales_commercial_targets t WHERE t.account_id=NEW.account_id)
     OR EXISTS(SELECT 1 FROM public.sales_commercial_opportunities o WHERE o.account_id=NEW.account_id)
  THEN RAISE EXCEPTION 'AE pipeline history exists for this scope; leadership review required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$$;

CREATE FUNCTION public.sales_commercial_import_legacy_pipeline(p_actor UUID,p_rows JSONB,p_apply BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r JSONB; results JSONB:='[]'::JSONB; today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
BEGIN
 PERFORM 1 FROM public.sales_users WHERE id=p_actor AND is_active AND role='admin' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_apply IS NULL OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND (CASE WHEN p_apply THEN 10 ELSE 30 END)
 THEN RAISE EXCEPTION 'Invalid import batch' USING ERRCODE='23514'; END IF;
 IF p_apply THEN
  LOCK TABLE public.sales_commercial_companies,public.sales_commercial_facilities,public.sales_commercial_accounts,
   public.sales_commercial_account_ownership,public.sales_commercial_leads,public.sales_commercial_handoffs,
   public.sales_commercial_targets,public.sales_commercial_opportunities IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  DECLARE
   c public.sales_commercial_companies%ROWTYPE; f public.sales_commercial_facilities%ROWTYPE; a public.sales_commercial_accounts%ROWTYPE;
   l public.sales_commercial_leads%ROWTYPE; existing public.sales_commercial_legacy_pipeline_snapshots%ROWTYPE;
   loss public.sales_commercial_opportunity_options%ROWTYPE;
   v_key TEXT:=r->>'key'; v_kind TEXT:=r->>'kind'; v_status TEXT:=r->>'status'; v_type TEXT:=r->>'opportunity_type';
   v_scope TEXT:=r->>'scope'; v_name TEXT:=btrim(r->>'company'); v_city TEXT:=btrim(coalesce(r->>'city','')); v_state TEXT:=coalesce(r->>'state','');
   v_facility TEXT:=btrim(coalesce(r->>'facility_name','')); v_direction TEXT:=r->>'direction'; v_material TEXT:=coalesce(r->>'material','');
   v_owner UUID; v_loss UUID; v_target UUID; v_opp UUID; v_count INTEGER; v_record INTEGER;
   v_snapshot DATE; v_created DATE; v_follow DATE; v_first DATE; v_lost DATE; v_review DATE; v_advance DATE; v_activity DATE;
   v_reason TEXT; v_scope_key TEXT; v_plan JSONB; v_data JSONB; v_stream JSONB; v_streams JSONB:='[]'::JSONB; v_exception TEXT;
   v_now TIMESTAMPTZ:=clock_timestamp(); v_created_at TIMESTAMPTZ; v_wh NUMERIC; v_prob NUMERIC;
  BEGIN
   v_owner:=(r->>'owner_id')::UUID;v_loss:=(r->>'loss_reason_id')::UUID;v_record:=(r->>'record')::INTEGER;
   v_snapshot:=(r->>'snapshot_on')::DATE;v_created:=(r->>'date_created')::DATE;v_follow:=(r->>'followup_on')::DATE;v_first:=(r->>'first_load_on')::DATE;
   v_lost:=(r->>'lost_on')::DATE;v_review:=(r->>'review_on')::DATE;v_advance:=(r->>'last_advance_on')::DATE;v_activity:=(r->>'last_activity_on')::DATE;
   v_wh:=(r->>'warehouse_per_lb')::NUMERIC;v_prob:=(r->>'probability')::NUMERIC;
   IF v_key IS NULL OR v_key!~'^[A-Za-z0-9:_-]{1,100}$' OR coalesce(char_length(v_name),0) NOT BETWEEN 1 AND 200
    OR v_kind IS NULL OR v_kind NOT IN ('ae_targets','open','won','ongoing','lost')
    OR v_status IS DISTINCT FROM (CASE WHEN v_kind='ae_targets' THEN 'target' ELSE v_kind END)
    OR v_direction IS NULL OR v_direction NOT IN ('supplier','customer')
    OR v_scope IS NULL OR v_scope NOT IN ('facility','corporate','named')
    OR (v_scope='facility' AND (char_length(v_city) NOT BETWEEN 1 AND 150 OR public.sales_commercial_legacy_state(v_state) IS DISTINCT FROM v_state OR v_state=''))
    OR (v_scope='named' AND char_length(v_facility) NOT BETWEEN 1 AND 200)
    OR (v_status<>'target' AND (v_type IS NULL OR v_material='')) OR (v_type IS NOT NULL AND v_type NOT IN ('program','ongoing_spot','spot','spot_and_program'))
    OR char_length(v_material)>2000 OR v_owner IS NULL OR v_record IS NULL OR v_record NOT BETWEEN 2 AND 20000
    OR v_snapshot IS NULL OR v_snapshot NOT BETWEEN DATE '1900-01-01' AND today
    OR (v_created IS NOT NULL AND v_created NOT BETWEEN DATE '1900-01-01' AND v_snapshot)
    OR (v_status='lost')<>(v_loss IS NOT NULL) OR (v_status='lost')<>(v_lost IS NOT NULL)
    OR (v_status='lost')<>(v_follow IS NULL) OR (v_follow IS NOT NULL AND v_follow NOT BETWEEN DATE '1900-01-01' AND DATE '2100-12-31')
    OR (v_status IN ('won','ongoing'))<>(v_first IS NOT NULL)
    OR (v_status IN ('won','ongoing') AND (NOT coalesce((r->>'verified_load')::BOOLEAN,FALSE) OR char_length(btrim(coalesce(r->>'first_load_reference',''))) NOT BETWEEN 1 AND 250))
    OR (v_first IS NOT NULL AND (v_first NOT BETWEEN DATE '1900-01-01' AND v_snapshot OR v_first<v_created))
    OR (v_lost IS NOT NULL AND (v_lost NOT BETWEEN DATE '1900-01-01' AND v_snapshot OR v_lost<v_created OR btrim(coalesce(r->>'reviewer_note',''))=''))
    OR (v_review IS NOT NULL AND (v_status<>'lost' OR v_review NOT BETWEEN DATE '1900-01-01' AND DATE '2100-12-31'))
    OR (v_advance IS NOT NULL AND (v_status<>'open' OR v_advance NOT BETWEEN DATE '1900-01-01' AND v_snapshot OR v_advance<v_created))
    OR (v_activity IS NOT NULL AND (v_status<>'open' OR v_activity NOT BETWEEN DATE '1900-01-01' AND v_snapshot OR v_activity<v_created))
    OR (v_prob IS NOT NULL AND NOT(v_prob BETWEEN 0 AND 100))
    OR ((r->>'monthly_lbs')::NUMERIC IS NOT NULL AND NOT((r->>'monthly_lbs')::NUMERIC BETWEEN 0 AND 1000000000))
    OR ((r->>'buy_price')::NUMERIC IS NOT NULL AND NOT((r->>'buy_price')::NUMERIC BETWEEN -100 AND 100))
    OR ((r->>'sell_price')::NUMERIC IS NOT NULL AND NOT((r->>'sell_price')::NUMERIC BETWEEN -100 AND 100))
    OR ((r->>'freight_per_lb')::NUMERIC IS NOT NULL AND (NOT((r->>'freight_per_lb')::NUMERIC BETWEEN 0 AND 100) OR v_wh IS NULL))
    OR (v_wh IS NOT NULL AND NOT(v_wh BETWEEN 0 AND 100)) OR jsonb_typeof(r->'needs_counterparty') IS DISTINCT FROM 'boolean'
    OR coalesce(char_length(r->>'worksheet'),0) NOT BETWEEN 1 AND 200 OR coalesce(char_length(r->>'filename'),0) NOT BETWEEN 1 AND 300
    OR char_length(coalesce(r->>'notes',''))>10000 OR char_length(coalesce(r->>'reviewer_note',''))>4000
    OR jsonb_typeof(r->'raw') IS DISTINCT FROM 'array' OR jsonb_array_length(r->'raw')>160 OR octet_length((r->'raw')::text)>500000
    OR jsonb_typeof(r->'legacy_values') IS DISTINCT FROM 'object'
    OR jsonb_typeof(r->'evidence') IS DISTINCT FROM 'array' OR jsonb_array_length(r->'evidence')>15 OR octet_length((r->'evidence')::text)>500000
    OR (v_status='open' AND lower(coalesce(r->'legacy_values'->>'stage','')) ~ 'won|lost')
   THEN v_reason:='Invalid normalized pipeline row.'; END IF;
   IF v_reason IS NULL AND NOT public.sales_commercial_handoff_recipient(v_owner,FALSE) THEN v_reason:='Choose an active AE owner.'; END IF;
   IF v_reason IS NULL AND v_status='lost' THEN
    SELECT * INTO loss FROM public.sales_commercial_opportunity_options WHERE id=v_loss AND kind='loss' AND is_active FOR SHARE;
    IF NOT FOUND THEN v_reason:='Choose an active loss reason.'; END IF;
   END IF;
   IF v_reason IS NULL THEN
    SELECT count(*) INTO v_count FROM public.sales_commercial_companies x WHERE public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_name);
    IF v_count>1 THEN v_reason:='Multiple exact company matches.';
    ELSIF v_count=1 THEN
     SELECT * INTO c FROM public.sales_commercial_companies x WHERE public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_name);
     IF NOT c.is_active THEN v_reason:='Matching company is archived.'; END IF;
    ELSIF EXISTS(SELECT 1 FROM public.sales_commercial_companies x WHERE public.sales_commercial_legacy_alias(x.name)=public.sales_commercial_legacy_alias(v_name)
      OR (x.legal_name<>'' AND public.sales_commercial_legacy_normalized(x.legal_name)=public.sales_commercial_legacy_normalized(v_name)))
    THEN v_reason:='Possible company alias; resolve manually.';
    END IF;
   END IF;
   IF v_reason IS NULL AND v_scope<>'corporate' THEN
    IF c.id IS NOT NULL THEN
     SELECT count(*) INTO v_count FROM public.sales_commercial_facilities x WHERE x.company_id=c.id AND
      (v_scope='facility' AND x.country_code='US' AND public.sales_commercial_legacy_normalized(x.city)=public.sales_commercial_legacy_normalized(v_city) AND public.sales_commercial_legacy_state(x.state_region)=v_state
       OR v_scope='named' AND public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_facility));
     IF v_count>1 THEN v_reason:='Multiple matching facilities.';
     ELSIF v_count=1 THEN
      SELECT * INTO f FROM public.sales_commercial_facilities x WHERE x.company_id=c.id AND
       (v_scope='facility' AND x.country_code='US' AND public.sales_commercial_legacy_normalized(x.city)=public.sales_commercial_legacy_normalized(v_city) AND public.sales_commercial_legacy_state(x.state_region)=v_state
        OR v_scope='named' AND public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_facility));
      IF NOT f.is_active THEN v_reason:='Matching facility is archived.'; END IF;
     ELSIF v_scope='facility' AND EXISTS(SELECT 1 FROM public.sales_commercial_facilities x WHERE x.company_id=c.id AND
        public.sales_commercial_legacy_normalized(x.name)=public.sales_commercial_legacy_normalized(v_city||', '||v_state))
      THEN v_reason:='Possible existing facility under a different location format. Review manually.';
     END IF;
    END IF;
    IF v_scope='named' AND f.id IS NULL THEN v_reason:=coalesce(v_reason,'Named location did not match an existing facility. Supply reviewed US city/state or corporate scope.'); END IF;
   END IF;
   IF v_reason IS NULL AND c.id IS NOT NULL AND (v_scope='corporate' OR f.id IS NOT NULL) THEN
    SELECT * INTO a FROM public.sales_commercial_accounts x WHERE x.company_id=c.id AND x.facility_id IS NOT DISTINCT FROM f.id;
    IF a.id IS NOT NULL THEN
     SELECT * INTO existing FROM public.sales_commercial_legacy_pipeline_snapshots WHERE account_id=a.id;
     IF FOUND THEN
      results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status','already_imported','message','This scope already has an imported AE record. No changes made.','target_id',existing.target_id,'opportunity_id',existing.opportunity_id));CONTINUE;
     END IF;
     IF NOT a.is_active THEN v_reason:='Account is archived.'; END IF;
    END IF;
   END IF;
   v_scope_key:='legacy-pipeline-v1:'||md5(public.sales_commercial_legacy_normalized(v_name)||'|'||CASE WHEN v_scope='corporate' THEN 'corporate' WHEN f.id IS NOT NULL THEN f.id::TEXT ELSE public.sales_commercial_legacy_normalized(v_city)||'|'||v_state END);
   IF v_reason IS NULL THEN
    SELECT * INTO existing FROM public.sales_commercial_legacy_pipeline_snapshots WHERE source_key=v_scope_key;
    IF FOUND THEN
     results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status','already_imported','message','This source scope already has a legacy record.','target_id',existing.target_id,'opportunity_id',existing.opportunity_id));CONTINUE;
    END IF;
    IF c.id IS NOT NULL AND EXISTS(
     SELECT 1 FROM public.sales_commercial_account_ownership o JOIN public.sales_commercial_accounts x ON x.id=o.account_id
     WHERE x.company_id=c.id AND x.is_active AND (x.id=a.id OR x.facility_id IS NULL) AND o.ended_at IS NULL AND o.owner_user_id<>v_owner)
    THEN v_reason:='Existing corporate/facility relationship owner differs from the reviewed AE.';
    END IF;
    IF v_reason IS NULL AND c.id IS NOT NULL AND EXISTS(
     SELECT 1 FROM public.sales_commercial_accounts x WHERE x.company_id=c.id AND (x.id=a.id OR x.facility_id IS NULL) AND
      (EXISTS(SELECT 1 FROM public.sales_commercial_handoffs h WHERE h.account_id=x.id)
       OR EXISTS(SELECT 1 FROM public.sales_commercial_targets t WHERE t.account_id=x.id)
       OR EXISTS(SELECT 1 FROM public.sales_commercial_opportunities o WHERE o.account_id=x.id))
    ) THEN v_reason:='Existing corporate/facility AE history. Reconcile rather than create a second pipeline record.'; END IF;
    IF v_reason IS NULL AND c.id IS NOT NULL AND v_scope<>'corporate' AND EXISTS(
     SELECT 1 FROM public.sales_commercial_accounts x JOIN public.sales_commercial_leads o ON o.account_id=x.id
      WHERE x.company_id=c.id AND x.facility_id IS NULL AND o.status IN ('available','assigned','on_hold'))
    THEN v_reason:='Existing corporate BDR lead; reconcile outreach before importing.'; END IF;
    IF v_reason IS NULL AND a.id IS NOT NULL THEN
     SELECT * INTO l FROM public.sales_commercial_leads WHERE account_id=a.id;
     IF l.id IS NOT NULL AND (l.status<>'available'
       OR EXISTS(SELECT 1 FROM public.sales_commercial_lead_assignments x WHERE x.lead_id=l.id)
       OR EXISTS(SELECT 1 FROM public.sales_commercial_lead_events x WHERE x.lead_id=l.id AND x.event_type<>'created')
       OR EXISTS(SELECT 1 FROM public.sales_commercial_prospect_activities x WHERE x.lead_id=l.id)
       OR EXISTS(SELECT 1 FROM public.sales_commercial_prospect_qualifications x WHERE x.lead_id=l.id)
       OR EXISTS(SELECT 1 FROM public.sales_commercial_lead_projects x WHERE x.lead_id=l.id)
       OR EXISTS(SELECT 1 FROM public.sales_commercial_legacy_prospect_snapshots x WHERE x.lead_id=l.id))
      THEN v_reason:='Existing lead already assigned, held, disqualified or worked. Resolve before AE intake.'; END IF;
    END IF;
   END IF;
   IF v_reason IS NULL THEN
    v_plan:=jsonb_build_object('company_id',c.id,'facility_id',f.id,'account_id',a.id,'lead_id',l.id,'lead_version',l.version,
     'owner_id',v_owner,'status',v_status,'loss_reason_id',loss.id,'loss_reason_name',loss.name,'scope',v_scope,'date_created',v_created,'followup_on',v_follow,'first_load_on',v_first,'lost_on',v_lost,
     'fingerprint',md5(((r-'expected')-'key')::text));
    IF p_apply AND r->'expected' IS DISTINCT FROM v_plan THEN v_reason:='Identity, source data or settings changed. Run preflight again.'; END IF;
   END IF;
   IF v_reason IS NULL AND p_apply THEN
    IF c.id IS NULL THEN
     INSERT INTO public.sales_commercial_companies(name,created_by,updated_by) VALUES(v_name,p_actor,p_actor) RETURNING * INTO c;
    END IF;
    IF v_scope<>'corporate' AND f.id IS NULL THEN
     INSERT INTO public.sales_commercial_facilities(company_id,name,city,state_region,country_code,created_by,updated_by)
     VALUES(c.id,left(v_city||', '||v_state,200),v_city,v_state,'US',p_actor,p_actor) RETURNING * INTO f;
    END IF;
    IF a.id IS NULL THEN
     INSERT INTO public.sales_commercial_accounts(company_id,facility_id,created_by,updated_by) VALUES(c.id,f.id,p_actor,p_actor) RETURNING * INTO a;
    END IF;
    PERFORM public.sales_commercial_require_pipeline_scope(a.id,NULL);
    IF v_material<>'' THEN
     v_stream:=jsonb_build_object('id',gen_random_uuid(),'direction',v_direction,'material',v_material,'grade_id',NULL,'grade_name',NULL,
      'packaging','','quality','','load_frequency','','average_load_lbs',NULL,'monthly_lbs',r->'monthly_lbs','buy_price',r->'buy_price','sell_price',r->'sell_price',
      'freight_per_lb',r->'freight_per_lb','through_warehouse',coalesce(v_wh,0)>0,'warehouse_per_lb',coalesce(v_wh,0),'needs_counterparty',(r->>'needs_counterparty')::BOOLEAN,
      'notes','Legacy material description. Confirm specifications and reviewed estimates.');
     v_streams:=jsonb_build_array(v_stream);
    END IF;
    v_data:=public.sales_commercial_normalize_target_data(a.id,jsonb_build_object('decision_maker_id',NULL,'opportunity_type',v_type,'probability',v_prob,
      'estimated_close_on',NULL,'credit_terms','','notes',coalesce(r->>'notes',''),'materials',v_streams));
    v_created_at:=coalesce((v_created+TIME '12:00') AT TIME ZONE 'America/New_York',v_now);
    v_exception:=left('Reviewed legacy migration. Confirm current qualification and material economics. '||coalesce(r->>'reviewer_note',''),2000);
    IF v_status='target' THEN
     INSERT INTO public.sales_commercial_targets(account_id,owner_user_id,created_by,origin,status,created_at,next_followup_on,updated_by,notes)
     VALUES(a.id,v_owner,p_actor,'direct','open',v_created_at,v_follow,p_actor,'Imported legacy target; see source snapshot.') RETURNING id INTO v_target;
     UPDATE public.sales_commercial_targets SET version=2,updated_at=v_now WHERE id=v_target;
     INSERT INTO public.sales_commercial_target_qualifications(target_id,revision,actor_user_id,data) VALUES(v_target,2,p_actor,v_data);
     INSERT INTO public.sales_commercial_target_events(target_id,version,event_type,actor_user_id,notes,next_followup_on)
     VALUES(v_target,2,'qualification_saved',p_actor,'Reviewed legacy qualification snapshot',v_follow);
    ELSE
     INSERT INTO public.sales_commercial_opportunities(account_id,owner_user_id,created_by,origin,status,opportunity_type,probability,qualification_snapshot,qualification_exception,
       created_at,first_load_on,first_load_reference,won_at,lost_at,loss_reason_id,loss_reason_name,loss_note,review_on,last_activity_at,last_advance_at)
     VALUES(a.id,v_owner,p_actor,'direct',v_status,v_type,v_prob,v_data,v_exception,v_created_at,v_first,coalesce(r->>'first_load_reference',''),
       (v_first+TIME '12:00') AT TIME ZONE 'America/New_York',(v_lost+TIME '12:00') AT TIME ZONE 'America/New_York',loss.id,loss.name,
       CASE WHEN v_status='lost' THEN left(r->>'reviewer_note',2000) ELSE '' END,v_review,
       (v_activity+TIME '12:00') AT TIME ZONE 'America/New_York',(v_advance+TIME '12:00') AT TIME ZONE 'America/New_York') RETURNING id INTO v_opp;
     -- The previous initialization trigger adds a default callback; replace
     -- it with the explicitly reviewed date. Record only import-time audit.
     UPDATE public.sales_commercial_opportunities SET next_followup_on=v_follow,updated_at=v_now WHERE id=v_opp;
     UPDATE public.sales_commercial_opportunity_events SET notes='Reviewed legacy opportunity imported',occurred_at=v_now,next_followup_on=v_follow,details=jsonb_build_object('legacy_import',true)
      WHERE opportunity_id=v_opp AND version=1;
     UPDATE public.sales_commercial_opportunity_revisions SET recorded_at=v_now WHERE opportunity_id=v_opp AND version=1;
     FOR v_stream IN SELECT value FROM jsonb_array_elements(v_data->'materials') LOOP
      INSERT INTO public.sales_commercial_opportunity_materials(opportunity_id,source_material_id,direction,material,grade_id,grade_name,packaging,quality,load_frequency,average_load_lbs,monthly_lbs,
       buy_price,sell_price,freight_per_lb,through_warehouse,warehouse_per_lb,needs_counterparty,notes)
      VALUES(v_opp,(v_stream->>'id')::UUID,v_stream->>'direction',v_stream->>'material',NULL,NULL,'','','',NULL,(v_stream->>'monthly_lbs')::NUMERIC,
       (v_stream->>'buy_price')::NUMERIC,(v_stream->>'sell_price')::NUMERIC,(v_stream->>'freight_per_lb')::NUMERIC,(v_stream->>'through_warehouse')::BOOLEAN,
       (v_stream->>'warehouse_per_lb')::NUMERIC,(v_stream->>'needs_counterparty')::BOOLEAN,v_stream->>'notes');
     END LOOP;
    END IF;
    INSERT INTO public.sales_commercial_legacy_pipeline_snapshots(account_id,source_key,target_id,opportunity_id,source_kind,source_worksheet,source_filename,source_record,
      snapshot_on,imported_owner_id,imported_by,reviewed_settings,legacy_values,raw_cells,bdr_evidence,reviewer_note)
    VALUES(a.id,v_scope_key,v_target,v_opp,v_kind,r->>'worksheet',r->>'filename',v_record,v_snapshot,v_owner,p_actor,
      r-'raw'-'evidence'-'expected'-'legacy_values'-'notes'-'reviewer_note',r->'legacy_values',r->'raw',r->'evidence',coalesce(r->>'reviewer_note',''));
    IF l.id IS NOT NULL THEN
     UPDATE public.sales_commercial_leads SET status='ae_owned',version=version+1,updated_by=p_actor,status_note='Reviewed legacy AE intake' WHERE id=l.id RETURNING * INTO l;
     INSERT INTO public.sales_commercial_lead_events(lead_id,lead_version,event_type,previous_status,new_status,note,actor_user_id)
      VALUES(l.id,l.version,'transition','available','ae_owned','Reviewed legacy AE intake',p_actor);
    END IF;
   END IF;
   results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status',CASE WHEN v_reason IS NOT NULL THEN 'review' WHEN p_apply THEN 'imported' ELSE 'ready' END,
    'message',coalesce(v_reason,CASE WHEN p_apply THEN 'Imported reviewed AE record.' WHEN l.id IS NOT NULL THEN 'Claim untouched available lead for AE intake.' WHEN a.id IS NOT NULL THEN 'Create AE record on existing account.' WHEN c.id IS NOT NULL THEN 'Create missing scope and AE record.' ELSE 'Create company, scope and AE record.' END),
    'plan',v_plan,'target_id',v_target,'opportunity_id',v_opp));
  EXCEPTION WHEN OTHERS THEN
   results:=results||jsonb_build_array(jsonb_build_object('key',v_key,'status','review','message',CASE WHEN SQLSTATE IN ('23505','40001','55P03','40P01') THEN 'Concurrent/duplicate change; run preflight again.' ELSE 'Row not imported (database code '||SQLSTATE||'). Review and retry.' END));
  END;
 END LOOP;
 RETURN results;
END;
$$;
REVOKE ALL ON FUNCTION public.sales_commercial_import_legacy_pipeline(UUID,JSONB,BOOLEAN) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_import_legacy_pipeline(UUID,JSONB,BOOLEAN) TO service_role;

-- Imported records are part of today's pipeline and current aging.
-- Do not count their original creation as productivity in ANY week.
-- Subsequent real actions/conversions/wins remain in the event fact tables.

CREATE OR REPLACE FUNCTION public.sales_commercial_sales_analytics(p_actor UUID,p_scope TEXT,p_start DATE,p_end DATE,p_stale_days INT,p_attention TEXT,p_page INT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; lo TIMESTAMPTZ; hi TIMESTAMPTZ; today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
 weekly BOOLEAN:=p_end-p_start>30;
BEGIN
 PERFORM public.sales_commercial_analytics_guard(p_actor,'sales',p_scope,p_start,p_end);
 IF p_stale_days IS NULL OR p_stale_days NOT BETWEEN 1 AND 365 OR COALESCE(p_attention,'') NOT IN
  ('attention','all','overdue','stale','no_advance','counterparty','leadership','requirements','unscheduled')
  OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Invalid review filters' USING ERRCODE='23514'; END IF;
 lo:=p_start::TIMESTAMP AT TIME ZONE 'America/New_York'; hi:=(p_end+1)::TIMESTAMP AT TIME ZONE 'America/New_York';
 WITH facts_unscoped AS (
  SELECT routed_ae_id AS user_id,created_at AS occurred_at,'handoff_received'::TEXT AS metric FROM public.sales_commercial_handoffs WHERE created_at>=lo AND created_at<hi
  UNION ALL SELECT created_by,created_at,'target_created' FROM public.sales_commercial_targets t WHERE created_at>=lo AND created_at<hi AND NOT EXISTS(SELECT 1 FROM public.sales_commercial_legacy_pipeline_snapshots s WHERE s.target_id=t.id)
  UNION ALL SELECT actor_user_id,occurred_at,CASE event_type WHEN 'activity' THEN 'target_activity' WHEN 'qualified' THEN 'target_qualified' ELSE 'target_closed' END
   FROM public.sales_commercial_target_events WHERE occurred_at>=lo AND occurred_at<hi AND event_type IN ('activity','qualified','closed')
  UNION ALL SELECT created_by,created_at,'opportunity_created' FROM public.sales_commercial_opportunities o WHERE created_at>=lo AND created_at<hi AND NOT EXISTS(SELECT 1 FROM public.sales_commercial_legacy_pipeline_snapshots s WHERE s.opportunity_id=o.id)
  UNION ALL SELECT actor_user_id,occurred_at,CASE WHEN event_type='activity' THEN classification ELSE event_type END
   FROM public.sales_commercial_opportunity_events WHERE occurred_at>=lo AND occurred_at<hi AND event_type IN ('activity','won','lost','ongoing')
 ), facts AS (
  SELECT * FROM facts_unscoped WHERE p_scope='team' OR user_id=p_actor
 ), period_reps AS (
  SELECT user_id,count(*) FILTER(WHERE metric='handoff_received')::INTEGER AS handoffs_received,
   count(*) FILTER(WHERE metric='target_created')::INTEGER AS targets_created,count(*) FILTER(WHERE metric='target_activity')::INTEGER AS target_activities,
   count(*) FILTER(WHERE metric='target_qualified')::INTEGER AS targets_qualified,count(*) FILTER(WHERE metric='target_closed')::INTEGER AS targets_closed,
   count(*) FILTER(WHERE metric='opportunity_created')::INTEGER AS opportunities_created,
   count(*) FILTER(WHERE metric='advance')::INTEGER AS advances,count(*) FILTER(WHERE metric='continuation')::INTEGER AS continuations,
   count(*) FILTER(WHERE metric='won')::INTEGER AS won,count(*) FILTER(WHERE metric='lost')::INTEGER AS lost,
   count(*) FILTER(WHERE metric='ongoing')::INTEGER AS ongoing_started
  FROM facts GROUP BY user_id
 ), handoff_now AS (
  SELECT h.owner_user_id AS user_id,count(*)::INTEGER AS pending_handoffs
  FROM public.sales_commercial_handoffs h JOIN public.sales_commercial_lead_scope_directory s ON s.account_id=h.account_id
  WHERE h.status='pending' AND s.scope_active AND (p_scope='team' OR h.owner_user_id=p_actor) GROUP BY h.owner_user_id
 ), target_now AS (
  SELECT owner_user_id AS user_id,count(*)::INTEGER AS open_targets,
   count(*) FILTER(WHERE next_followup_on<today)::INTEGER AS target_overdue,
   count(*) FILTER(WHERE next_followup_on=today)::INTEGER AS target_today,
   round(avg(GREATEST(0,today-(created_at AT TIME ZONE 'America/New_York')::DATE)),1) AS avg_target_age
  FROM public.sales_commercial_target_directory WHERE status='open' AND scope_active AND (p_scope='team' OR owner_user_id=p_actor) GROUP BY owner_user_id
 ), opp_all AS (
  SELECT o.id,o.owner_user_id AS user_id,o.owner_name,o.company_name,o.facility_name,o.city,o.state_region,o.status,o.scope_active,
   o.created_at,o.next_followup_on,o.last_advance_at,o.last_activity_at,o.estimated_close_on,o.probability,o.opportunity_type,
   o.missing_counterparties,o.open_requirements,o.overdue_requirements,
   GREATEST(0,today-(o.created_at AT TIME ZONE 'America/New_York')::DATE) AS age_days,
   CASE WHEN o.last_advance_at IS NOT NULL THEN GREATEST(0,today-(o.last_advance_at AT TIME ZONE 'America/New_York')::DATE) END AS days_since_advance,
   GREATEST(0,today-(COALESCE(o.last_advance_at,o.created_at) AT TIME ZONE 'America/New_York')::DATE)>=p_stale_days AS stale,
   COALESCE(o.next_followup_on<today,FALSE) AS overdue,
   o.next_followup_on IS NULL AS unscheduled,
   EXISTS(SELECT 1 FROM public.sales_commercial_opportunity_requirements r JOIN public.sales_commercial_opportunity_options opt ON opt.id=r.option_id
    WHERE r.opportunity_id=o.id AND r.status='open' AND opt.leadership_attention) AS leadership_needed
  FROM public.sales_commercial_opportunity_work_directory o WHERE p_scope='team' OR o.owner_user_id=p_actor
 ), opp_open AS (
  SELECT * FROM opp_all WHERE status='open' AND scope_active
 ), opp_now AS (
  SELECT user_id,count(*) FILTER(WHERE scope_active AND status='open')::INTEGER AS open_opportunities,
   count(*) FILTER(WHERE scope_active AND status='won')::INTEGER AS won_current,
   count(*) FILTER(WHERE scope_active AND status='ongoing')::INTEGER AS ongoing_current,
   count(*) FILTER(WHERE NOT scope_active AND status='open')::INTEGER AS archived_open,
   count(*) FILTER(WHERE scope_active AND status='open' AND overdue)::INTEGER AS opportunity_overdue,
   count(*) FILTER(WHERE scope_active AND status='open' AND next_followup_on=today)::INTEGER AS opportunity_today,
   count(*) FILTER(WHERE scope_active AND status='open' AND unscheduled)::INTEGER AS unscheduled,
   count(*) FILTER(WHERE scope_active AND status='open' AND stale)::INTEGER AS stale,
   count(*) FILTER(WHERE scope_active AND status='open' AND last_advance_at IS NULL)::INTEGER AS no_advance,
   count(*) FILTER(WHERE scope_active AND status='open' AND missing_counterparties>0)::INTEGER AS needs_counterparty,
   count(*) FILTER(WHERE scope_active AND status='open' AND open_requirements>0)::INTEGER AS needs_requirements,
   count(*) FILTER(WHERE scope_active AND status='open' AND overdue_requirements>0)::INTEGER AS requirements_overdue,
   count(*) FILTER(WHERE scope_active AND status='open' AND leadership_needed)::INTEGER AS leadership_needed,
   round(avg(age_days) FILTER(WHERE scope_active AND status='open'),1) AS avg_opportunity_age,
   round(avg(days_since_advance) FILTER(WHERE scope_active AND status='open'),1) AS avg_days_since_advance
  FROM opp_all GROUP BY user_id
 ), people AS (
  SELECT p_actor AS user_id WHERE p_scope='mine'
  UNION SELECT r.user_id FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
   WHERE p_scope='team' AND r.role_code='ae' AND r.is_active AND u.is_active
  UNION SELECT user_id FROM period_reps UNION SELECT user_id FROM handoff_now UNION SELECT user_id FROM target_now UNION SELECT user_id FROM opp_now
 ), reps AS (
  SELECT p.user_id,concat_ws(' ',u.first_name,u.last_name) AS name,u.is_active,
   COALESCE(f.handoffs_received,0) AS handoffs_received,COALESCE(f.targets_created,0) AS targets_created,
   COALESCE(f.target_activities,0) AS target_activities,COALESCE(f.targets_qualified,0) AS targets_qualified,COALESCE(f.targets_closed,0) AS targets_closed,
   COALESCE(f.opportunities_created,0) AS opportunities_created,COALESCE(f.advances,0) AS advances,COALESCE(f.continuations,0) AS continuations,
   COALESCE(f.won,0) AS won,COALESCE(f.lost,0) AS lost,COALESCE(f.ongoing_started,0) AS ongoing_started,
   COALESCE(h.pending_handoffs,0) AS pending_handoffs,COALESCE(t.open_targets,0) AS open_targets,
   COALESCE(t.target_overdue,0) AS target_overdue,COALESCE(t.target_today,0) AS target_today,t.avg_target_age,
   COALESCE(o.open_opportunities,0) AS open_opportunities,COALESCE(o.won_current,0) AS won_current,
   COALESCE(o.ongoing_current,0) AS ongoing_current,COALESCE(o.archived_open,0) AS archived_open,
   COALESCE(o.opportunity_overdue,0) AS opportunity_overdue,COALESCE(o.opportunity_today,0) AS opportunity_today,
   COALESCE(o.unscheduled,0) AS unscheduled,COALESCE(o.stale,0) AS stale,COALESCE(o.no_advance,0) AS no_advance,
   COALESCE(o.needs_counterparty,0) AS needs_counterparty,COALESCE(o.needs_requirements,0) AS needs_requirements,
   COALESCE(o.requirements_overdue,0) AS requirements_overdue,COALESCE(o.leadership_needed,0) AS leadership_needed,
   o.avg_opportunity_age,o.avg_days_since_advance
  FROM people p JOIN public.sales_users u ON u.id=p.user_id
  LEFT JOIN period_reps f ON f.user_id=p.user_id LEFT JOIN handoff_now h ON h.user_id=p.user_id
  LEFT JOIN target_now t ON t.user_id=p.user_id LEFT JOIN opp_now o ON o.user_id=p.user_id
 ), totals AS (
  SELECT COALESCE(sum(handoffs_received),0) AS handoffs_received,COALESCE(sum(targets_created),0) AS targets_created,
   COALESCE(sum(target_activities),0) AS target_activities,COALESCE(sum(targets_qualified),0) AS targets_qualified,COALESCE(sum(targets_closed),0) AS targets_closed,
   COALESCE(sum(opportunities_created),0) AS opportunities_created,COALESCE(sum(advances),0) AS advances,
   COALESCE(sum(continuations),0) AS continuations,COALESCE(sum(won),0) AS won,COALESCE(sum(lost),0) AS lost,
   COALESCE(sum(ongoing_started),0) AS ongoing_started,COALESCE(sum(pending_handoffs),0) AS pending_handoffs,
   COALESCE(sum(open_targets),0) AS open_targets,COALESCE(sum(target_overdue),0) AS target_overdue,COALESCE(sum(target_today),0) AS target_today,
   (SELECT round(avg(GREATEST(0,today-(t.created_at AT TIME ZONE 'America/New_York')::DATE)),1) FROM public.sales_commercial_target_directory t
    WHERE t.status='open' AND t.scope_active AND (p_scope='team' OR t.owner_user_id=p_actor)) AS avg_target_age,
   COALESCE(sum(open_opportunities),0) AS open_opportunities,COALESCE(sum(won_current),0) AS won_current,COALESCE(sum(ongoing_current),0) AS ongoing_current,
   COALESCE(sum(archived_open),0) AS archived_open,COALESCE(sum(opportunity_overdue),0) AS opportunity_overdue,
   COALESCE(sum(opportunity_today),0) AS opportunity_today,COALESCE(sum(unscheduled),0) AS unscheduled,
   COALESCE(sum(stale),0) AS stale,COALESCE(sum(no_advance),0) AS no_advance,COALESCE(sum(needs_counterparty),0) AS needs_counterparty,
   COALESCE(sum(needs_requirements),0) AS needs_requirements,COALESCE(sum(requirements_overdue),0) AS requirements_overdue,
   COALESCE(sum(leadership_needed),0) AS leadership_needed,
   (SELECT round(avg(age_days),1) FROM opp_open) AS avg_opportunity_age,
   (SELECT round(avg(days_since_advance),1) FROM opp_open) AS avg_days_since_advance
  FROM reps
 ), buckets AS (
  SELECT DISTINCT CASE WHEN weekly THEN date_trunc('week',d)::DATE ELSE d::DATE END AS day
  FROM generate_series(p_start::TIMESTAMP,p_end::TIMESTAMP,interval '1 day') d
 ), trend_facts AS (
  SELECT CASE WHEN weekly THEN date_trunc('week',occurred_at AT TIME ZONE 'America/New_York')::DATE ELSE (occurred_at AT TIME ZONE 'America/New_York')::DATE END AS day,
   count(*) FILTER(WHERE metric='advance')::INTEGER AS advances,count(*) FILTER(WHERE metric='continuation')::INTEGER AS continuations,
   count(*) FILTER(WHERE metric='opportunity_created')::INTEGER AS opportunities_created,count(*) FILTER(WHERE metric='won')::INTEGER AS won,
   count(*) FILTER(WHERE metric='lost')::INTEGER AS lost
  FROM facts GROUP BY 1
 ), trend AS (
  SELECT b.day,COALESCE(t.advances,0) AS advances,COALESCE(t.continuations,0) AS continuations,
   COALESCE(t.opportunities_created,0) AS opportunities_created,COALESCE(t.won,0) AS won,COALESCE(t.lost,0) AS lost
  FROM buckets b LEFT JOIN trend_facts t ON t.day=b.day
 ), review AS (
  SELECT id,user_id,owner_name,company_name,facility_name,city,state_region,opportunity_type,age_days,days_since_advance,stale,overdue,unscheduled,
   next_followup_on,last_advance_at,last_activity_at,estimated_close_on,probability,missing_counterparties,open_requirements,overdue_requirements,leadership_needed
  FROM opp_open
  WHERE CASE p_attention
   WHEN 'all' THEN TRUE WHEN 'overdue' THEN overdue WHEN 'stale' THEN stale WHEN 'no_advance' THEN last_advance_at IS NULL
   WHEN 'counterparty' THEN missing_counterparties>0 WHEN 'leadership' THEN leadership_needed
   WHEN 'requirements' THEN open_requirements>0 WHEN 'unscheduled' THEN unscheduled
   ELSE overdue OR stale OR unscheduled OR missing_counterparties>0 OR overdue_requirements>0 OR leadership_needed END
 ), review_page AS (
  SELECT * FROM review ORDER BY leadership_needed DESC,overdue DESC,stale DESC,overdue_requirements DESC,next_followup_on NULLS LAST,age_days DESC,id
  LIMIT 25 OFFSET (p_page-1)*25
 ), reasons AS (
  SELECT COALESCE(e.outcome_name,'Unspecified') AS reason,count(*)::INTEGER AS count
  FROM public.sales_commercial_opportunity_events e
  WHERE e.event_type='lost' AND e.occurred_at>=lo AND e.occurred_at<hi AND (p_scope='team' OR e.actor_user_id=p_actor)
  GROUP BY 1
 )
 SELECT jsonb_build_object('start',p_start,'end',p_end,'as_of',today,'granularity',CASE WHEN weekly THEN 'week' ELSE 'day' END,
 'stale_days',p_stale_days,'totals',(SELECT to_jsonb(t) FROM totals t),
 'reps',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.name,r.user_id) FROM reps r),'[]'::JSONB),
 'trend',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.day) FROM trend t),'[]'::JSONB),
 'review',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.leadership_needed DESC,r.overdue DESC,r.stale DESC,r.overdue_requirements DESC,r.next_followup_on NULLS LAST,r.age_days DESC,r.id) FROM review_page r),'[]'::JSONB),
 'review_total',(SELECT count(*) FROM review),'review_page',p_page,'review_page_size',25,
 'loss_reasons',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.count DESC,r.reason) FROM reasons r),'[]'::JSONB))
 INTO result;
 RETURN result;
END;$$;

CREATE OR REPLACE FUNCTION public.sales_commercial_weekly_scorecard(p_actor UUID,p_role TEXT,p_scope TEXT,p_week DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
 monday DATE:=date_trunc('week',now() AT TIME ZONE 'America/New_York')::DATE;
 lo TIMESTAMPTZ; hi TIMESTAMPTZ; result JSONB;
BEGIN
 IF COALESCE(p_role,'') NOT IN ('bdr','ae') OR p_week IS NULL OR EXTRACT(ISODOW FROM p_week)<>1
   OR p_week<monday-364 OR p_week>monday THEN RAISE EXCEPTION 'Invalid reporting week' USING ERRCODE='23514'; END IF;
 PERFORM public.sales_commercial_analytics_guard(p_actor,CASE WHEN p_role='bdr' THEN 'prospecting' ELSE 'sales' END,
  p_scope,p_week,LEAST(today,p_week+6));
 lo:=(p_week-49)::TIMESTAMP AT TIME ZONE 'America/New_York';
 hi:=(LEAST(today,p_week+6)+1)::TIMESTAMP AT TIME ZONE 'America/New_York';
 WITH facts AS (
  SELECT a.bdr_user_id AS user_id,a.occurred_at,CASE a.channel WHEN 'outbound_call' THEN 'outbound_calls' ELSE 'inbound_calls' END AS metric
  FROM public.sales_commercial_prospect_activity_current a
  WHERE p_role='bdr' AND a.channel IN ('outbound_call','inbound_call') AND a.occurred_at>=lo AND a.occurred_at<hi
   AND (p_scope='team' OR a.bdr_user_id=p_actor)
  UNION ALL SELECT a.bdr_user_id,a.occurred_at,'decision_makers_confirmed'
  FROM public.sales_commercial_analytics_first_milestones a WHERE p_role='bdr' AND a.milestone_rank=2
   AND a.occurred_at>=lo AND a.occurred_at<hi AND (p_scope='team' OR a.bdr_user_id=p_actor)
  UNION ALL SELECT h.bdr_user_id,h.created_at,'targets_identified' FROM public.sales_commercial_handoffs h
   WHERE p_role='bdr' AND h.created_at>=lo AND h.created_at<hi AND (p_scope='team' OR h.bdr_user_id=p_actor)
  UNION ALL SELECT e.actor_user_id,e.occurred_at,'targets_qualified' FROM public.sales_commercial_target_events e
   WHERE p_role='ae' AND e.event_type='qualified' AND e.occurred_at>=lo AND e.occurred_at<hi AND (p_scope='team' OR e.actor_user_id=p_actor)
  UNION ALL SELECT o.created_by,o.created_at,'opportunities_created' FROM public.sales_commercial_opportunities o
   WHERE p_role='ae' AND o.created_at>=lo AND o.created_at<hi AND (p_scope='team' OR o.created_by=p_actor) AND NOT EXISTS(SELECT 1 FROM public.sales_commercial_legacy_pipeline_snapshots s WHERE s.opportunity_id=o.id)
  UNION ALL SELECT e.actor_user_id,e.occurred_at,CASE WHEN e.event_type='won' THEN 'won' WHEN e.classification='advance' THEN 'advances' ELSE 'continuations' END
   FROM public.sales_commercial_opportunity_events e
   WHERE p_role='ae' AND (e.event_type='won' OR (e.event_type='activity' AND e.classification IN ('advance','continuation')))
    AND e.occurred_at>=lo AND e.occurred_at<hi AND (p_scope='team' OR e.actor_user_id=p_actor)
 ), counts AS (
  SELECT user_id,date_trunc('week',occurred_at AT TIME ZONE 'America/New_York')::DATE AS week,metric,count(*)::INTEGER AS n
  FROM facts GROUP BY 1,2,3
 ), weekly AS (
  SELECT user_id,week,jsonb_object_agg(metric,n) AS actual FROM counts GROUP BY user_id,week
 ), weeks AS (
  SELECT d::DATE AS week FROM generate_series((p_week-49)::TIMESTAMP,p_week::TIMESTAMP,interval '7 days') d
 ), people AS (
  SELECT p_actor AS user_id WHERE p_scope='mine'
  UNION SELECT r.user_id FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
   WHERE p_scope='team' AND r.role_code=p_role AND r.is_active AND u.is_active
  UNION SELECT user_id FROM weekly
 ), roster AS (
  SELECT w.week,p.user_id,concat_ws(' ',u.first_name,u.last_name) AS name,u.is_active,
   COALESCE(r.is_active AND u.is_active,FALSE) AS active_role,
   (r.created_at IS NOT NULL AND (r.created_at AT TIME ZONE 'America/New_York')::DATE<w.week+7
    AND (r.is_active AND u.is_active OR a.actual IS NOT NULL)) AS eligible_for_goals,
   COALESCE(a.actual,'{}'::JSONB) AS actual
  FROM weeks w CROSS JOIN people p JOIN public.sales_users u ON u.id=p.user_id
  LEFT JOIN public.sales_commercial_user_roles r ON r.user_id=p.user_id AND r.role_code=p_role
  LEFT JOIN weekly a ON a.user_id=p.user_id AND a.week=w.week
  -- Current assigned reps are included from their recorded role creation
  -- week. Historical contributors remain visible in their worked weeks.
  WHERE a.actual IS NOT NULL OR (r.is_active AND u.is_active AND (r.created_at AT TIME ZONE 'America/New_York')::DATE<w.week+7)
   OR (p_scope='mine' AND w.week=p_week)
 ), settings AS (
  SELECT r.*,COALESCE(def.goals,'{}'::JSONB) AS defaults,COALESCE(personal.goals,'{}'::JSONB) AS personal
  FROM roster r
  LEFT JOIN LATERAL public.sales_commercial_goal_effective(p_role,NULL,r.week) def ON TRUE
  LEFT JOIN LATERAL public.sales_commercial_goal_effective(p_role,r.user_id,r.week) personal ON TRUE
 ), cells AS (
  SELECT s.week,s.user_id,s.name,s.is_active,s.active_role,m.metric_key,
   CASE m.metric_key
   WHEN 'target_call_rate' THEN round(100*COALESCE((s.actual->>'targets_identified')::NUMERIC,0)/NULLIF(COALESCE((s.actual->>'outbound_calls')::NUMERIC,0),0),2)
   WHEN 'logged_callback_rate' THEN round(100*COALESCE((s.actual->>'inbound_calls')::NUMERIC,0)/NULLIF(COALESCE((s.actual->>'outbound_calls')::NUMERIC,0)+COALESCE((s.actual->>'inbound_calls')::NUMERIC,0),0),2)
   WHEN 'advance_share' THEN round(100*COALESCE((s.actual->>'advances')::NUMERIC,0)/NULLIF(COALESCE((s.actual->>'advances')::NUMERIC,0)+COALESCE((s.actual->>'continuations')::NUMERIC,0),0),2)
   ELSE COALESCE((s.actual->>m.metric_key)::NUMERIC,0) END AS actual,
   CASE WHEN NOT s.eligible_for_goals THEN NULL WHEN s.personal ? m.metric_key THEN (s.personal->>m.metric_key)::NUMERIC
    ELSE (s.defaults->>m.metric_key)::NUMERIC END AS goal,
   CASE WHEN NOT s.eligible_for_goals THEN 'none'
    WHEN s.personal ? m.metric_key THEN CASE WHEN s.personal->>m.metric_key IS NULL THEN 'disabled' ELSE 'personal' END
    WHEN s.defaults ? m.metric_key THEN 'default' ELSE 'none' END AS source
  FROM settings s CROSS JOIN public.sales_commercial_goal_metrics(p_role) m
 ), rows AS (
  SELECT week,user_id,name,is_active,active_role,
   jsonb_object_agg(metric_key,jsonb_build_object('actual',actual,'goal',goal,'source',source)) AS metrics
  FROM cells GROUP BY week,user_id,name,is_active,active_role
 )
 SELECT jsonb_build_object('role',p_role,'scope',p_scope,'week',p_week,'through',LEAST(today,p_week+6),'current_week',monday,
  'weeks',(SELECT jsonb_agg(week ORDER BY week) FROM weeks),
  'rows',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.week,r.name,r.user_id) FROM rows r),'[]'::JSONB))
 INTO result;
 RETURN result;
END;$$;

COMMIT;
