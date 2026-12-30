-- Phase 5A: opportunity work management, nonlinear requirements and lifecycle.
-- Requires 027. Transactional; preserves original qualification and existing data.
BEGIN;

CREATE TABLE public.sales_commercial_opportunity_cadences(
 opportunity_type TEXT PRIMARY KEY CHECK(opportunity_type IN ('program','ongoing_spot','spot','spot_and_program')),
 delay_days INTEGER NOT NULL CHECK(delay_days BETWEEN 0 AND 365),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO public.sales_commercial_opportunity_cadences(opportunity_type,delay_days) VALUES
 ('program',3),('ongoing_spot',3),('spot',2),('spot_and_program',3);

CREATE TABLE public.sales_commercial_opportunity_options(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 kind TEXT NOT NULL CHECK(kind IN ('activity','requirement','loss')),
 name TEXT NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 150),
 classification TEXT CHECK(classification IN ('advance','continuation')),
 delay_days INTEGER CHECK(delay_days BETWEEN 0 AND 365),
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order BETWEEN 0 AND 100000),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 CHECK((kind='activity')=(classification IS NOT NULL)),
 CHECK(kind<>'loss' OR delay_days IS NULL)
);
CREATE UNIQUE INDEX sc_opp_options_name ON public.sales_commercial_opportunity_options(kind,lower(btrim(name)));
INSERT INTO public.sales_commercial_opportunity_options(kind,name,classification,delay_days,sort_order) VALUES
 ('activity','Decision-maker conversation, no new commitment','continuation',NULL,10),
 ('activity','No response / voicemail','continuation',2,20),
 ('activity','Followed up on outstanding requirement','continuation',NULL,30),
 ('activity','Material photos or specifications received','advance',NULL,40),
 ('activity','Pricing obtained','advance',NULL,50),
 ('activity','Sample sent','advance',5,60),
 ('activity','Sample approved','advance',NULL,70),
 ('activity','Counterparty identified','advance',NULL,80),
 ('activity','Commercial terms agreed','advance',NULL,90),
 ('activity','Vendor / customer setup completed','advance',NULL,100),
 ('activity','First load scheduled','advance',1,110),
 ('activity','Other meaningful advance','advance',NULL,120),
 ('activity','Other continuation','continuation',NULL,130),
 ('requirement','Identify supplier',NULL,NULL,10),
 ('requirement','Identify customer',NULL,NULL,20),
 ('requirement','Material photos / specifications',NULL,NULL,30),
 ('requirement','Pricing / freight',NULL,NULL,40),
 ('requirement','Sample evaluation',NULL,5,50),
 ('requirement','Credit / payment terms',NULL,NULL,60),
 ('requirement','Vendor / customer setup',NULL,NULL,70),
 ('requirement','Material availability',NULL,NULL,80),
 ('requirement','First load scheduling',NULL,NULL,90),
 ('requirement','Leadership assistance',NULL,NULL,100),
 ('requirement','Other commercial requirement',NULL,NULL,110),
 ('loss','Price / margin',NULL,NULL,10),('loss','Material / quality',NULL,NULL,20),
 ('loss','Volume / freight economics',NULL,NULL,30),('loss','Competition / incumbent',NULL,NULL,40),
 ('loss','Timing / no response',NULL,NULL,50),('loss','Credit / terms',NULL,NULL,60),('loss','Other',NULL,NULL,70);

ALTER TABLE public.sales_commercial_opportunities
 ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
 ADD COLUMN current_qualification JSONB,
 ADD COLUMN current_exception TEXT NOT NULL DEFAULT '' CHECK(char_length(current_exception)<=2000),
 ADD COLUMN next_followup_on DATE,
 ADD COLUMN followup_days_override INTEGER CHECK(followup_days_override BETWEEN 0 AND 365),
 ADD COLUMN last_activity_at TIMESTAMPTZ,
 ADD COLUMN last_advance_at TIMESTAMPTZ,
 ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 ADD COLUMN first_load_on DATE,
 ADD COLUMN first_load_reference TEXT NOT NULL DEFAULT '' CHECK(char_length(first_load_reference)<=250),
 ADD COLUMN won_at TIMESTAMPTZ,
 ADD COLUMN ongoing_at TIMESTAMPTZ,
 ADD COLUMN lost_at TIMESTAMPTZ,
 ADD COLUMN loss_reason_id UUID REFERENCES public.sales_commercial_opportunity_options(id) ON DELETE RESTRICT,
 ADD COLUMN loss_reason_name TEXT,
 ADD COLUMN loss_note TEXT NOT NULL DEFAULT '' CHECK(char_length(loss_note)<=2000),
 ADD COLUMN review_on DATE;
UPDATE public.sales_commercial_opportunities SET current_qualification=qualification_snapshot,current_exception=qualification_exception,
 next_followup_on=CASE WHEN status='open' THEN (clock_timestamp() AT TIME ZONE 'America/New_York')::DATE ELSE NULL END,updated_by=created_by;
ALTER TABLE public.sales_commercial_opportunities ALTER COLUMN current_qualification SET NOT NULL,
 ADD CONSTRAINT sc_opp_current_qualification_object CHECK(jsonb_typeof(current_qualification)='object' AND jsonb_typeof(current_qualification->'materials')='array');
ALTER TABLE public.sales_commercial_opportunity_materials ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX sc_opp_due_idx ON public.sales_commercial_opportunities(owner_user_id,next_followup_on) WHERE status IN ('open','won','ongoing');

CREATE TABLE public.sales_commercial_opportunity_events(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 opportunity_id UUID NOT NULL REFERENCES public.sales_commercial_opportunities(id) ON DELETE RESTRICT,
 version INTEGER NOT NULL CHECK(version>0),
 actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 event_type TEXT NOT NULL CHECK(event_type IN ('created','activity','followup','cadence','qualification','requirement_created','requirement_updated','requirement_completed','requirement_waived','requirement_reopened','reassigned','won','ongoing','lost','contact_added')),
 outcome_id UUID REFERENCES public.sales_commercial_opportunity_options(id) ON DELETE RESTRICT,
 outcome_name TEXT,
 classification TEXT CHECK(classification IN ('advance','continuation')),
 default_classification TEXT CHECK(default_classification IN ('advance','continuation')),
 channel TEXT CHECK(channel IN ('outbound_call','inbound_call','email','meeting','other')),
 notes TEXT NOT NULL DEFAULT '' CHECK(char_length(notes)<=2000),
 next_followup_on DATE,
 details JSONB NOT NULL DEFAULT '{}'::jsonb,
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(opportunity_id,version),
 CHECK((event_type='activity')=(classification IS NOT NULL)),
 CHECK(event_type<>'activity' OR (channel IS NOT NULL AND outcome_id IS NOT NULL AND default_classification IS NOT NULL))
);
CREATE INDEX sc_opp_event_activity_idx ON public.sales_commercial_opportunity_events(opportunity_id,occurred_at DESC) WHERE event_type='activity';
CREATE TABLE public.sales_commercial_opportunity_revisions(
 opportunity_id UUID NOT NULL REFERENCES public.sales_commercial_opportunities(id) ON DELETE RESTRICT,
 version INTEGER NOT NULL CHECK(version>0),
 actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 data JSONB NOT NULL,
 exception TEXT NOT NULL DEFAULT '',
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(opportunity_id,version)
);
CREATE TABLE public.sales_commercial_opportunity_requirements(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 opportunity_id UUID NOT NULL REFERENCES public.sales_commercial_opportunities(id) ON DELETE RESTRICT,
 material_id UUID,
 material_label TEXT,
 option_id UUID NOT NULL REFERENCES public.sales_commercial_opportunity_options(id) ON DELETE RESTRICT,
 option_name TEXT NOT NULL,
 title TEXT NOT NULL CHECK(char_length(btrim(title)) BETWEEN 1 AND 250),
 notes TEXT NOT NULL DEFAULT '' CHECK(char_length(notes)<=2000),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','complete','waived')),
 due_on DATE,
 resolution_note TEXT NOT NULL DEFAULT '' CHECK(char_length(resolution_note)<=2000),
 resolved_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 updated_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 FOREIGN KEY(opportunity_id,material_id) REFERENCES public.sales_commercial_opportunity_materials(opportunity_id,source_material_id) ON DELETE RESTRICT,
 CHECK((status='open')=(resolved_at IS NULL))
);
CREATE INDEX sc_opp_requirements_open_idx ON public.sales_commercial_opportunity_requirements(opportunity_id,due_on) WHERE status='open';
INSERT INTO public.sales_commercial_opportunity_events(opportunity_id,version,actor_user_id,event_type,notes,next_followup_on,occurred_at)
 SELECT id,1,created_by,'created','Opportunity created before workflow activation',next_followup_on,created_at FROM public.sales_commercial_opportunities;
INSERT INTO public.sales_commercial_opportunity_revisions(opportunity_id,version,actor_user_id,data,exception,recorded_at)
 SELECT id,1,created_by,qualification_snapshot,qualification_exception,created_at FROM public.sales_commercial_opportunities;

-- Initialize new opportunities from Phase 4's existing transactional intake.
CREATE FUNCTION public.sales_commercial_opportunity_initialize() RETURNS TRIGGER
 LANGUAGE plpgsql SET search_path='' AS $$
DECLARE days INTEGER;
BEGIN
 SELECT delay_days INTO STRICT days FROM public.sales_commercial_opportunity_cadences WHERE opportunity_type=NEW.opportunity_type;
 NEW.current_qualification:=NEW.qualification_snapshot;
 NEW.current_exception:=NEW.qualification_exception;
 NEW.next_followup_on:=(clock_timestamp() AT TIME ZONE 'America/New_York')::DATE+days;
 NEW.updated_by:=NEW.created_by;
 RETURN NEW;
END;$$;
CREATE TRIGGER sc_opp_initialize BEFORE INSERT ON public.sales_commercial_opportunities FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_opportunity_initialize();
CREATE FUNCTION public.sales_commercial_opportunity_seed_events() RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO public.sales_commercial_opportunity_events(opportunity_id,version,actor_user_id,event_type,next_followup_on,occurred_at)
 VALUES(NEW.id,1,NEW.created_by,'created',NEW.next_followup_on,NEW.created_at);
 INSERT INTO public.sales_commercial_opportunity_revisions(opportunity_id,version,actor_user_id,data,exception,recorded_at)
 VALUES(NEW.id,1,NEW.created_by,NEW.qualification_snapshot,NEW.qualification_exception,NEW.created_at);
 RETURN NEW;
END;$$;
CREATE TRIGGER sc_opp_seed_events AFTER INSERT ON public.sales_commercial_opportunities FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_opportunity_seed_events();

CREATE FUNCTION public.sales_commercial_lock_opportunity(p_id UUID,p_actor UUID,p_version INTEGER,p_manager BOOLEAN DEFAULT FALSE)
RETURNS public.sales_commercial_opportunities LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o public.sales_commercial_opportunities%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.sales_commercial_opportunities WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Opportunity not found' USING ERRCODE='P0002'; END IF;
 IF p_manager THEN PERFORM public.sales_commercial_require_handoff_manager(p_actor);
 ELSIF o.owner_user_id IS DISTINCT FROM p_actor OR NOT public.sales_commercial_handoff_recipient(p_actor,TRUE) THEN
  RAISE EXCEPTION 'Opportunity ownership required' USING ERRCODE='42501';
 END IF;
 IF o.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Opportunity changed' USING ERRCODE='40001'; END IF;
 RETURN o;
END;$$;

-- One version/event transaction per mutation. Snapshot catalog names and
-- actual classification so later admin edits never rewrite historical KPIs.
CREATE FUNCTION public.sales_commercial_opportunity_action(p_id UUID,p_actor UUID,p_version INTEGER,p_action TEXT,p_option UUID,p_class TEXT,
 p_channel TEXT,p_note TEXT,p_date DATE,p_days INTEGER,p_recipient UUID,p_reference TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.sales_commercial_opportunities%ROWTYPE; opt public.sales_commercial_opportunity_options%ROWTYPE;
 d DATE; today DATE:=(clock_timestamp() AT TIME ZONE 'America/New_York')::DATE; at_time TIMESTAMPTZ:=clock_timestamp();
 delay INTEGER; event TEXT; details JSONB:='{}'::jsonb; v_class TEXT; old_owner UUID; v_reference TEXT:=btrim(COALESCE(p_reference,''));
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('activity','followup','cadence','reassign','won','ongoing','lost')
  OR char_length(btrim(COALESCE(p_note,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Action and notes required' USING ERRCODE='23514'; END IF;
 o:=public.sales_commercial_lock_opportunity(p_id,p_actor,p_version,p_action='reassign');
 IF o.status='lost' THEN RAISE EXCEPTION 'Lost opportunity is read-only' USING ERRCODE='23514'; END IF;
 IF p_action NOT IN ('reassign','lost') THEN PERFORM public.sales_commercial_require_active_lead_scope(o.account_id); END IF;
 d:=o.next_followup_on;event:=p_action;
 IF p_action='activity' THEN
  SELECT * INTO opt FROM public.sales_commercial_opportunity_options WHERE id=p_option AND kind='activity' AND is_active FOR SHARE;
  IF NOT FOUND OR COALESCE(p_channel,'') NOT IN ('outbound_call','inbound_call','email','meeting','other')
   OR (p_class IS NOT NULL AND p_class NOT IN ('advance','continuation')) OR (p_date IS NOT NULL AND p_date<today)
  THEN RAISE EXCEPTION 'Invalid activity or follow-up' USING ERRCODE='23514'; END IF;
  v_class:=COALESCE(p_class,opt.classification);
  SELECT delay_days INTO STRICT delay FROM public.sales_commercial_opportunity_cadences WHERE opportunity_type=o.opportunity_type;
  d:=COALESCE(p_date,today+COALESCE(o.followup_days_override,opt.delay_days,delay));
  UPDATE public.sales_commercial_opportunities SET last_activity_at=at_time,
   last_advance_at=CASE WHEN v_class='advance' THEN at_time ELSE last_advance_at END WHERE id=p_id;
  details:=jsonb_build_object('classification_overridden',v_class<>opt.classification);
 ELSIF p_action='followup' THEN
  IF p_date IS NULL OR p_date<today THEN RAISE EXCEPTION 'Choose a valid follow-up date' USING ERRCODE='23514'; END IF;
  d:=p_date;
 ELSIF p_action='cadence' THEN
  IF p_days IS NOT NULL AND p_days NOT BETWEEN 0 AND 365 THEN RAISE EXCEPTION 'Invalid cadence' USING ERRCODE='23514'; END IF;
  details:=jsonb_build_object('from_days',o.followup_days_override,'to_days',p_days);
  UPDATE public.sales_commercial_opportunities SET followup_days_override=p_days WHERE id=p_id;
 ELSIF p_action='reassign' THEN
  IF p_recipient IS NULL OR p_recipient=o.owner_user_id OR NOT public.sales_commercial_handoff_recipient(p_recipient,FALSE)
  THEN RAISE EXCEPTION 'Choose another active AE' USING ERRCODE='23514'; END IF;
  old_owner:=o.owner_user_id;
  UPDATE public.sales_commercial_opportunities SET owner_user_id=p_recipient WHERE id=p_id;
  details:=jsonb_build_object('from_owner_id',old_owner,'to_owner_id',p_recipient);
 ELSIF p_action='won' THEN
  IF o.status<>'open' OR p_date IS NULL OR p_date>today OR char_length(v_reference) NOT BETWEEN 1 AND 250 THEN
   RAISE EXCEPTION 'First completed load date and transaction reference required' USING ERRCODE='23514'; END IF;
  -- User attestation; actual transaction confirmation via cieTrade is later.
  UPDATE public.sales_commercial_opportunities SET status='won',first_load_on=p_date,first_load_reference=v_reference,won_at=at_time WHERE id=p_id;
  details:=jsonb_build_object('first_load_on',p_date,'reference',v_reference,'attested',true);
 ELSIF p_action='ongoing' THEN
  IF o.status<>'won' THEN RAISE EXCEPTION 'Only won business can become ongoing' USING ERRCODE='23514'; END IF;
  UPDATE public.sales_commercial_opportunities SET status='ongoing',ongoing_at=at_time WHERE id=p_id;
 ELSIF p_action='lost' THEN
  IF o.status<>'open' OR (p_date IS NOT NULL AND p_date<today) THEN RAISE EXCEPTION 'Only open opportunities can be lost; invalid review date' USING ERRCODE='23514'; END IF;
  SELECT * INTO opt FROM public.sales_commercial_opportunity_options WHERE id=p_option AND kind='loss' AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active loss reason' USING ERRCODE='23514'; END IF;
  UPDATE public.sales_commercial_opportunities SET status='lost',lost_at=at_time,loss_reason_id=opt.id,loss_reason_name=opt.name,loss_note=btrim(p_note),review_on=p_date WHERE id=p_id;
  d:=NULL;details:=jsonb_build_object('review_on',p_date);
 END IF;
 UPDATE public.sales_commercial_opportunities SET version=version+1,updated_by=p_actor,updated_at=at_time,next_followup_on=d WHERE id=p_id RETURNING * INTO o;
 INSERT INTO public.sales_commercial_opportunity_events(opportunity_id,version,actor_user_id,event_type,outcome_id,outcome_name,classification,default_classification,channel,notes,next_followup_on,details,occurred_at)
 VALUES(p_id,o.version,p_actor,event,opt.id,opt.name,v_class,CASE WHEN p_action='activity' THEN opt.classification ELSE NULL END,
 CASE WHEN p_action='activity' THEN p_channel ELSE NULL END,btrim(p_note),d,details,at_time);
 RETURN jsonb_build_object('version',o.version,'status',o.status);
END;$$;

-- Independent requirements: no sequential stage and no implicit advance.
CREATE FUNCTION public.sales_commercial_opportunity_requirement(p_id UUID,p_actor UUID,p_version INTEGER,p_action TEXT,p_req UUID,
 p_type UUID,p_material UUID,p_title TEXT,p_note TEXT,p_date DATE)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.sales_commercial_opportunities%ROWTYPE; r public.sales_commercial_opportunity_requirements%ROWTYPE;
 old_row JSONB; opt public.sales_commercial_opportunity_options%ROWTYPE; m public.sales_commercial_opportunity_materials%ROWTYPE;
 d DATE; today DATE:=(clock_timestamp() AT TIME ZONE 'America/New_York')::DATE; at_time TIMESTAMPTZ:=clock_timestamp(); event TEXT;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('create','update','complete','waive','reopen') OR char_length(COALESCE(btrim(p_note),''))>2000 THEN
  RAISE EXCEPTION 'Invalid requirement action' USING ERRCODE='23514'; END IF;
 o:=public.sales_commercial_lock_opportunity(p_id,p_actor,p_version);
 IF o.status='lost' THEN RAISE EXCEPTION 'Lost opportunity is read-only' USING ERRCODE='23514'; END IF;
 PERFORM public.sales_commercial_require_active_lead_scope(o.account_id);
 IF p_action<>'create' THEN
  SELECT * INTO r FROM public.sales_commercial_opportunity_requirements WHERE opportunity_id=p_id AND id=p_req FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Requirement not found' USING ERRCODE='P0002'; END IF;
  old_row:=to_jsonb(r);
 END IF;
 IF p_action IN ('create','update') THEN
  IF p_action='update' AND r.status<>'open' THEN RAISE EXCEPTION 'Reopen requirement before editing' USING ERRCODE='23514'; END IF;
  SELECT * INTO opt FROM public.sales_commercial_opportunity_options WHERE id=p_type AND kind='requirement' AND (is_active OR id=r.option_id) FOR SHARE;
  IF NOT FOUND OR char_length(btrim(COALESCE(p_title,''))) NOT BETWEEN 1 AND 250 OR (p_date IS NOT NULL AND p_date<today AND p_date IS DISTINCT FROM r.due_on)
  THEN RAISE EXCEPTION 'Invalid requirement type, title or date' USING ERRCODE='23514'; END IF;
  IF p_material IS NOT NULL THEN
   SELECT * INTO m FROM public.sales_commercial_opportunity_materials WHERE opportunity_id=p_id AND source_material_id=p_material AND is_active FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active material on this opportunity' USING ERRCODE='23514'; END IF;
  END IF;
  d:=p_date;
  IF p_action='create' THEN
   INSERT INTO public.sales_commercial_opportunity_requirements(id,opportunity_id,material_id,material_label,option_id,option_name,title,notes,due_on,created_by,updated_by)
   VALUES(p_req,p_id,p_material,COALESCE(NULLIF(m.material,''),m.grade_name),opt.id,opt.name,btrim(p_title),COALESCE(btrim(p_note),''),COALESCE(d,today+opt.delay_days),p_actor,p_actor)
   RETURNING * INTO r;event:='requirement_created';
  ELSE
   UPDATE public.sales_commercial_opportunity_requirements SET material_id=p_material,material_label=COALESCE(NULLIF(m.material,''),m.grade_name),
    option_id=opt.id,option_name=opt.name,title=btrim(p_title),notes=COALESCE(btrim(p_note),''),due_on=d,updated_by=p_actor,updated_at=at_time
    WHERE id=p_req AND opportunity_id=p_id RETURNING * INTO r;event:='requirement_updated';
  END IF;
 ELSE
  IF char_length(btrim(COALESCE(p_note,'')))<1 THEN RAISE EXCEPTION 'Resolution note required' USING ERRCODE='23514'; END IF;
  IF p_action='reopen' THEN
   IF r.status='open' OR (p_date IS NOT NULL AND p_date<today) OR (r.material_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.sales_commercial_opportunity_materials WHERE opportunity_id=p_id AND source_material_id=r.material_id AND is_active))
   THEN RAISE EXCEPTION 'Cannot reopen requirement' USING ERRCODE='23514'; END IF;
   UPDATE public.sales_commercial_opportunity_requirements SET status='open',resolution_note='',resolved_at=NULL,due_on=p_date,updated_at=at_time,updated_by=p_actor
    WHERE id=p_req AND opportunity_id=p_id RETURNING * INTO r;event:='requirement_reopened';
  ELSE
   IF r.status<>'open' THEN RAISE EXCEPTION 'Requirement already resolved' USING ERRCODE='23514'; END IF;
   UPDATE public.sales_commercial_opportunity_requirements SET status=CASE WHEN p_action='complete' THEN 'complete' ELSE 'waived' END,
    resolution_note=btrim(p_note),resolved_at=at_time,updated_at=at_time,updated_by=p_actor WHERE id=p_req AND opportunity_id=p_id RETURNING * INTO r;
   event:=CASE WHEN p_action='complete' THEN 'requirement_completed' ELSE 'requirement_waived' END;
  END IF;
 END IF;
 UPDATE public.sales_commercial_opportunities SET version=version+1,updated_at=at_time,updated_by=p_actor WHERE id=p_id RETURNING * INTO o;
 INSERT INTO public.sales_commercial_opportunity_events(opportunity_id,version,actor_user_id,event_type,notes,next_followup_on,details,occurred_at)
 VALUES(p_id,o.version,p_actor,event,COALESCE(btrim(p_note),''),o.next_followup_on,jsonb_build_object('requirement_id',r.id,'before',old_row,'after',to_jsonb(r)),at_time);
 RETURN jsonb_build_object('id',r.id,'version',o.version);
END;$$;

-- Current estimates are editable without altering Phase 4's original
-- snapshot. Existing normalized material UUIDs survive edits and archives.
CREATE FUNCTION public.sales_commercial_save_opportunity(p_id UUID,p_actor UUID,p_version INTEGER,p_data JSONB,p_exception TEXT,p_note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.sales_commercial_opportunities%ROWTYPE; data JSONB; m JSONB; threshold NUMERIC; v_gaps TEXT[];
BEGIN
 o:=public.sales_commercial_lock_opportunity(p_id,p_actor,p_version);
 IF o.status<>'open' THEN RAISE EXCEPTION 'Only open opportunity estimates are editable' USING ERRCODE='23514'; END IF;
 PERFORM public.sales_commercial_require_active_lead_scope(o.account_id);
 IF char_length(btrim(COALESCE(p_note,''))) NOT BETWEEN 1 AND 2000 OR char_length(COALESCE(btrim(p_exception),''))>2000 THEN
  RAISE EXCEPTION 'Change note required' USING ERRCODE='23514'; END IF;
 data:=public.sales_commercial_normalize_target_data(o.account_id,p_data);
 IF data->>'opportunity_type' IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(data->'materials') x WHERE COALESCE(x->>'material','')<>'' OR x->>'grade_id' IS NOT NULL)
 THEN RAISE EXCEPTION 'Opportunity type and identified material required' USING ERRCODE='23514'; END IF;
 SELECT target_spread INTO STRICT threshold FROM public.sales_commercial_target_settings WHERE id=TRUE;
 v_gaps:=public.sales_commercial_target_gaps(data,threshold);
 IF cardinality(v_gaps)>0 AND COALESCE(btrim(p_exception),'')='' THEN RAISE EXCEPTION 'Explain qualification exceptions' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.sales_commercial_opportunity_requirements r WHERE r.opportunity_id=p_id AND r.status='open' AND r.material_id IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(data->'materials') x WHERE (x->>'id')::UUID=r.material_id))
 THEN RAISE EXCEPTION 'Resolve open requirements on removed materials first' USING ERRCODE='23514'; END IF;
 UPDATE public.sales_commercial_opportunity_materials x SET is_active=FALSE WHERE opportunity_id=p_id AND NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(data->'materials') a WHERE (a->>'id')::UUID=x.source_material_id);
 FOR m IN SELECT value FROM jsonb_array_elements(data->'materials') LOOP
  INSERT INTO public.sales_commercial_opportunity_materials(opportunity_id,source_material_id,direction,material,grade_id,grade_name,packaging,quality,load_frequency,
   average_load_lbs,monthly_lbs,buy_price,sell_price,freight_per_lb,through_warehouse,warehouse_per_lb,needs_counterparty,notes,is_active)
  VALUES(p_id,(m->>'id')::UUID,m->>'direction',m->>'material',(m->>'grade_id')::UUID,m->>'grade_name',m->>'packaging',m->>'quality',m->>'load_frequency',
   (m->>'average_load_lbs')::NUMERIC,(m->>'monthly_lbs')::NUMERIC,(m->>'buy_price')::NUMERIC,(m->>'sell_price')::NUMERIC,(m->>'freight_per_lb')::NUMERIC,
   (m->>'through_warehouse')::BOOLEAN,(m->>'warehouse_per_lb')::NUMERIC,(m->>'needs_counterparty')::BOOLEAN,m->>'notes',TRUE)
  ON CONFLICT(opportunity_id,source_material_id) DO UPDATE SET direction=EXCLUDED.direction,material=EXCLUDED.material,grade_id=EXCLUDED.grade_id,grade_name=EXCLUDED.grade_name,
   packaging=EXCLUDED.packaging,quality=EXCLUDED.quality,load_frequency=EXCLUDED.load_frequency,average_load_lbs=EXCLUDED.average_load_lbs,monthly_lbs=EXCLUDED.monthly_lbs,
   buy_price=EXCLUDED.buy_price,sell_price=EXCLUDED.sell_price,freight_per_lb=EXCLUDED.freight_per_lb,through_warehouse=EXCLUDED.through_warehouse,
   warehouse_per_lb=EXCLUDED.warehouse_per_lb,needs_counterparty=EXCLUDED.needs_counterparty,notes=EXCLUDED.notes,is_active=TRUE;
 END LOOP;
 UPDATE public.sales_commercial_opportunities SET current_qualification=data,current_exception=COALESCE(btrim(p_exception),''),
  opportunity_type=data->>'opportunity_type',probability=(data->>'probability')::NUMERIC,estimated_close_on=(data->>'estimated_close_on')::DATE,
  decision_maker_id=(data->>'decision_maker_id')::UUID,version=version+1,updated_at=clock_timestamp(),updated_by=p_actor WHERE id=p_id RETURNING * INTO o;
 INSERT INTO public.sales_commercial_opportunity_revisions(opportunity_id,version,actor_user_id,data,exception) VALUES(p_id,o.version,p_actor,data,o.current_exception);
 INSERT INTO public.sales_commercial_opportunity_events(opportunity_id,version,actor_user_id,event_type,notes,next_followup_on) VALUES(p_id,o.version,p_actor,'qualification',btrim(p_note),o.next_followup_on);
 RETURN jsonb_build_object('version',o.version);
END;$$;

CREATE FUNCTION public.sales_commercial_opportunity_contact(p_id UUID,p_actor UUID,p_version INTEGER,p_contact JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.sales_commercial_opportunities%ROWTYPE; c UUID;
BEGIN
 o:=public.sales_commercial_lock_opportunity(p_id,p_actor,p_version);
 IF o.status='lost' THEN RAISE EXCEPTION 'Lost opportunity is read-only' USING ERRCODE='23514'; END IF;
 PERFORM public.sales_commercial_require_active_lead_scope(o.account_id);
 c:=public.sales_commercial_add_target_contact(o.account_id,p_actor,p_contact);
 UPDATE public.sales_commercial_opportunities SET version=version+1,updated_at=clock_timestamp(),updated_by=p_actor WHERE id=p_id RETURNING * INTO o;
 INSERT INTO public.sales_commercial_opportunity_events(opportunity_id,version,actor_user_id,event_type,notes,next_followup_on,details)
 VALUES(p_id,o.version,p_actor,'contact_added','Contact added',o.next_followup_on,jsonb_build_object('contact_id',c));
 RETURN jsonb_build_object('id',c,'version',o.version);
END;$$;

CREATE VIEW public.sales_commercial_opportunity_work_directory WITH(security_invoker=true) AS
 SELECT o.*,s.company_id,s.company_name,s.facility_id,s.facility_name,s.city,s.state_region,s.industry,s.main_phone,s.company_website,s.scope_active,s.search_text,
 concat_ws(' ',u.first_name,u.last_name) AS owner_name,h.bdr_user_id,t.owner_user_id AS target_owner_user_id,
 jsonb_array_length(o.current_qualification->'materials') AS material_count,
 (SELECT count(*) FROM public.sales_commercial_opportunity_materials m WHERE m.opportunity_id=o.id AND m.is_active AND m.needs_counterparty)::INTEGER AS missing_counterparties,
 (SELECT count(*) FROM public.sales_commercial_opportunity_requirements r WHERE r.opportunity_id=o.id AND r.status='open')::INTEGER AS open_requirements,
 (SELECT count(*) FROM public.sales_commercial_opportunity_requirements r WHERE r.opportunity_id=o.id AND r.status='open' AND r.due_on<(now() AT TIME ZONE 'America/New_York')::DATE)::INTEGER AS overdue_requirements,
 CASE WHEN o.status='lost' AND o.review_on<=(now() AT TIME ZONE 'America/New_York')::DATE THEN 'review_due'
 WHEN o.status IN ('open','won','ongoing') AND o.next_followup_on<(now() AT TIME ZONE 'America/New_York')::DATE THEN 'overdue'
 WHEN o.status IN ('open','won','ongoing') AND o.next_followup_on=(now() AT TIME ZONE 'America/New_York')::DATE THEN 'today'
 WHEN o.status IN ('open','won','ongoing') AND o.next_followup_on>(now() AT TIME ZONE 'America/New_York')::DATE THEN 'upcoming'
 ELSE 'none' END AS due_bucket
 FROM public.sales_commercial_opportunities o JOIN public.sales_commercial_lead_scope_directory s ON s.account_id=o.account_id
 JOIN public.sales_users u ON u.id=o.owner_user_id
 LEFT JOIN public.sales_commercial_targets t ON t.id=o.target_id LEFT JOIN public.sales_commercial_handoffs h ON h.id=t.handoff_id;

DO $$
DECLARE t TEXT; f TEXT;
BEGIN
 FOREACH t IN ARRAY ARRAY['sales_commercial_opportunity_cadences','sales_commercial_opportunity_options','sales_commercial_opportunity_events','sales_commercial_opportunity_revisions','sales_commercial_opportunity_requirements'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT ON public.%I TO service_role',t);
 END LOOP;
 REVOKE ALL ON public.sales_commercial_opportunity_work_directory FROM PUBLIC,anon,authenticated,service_role;
 GRANT SELECT ON public.sales_commercial_opportunity_work_directory TO service_role;
 FOREACH f IN ARRAY ARRAY['sales_commercial_opportunity_initialize()','sales_commercial_opportunity_seed_events()','sales_commercial_lock_opportunity(uuid,uuid,integer,boolean)',
  'sales_commercial_opportunity_action(uuid,uuid,integer,text,uuid,text,text,text,date,integer,uuid,text)',
  'sales_commercial_opportunity_requirement(uuid,uuid,integer,text,uuid,uuid,uuid,text,text,date)',
  'sales_commercial_save_opportunity(uuid,uuid,integer,jsonb,text,text)','sales_commercial_opportunity_contact(uuid,uuid,integer,jsonb)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon,authenticated,service_role';
 END LOOP;
END;$$;
GRANT EXECUTE ON FUNCTION public.sales_commercial_opportunity_action(uuid,uuid,integer,text,uuid,text,text,text,date,integer,uuid,text),
 public.sales_commercial_opportunity_requirement(uuid,uuid,integer,text,uuid,uuid,uuid,text,text,date),
 public.sales_commercial_save_opportunity(uuid,uuid,integer,jsonb,text,text),
 public.sales_commercial_opportunity_contact(uuid,uuid,integer,jsonb) TO service_role;
GRANT UPDATE(delay_days) ON public.sales_commercial_opportunity_cadences TO service_role;
GRANT INSERT(kind,name,classification,delay_days,sort_order,is_active),UPDATE(name,classification,delay_days,sort_order,is_active) ON public.sales_commercial_opportunity_options TO service_role;
CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.sales_commercial_opportunity_cadences FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.sales_commercial_opportunity_options FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at();
COMMIT;
