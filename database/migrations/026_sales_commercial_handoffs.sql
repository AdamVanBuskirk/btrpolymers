-- BTR Phase 3D: exclusive BDR -> AE handoff and initial target intake.
-- Run after 025. All changes are transactional; no existing data is reseeded.
BEGIN;

CREATE TABLE public.sales_commercial_handoff_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description)<=2000),
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100000),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX sc_handoff_tier_name_unique ON public.sales_commercial_handoff_tiers(lower(btrim(name)));
INSERT INTO public.sales_commercial_handoff_tiers(name,description,sort_order) VALUES
 ('Strong','Compelling volume, material, pricing or likelihood of close.',10),
 ('Average','Viable commercial potential; meaningful qualification remains.',20),
 ('Poor','Lower potential or more uncertainty; AE review still warranted.',30);

CREATE TABLE public.sales_commercial_prospect_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description)<=2000),
    route_mode TEXT NOT NULL CHECK (route_mode IN ('requesting_ae','round_robin')),
    requesting_ae_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((route_mode='requesting_ae')=(requesting_ae_id IS NOT NULL))
);
CREATE UNIQUE INDEX sc_prospect_project_name_unique ON public.sales_commercial_prospect_projects(lower(btrim(name)));
CREATE TABLE public.sales_commercial_lead_projects (
    lead_id UUID PRIMARY KEY REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    project_id UUID NOT NULL REFERENCES public.sales_commercial_prospect_projects(id) ON DELETE RESTRICT,
    assigned_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE public.sales_commercial_handoffs (
    id UUID PRIMARY KEY, -- caller UUID; safe retry after response loss
    lead_id UUID NOT NULL UNIQUE REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    account_id UUID NOT NULL REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
    assignment_id UUID NOT NULL UNIQUE REFERENCES public.sales_commercial_lead_assignments(id) ON DELETE RESTRICT,
    bdr_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    routed_ae_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    owner_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    tier_id UUID NOT NULL REFERENCES public.sales_commercial_handoff_tiers(id) ON DELETE RESTRICT,
    tier_name TEXT NOT NULL,
    project_id UUID REFERENCES public.sales_commercial_prospect_projects(id) ON DELETE RESTRICT,
    project_name TEXT,
    route_reason TEXT NOT NULL CHECK (route_reason IN ('account_owner','corporate_owner','project_ae','round_robin')),
    qualification_revision INTEGER,
    qualification_complete BOOLEAN NOT NULL,
    warm_transfer BOOLEAN NOT NULL,
    appointment_set BOOLEAN NOT NULL,
    appointment_details TEXT NOT NULL DEFAULT '' CHECK (char_length(appointment_details)<=1000),
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes)<=10000),
    exception_reason TEXT NOT NULL DEFAULT '' CHECK (char_length(exception_reason)<=2000),
    scope_snapshot JSONB NOT NULL CHECK (jsonb_typeof(scope_snapshot)='object'),
    qualification_snapshot JSONB NOT NULL CHECK (jsonb_typeof(qualification_snapshot)='object'),
    decision_maker_snapshot JSONB CHECK (decision_maker_snapshot IS NULL OR jsonb_typeof(decision_maker_snapshot)='object'),
    lead_version INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','target','closed')),
    version INTEGER NOT NULL DEFAULT 1 CHECK (version>=1),
    resolution_note TEXT NOT NULL DEFAULT '' CHECK (char_length(resolution_note)<=2000),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY(lead_id,qualification_revision) REFERENCES public.sales_commercial_prospect_qualifications(lead_id,revision) ON DELETE RESTRICT,
    CHECK ((status='pending' AND resolved_at IS NULL AND resolved_by IS NULL) OR (status<>'pending' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)),
    CHECK (status<>'closed' OR btrim(resolution_note)<>''),
    CHECK ((NOT appointment_set AND appointment_details='') OR (appointment_set AND btrim(appointment_details)<>'')),
    CHECK ((qualification_complete AND (warm_transfer OR appointment_set)) OR btrim(exception_reason)<>'')
);
CREATE INDEX sc_handoff_rr_idx ON public.sales_commercial_handoffs(tier_id,routed_ae_id,created_at DESC) WHERE route_reason='round_robin';
CREATE INDEX sc_handoff_owner_idx ON public.sales_commercial_handoffs(owner_user_id,status,created_at DESC);
CREATE INDEX sc_handoff_bdr_idx ON public.sales_commercial_handoffs(bdr_user_id,created_at DESC);
CREATE TABLE public.sales_commercial_handoff_events (
    handoff_id UUID NOT NULL REFERENCES public.sales_commercial_handoffs(id) ON DELETE RESTRICT,
    version INTEGER NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('routed','reassigned','target_created','closed')),
    actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    from_owner_user_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    to_owner_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    note TEXT NOT NULL DEFAULT '' CHECK (char_length(note)<=2000),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(handoff_id,version)
);
-- A target is created by the receiving owner, never automatically by
-- the BDR submission. Subsequent qualification is a separate workflow.
CREATE TABLE public.sales_commercial_targets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    handoff_id UUID NOT NULL UNIQUE REFERENCES public.sales_commercial_handoffs(id) ON DELETE RESTRICT,
    account_id UUID NOT NULL REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
    owner_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','qualified','closed')),
    created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes)<=2000)
);
CREATE INDEX sc_targets_owner_status_idx ON public.sales_commercial_targets(owner_user_id,status,created_at DESC);

-- Previously assigned leads cannot silently return to BDR queues via
-- the old transition RPC. A future explicit recycle/reopen workflow
-- can amend this guard; no ambiguous available/hold designation.
ALTER TABLE public.sales_commercial_leads DROP CONSTRAINT sales_commercial_leads_status_check;
ALTER TABLE public.sales_commercial_leads ADD CONSTRAINT sales_commercial_leads_status_check
 CHECK (status IN ('available','assigned','on_hold','disqualified','handed_off'));
ALTER TABLE public.sales_commercial_lead_events DROP CONSTRAINT sales_commercial_lead_events_previous_status_check;
ALTER TABLE public.sales_commercial_lead_events DROP CONSTRAINT sales_commercial_lead_events_new_status_check;
ALTER TABLE public.sales_commercial_lead_events ADD CONSTRAINT sales_commercial_lead_events_previous_status_check
 CHECK (previous_status IN ('available','assigned','on_hold','disqualified','handed_off'));
ALTER TABLE public.sales_commercial_lead_events ADD CONSTRAINT sales_commercial_lead_events_new_status_check
 CHECK (new_status IN ('available','assigned','on_hold','disqualified','handed_off'));
CREATE FUNCTION public.sales_commercial_handoff_lead_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF OLD.status='handed_off' AND NEW.status<>'handed_off' THEN
   RAISE EXCEPTION 'Handed-off leads are managed in Targets' USING ERRCODE='23514';
 END IF;
 IF OLD.status<>'handed_off' AND NEW.status='handed_off' THEN
   IF OLD.status<>'assigned' OR NOT EXISTS (
     SELECT 1 FROM public.sales_commercial_handoffs h WHERE h.lead_id=OLD.id
     AND h.bdr_user_id=OLD.assigned_bdr_id AND h.lead_version=OLD.version
   ) THEN RAISE EXCEPTION 'A valid handoff is required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER sales_commercial_handoff_lead_guard BEFORE UPDATE ON public.sales_commercial_leads
 FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_handoff_lead_guard();

-- Ownership may already belong to an active AE or an administrator /
-- leadership account owner. Only actual AEs participate in round robin.
CREATE FUNCTION public.sales_commercial_handoff_recipient(p_user UUID,p_allow_manager BOOLEAN)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_role TEXT;
BEGIN
 SELECT role::TEXT INTO v_role FROM public.sales_users WHERE id=p_user AND is_active FOR SHARE;
 IF NOT FOUND THEN RETURN FALSE; END IF;
 IF p_allow_manager AND v_role='admin' THEN RETURN TRUE; END IF;
 PERFORM 1 FROM public.sales_commercial_user_roles WHERE user_id=p_user AND is_active
  AND (role_code='ae' OR (p_allow_manager AND role_code='leadership')) FOR SHARE;
 RETURN FOUND;
END;
$$;
CREATE FUNCTION public.sales_commercial_require_handoff_manager(p_actor UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.sales_users u WHERE id=p_actor AND is_active
 AND (role='admin' OR EXISTS(SELECT 1 FROM public.sales_commercial_user_roles r
  WHERE r.user_id=u.id AND r.is_active AND r.role_code='leadership')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Leadership required' USING ERRCODE='42501'; END IF;
END;
$$;

CREATE FUNCTION public.sales_commercial_set_lead_project(p_lead UUID,p_actor UUID,p_version INTEGER,p_project UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.sales_commercial_leads%ROWTYPE;
BEGIN
 PERFORM public.sales_commercial_require_lead_manager(p_actor);
 SELECT * INTO v FROM public.sales_commercial_leads WHERE id=p_lead FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found' USING ERRCODE='P0002'; END IF;
 IF v.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'Lead changed' USING ERRCODE='40001'; END IF;
 IF v.status NOT IN ('available','assigned','on_hold') THEN RAISE EXCEPTION 'Lead is not open for project assignment' USING ERRCODE='23514'; END IF;
 IF p_project IS NULL THEN
   DELETE FROM public.sales_commercial_lead_projects WHERE lead_id=p_lead;
 ELSE
   PERFORM 1 FROM public.sales_commercial_prospect_projects WHERE id=p_project AND is_active FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Active project required' USING ERRCODE='23514'; END IF;
   INSERT INTO public.sales_commercial_lead_projects(lead_id,project_id,assigned_by)
   VALUES(p_lead,p_project,p_actor) ON CONFLICT(lead_id) DO UPDATE
   SET project_id=EXCLUDED.project_id,assigned_by=EXCLUDED.assigned_by,assigned_at=clock_timestamp();
 END IF;
 UPDATE public.sales_commercial_leads SET version=version+1,updated_by=p_actor WHERE id=p_lead;
 RETURN jsonb_build_object('project_id',p_project,'version',v.version+1);
END;
$$;

CREATE FUNCTION public.sales_commercial_submit_handoff(
 p_request UUID,p_lead UUID,p_actor UUID,p_assignment UUID,p_lead_version INTEGER,
 p_qualification_revision INTEGER,p_tier UUID,p_warm BOOLEAN,p_appointment BOOLEAN,
 p_appointment_details TEXT,p_notes TEXT,p_exception TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_lead public.sales_commercial_leads%ROWTYPE;
 v_prev public.sales_commercial_handoffs%ROWTYPE;
 v_result public.sales_commercial_handoffs%ROWTYPE;
 v_tier public.sales_commercial_handoff_tiers%ROWTYPE;
 v_project public.sales_commercial_prospect_projects%ROWTYPE;
 v_q public.sales_commercial_prospect_qualifications%ROWTYPE;
 v_scope JSONB; v_contact JSONB; v_materials JSONB; v_owner UUID; v_corporate UUID; v_company UUID;
 v_reason TEXT; v_complete BOOLEAN; v_at TIMESTAMPTZ;
BEGIN
 -- Global routing lock: all simultaneous submissions choose from the
 -- committed rotation, not a stale snapshot. No externally visible lock.
 PERFORM pg_advisory_xact_lock(732640326::BIGINT);
 PERFORM 1 FROM public.sales_users u JOIN public.sales_commercial_user_roles r ON r.user_id=u.id
 WHERE u.id=p_actor AND u.is_active AND r.is_active AND r.role_code='bdr' FOR SHARE OF u,r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active BDR required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_prev FROM public.sales_commercial_handoffs WHERE id=p_request;
 IF FOUND THEN
   IF v_prev.lead_id=p_lead AND v_prev.bdr_user_id=p_actor AND v_prev.assignment_id=p_assignment
     AND v_prev.lead_version=p_lead_version AND COALESCE(v_prev.qualification_revision,0)=p_qualification_revision
     AND v_prev.tier_id=p_tier AND v_prev.warm_transfer=p_warm AND v_prev.appointment_set=p_appointment
     AND v_prev.appointment_details=btrim(p_appointment_details) AND v_prev.notes=btrim(p_notes)
     AND v_prev.exception_reason=btrim(p_exception) THEN
     RETURN to_jsonb(v_prev);
   END IF;
   RAISE EXCEPTION 'Request already used' USING ERRCODE='23505';
 END IF;
 v_lead:=public.sales_commercial_require_prospect_assignment(p_lead,p_actor,p_assignment);
 IF p_lead_version IS DISTINCT FROM v_lead.version THEN RAISE EXCEPTION 'Lead changed' USING ERRCODE='40001'; END IF;
 SELECT * INTO v_q FROM public.sales_commercial_prospect_qualification_current WHERE lead_id=p_lead;
 IF p_qualification_revision IS DISTINCT FROM COALESCE(v_q.revision,0) THEN RAISE EXCEPTION 'Qualification changed' USING ERRCODE='40001'; END IF;
 SELECT * INTO v_tier FROM public.sales_commercial_handoff_tiers WHERE id=p_tier AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active quality tier' USING ERRCODE='23514'; END IF;
 IF p_warm IS NULL OR p_appointment IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'Invalid handoff' USING ERRCODE='23514'; END IF;
 IF v_q.decision_maker_id IS NOT NULL THEN
   SELECT jsonb_build_object('id',c.id,'name',c.name,'job_title',c.job_title,'email',c.email,
          'direct_phone',c.direct_phone,'phone_extension',c.phone_extension,'mobile_phone',c.mobile_phone)
   INTO v_contact FROM public.sales_commercial_contacts c JOIN public.sales_commercial_accounts a ON a.company_id=c.company_id
   WHERE a.id=v_lead.account_id AND c.id=v_q.decision_maker_id AND c.is_active AND
    (a.facility_id IS NULL OR EXISTS(SELECT 1 FROM public.sales_commercial_contact_facilities f WHERE f.contact_id=c.id AND f.facility_id=a.facility_id AND f.is_active))
   FOR SHARE OF c;
 END IF;
 v_complete:=v_contact IS NOT NULL AND COALESCE(jsonb_array_length(v_q.materials),0)>0 AND NOT EXISTS (
   SELECT 1 FROM jsonb_array_elements(COALESCE(v_q.materials,'[]'::JSONB)) m
   WHERE (COALESCE(btrim(m->>'material'),'')='' AND COALESCE(m->>'grade_id','')='')
   OR COALESCE(btrim(m->>'load_frequency'),'')=''
   OR COALESCE((m->>'average_load_lbs')::NUMERIC,0)<=0
 );
 IF (NOT v_complete OR NOT (p_warm OR p_appointment)) AND COALESCE(btrim(p_exception),'')='' THEN
   RAISE EXCEPTION 'Explain the qualification or handoff exception' USING ERRCODE='23514';
 END IF;
 SELECT company_id INTO v_company FROM public.sales_commercial_accounts WHERE id=v_lead.account_id FOR UPDATE;
 -- Lock the corporate scope too so account owner changes serialize with
 -- selection; another facility's owner is not assumed to own this plant.
 SELECT id INTO v_corporate FROM public.sales_commercial_accounts WHERE company_id=v_company
  AND facility_id IS NULL AND is_active FOR UPDATE;
 SELECT owner_user_id INTO v_owner FROM public.sales_commercial_account_ownership
  WHERE account_id=v_lead.account_id AND ended_at IS NULL;
 IF v_owner IS NOT NULL THEN v_reason:='account_owner';
 ELSIF v_corporate IS NOT NULL AND v_corporate<>v_lead.account_id THEN
   SELECT owner_user_id INTO v_owner FROM public.sales_commercial_account_ownership
    WHERE account_id=v_corporate AND ended_at IS NULL;
   IF v_owner IS NOT NULL THEN v_reason:='corporate_owner'; END IF;
 END IF;
 SELECT p.* INTO v_project FROM public.sales_commercial_lead_projects x
 JOIN public.sales_commercial_prospect_projects p ON p.id=x.project_id
 WHERE x.lead_id=p_lead FOR SHARE OF p;
 IF v_owner IS NOT NULL THEN
   IF NOT public.sales_commercial_handoff_recipient(v_owner,TRUE) THEN
     RAISE EXCEPTION 'Existing account owner is unavailable' USING ERRCODE='P0001';
   END IF;
 ELSE
   IF v_project.id IS NOT NULL AND NOT v_project.is_active THEN
     RAISE EXCEPTION 'Assigned project is archived' USING ERRCODE='P0001';
   END IF;
   IF v_project.route_mode='requesting_ae' THEN
     v_owner:=v_project.requesting_ae_id; v_reason:='project_ae';
     IF NOT public.sales_commercial_handoff_recipient(v_owner,FALSE) THEN
       RAISE EXCEPTION 'Project AE is unavailable' USING ERRCODE='P0001';
     END IF;
   ELSE
     -- Independent rotation per tier. Bypasses and later reassignments
     -- do not alter the original round-robin order.
     SELECT u.id INTO v_owner
     FROM public.sales_users u JOIN public.sales_commercial_user_roles r ON r.user_id=u.id
     LEFT JOIN LATERAL (SELECT max(h.created_at) AS last_at FROM public.sales_commercial_handoffs h
       WHERE h.tier_id=p_tier AND h.routed_ae_id=u.id AND h.route_reason='round_robin') recent ON TRUE
     WHERE u.is_active AND r.role_code='ae' AND r.is_active
     ORDER BY recent.last_at NULLS FIRST,u.id LIMIT 1 FOR SHARE OF u,r;
     IF v_owner IS NULL THEN RAISE EXCEPTION 'No active AE is available' USING ERRCODE='P0001'; END IF;
     v_reason:='round_robin';
   END IF;
 END IF;
 SELECT jsonb_build_object('company_name',d.company_name,'facility_name',d.facility_name,
   'city',d.city,'state_region',d.state_region,'country_code',d.country_code,'industry',d.industry,
   'main_phone',d.main_phone,'company_website',d.company_website,'supplier_interest',d.supplier_interest,
   'customer_interest',d.customer_interest,'priority',d.priority,'lead_notes',d.notes)
 INTO v_scope FROM public.sales_commercial_lead_directory d WHERE d.id=p_lead;
 IF v_scope IS NULL THEN RAISE EXCEPTION 'Lead scope not found' USING ERRCODE='P0002'; END IF;
 SELECT COALESCE(jsonb_agg(m.value||jsonb_build_object('grade_name',
   CASE WHEN g.id IS NOT NULL THEN concat_ws(' / ',f.name,g.name) ELSE NULL END) ORDER BY m.ordinality),'[]'::JSONB)
 INTO v_materials FROM jsonb_array_elements(COALESCE(v_q.materials,'[]'::JSONB)) WITH ORDINALITY m(value,ordinality)
 LEFT JOIN public.sales_material_grades g ON g.id::TEXT=m.value->>'grade_id'
 LEFT JOIN public.sales_material_families f ON f.id=g.family_id;
 v_at:=clock_timestamp();
 INSERT INTO public.sales_commercial_handoffs(
  id,lead_id,account_id,assignment_id,bdr_user_id,routed_ae_id,owner_user_id,tier_id,tier_name,
  project_id,project_name,route_reason,qualification_revision,qualification_complete,warm_transfer,appointment_set,
  appointment_details,notes,exception_reason,scope_snapshot,qualification_snapshot,decision_maker_snapshot,lead_version,created_at)
 VALUES(p_request,p_lead,v_lead.account_id,p_assignment,p_actor,v_owner,v_owner,p_tier,v_tier.name,
  v_project.id,v_project.name,v_reason,v_q.revision,v_complete,p_warm,p_appointment,btrim(p_appointment_details),
  btrim(p_notes),btrim(p_exception),v_scope,jsonb_build_object('notes',COALESCE(v_q.notes,''),'materials',v_materials),v_contact,v_lead.version,v_at)
 RETURNING * INTO v_result;
 UPDATE public.sales_commercial_lead_assignments
 SET ended_at=GREATEST(v_at,assigned_at),ended_by=p_actor,end_note='Transferred to AE'
 WHERE id=p_assignment;
 UPDATE public.sales_commercial_leads SET status='handed_off',assigned_bdr_id=NULL,reason_id=NULL,
    review_on=NULL,status_note='',version=version+1,updated_by=p_actor WHERE id=p_lead;
 INSERT INTO public.sales_commercial_lead_events(lead_id,lead_version,event_type,previous_status,new_status,previous_bdr_id,note,actor_user_id,occurred_at)
 VALUES(p_lead,v_lead.version+1,'transition','assigned','handed_off',p_actor,'Transferred to AE',p_actor,v_at);
 INSERT INTO public.sales_commercial_handoff_events(handoff_id,version,event_type,actor_user_id,to_owner_user_id,note,occurred_at)
 VALUES(p_request,1,'routed',p_actor,v_owner,v_reason,v_at);
 RETURN to_jsonb(v_result);
END;
$$;

-- Only the current recipient may create a target or close intake.
-- Leadership may recover a pending assignment (including inactive AEs).
CREATE FUNCTION public.sales_commercial_resolve_handoff(p_id UUID,p_actor UUID,p_version INTEGER,p_action TEXT,p_note TEXT,p_recipient UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.sales_commercial_handoffs%ROWTYPE; v_old_owner UUID; v_event TEXT; v_target UUID; v_at TIMESTAMPTZ;
BEGIN
 SELECT * INTO v FROM public.sales_commercial_handoffs WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Handoff not found' USING ERRCODE='P0002'; END IF;
 IF p_action='reassign' THEN
   PERFORM public.sales_commercial_require_handoff_manager(p_actor);
   IF NOT public.sales_commercial_handoff_recipient(p_recipient,FALSE) OR p_recipient=v.owner_user_id THEN
    RAISE EXCEPTION 'Choose a different active AE' USING ERRCODE='23514';
   END IF;
 ELSE
   IF p_actor IS DISTINCT FROM v.owner_user_id OR NOT public.sales_commercial_handoff_recipient(p_actor,TRUE) THEN
    RAISE EXCEPTION 'Only the current recipient can resolve this handoff' USING ERRCODE='42501';
   END IF;
 END IF;
 IF v.version IS DISTINCT FROM p_version OR v.status<>'pending' THEN RAISE EXCEPTION 'Handoff changed' USING ERRCODE='40001'; END IF;
 IF p_action NOT IN ('reassign','create_target','close') OR p_action IS NULL OR char_length(btrim(p_note))>2000
    OR (p_action IN ('reassign','close') AND COALESCE(btrim(p_note),'')='') THEN
   RAISE EXCEPTION 'Invalid handoff action or missing reason' USING ERRCODE='23514';
 END IF;
 v_old_owner:=v.owner_user_id; v_at:=clock_timestamp();
 IF p_action='reassign' THEN
   v_event:='reassigned';
   UPDATE public.sales_commercial_handoffs SET owner_user_id=p_recipient,version=version+1 WHERE id=p_id RETURNING * INTO v;
 ELSIF p_action='create_target' THEN
   PERFORM public.sales_commercial_require_active_lead_scope(v.account_id);
   INSERT INTO public.sales_commercial_targets(handoff_id,account_id,owner_user_id,created_by,notes)
   VALUES(v.id,v.account_id,v.owner_user_id,p_actor,btrim(p_note)) RETURNING id INTO v_target;
   v_event:='target_created';
   UPDATE public.sales_commercial_handoffs SET status='target',version=version+1,resolution_note=btrim(p_note),resolved_at=v_at,resolved_by=p_actor
   WHERE id=p_id RETURNING * INTO v;
 ELSE
   v_event:='closed';
   UPDATE public.sales_commercial_handoffs SET status='closed',version=version+1,resolution_note=btrim(p_note),resolved_at=v_at,resolved_by=p_actor
   WHERE id=p_id RETURNING * INTO v;
 END IF;
 INSERT INTO public.sales_commercial_handoff_events(handoff_id,version,event_type,actor_user_id,from_owner_user_id,to_owner_user_id,note,occurred_at)
 VALUES(v.id,v.version,v_event,p_actor,v_old_owner,v.owner_user_id,btrim(p_note),v_at);
 RETURN to_jsonb(v)||jsonb_build_object('target_id',v_target);
END;
$$;

CREATE OR REPLACE VIEW public.sales_commercial_prospect_queue
WITH (security_invoker = true) AS
SELECT d.*, a.id AS assignment_id, a.assigned_at,
       q.revision AS qualification_revision, q.decision_maker_id,
       COALESCE(m.highest_milestone,0) AS highest_milestone,
       CASE COALESCE(m.highest_milestone,0)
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

CREATE VIEW public.sales_commercial_handoff_directory WITH (security_invoker=true) AS
 SELECT h.*,h.scope_snapshot->>'company_name' AS company_name,h.scope_snapshot->>'facility_name' AS facility_name,
  h.scope_snapshot->>'city' AS city,h.scope_snapshot->>'state_region' AS state_region,
  concat_ws(' ',h.scope_snapshot->>'company_name',h.scope_snapshot->>'facility_name',h.scope_snapshot->>'city',h.scope_snapshot->>'state_region') AS search_text,
  NULLIF(btrim(concat_ws(' ',b.first_name,b.last_name)),'') AS bdr_name,
  NULLIF(btrim(concat_ws(' ',a.first_name,a.last_name)),'') AS owner_name,
  (a.is_active AND (a.role='admin' OR EXISTS(SELECT 1 FROM public.sales_commercial_user_roles r WHERE r.user_id=a.id AND r.is_active AND r.role_code IN ('ae','leadership')))) AS owner_eligible,
  t.id AS target_id,t.created_at AS target_created_at
 FROM public.sales_commercial_handoffs h
 JOIN public.sales_users b ON b.id=h.bdr_user_id JOIN public.sales_users a ON a.id=h.owner_user_id
 LEFT JOIN public.sales_commercial_targets t ON t.handoff_id=h.id;

-- Browser roles cannot access client/contact snapshots or write history.
DO $$
DECLARE t TEXT; f TEXT;
BEGIN
 FOREACH t IN ARRAY ARRAY['sales_commercial_handoff_tiers','sales_commercial_prospect_projects','sales_commercial_lead_projects',
  'sales_commercial_handoffs','sales_commercial_handoff_events','sales_commercial_targets'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
  EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role',t);
 END LOOP;
 REVOKE ALL ON public.sales_commercial_handoff_directory FROM PUBLIC,anon,authenticated,service_role;
 GRANT SELECT ON public.sales_commercial_handoff_directory TO service_role;
 FOREACH t IN ARRAY ARRAY['sales_commercial_handoff_tiers','sales_commercial_prospect_projects'] LOOP
  EXECUTE format('CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at()',t);
 END LOOP;
 FOREACH f IN ARRAY ARRAY[
  'public.sales_commercial_handoff_lead_guard()',
  'public.sales_commercial_handoff_recipient(uuid,boolean)',
  'public.sales_commercial_require_handoff_manager(uuid)',
  'public.sales_commercial_set_lead_project(uuid,uuid,integer,uuid)',
  'public.sales_commercial_submit_handoff(uuid,uuid,uuid,uuid,integer,integer,uuid,boolean,boolean,text,text,text)',
  'public.sales_commercial_resolve_handoff(uuid,uuid,integer,text,text,uuid)'
 ] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f);
 END LOOP;
END;
$$;
GRANT INSERT ON public.sales_commercial_handoff_tiers,public.sales_commercial_prospect_projects TO service_role;
GRANT UPDATE(name,description,sort_order,is_active) ON public.sales_commercial_handoff_tiers TO service_role;
GRANT UPDATE(name,description,route_mode,requesting_ae_id,is_active) ON public.sales_commercial_prospect_projects TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_set_lead_project(uuid,uuid,integer,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_submit_handoff(uuid,uuid,uuid,uuid,integer,integer,uuid,boolean,boolean,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_resolve_handoff(uuid,uuid,integer,text,text,uuid) TO service_role;

DO $$
DECLARE t TEXT;
BEGIN
 FOREACH t IN ARRAY ARRAY['sales_commercial_handoff_tiers','sales_commercial_prospect_projects','sales_commercial_lead_projects','sales_commercial_handoffs',
  'sales_commercial_handoff_events','sales_commercial_targets','sales_commercial_handoff_directory'] LOOP
  IF has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE')
  OR has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE') OR has_any_column_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE')
  THEN RAISE EXCEPTION 'Unexpected handoff permissions: %',t; END IF;
 END LOOP;
END;
$$;
COMMIT;
