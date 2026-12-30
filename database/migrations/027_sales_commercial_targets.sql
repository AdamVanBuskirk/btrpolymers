-- Phase 4: AE target qualification and initial opportunity creation.
-- Requires 026; no production records seeded or deleted.
BEGIN;

CREATE TABLE public.sales_commercial_target_settings (
 id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK(id),
 initial_days INTEGER NOT NULL DEFAULT 0 CHECK(initial_days BETWEEN 0 AND 365),
 target_spread NUMERIC(12,6) NOT NULL DEFAULT .06 CHECK(target_spread BETWEEN 0 AND 100),
 warehouse_rate NUMERIC(12,6) NOT NULL DEFAULT .02 CHECK(warehouse_rate BETWEEN 0 AND 100),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.sales_commercial_target_settings DEFAULT VALUES;
CREATE TABLE public.sales_commercial_target_outcomes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 kind TEXT NOT NULL CHECK(kind IN ('activity','close')),
 name TEXT NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 150),
 delay_days INTEGER NOT NULL DEFAULT 3 CHECK(delay_days BETWEEN 0 AND 365),
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order BETWEEN 0 AND 100000),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sc_target_outcomes_unique ON public.sales_commercial_target_outcomes(kind,lower(btrim(name)));
INSERT INTO public.sales_commercial_target_outcomes(kind,name,delay_days,sort_order) VALUES
 ('activity','Decision-maker reached',3,10),('activity','No response',2,20),
 ('activity','Awaiting information',3,30),('activity','Internal commercial review',2,40),
 ('activity','Other follow-up',3,50),
 ('close','Uncompetitive pricing',0,10),('close','Insufficient volume',0,20),
 ('close','Freight / load weight uneconomic',0,30),('close','Material / quality unsuitable',0,40),
 ('close','Credit or payment terms',0,50),('close','Timing / contract barrier',0,60),
 ('close','Unable to qualify / other',0,70);

ALTER TABLE public.sales_commercial_targets ALTER COLUMN handoff_id DROP NOT NULL;
ALTER TABLE public.sales_commercial_targets
 ADD COLUMN origin TEXT NOT NULL DEFAULT 'handoff' CHECK(origin IN ('handoff','direct')),
 ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 ADD COLUMN next_followup_on DATE,
 ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 ADD COLUMN closed_at TIMESTAMPTZ,
 ADD COLUMN close_reason_id UUID REFERENCES public.sales_commercial_target_outcomes(id) ON DELETE RESTRICT,
 ADD COLUMN close_reason_name TEXT,
 ADD COLUMN close_note TEXT NOT NULL DEFAULT '' CHECK(char_length(close_note)<=2000),
 ADD COLUMN review_on DATE,
 ADD CONSTRAINT sc_targets_origin_check CHECK((origin='handoff')=(handoff_id IS NOT NULL));
UPDATE public.sales_commercial_targets SET next_followup_on=(created_at AT TIME ZONE 'America/New_York')::date,updated_by=created_by
 WHERE status='open';
-- Legacy Phase 3D produced only open targets. No target state is destroyed.
CREATE UNIQUE INDEX sc_targets_open_scope ON public.sales_commercial_targets(account_id) WHERE status='open';

CREATE TABLE public.sales_commercial_target_qualifications (
 target_id UUID NOT NULL REFERENCES public.sales_commercial_targets(id) ON DELETE RESTRICT,
 revision INTEGER NOT NULL CHECK(revision>0),
 actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 data JSONB NOT NULL CHECK(jsonb_typeof(data)='object' AND jsonb_typeof(data->'materials')='array'),
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(target_id,revision)
);
CREATE VIEW public.sales_commercial_target_qualification_current WITH (security_invoker=true) AS
 SELECT DISTINCT ON(target_id) * FROM public.sales_commercial_target_qualifications ORDER BY target_id,revision DESC;

CREATE TABLE public.sales_commercial_target_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 target_id UUID NOT NULL REFERENCES public.sales_commercial_targets(id) ON DELETE RESTRICT,
 version INTEGER NOT NULL CHECK(version>0),
 event_type TEXT NOT NULL CHECK(event_type IN ('created','qualification_saved','activity','callback','reassigned','qualified','closed')),
 actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 outcome_name TEXT,
 channel TEXT CHECK(channel IS NULL OR channel IN ('outbound_call','inbound_call','email','meeting','other')),
 notes TEXT NOT NULL DEFAULT '' CHECK(char_length(notes)<=10000),
 next_followup_on DATE,
 details JSONB NOT NULL DEFAULT '{}'::jsonb,
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(target_id,version)
);
CREATE INDEX sc_target_events_history_idx ON public.sales_commercial_target_events(target_id,occurred_at DESC,id);

CREATE TABLE public.sales_commercial_opportunities (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id UUID NOT NULL REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
 target_id UUID UNIQUE REFERENCES public.sales_commercial_targets(id) ON DELETE RESTRICT,
 owner_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 origin TEXT NOT NULL CHECK(origin IN ('target','direct')),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','won','ongoing','lost')),
 opportunity_type TEXT NOT NULL CHECK(opportunity_type IN ('program','ongoing_spot','spot','spot_and_program')),
 probability NUMERIC(5,2) CHECK(probability BETWEEN 0 AND 100),
 estimated_close_on DATE,
 decision_maker_id UUID REFERENCES public.sales_commercial_contacts(id) ON DELETE RESTRICT,
 qualification_snapshot JSONB NOT NULL CHECK(jsonb_typeof(qualification_snapshot)='object'),
 qualification_exception TEXT NOT NULL DEFAULT '' CHECK(char_length(qualification_exception)<=2000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 CHECK((origin='target')=(target_id IS NOT NULL))
);
CREATE UNIQUE INDEX sc_opportunities_open_scope ON public.sales_commercial_opportunities(account_id) WHERE status='open';
CREATE INDEX sc_opportunities_owner_status_idx ON public.sales_commercial_opportunities(owner_user_id,status,created_at DESC);
CREATE TABLE public.sales_commercial_opportunity_materials (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 opportunity_id UUID NOT NULL REFERENCES public.sales_commercial_opportunities(id) ON DELETE RESTRICT,
 source_material_id UUID NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('supplier','customer')),
 material TEXT NOT NULL DEFAULT '',
 grade_id UUID REFERENCES public.sales_material_grades(id) ON DELETE RESTRICT,
 grade_name TEXT,
 packaging TEXT NOT NULL DEFAULT '',
 quality TEXT NOT NULL DEFAULT '',
 load_frequency TEXT NOT NULL DEFAULT '',
 average_load_lbs NUMERIC(18,3) CHECK(average_load_lbs BETWEEN 0 AND 1000000000),
 monthly_lbs NUMERIC(18,3) CHECK(monthly_lbs BETWEEN 0 AND 1000000000),
 buy_price NUMERIC(12,6) CHECK(buy_price BETWEEN -100 AND 100),
 sell_price NUMERIC(12,6) CHECK(sell_price BETWEEN -100 AND 100),
 freight_per_lb NUMERIC(12,6) CHECK(freight_per_lb BETWEEN 0 AND 100),
 through_warehouse BOOLEAN NOT NULL DEFAULT FALSE,
 warehouse_per_lb NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK(warehouse_per_lb BETWEEN 0 AND 100),
 needs_counterparty BOOLEAN NOT NULL DEFAULT TRUE,
 notes TEXT NOT NULL DEFAULT '',
 UNIQUE(opportunity_id,source_material_id),
 CHECK(through_warehouse OR warehouse_per_lb=0)
);

-- Ownership / pipeline protection. One active target or open opportunity
-- for a corporate or facility account scope. Other facilities are independent.
CREATE FUNCTION public.sales_commercial_require_pipeline_scope(p_account UUID,p_handoff UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.sales_commercial_accounts WHERE id=p_account FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE='P0002'; END IF;
 PERFORM public.sales_commercial_require_active_lead_scope(p_account);
 IF EXISTS(SELECT 1 FROM public.sales_commercial_targets t WHERE t.account_id=p_account AND t.status='open')
 OR EXISTS(SELECT 1 FROM public.sales_commercial_opportunities o WHERE o.account_id=p_account AND o.status='open')
 OR EXISTS(SELECT 1 FROM public.sales_commercial_handoffs h WHERE h.account_id=p_account AND h.status='pending'
           AND h.id IS DISTINCT FROM p_handoff)
 THEN RAISE EXCEPTION 'An active pipeline record already exists for this scope' USING ERRCODE='23505'; END IF;
END;
$$;
CREATE FUNCTION public.sales_commercial_target_insert_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_initial INTEGER;
BEGIN
 IF NEW.status='open' THEN
   PERFORM public.sales_commercial_require_pipeline_scope(NEW.account_id,NEW.handoff_id);
 END IF;
 SELECT initial_days INTO v_initial FROM public.sales_commercial_target_settings WHERE id=TRUE;
 NEW.next_followup_on:=COALESCE(NEW.next_followup_on,(clock_timestamp() AT TIME ZONE 'America/New_York')::date+v_initial);
 NEW.updated_by:=COALESCE(NEW.updated_by,NEW.created_by);
 RETURN NEW;
END;
$$;
CREATE TRIGGER sc_target_insert_guard BEFORE INSERT ON public.sales_commercial_targets
 FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_target_insert_guard();

-- Initial data from BDR snapshot: no invented economic estimates.
CREATE FUNCTION public.sales_commercial_target_seed(p_target UUID,p_actor UUID,p_handoff UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path='' AS $$
DECLARE h public.sales_commercial_handoffs%ROWTYPE;
 v_materials JSONB;v_data JSONB;v_contact UUID;
BEGIN
 SELECT * INTO h FROM public.sales_commercial_handoffs WHERE id=p_handoff;
 IF h.decision_maker_snapshot->>'id' IS NOT NULL THEN v_contact:=(h.decision_maker_snapshot->>'id')::UUID; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id',gen_random_uuid(),'direction',COALESCE(m.value->>'direction','supplier'),'material',COALESCE(m.value->>'material',''),
    'grade_id',m.value->'grade_id','grade_name',m.value->'grade_name','packaging','','quality','',
    'load_frequency',COALESCE(m.value->>'load_frequency',''),'average_load_lbs',m.value->'average_load_lbs',
    'monthly_lbs',m.value->'monthly_lbs','buy_price',NULL,'sell_price',NULL,'freight_per_lb',NULL,
    'through_warehouse',FALSE,'warehouse_per_lb',0,'needs_counterparty',TRUE,'notes',COALESCE(m.value->>'notes','')
  ) ORDER BY m.ordinality),'[]'::jsonb) INTO v_materials
 FROM jsonb_array_elements(COALESCE(h.qualification_snapshot->'materials','[]'::jsonb)) WITH ORDINALITY m(value,ordinality);
 v_data:=jsonb_build_object('decision_maker_id',v_contact,'opportunity_type',NULL,'probability',NULL,
  'estimated_close_on',NULL,'credit_terms','','notes',COALESCE(h.qualification_snapshot->>'notes',''),'materials',v_materials);
 INSERT INTO public.sales_commercial_target_qualifications(target_id,revision,actor_user_id,data) VALUES(p_target,1,p_actor,v_data);
 INSERT INTO public.sales_commercial_target_events(target_id,version,event_type,actor_user_id,notes,next_followup_on)
 SELECT id,1,'created',p_actor,notes,next_followup_on FROM public.sales_commercial_targets WHERE id=p_target;
END;
$$;
CREATE FUNCTION public.sales_commercial_target_after_insert()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM public.sales_commercial_target_seed(NEW.id,NEW.created_by,NEW.handoff_id);
 RETURN NEW;
END;
$$;
CREATE TRIGGER sc_target_after_insert AFTER INSERT ON public.sales_commercial_targets FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_target_after_insert();
DO $$
DECLARE t RECORD;
BEGIN
 FOR t IN SELECT id,created_by,handoff_id FROM public.sales_commercial_targets LOOP
  PERFORM public.sales_commercial_target_seed(t.id,t.created_by,t.handoff_id);
 END LOOP;
END;
$$;

-- Available leads may be explicitly claimed by an AE via direct creation.
-- This distinct terminal state never silently returns to the BDR queue.
ALTER TABLE public.sales_commercial_leads DROP CONSTRAINT sales_commercial_leads_status_check;
ALTER TABLE public.sales_commercial_leads ADD CONSTRAINT sales_commercial_leads_status_check
 CHECK(status IN ('available','assigned','on_hold','disqualified','handed_off','ae_owned'));
ALTER TABLE public.sales_commercial_lead_events DROP CONSTRAINT sales_commercial_lead_events_previous_status_check;
ALTER TABLE public.sales_commercial_lead_events DROP CONSTRAINT sales_commercial_lead_events_new_status_check;
ALTER TABLE public.sales_commercial_lead_events ADD CONSTRAINT sales_commercial_lead_events_previous_status_check
 CHECK(previous_status IN ('available','assigned','on_hold','disqualified','handed_off','ae_owned'));
ALTER TABLE public.sales_commercial_lead_events ADD CONSTRAINT sales_commercial_lead_events_new_status_check
 CHECK(new_status IN ('available','assigned','on_hold','disqualified','handed_off','ae_owned'));
CREATE FUNCTION public.sales_commercial_ae_lead_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.status='ae_owned' AND NEW.status<>'ae_owned' THEN RAISE EXCEPTION 'AE-owned lead cannot return to BDR queue' USING ERRCODE='23514'; END IF;
  IF NEW.status='ae_owned' AND OLD.status<>'ae_owned' THEN
   IF OLD.status<>'available' OR NOT EXISTS(SELECT 1 FROM public.sales_commercial_targets t WHERE t.account_id=NEW.account_id AND t.status='open')
        AND NOT EXISTS(SELECT 1 FROM public.sales_commercial_opportunities o WHERE o.account_id=NEW.account_id AND o.status='open')
   THEN RAISE EXCEPTION 'Direct AE intake required' USING ERRCODE='23514'; END IF;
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
CREATE TRIGGER sc_ae_lead_guard BEFORE INSERT OR UPDATE OF status ON public.sales_commercial_leads
 FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_ae_lead_guard();

-- Current owner only; management has an explicit reassignment operation.
CREATE FUNCTION public.sales_commercial_lock_target(p_id UUID,p_actor UUID,p_version INTEGER,p_manager BOOLEAN DEFAULT FALSE)
RETURNS public.sales_commercial_targets LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t public.sales_commercial_targets%ROWTYPE;
BEGIN
 SELECT * INTO t FROM public.sales_commercial_targets WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Target not found' USING ERRCODE='P0002'; END IF;
 IF p_manager THEN PERFORM public.sales_commercial_require_handoff_manager(p_actor);
 ELSIF t.owner_user_id IS DISTINCT FROM p_actor OR NOT public.sales_commercial_handoff_recipient(p_actor,TRUE) THEN
  RAISE EXCEPTION 'Target ownership required' USING ERRCODE='42501';
 END IF;
 IF t.status<>'open' OR t.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Target changed' USING ERRCODE='40001'; END IF;
 RETURN t;
END;
$$;

-- Strict normalize-at-write. Null prices and volumes stay null; negative
-- material prices are permitted (tipping fees), never negative freight.
CREATE FUNCTION public.sales_commercial_normalize_target_data(p_account UUID,p_data JSONB)
RETURNS JSONB LANGUAGE plpgsql SET search_path='' AS $$
DECLARE m JSONB; result JSONB:='[]'::jsonb; v_id UUID; v_grade UUID; v_label TEXT; v_contact UUID;
 v_n NUMERIC; k TEXT; v_through BOOLEAN; v_need BOOLEAN; v_wh NUMERIC; v_type TEXT; v_probability NUMERIC; v_close DATE;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR jsonb_typeof(p_data->'materials') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_data->'materials')>50 OR octet_length(p_data::TEXT)>150000
 THEN RAISE EXCEPTION 'Invalid qualification input' USING ERRCODE='23514'; END IF;
 v_contact:=NULLIF(p_data->>'decision_maker_id','')::UUID;
 PERFORM public.sales_commercial_require_prospect_contact(p_account,v_contact);
 v_type:=NULLIF(p_data->>'opportunity_type','');
 IF v_type IS NOT NULL AND v_type NOT IN ('program','ongoing_spot','spot','spot_and_program') THEN RAISE EXCEPTION 'Invalid opportunity type' USING ERRCODE='23514'; END IF;
 v_probability:=NULLIF(p_data->>'probability','')::NUMERIC;
 IF v_probability IS NOT NULL AND NOT(v_probability BETWEEN 0 AND 100) THEN RAISE EXCEPTION 'Invalid close probability' USING ERRCODE='23514'; END IF;
 v_close:=NULLIF(p_data->>'estimated_close_on','')::DATE;
 IF char_length(COALESCE(p_data->>'credit_terms',''))>2000 OR char_length(COALESCE(p_data->>'notes',''))>10000 THEN RAISE EXCEPTION 'Qualification notes too long' USING ERRCODE='23514'; END IF;
 FOR m IN SELECT value FROM jsonb_array_elements(p_data->'materials') LOOP
  IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR COALESCE(m->>'direction','') NOT IN ('supplier','customer')
   OR jsonb_typeof(m->'through_warehouse') IS DISTINCT FROM 'boolean' OR jsonb_typeof(m->'needs_counterparty') IS DISTINCT FROM 'boolean'
  THEN RAISE EXCEPTION 'Invalid material stream' USING ERRCODE='23514'; END IF;
  v_id:=(m->>'id')::UUID;
  IF v_id IS NULL OR EXISTS(SELECT 1 FROM jsonb_array_elements(result) x WHERE x->>'id'=v_id::TEXT) THEN RAISE EXCEPTION 'Unique material row ID required' USING ERRCODE='23514'; END IF;
  v_grade:=NULLIF(m->>'grade_id','')::UUID;v_label:=NULL;
  IF v_grade IS NOT NULL THEN
    SELECT concat_ws(' / ',f.name,g.name) INTO v_label FROM public.sales_material_grades g JOIN public.sales_material_families f ON f.id=g.family_id WHERE g.id=v_grade;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid material grade' USING ERRCODE='23514'; END IF;
  END IF;
  FOREACH k IN ARRAY ARRAY['material','packaging','quality','load_frequency','notes'] LOOP
   IF jsonb_typeof(m->k) IS DISTINCT FROM 'string' OR char_length(m->>k)>2000 THEN RAISE EXCEPTION 'Invalid material description' USING ERRCODE='23514'; END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['monthly_lbs','average_load_lbs','buy_price','sell_price','freight_per_lb','warehouse_per_lb'] LOOP
   IF m->k IS NOT NULL AND jsonb_typeof(m->k) NOT IN ('null','number') THEN RAISE EXCEPTION 'Invalid material numeric value' USING ERRCODE='23514'; END IF;
   v_n:=(m->>k)::NUMERIC;
   IF v_n IS NOT NULL AND ((k IN ('monthly_lbs','average_load_lbs') AND NOT(v_n BETWEEN 0 AND 1000000000))
    OR (k IN ('buy_price','sell_price') AND NOT(v_n BETWEEN -100 AND 100))
    OR (k IN ('freight_per_lb','warehouse_per_lb') AND NOT(v_n BETWEEN 0 AND 100))) THEN RAISE EXCEPTION 'Material number out of range' USING ERRCODE='23514'; END IF;
  END LOOP;
  v_through:=(m->>'through_warehouse')::BOOLEAN;v_need:=(m->>'needs_counterparty')::BOOLEAN;
  v_wh:=COALESCE((m->>'warehouse_per_lb')::NUMERIC,0);
  IF NOT v_through AND v_wh<>0 OR v_through AND m->>'warehouse_per_lb' IS NULL THEN RAISE EXCEPTION 'Invalid warehouse rate' USING ERRCODE='23514'; END IF;
  result:=result||jsonb_build_array(jsonb_build_object(
   'id',v_id,'direction',m->>'direction','material',btrim(m->>'material'),'grade_id',v_grade,'grade_name',v_label,
   'packaging',btrim(m->>'packaging'),'quality',btrim(m->>'quality'),'load_frequency',btrim(m->>'load_frequency'),
   'average_load_lbs',round((m->>'average_load_lbs')::NUMERIC,3),'monthly_lbs',round((m->>'monthly_lbs')::NUMERIC,3),
   'buy_price',round((m->>'buy_price')::NUMERIC,6),'sell_price',round((m->>'sell_price')::NUMERIC,6),
   'freight_per_lb',round((m->>'freight_per_lb')::NUMERIC,6),'through_warehouse',v_through,'warehouse_per_lb',round(v_wh,6),
   'needs_counterparty',v_need,'notes',btrim(m->>'notes')));
 END LOOP;
 RETURN jsonb_build_object('decision_maker_id',v_contact,'opportunity_type',v_type,'probability',round(v_probability,2),
   'estimated_close_on',v_close,'credit_terms',btrim(COALESCE(p_data->>'credit_terms','')),
   'notes',btrim(COALESCE(p_data->>'notes','')),'materials',result);
END;
$$;
CREATE FUNCTION public.sales_commercial_target_gaps(p_data JSONB,p_spread NUMERIC)
RETURNS TEXT[] LANGUAGE plpgsql SET search_path='' AS $$
DECLARE m JSONB; gaps TEXT[]:=ARRAY[]::TEXT[]; i INTEGER:=0; v_spread NUMERIC;
BEGIN
 IF p_data->>'decision_maker_id' IS NULL THEN gaps:=array_append(gaps,'Decision-maker not identified'); END IF;
 FOR m IN SELECT value FROM jsonb_array_elements(p_data->'materials') LOOP
  i:=i+1;
  IF COALESCE(m->>'material','')='' AND m->>'grade_id' IS NULL THEN gaps:=array_append(gaps,'Material '||i||': material not identified'); END IF;
  IF COALESCE((m->>'monthly_lbs')::NUMERIC,0)<=0 AND (COALESCE((m->>'average_load_lbs')::NUMERIC,0)<=0 OR COALESCE(m->>'load_frequency','')='') THEN
    gaps:=array_append(gaps,'Material '||i||': volume not established');
  END IF;
  IF (m->>'direction'='supplier' AND m->>'buy_price' IS NULL) OR (m->>'direction'='customer' AND m->>'sell_price' IS NULL) THEN gaps:=array_append(gaps,'Material '||i||': price on qualified side missing'); END IF;
  v_spread:=(m->>'sell_price')::NUMERIC-(m->>'buy_price')::NUMERIC-(m->>'freight_per_lb')::NUMERIC-(m->>'warehouse_per_lb')::NUMERIC;
  IF v_spread IS NOT NULL AND v_spread<p_spread THEN gaps:=array_append(gaps,'Material '||i||': estimated spread below target'); END IF;
  IF v_spread IS NULL AND NOT (m->>'needs_counterparty')::BOOLEAN THEN gaps:=array_append(gaps,'Material '||i||': economics incomplete despite identified counterparty'); END IF;
 END LOOP;
 RETURN gaps;
END;
$$;
CREATE FUNCTION public.sales_commercial_save_target(p_id UUID,p_actor UUID,p_version INTEGER,p_data JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.sales_commercial_targets%ROWTYPE; v_data JSONB;
BEGIN
 t:=public.sales_commercial_lock_target(p_id,p_actor,p_version);
 PERFORM public.sales_commercial_require_active_lead_scope(t.account_id);
 v_data:=public.sales_commercial_normalize_target_data(t.account_id,p_data);
 UPDATE public.sales_commercial_targets SET version=version+1,updated_at=clock_timestamp(),updated_by=p_actor WHERE id=p_id RETURNING * INTO t;
 INSERT INTO public.sales_commercial_target_qualifications(target_id,revision,actor_user_id,data) VALUES(p_id,t.version,p_actor,v_data);
 INSERT INTO public.sales_commercial_target_events(target_id,version,event_type,actor_user_id,notes,next_followup_on)
 VALUES(p_id,t.version,'qualification_saved',p_actor,'Qualification updated',t.next_followup_on);
 RETURN jsonb_build_object('version',t.version);
END;
$$;

-- Worklog and callback/disposition actions with optimistic versions.
CREATE FUNCTION public.sales_commercial_target_action(p_id UUID,p_actor UUID,p_version INTEGER,p_action TEXT,p_outcome UUID,p_channel TEXT,
 p_note TEXT,p_date DATE,p_recipient UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.sales_commercial_targets%ROWTYPE; o public.sales_commercial_target_outcomes%ROWTYPE; d DATE;
 v_event TEXT;v_details JSONB:='{}'::jsonb; v_old_owner UUID; today DATE:=(clock_timestamp() AT TIME ZONE 'America/New_York')::date;
BEGIN
 IF p_action NOT IN ('activity','callback','close','reassign') OR p_action IS NULL OR char_length(btrim(COALESCE(p_note,''))) NOT BETWEEN 1 AND 2000 THEN
  RAISE EXCEPTION 'Action and note required' USING ERRCODE='23514'; END IF;
 t:=public.sales_commercial_lock_target(p_id,p_actor,p_version,p_action='reassign');
 v_old_owner:=t.owner_user_id;d:=t.next_followup_on;v_event:=p_action;
 IF p_action IN ('activity','callback') THEN PERFORM public.sales_commercial_require_active_lead_scope(t.account_id); END IF;
 IF p_date IS NOT NULL AND p_date<today THEN RAISE EXCEPTION 'Choose a date on or after today' USING ERRCODE='23514'; END IF;
 IF p_action IN ('activity','close') THEN
  SELECT * INTO o FROM public.sales_commercial_target_outcomes WHERE id=p_outcome AND is_active
   AND kind=CASE WHEN p_action='close' THEN 'close' ELSE 'activity' END FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Select an active outcome' USING ERRCODE='23514'; END IF;
 END IF;
 IF p_action='activity' THEN
  IF COALESCE(p_channel,'') NOT IN ('outbound_call','inbound_call','email','meeting','other') THEN RAISE EXCEPTION 'Select activity channel' USING ERRCODE='23514'; END IF;
  d:=COALESCE(p_date,today+o.delay_days);
 ELSIF p_action='callback' THEN
  IF p_date IS NULL THEN RAISE EXCEPTION 'Choose follow-up date' USING ERRCODE='23514'; END IF;
  d:=p_date;
 ELSIF p_action='close' THEN
  d:=NULL;v_event:='closed';v_details:=jsonb_build_object('reason_id',o.id,'review_on',p_date);
  UPDATE public.sales_commercial_targets SET status='closed',closed_at=clock_timestamp(),close_reason_id=o.id,close_reason_name=o.name,close_note=btrim(p_note),review_on=p_date WHERE id=p_id;
 ELSE
  v_event:='reassigned';
  IF p_recipient IS NULL OR p_recipient=t.owner_user_id OR NOT public.sales_commercial_handoff_recipient(p_recipient,FALSE) THEN RAISE EXCEPTION 'Select a different active AE' USING ERRCODE='23514'; END IF;
  UPDATE public.sales_commercial_targets SET owner_user_id=p_recipient WHERE id=p_id;
  v_details:=jsonb_build_object('from_owner_id',v_old_owner,'to_owner_id',p_recipient);
 END IF;
 UPDATE public.sales_commercial_targets SET version=version+1,next_followup_on=d,updated_at=clock_timestamp(),updated_by=p_actor WHERE id=p_id RETURNING * INTO t;
 INSERT INTO public.sales_commercial_target_events(target_id,version,event_type,actor_user_id,outcome_name,channel,notes,next_followup_on,details)
 VALUES(p_id,t.version,v_event,p_actor,o.name,CASE WHEN p_action='activity' THEN p_channel ELSE NULL END,btrim(p_note),d,v_details);
 RETURN jsonb_build_object('version',t.version,'status',t.status);
END;
$$;

CREATE FUNCTION public.sales_commercial_insert_opportunity(p_id UUID,p_account UUID,p_target UUID,p_actor UUID,p_data JSONB,p_exception TEXT)
RETURNS UUID LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_setting public.sales_commercial_target_settings%ROWTYPE; gaps TEXT[]; m JSONB;
BEGIN
 SELECT * INTO v_setting FROM public.sales_commercial_target_settings WHERE id=TRUE FOR SHARE;
 IF p_data->>'opportunity_type' IS NULL OR jsonb_array_length(p_data->'materials')=0 OR NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(p_data->'materials') x WHERE COALESCE(x->>'material','')<>'' OR x->>'grade_id' IS NOT NULL
 ) THEN RAISE EXCEPTION 'Opportunity type and identified material are required' USING ERRCODE='23514'; END IF;
 gaps:=public.sales_commercial_target_gaps(p_data,v_setting.target_spread);
 IF char_length(COALESCE(btrim(p_exception),''))>2000 OR cardinality(gaps)>0 AND COALESCE(btrim(p_exception),'')='' THEN RAISE EXCEPTION 'Explain the qualification exception' USING ERRCODE='23514'; END IF;
 PERFORM public.sales_commercial_require_pipeline_scope(p_account,NULL);
 INSERT INTO public.sales_commercial_opportunities(id,account_id,target_id,owner_user_id,created_by,origin,opportunity_type,
   probability,estimated_close_on,decision_maker_id,qualification_snapshot,qualification_exception)
 VALUES(p_id,p_account,p_target,p_actor,p_actor,CASE WHEN p_target IS NULL THEN 'direct' ELSE 'target' END,p_data->>'opportunity_type',
   (p_data->>'probability')::NUMERIC,(p_data->>'estimated_close_on')::DATE,(p_data->>'decision_maker_id')::UUID,p_data,COALESCE(btrim(p_exception),''));
 FOR m IN SELECT value FROM jsonb_array_elements(p_data->'materials') LOOP
  INSERT INTO public.sales_commercial_opportunity_materials(opportunity_id,source_material_id,direction,material,grade_id,grade_name,
   packaging,quality,load_frequency,average_load_lbs,monthly_lbs,buy_price,sell_price,freight_per_lb,through_warehouse,warehouse_per_lb,needs_counterparty,notes)
  VALUES(p_id,(m->>'id')::UUID,m->>'direction',m->>'material',(m->>'grade_id')::UUID,m->>'grade_name',m->>'packaging',m->>'quality',m->>'load_frequency',
   (m->>'average_load_lbs')::NUMERIC,(m->>'monthly_lbs')::NUMERIC,(m->>'buy_price')::NUMERIC,(m->>'sell_price')::NUMERIC,(m->>'freight_per_lb')::NUMERIC,
   (m->>'through_warehouse')::BOOLEAN,(m->>'warehouse_per_lb')::NUMERIC,(m->>'needs_counterparty')::BOOLEAN,m->>'notes');
 END LOOP;
 RETURN p_id;
END;
$$;
CREATE FUNCTION public.sales_commercial_convert_target(p_id UUID,p_actor UUID,p_version INTEGER,p_request UUID,p_exception TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.sales_commercial_targets%ROWTYPE; v_data JSONB; prior public.sales_commercial_opportunities%ROWTYPE;
BEGIN
 SELECT * INTO prior FROM public.sales_commercial_opportunities WHERE id=p_request;
 IF FOUND THEN
  IF prior.target_id=p_id AND prior.owner_user_id=p_actor AND public.sales_commercial_handoff_recipient(p_actor,TRUE) THEN RETURN jsonb_build_object('id',prior.id); END IF;
  RAISE EXCEPTION 'Request already used' USING ERRCODE='23505';
 END IF;
 t:=public.sales_commercial_lock_target(p_id,p_actor,p_version);
 SELECT data INTO v_data FROM public.sales_commercial_target_qualification_current WHERE target_id=p_id;
 v_data:=public.sales_commercial_normalize_target_data(t.account_id,v_data);
 PERFORM 1 FROM public.sales_commercial_accounts WHERE id=t.account_id FOR UPDATE;
 UPDATE public.sales_commercial_targets SET status='qualified',next_followup_on=NULL,version=version+1,updated_at=clock_timestamp(),updated_by=p_actor WHERE id=p_id RETURNING * INTO t;
 PERFORM public.sales_commercial_insert_opportunity(p_request,t.account_id,p_id,p_actor,v_data,p_exception);
 INSERT INTO public.sales_commercial_target_events(target_id,version,event_type,actor_user_id,notes,details)
 VALUES(p_id,t.version,'qualified',p_actor,COALESCE(btrim(p_exception),''),jsonb_build_object('opportunity_id',p_request));
 RETURN jsonb_build_object('id',p_request);
END;
$$;

CREATE FUNCTION public.sales_commercial_add_target_contact(p_account UUID,p_actor UUID,p_contact JSONB)
RETURNS UUID LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.sales_commercial_accounts%ROWTYPE; c UUID; n TEXT:=btrim(COALESCE(p_contact->>'name',''));
 e TEXT:=btrim(COALESCE(p_contact->>'email','')); ph TEXT:=btrim(COALESCE(p_contact->>'direct_phone',''));
 digits TEXT:=regexp_replace(ph,'[^0-9]','','g');
BEGIN
 SELECT * INTO a FROM public.sales_commercial_accounts WHERE id=p_account;
 IF char_length(n) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Contact name required' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('btr-prospect-contact:'||a.company_id::TEXT,0));
 IF EXISTS(SELECT 1 FROM public.sales_commercial_contacts x WHERE x.company_id=a.company_id AND
   (lower(btrim(x.name))=lower(n) OR (e<>'' AND lower(btrim(x.email))=lower(e))
    OR (digits<>'' AND digits IN (regexp_replace(x.direct_phone,'[^0-9]','','g'),regexp_replace(x.mobile_phone,'[^0-9]','','g')))))
 THEN RAISE EXCEPTION 'Matching company contact already exists' USING ERRCODE='23505'; END IF;
 INSERT INTO public.sales_commercial_contacts(company_id,name,job_title,email,direct_phone,created_by,updated_by)
 VALUES(a.company_id,n,COALESCE(btrim(p_contact->>'job_title'),''),e,ph,p_actor,p_actor) RETURNING id INTO c;
 IF a.facility_id IS NOT NULL THEN
 INSERT INTO public.sales_commercial_contact_facilities(contact_id,facility_id,company_id,created_by,updated_by)
 VALUES(c,a.facility_id,a.company_id,p_actor,p_actor);
 END IF;
 RETURN c;
END;
$$;
CREATE FUNCTION public.sales_commercial_create_target_contact(p_id UUID,p_actor UUID,p_version INTEGER,p_contact JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.sales_commercial_targets%ROWTYPE; c UUID;
BEGIN
 t:=public.sales_commercial_lock_target(p_id,p_actor,p_version);
 PERFORM public.sales_commercial_require_active_lead_scope(t.account_id);
 c:=public.sales_commercial_add_target_contact(t.account_id,p_actor,p_contact);
 RETURN jsonb_build_object('id',c);
END;
$$;

-- Direct intake atomically claims only an available lead (never another
-- BDR's assignment), reuses existing scope, and enforces relationship ownership.
CREATE FUNCTION public.sales_commercial_direct_target(p_request UUID,p_actor UUID,p_kind TEXT,p_scope JSONB,p_data JSONB,p_exception TEXT,p_contact JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE co UUID; fa UUID; ac UUID; own UUID; prior_owner UUID; l public.sales_commercial_leads%ROWTYPE;
 n TEXT:=btrim(COALESCE(p_scope->>'company_name','')); fn TEXT:=btrim(COALESCE(p_scope->>'facility_name',''));
 ph TEXT:=btrim(COALESCE(p_scope->>'main_phone','')); city TEXT:=btrim(COALESCE(p_scope->>'city',''));
 st TEXT:=btrim(COALESCE(p_scope->>'state_region','')); v_data JSONB; c UUID; prior UUID;
BEGIN
 IF NOT public.sales_commercial_handoff_recipient(p_actor,TRUE) THEN RAISE EXCEPTION 'AE access required' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('target','opportunity') OR p_kind IS NULL THEN RAISE EXCEPTION 'Invalid intake kind' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('btr-target-request:'||p_request::TEXT,0));
 IF p_kind='target' THEN SELECT created_by INTO prior FROM public.sales_commercial_targets WHERE id=p_request AND origin='direct';
 ELSE SELECT created_by INTO prior FROM public.sales_commercial_opportunities WHERE id=p_request AND origin='direct'; END IF;
 IF FOUND THEN
  IF prior=p_actor THEN RETURN jsonb_build_object('id',p_request,'kind',p_kind); END IF;
  RAISE EXCEPTION 'Request already used' USING ERRCODE='23505';
 END IF;
 co:=NULLIF(p_scope->>'company_id','')::UUID;fa:=NULLIF(p_scope->>'facility_id','')::UUID;
 IF co IS NULL THEN
  IF fa IS NOT NULL OR n='' THEN RAISE EXCEPTION 'Company name required' USING ERRCODE='23514'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('btr-direct-company:'||lower(n),0));
  IF EXISTS(SELECT 1 FROM public.sales_commercial_companies x WHERE lower(x.name)=lower(n) OR
    (ph<>'' AND regexp_replace(x.main_phone,'[^0-9]','','g')=regexp_replace(ph,'[^0-9]','','g')))
  THEN RAISE EXCEPTION 'Matching company exists; select existing company' USING ERRCODE='23505'; END IF;
  INSERT INTO public.sales_commercial_companies(name,main_phone,industry,created_by,updated_by)
  VALUES(n,ph,NULLIF(p_scope->>'industry',''),p_actor,p_actor) RETURNING id INTO co;
 ELSE
  PERFORM 1 FROM public.sales_commercial_companies WHERE id=co AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active company required' USING ERRCODE='23514'; END IF;
 END IF;
 IF fa IS NOT NULL THEN
  PERFORM 1 FROM public.sales_commercial_facilities WHERE id=fa AND company_id=co AND is_active FOR SHARE;
  IF NOT FOUND OR fn<>'' THEN RAISE EXCEPTION 'Invalid facility scope' USING ERRCODE='23514'; END IF;
 ELSIF fn<>'' THEN
  IF city='' OR st='' THEN RAISE EXCEPTION 'Facility city and state required' USING ERRCODE='23514'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('btr-direct-facility:'||co::TEXT||':'||lower(city)||':'||lower(st),0));
  IF EXISTS(SELECT 1 FROM public.sales_commercial_facilities f WHERE f.company_id=co AND lower(f.city)=lower(city) AND lower(f.state_region)=lower(st))
  THEN RAISE EXCEPTION 'Existing facility in this city; select it for review' USING ERRCODE='23505'; END IF;
  INSERT INTO public.sales_commercial_facilities(company_id,name,city,state_region,main_phone,created_by,updated_by)
  VALUES(co,fn,city,st,ph,p_actor,p_actor) RETURNING id INTO fa;
 END IF;
 INSERT INTO public.sales_commercial_accounts(company_id,facility_id,created_by,updated_by)
 VALUES(co,fa,p_actor,p_actor) ON CONFLICT DO NOTHING;
 SELECT id INTO ac FROM public.sales_commercial_accounts WHERE company_id=co AND facility_id IS NOT DISTINCT FROM fa;
 SELECT * INTO l FROM public.sales_commercial_leads WHERE account_id=ac FOR UPDATE;
 -- Lock corporate + selected scope in consistent order before ownership check.
 PERFORM 1 FROM public.sales_commercial_accounts WHERE company_id=co AND (id=ac OR facility_id IS NULL) ORDER BY id FOR UPDATE;
 IF l.id IS NULL AND EXISTS(SELECT 1 FROM public.sales_commercial_leads WHERE account_id=ac) THEN RAISE EXCEPTION 'Lead changed' USING ERRCODE='40001'; END IF;
 PERFORM public.sales_commercial_require_pipeline_scope(ac,NULL);
 IF l.id IS NOT NULL AND l.status NOT IN ('available','handed_off','ae_owned') THEN
  RAISE EXCEPTION 'Lead is assigned, held or disqualified; leadership review required' USING ERRCODE='23514'; END IF;
 SELECT o.owner_user_id INTO own FROM public.sales_commercial_account_ownership o
 JOIN public.sales_commercial_accounts a ON a.id=o.account_id
 WHERE a.company_id=co AND a.is_active AND (a.id=ac OR a.facility_id IS NULL) AND o.ended_at IS NULL
 ORDER BY (a.id=ac) DESC LIMIT 1;
 IF own IS NOT NULL AND own<>p_actor THEN RAISE EXCEPTION 'Existing relationship owner required' USING ERRCODE='42501'; END IF;
 IF own IS NULL THEN
  SELECT x.owner_user_id INTO prior_owner FROM (
   SELECT owner_user_id,updated_at AS dt FROM public.sales_commercial_targets WHERE account_id=ac
   UNION ALL SELECT owner_user_id,created_at FROM public.sales_commercial_opportunities WHERE account_id=ac
   UNION ALL SELECT owner_user_id,created_at FROM public.sales_commercial_handoffs WHERE account_id=ac
  ) x ORDER BY dt DESC LIMIT 1;
  IF prior_owner IS NOT NULL AND prior_owner<>p_actor THEN RAISE EXCEPTION 'Existing relationship owner required' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_contact IS NOT NULL THEN
  c:=public.sales_commercial_add_target_contact(ac,p_actor,p_contact);
  p_data:=jsonb_set(p_data,'{decision_maker_id}',to_jsonb(c));
 END IF;
 v_data:=public.sales_commercial_normalize_target_data(ac,p_data);
 IF p_kind='target' THEN
  INSERT INTO public.sales_commercial_targets(id,account_id,owner_user_id,created_by,origin,status)
   VALUES(p_request,ac,p_actor,p_actor,'direct','open');
  UPDATE public.sales_commercial_targets SET version=2 WHERE id=p_request;
  INSERT INTO public.sales_commercial_target_qualifications(target_id,revision,actor_user_id,data) VALUES(p_request,2,p_actor,v_data);
  INSERT INTO public.sales_commercial_target_events(target_id,version,event_type,actor_user_id,notes) VALUES(p_request,2,'qualification_saved',p_actor,'Direct intake qualification');
 ELSE
  PERFORM public.sales_commercial_insert_opportunity(p_request,ac,NULL,p_actor,v_data,p_exception);
 END IF;
 IF l.status='available' THEN
  UPDATE public.sales_commercial_leads SET status='ae_owned',version=version+1,updated_by=p_actor,status_note='Direct AE intake' WHERE id=l.id RETURNING * INTO l;
  INSERT INTO public.sales_commercial_lead_events(lead_id,lead_version,event_type,previous_status,new_status,note,actor_user_id)
  VALUES(l.id,l.version,'transition','available','ae_owned','Direct AE intake',p_actor);
 END IF;
 RETURN jsonb_build_object('id',p_request,'kind',p_kind);
END;
$$;

CREATE VIEW public.sales_commercial_target_directory WITH(security_invoker=true) AS
 SELECT t.*,s.company_id,s.company_name,s.facility_id,s.facility_name,s.city,s.state_region,s.industry,s.main_phone,s.company_website,s.scope_active,s.search_text,
 concat_ws(' ',u.first_name,u.last_name) AS owner_name,h.bdr_user_id,h.tier_name,h.owner_user_id AS handoff_owner_user_id,
 h.notes AS handoff_notes,h.appointment_details AS handoff_appointment,h.exception_reason AS handoff_exception,o.id AS opportunity_id,
 q.data AS qualification,jsonb_array_length(q.data->'materials') AS material_count,
 CASE WHEN t.status='open' AND t.next_followup_on<(now() AT TIME ZONE 'America/New_York')::DATE THEN 'overdue'
 WHEN t.status='open' AND t.next_followup_on=(now() AT TIME ZONE 'America/New_York')::DATE THEN 'today'
 WHEN t.status='open' AND t.next_followup_on>(now() AT TIME ZONE 'America/New_York')::DATE THEN 'upcoming'
 WHEN t.status='closed' AND t.review_on<=(now() AT TIME ZONE 'America/New_York')::DATE THEN 'review_due'
 ELSE 'none' END AS due_bucket
 FROM public.sales_commercial_targets t JOIN public.sales_commercial_lead_scope_directory s ON s.account_id=t.account_id
 JOIN public.sales_users u ON u.id=t.owner_user_id
 LEFT JOIN public.sales_commercial_target_qualification_current q ON q.target_id=t.id
 LEFT JOIN public.sales_commercial_handoffs h ON h.id=t.handoff_id
 LEFT JOIN public.sales_commercial_opportunities o ON o.target_id=t.id;

CREATE VIEW public.sales_commercial_opportunity_directory WITH(security_invoker=true) AS
 SELECT o.*,s.company_id,s.company_name,s.facility_id,s.facility_name,s.city,s.state_region,s.industry,s.main_phone,s.company_website,s.scope_active,s.search_text,
 concat_ws(' ',u.first_name,u.last_name) AS owner_name,h.bdr_user_id,
 jsonb_array_length(o.qualification_snapshot->'materials') AS material_count
 FROM public.sales_commercial_opportunities o JOIN public.sales_commercial_lead_scope_directory s ON s.account_id=o.account_id
 JOIN public.sales_users u ON u.id=o.owner_user_id
 LEFT JOIN public.sales_commercial_targets t ON t.id=o.target_id LEFT JOIN public.sales_commercial_handoffs h ON h.id=t.handoff_id;

DO $$
DECLARE t TEXT; f TEXT;
BEGIN
 FOREACH t IN ARRAY ARRAY['sales_commercial_target_settings','sales_commercial_target_outcomes','sales_commercial_target_qualifications','sales_commercial_target_events','sales_commercial_opportunities','sales_commercial_opportunity_materials'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT ON public.%I TO service_role',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['sales_commercial_target_qualification_current','sales_commercial_target_directory','sales_commercial_opportunity_directory'] LOOP
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT ON public.%I TO service_role',t);
 END LOOP;
 FOREACH f IN ARRAY ARRAY[
 'sales_commercial_require_pipeline_scope(uuid,uuid)','sales_commercial_target_insert_guard()','sales_commercial_target_seed(uuid,uuid,uuid)',
 'sales_commercial_target_after_insert()','sales_commercial_ae_lead_guard()','sales_commercial_lock_target(uuid,uuid,integer,boolean)',
 'sales_commercial_normalize_target_data(uuid,jsonb)','sales_commercial_target_gaps(jsonb,numeric)','sales_commercial_save_target(uuid,uuid,integer,jsonb)',
 'sales_commercial_target_action(uuid,uuid,integer,text,uuid,text,text,date,uuid)','sales_commercial_insert_opportunity(uuid,uuid,uuid,uuid,jsonb,text)',
 'sales_commercial_convert_target(uuid,uuid,integer,uuid,text)','sales_commercial_add_target_contact(uuid,uuid,jsonb)',
 'sales_commercial_create_target_contact(uuid,uuid,integer,jsonb)','sales_commercial_direct_target(uuid,uuid,text,jsonb,jsonb,text,jsonb)'
 ] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon,authenticated,service_role';
 END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.sales_commercial_save_target(uuid,uuid,integer,jsonb),
 public.sales_commercial_target_action(uuid,uuid,integer,text,uuid,text,text,date,uuid),
 public.sales_commercial_convert_target(uuid,uuid,integer,uuid,text),
 public.sales_commercial_create_target_contact(uuid,uuid,integer,jsonb),
 public.sales_commercial_direct_target(uuid,uuid,text,jsonb,jsonb,text,jsonb) TO service_role;
GRANT UPDATE(initial_days,target_spread,warehouse_rate) ON public.sales_commercial_target_settings TO service_role;
GRANT INSERT(kind,name,delay_days,sort_order,is_active),UPDATE(name,delay_days,sort_order,is_active) ON public.sales_commercial_target_outcomes TO service_role;
CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.sales_commercial_target_settings FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.sales_commercial_target_outcomes FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
COMMIT;
