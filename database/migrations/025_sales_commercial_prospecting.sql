BEGIN;

-- Phase 3A: BDR prospecting foundation. This migration does not assign,
-- import or otherwise modify existing leads. Work is connected to the
-- canonical lead and the specific assignment that authorized each action.
DO $$
BEGIN
    IF to_regclass('public.sales_commercial_lead_directory') IS NULL
       OR to_regprocedure('public.sales_commercial_require_active_lead_scope(uuid)') IS NULL
       OR to_regprocedure('public.sales_commercial_import_facilities(uuid,jsonb,boolean)') IS NULL
    THEN RAISE EXCEPTION 'Migration 025 requires commercial migrations 020–024'; END IF;
END;
$$;

-- Admin-configurable outcome labels, call classification and follow-up
-- defaults. A milestone is a high-water mark, not the latest disposition.
-- Warm transfers and appointments belong to the subsequent AE handoff
-- transaction and must not be represented as ordinary activity outcomes.
CREATE TABLE public.sales_commercial_prospect_dispositions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_]{0,59}$'),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
    milestone_rank SMALLINT NOT NULL DEFAULT 0 CHECK (milestone_rank BETWEEN 0 AND 3),
    connected BOOLEAN NOT NULL DEFAULT FALSE,
    channels TEXT[] NOT NULL DEFAULT ARRAY['outbound_call','inbound_call','email','other']::TEXT[],
    followup_mode TEXT NOT NULL CHECK (followup_mode IN ('unanswered','standard','review','manual')),
    followup_days INTEGER NOT NULL DEFAULT 1 CHECK (followup_days BETWEEN 0 AND 365),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (cardinality(channels)>0 AND array_position(channels,NULL::TEXT) IS NULL
        AND channels <@ ARRAY['outbound_call','inbound_call','email','other']::TEXT[]),
    CHECK (followup_mode <> 'unanswered' OR (milestone_rank = 0 AND NOT connected
        AND channels=ARRAY['outbound_call']::TEXT[]))
);

INSERT INTO public.sales_commercial_prospect_dispositions
    (code, name, milestone_rank, connected, channels, followup_mode, followup_days, sort_order)
VALUES
    ('no_answer','No answer',0,FALSE,ARRAY['outbound_call'],'unanswered',1,10),
    ('voicemail','Left voicemail',0,FALSE,ARRAY['outbound_call'],'unanswered',1,20),
    ('gatekeeper','Gatekeeper / contact not reached',0,TRUE,ARRAY['outbound_call','inbound_call'],'standard',1,30),
    ('given_contact','Given a contact',1,TRUE,ARRAY['outbound_call','inbound_call','email','other'],'standard',1,40),
    ('contact_answered','Decision-maker answered',2,TRUE,ARRAY['outbound_call','inbound_call','email','other'],'standard',1,50),
    ('qualifying_info','Qualifying information gathered',3,TRUE,ARRAY['outbound_call','inbound_call','email','other'],'standard',1,60),
    ('callback_requested','Callback requested',0,TRUE,ARRAY['outbound_call','inbound_call','email','other'],'manual',1,70),
    ('email_sent','Email sent',0,FALSE,ARRAY['email'],'standard',2,80),
    ('other_activity','Other interaction',0,FALSE,ARRAY['outbound_call','inbound_call','email','other'],'standard',1,90),
    ('review_needed','Manager review needed',0,FALSE,ARRAY['outbound_call','inbound_call','email','other'],'review',0,100);

-- Calendar-day intervals after consecutive unanswered outbound calls.
-- These provisional defaults correspond to the discussion (days 1,2,4,7,14),
-- then flag the lead for manager review; no automatic release or hold.
-- The greatest enabled attempt threshold <= current streak wins.
CREATE TABLE public.sales_commercial_prospect_cadence (
    attempt_from INTEGER PRIMARY KEY CHECK (attempt_from BETWEEN 1 AND 1000),
    delay_days INTEGER NOT NULL CHECK (delay_days BETWEEN 0 AND 365),
    needs_review BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.sales_commercial_prospect_cadence (attempt_from,delay_days,needs_review) VALUES
    (1,1,FALSE),(2,2,FALSE),(3,3,FALSE),(4,7,FALSE),(5,0,TRUE);

CREATE TABLE public.sales_commercial_prospect_queue_settings (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    sort_mode TEXT NOT NULL DEFAULT 'date_then_priority'
        CHECK (sort_mode IN ('date_then_priority','priority_then_date')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.sales_commercial_prospect_queue_settings (id) VALUES (TRUE);

-- The activity identity is immutable, including employee, assignment,
-- date/time and channel. All edits append revisions rather than erasing
-- prior notes or dispositions. The client-generated UUID is an idempotency
-- key; accidental double-submit cannot create duplicate calls.
CREATE TABLE public.sales_commercial_prospect_activities (
    id UUID PRIMARY KEY,
    lead_id UUID NOT NULL REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    assignment_id UUID NOT NULL REFERENCES public.sales_commercial_lead_assignments(id) ON DELETE RESTRICT,
    bdr_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    channel TEXT NOT NULL CHECK (channel IN ('outbound_call','inbound_call','email','other')),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sc_prospect_activity_lead_idx ON public.sales_commercial_prospect_activities
    (lead_id,occurred_at DESC,id);
CREATE INDEX sc_prospect_activity_assignment_idx ON public.sales_commercial_prospect_activities
    (assignment_id,occurred_at DESC,id);
CREATE INDEX sc_prospect_activity_bdr_idx ON public.sales_commercial_prospect_activities
    (bdr_user_id,occurred_at DESC);

CREATE TABLE public.sales_commercial_prospect_activity_revisions (
    activity_id UUID NOT NULL REFERENCES public.sales_commercial_prospect_activities(id) ON DELETE RESTRICT,
    revision INTEGER NOT NULL CHECK (revision >= 1),
    disposition_id UUID NOT NULL REFERENCES public.sales_commercial_prospect_dispositions(id) ON DELETE RESTRICT,
    -- Snapshot classification so configuration changes do not rewrite KPIs.
    disposition_code TEXT NOT NULL,
    disposition_name TEXT NOT NULL,
    milestone_rank SMALLINT NOT NULL CHECK (milestone_rank BETWEEN 0 AND 3),
    connected BOOLEAN NOT NULL,
    followup_mode TEXT NOT NULL CHECK (followup_mode IN ('unanswered','standard','review','manual')),
    contact_id UUID REFERENCES public.sales_commercial_contacts(id) ON DELETE RESTRICT,
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 10000),
    next_call_on DATE NOT NULL,
    schedule_mode TEXT NOT NULL CHECK (schedule_mode IN ('cadence','override')),
    needs_review BOOLEAN NOT NULL DEFAULT FALSE,
    unanswered_streak INTEGER NOT NULL CHECK (unanswered_streak >= 0),
    change_reason TEXT NOT NULL DEFAULT '' CHECK (char_length(change_reason) <= 2000),
    actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (activity_id,revision),
    CHECK ((revision = 1 AND change_reason = '') OR
           (revision > 1 AND char_length(btrim(change_reason)) > 0))
);

-- Current effective activity. Corrections retain the original author,
-- channel and date; audit data remains available in the revision table.
CREATE VIEW public.sales_commercial_prospect_activity_current
WITH (security_invoker = true) AS
SELECT a.*, r.revision, r.disposition_id, r.disposition_code, r.disposition_name,
       r.milestone_rank, r.connected, r.followup_mode, r.contact_id, r.notes,
       r.next_call_on, r.schedule_mode, r.needs_review, r.unanswered_streak,
       r.actor_user_id AS last_edited_by, r.recorded_at AS last_edited_at
FROM public.sales_commercial_prospect_activities a
JOIN LATERAL (
    SELECT x.* FROM public.sales_commercial_prospect_activity_revisions x
    WHERE x.activity_id = a.id ORDER BY x.revision DESC LIMIT 1
) r ON TRUE;

-- Qualification snapshots retain edits and allow multiple materials per
-- supplier/customer prospect. Drafts may be incomplete. The forthcoming
-- handoff allows exceptions, with the AE owning further qualification.
CREATE TABLE public.sales_commercial_prospect_qualifications (
    lead_id UUID NOT NULL REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    revision INTEGER NOT NULL CHECK (revision >= 1),
    assignment_id UUID NOT NULL REFERENCES public.sales_commercial_lead_assignments(id) ON DELETE RESTRICT,
    decision_maker_id UUID REFERENCES public.sales_commercial_contacts(id) ON DELETE RESTRICT,
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 10000),
    -- Each element: direction, material, optional grade_id, load_frequency,
    -- optional average_load_lbs / monthly_lbs, notes.
    materials JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(materials) = 'array' AND jsonb_array_length(materials) <= 50),
    actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (lead_id,revision)
);
CREATE VIEW public.sales_commercial_prospect_qualification_current
WITH (security_invoker = true) AS
SELECT DISTINCT ON (lead_id) *
FROM public.sales_commercial_prospect_qualifications
ORDER BY lead_id, revision DESC;

-- Transactional authorization shared by write RPCs. Reassignment,
-- holding or release and prospect writes serialize on the lead lock.
-- The expected assignment ID prevents a stale screen from writing after
-- a reassignment, even if the lead was later returned to the same BDR.
CREATE FUNCTION public.sales_commercial_require_prospect_assignment(
    p_lead UUID,p_actor UUID,p_assignment UUID
)
RETURNS public.sales_commercial_leads
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v public.sales_commercial_leads%ROWTYPE;
BEGIN
    PERFORM 1 FROM public.sales_users u
        JOIN public.sales_commercial_user_roles r ON r.user_id = u.id
        WHERE u.id=p_actor AND u.is_active AND r.role_code='bdr' AND r.is_active
        FOR SHARE OF u,r;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active BDR role required' USING ERRCODE='42501'; END IF;
    SELECT * INTO v FROM public.sales_commercial_leads WHERE id=p_lead FOR UPDATE;
    IF NOT FOUND OR v.status <> 'assigned' OR v.assigned_bdr_id IS DISTINCT FROM p_actor THEN
        RAISE EXCEPTION 'Lead is not assigned to you' USING ERRCODE='42501';
    END IF;
    PERFORM 1 FROM public.sales_commercial_lead_assignments
        WHERE id=p_assignment AND lead_id=p_lead AND bdr_user_id=p_actor AND ended_at IS NULL
        FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assignment changed; reload the prospect' USING ERRCODE='40001'; END IF;
    PERFORM public.sales_commercial_require_active_lead_scope(v.account_id);
    RETURN v;
END;
$$;

-- Only active contacts at the same company and (for a facility prospect)
-- linked to the actual facility are eligible. Corporate scopes can use
-- company contacts. The contact must not be silently moved between plants.
CREATE FUNCTION public.sales_commercial_require_prospect_contact(
    p_account UUID,p_contact UUID
)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_contact IS NULL THEN RETURN; END IF;
    PERFORM 1 FROM public.sales_commercial_accounts a
        JOIN public.sales_commercial_contacts c ON c.company_id=a.company_id
        WHERE a.id=p_account AND c.id=p_contact AND c.is_active
          AND (a.facility_id IS NULL OR EXISTS (
              SELECT 1 FROM public.sales_commercial_contact_facilities f
              WHERE f.contact_id=c.id AND f.facility_id=a.facility_id AND f.is_active
          ))
        FOR SHARE OF c;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contact must belong to this prospect scope' USING ERRCODE='23514'; END IF;
END;
$$;

-- Add contacts from the prospect screen without granting BDRs general
-- account-edit access. Exact name/email/phone duplicates must be selected
-- from the existing directory instead of overwritten.
CREATE FUNCTION public.sales_commercial_create_prospect_contact(
    p_lead UUID,p_actor UUID,p_assignment UUID,p_name TEXT,p_title TEXT,
    p_email TEXT,p_phone TEXT,p_extension TEXT,p_mobile TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    l public.sales_commercial_leads%ROWTYPE;
    a public.sales_commercial_accounts%ROWTYPE;
    c public.sales_commercial_contacts%ROWTYPE;
    v_name TEXT := btrim(COALESCE(p_name,''));
    v_email TEXT := btrim(COALESCE(p_email,''));
    v_phone TEXT := btrim(COALESCE(p_phone,''));
    v_mobile TEXT := btrim(COALESCE(p_mobile,''));
    v_phone_digits TEXT := regexp_replace(COALESCE(p_phone,''),'[^0-9]','','g');
    v_mobile_digits TEXT := regexp_replace(COALESCE(p_mobile,''),'[^0-9]','','g');
BEGIN
    l:=public.sales_commercial_require_prospect_assignment(p_lead,p_actor,p_assignment);
    SELECT * INTO a FROM public.sales_commercial_accounts WHERE id=l.account_id;
    IF char_length(v_name) NOT BETWEEN 1 AND 200 THEN
        RAISE EXCEPTION 'Contact name is required' USING ERRCODE='23514';
    END IF;
    -- Serialize prospect contact additions across BDRs at the same company.
    PERFORM pg_advisory_xact_lock(hashtextextended('btr-prospect-contact:'||a.company_id::TEXT,0));
    IF EXISTS (SELECT 1 FROM public.sales_commercial_contacts x WHERE x.company_id=a.company_id
        AND (lower(btrim(x.name))=lower(v_name)
             OR (v_email<>'' AND lower(btrim(x.email))=lower(v_email))
             OR (v_phone_digits<>'' AND v_phone_digits IN (
                  regexp_replace(x.direct_phone,'[^0-9]','','g'),regexp_replace(x.mobile_phone,'[^0-9]','','g')))
             OR (v_mobile_digits<>'' AND v_mobile_digits IN (
                  regexp_replace(x.direct_phone,'[^0-9]','','g'),regexp_replace(x.mobile_phone,'[^0-9]','','g')))))
    THEN RAISE EXCEPTION 'Matching company contact already exists; select or request access to it' USING ERRCODE='23505'; END IF;
    INSERT INTO public.sales_commercial_contacts
        (company_id,name,job_title,email,direct_phone,phone_extension,mobile_phone,created_by,updated_by)
    VALUES (a.company_id,v_name,COALESCE(btrim(p_title),''),v_email,v_phone,
            COALESCE(btrim(p_extension),''),v_mobile,p_actor,p_actor)
    RETURNING * INTO c;
    IF a.facility_id IS NOT NULL THEN
        INSERT INTO public.sales_commercial_contact_facilities
            (contact_id,facility_id,company_id,created_by,updated_by)
        VALUES (c.id,a.facility_id,a.company_id,p_actor,p_actor);
    END IF;
    RETURN to_jsonb(c);
END;
$$;

-- Append qualification revision. Validate structure; incomplete rows are
-- allowed, but direction and numeric units must be valid when supplied.
CREATE FUNCTION public.sales_commercial_save_prospect_qualification(
    p_lead UUID,p_actor UUID,p_assignment UUID,p_expected_revision INTEGER,
    p_decision_maker UUID,p_materials JSONB,p_notes TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    l public.sales_commercial_leads%ROWTYPE;
    current_revision INTEGER;
    m JSONB;
    k TEXT;
    result public.sales_commercial_prospect_qualifications%ROWTYPE;
BEGIN
    l:=public.sales_commercial_require_prospect_assignment(p_lead,p_actor,p_assignment);
    PERFORM public.sales_commercial_require_prospect_contact(l.account_id,p_decision_maker);
    SELECT COALESCE(max(revision),0) INTO current_revision
        FROM public.sales_commercial_prospect_qualifications WHERE lead_id=p_lead;
    IF p_expected_revision IS DISTINCT FROM current_revision THEN
        RAISE EXCEPTION 'Qualification changed; reload before saving' USING ERRCODE='40001';
    END IF;
    IF p_materials IS NULL OR jsonb_typeof(p_materials)<>'array' THEN
        RAISE EXCEPTION 'Materials must be an array' USING ERRCODE='23514';
    END IF;
    IF jsonb_array_length(p_materials)>50 OR octet_length(p_materials::TEXT)>100000 THEN
        RAISE EXCEPTION 'Too many materials or oversized material details' USING ERRCODE='23514';
    END IF;
    FOR m IN SELECT value FROM jsonb_array_elements(p_materials) LOOP
        IF jsonb_typeof(m)<>'object' THEN
            RAISE EXCEPTION 'Each material must be an object' USING ERRCODE='23514';
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_object_keys(m) AS keys(key)
                   WHERE key NOT IN ('direction','material','grade_id','load_frequency','average_load_lbs','monthly_lbs','notes')) THEN
            RAISE EXCEPTION 'Unknown material detail field' USING ERRCODE='23514';
        END IF;
        IF COALESCE(m->>'direction','') NOT IN ('supplier','customer') THEN
            RAISE EXCEPTION 'Material direction must be supplier or customer' USING ERRCODE='23514';
        END IF;
        -- Allow discovery of both sides on the same lead; initial lead
        -- interest flags are not a restriction on qualifying information.
        FOREACH k IN ARRAY ARRAY['material','load_frequency','notes'] LOOP
            IF m ? k AND m->k <> 'null'::JSONB AND
                (jsonb_typeof(m->k)<>'string' OR char_length(m->>k)>2000) THEN
                RAISE EXCEPTION 'Invalid material text field: %',k USING ERRCODE='23514';
            END IF;
        END LOOP;
        FOREACH k IN ARRAY ARRAY['average_load_lbs','monthly_lbs'] LOOP
            IF m ? k AND m->k <> 'null'::JSONB THEN
                IF jsonb_typeof(m->k)<>'number' THEN
                    RAISE EXCEPTION 'Material weights must be numbers in pounds' USING ERRCODE='23514';
                END IF;
                IF (m->>k)::NUMERIC < 0 OR (m->>k)::NUMERIC > 1000000000 THEN
                    RAISE EXCEPTION 'Material weight out of range' USING ERRCODE='23514';
                END IF;
            END IF;
        END LOOP;
        IF m ? 'grade_id' AND m->'grade_id'<>'null'::JSONB THEN
            IF jsonb_typeof(m->'grade_id')<>'string' OR NOT EXISTS (
                SELECT 1 FROM public.sales_material_grades g WHERE g.id::TEXT=m->>'grade_id' AND g.is_active
            ) THEN RAISE EXCEPTION 'Select a valid active material grade' USING ERRCODE='23514'; END IF;
        END IF;
    END LOOP;
    INSERT INTO public.sales_commercial_prospect_qualifications
        (lead_id,revision,assignment_id,decision_maker_id,notes,materials,actor_user_id)
    VALUES (p_lead,current_revision+1,p_assignment,p_decision_maker,COALESCE(p_notes,''),p_materials,p_actor)
    RETURNING * INTO result;
    RETURN to_jsonb(result);
END;
$$;

-- One RPC handles initial logging and audited correction. The current
-- assignment must still authorize the action. The author, channel and
-- occurred_at cannot be edited. A correction to an older activity does
-- not silently replace a newer callback; a correction to the last
-- activity recalculates its own scheduled date. Override dates are in ET.
CREATE FUNCTION public.sales_commercial_log_prospect_activity(
    p_lead UUID,p_actor UUID,p_assignment UUID,p_activity UUID,
    p_expected_revision INTEGER,p_channel TEXT,p_disposition UUID,
    p_contact UUID,p_notes TEXT,p_next_call_on DATE,p_change_reason TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    l public.sales_commercial_leads%ROWTYPE;
    a public.sales_commercial_prospect_activities%ROWTYPE;
    d public.sales_commercial_prospect_dispositions%ROWTYPE;
    old_revision public.sales_commercial_prospect_activity_revisions%ROWTYPE;
    r public.sales_commercial_prospect_activity_revisions%ROWTYPE;
    current_revision INTEGER := 0;
    streak INTEGER := 0;
    days INTEGER;
    review BOOLEAN;
    base_date DATE;
    schedule_date DATE;
    v_reason TEXT := btrim(COALESCE(p_change_reason,''));
BEGIN
    l:=public.sales_commercial_require_prospect_assignment(p_lead,p_actor,p_assignment);
    IF p_channel IS NULL OR p_channel NOT IN ('outbound_call','inbound_call','email','other') THEN
        RAISE EXCEPTION 'Select a valid activity type' USING ERRCODE='23514';
    END IF;
    IF p_activity IS NULL OR p_expected_revision IS NULL OR p_expected_revision < 0 THEN
        RAISE EXCEPTION 'Activity ID and revision are required' USING ERRCODE='23514';
    END IF;
    SELECT * INTO a FROM public.sales_commercial_prospect_activities WHERE id=p_activity;
    IF FOUND THEN
        IF a.lead_id<>p_lead OR a.assignment_id<>p_assignment OR a.bdr_user_id<>p_actor THEN
            RAISE EXCEPTION 'Activity not available for this assignment' USING ERRCODE='42501';
        END IF;
        SELECT * INTO old_revision FROM public.sales_commercial_prospect_activity_revisions
            WHERE activity_id=a.id ORDER BY revision DESC LIMIT 1;
        current_revision:=old_revision.revision;
        IF p_expected_revision=0 AND current_revision=1 AND
            a.channel=p_channel AND old_revision.disposition_id=p_disposition AND
            old_revision.contact_id IS NOT DISTINCT FROM p_contact AND
            old_revision.notes=COALESCE(p_notes,'') AND
            ((p_next_call_on IS NULL AND old_revision.schedule_mode='cadence') OR
             (p_next_call_on=old_revision.next_call_on AND old_revision.schedule_mode='override'))
        THEN RETURN to_jsonb(a)||to_jsonb(old_revision); END IF;
        IF p_channel IS DISTINCT FROM a.channel THEN
            RAISE EXCEPTION 'Original activity channel cannot be changed' USING ERRCODE='23514';
        END IF;
        IF v_reason='' THEN RAISE EXCEPTION 'Correction reason is required' USING ERRCODE='23514'; END IF;
    ELSE
        IF p_expected_revision<>0 OR v_reason<>'' THEN
            RAISE EXCEPTION 'Invalid new activity revision' USING ERRCODE='23514';
        END IF;
        INSERT INTO public.sales_commercial_prospect_activities(id,lead_id,assignment_id,bdr_user_id,channel)
            VALUES (p_activity,p_lead,p_assignment,p_actor,p_channel) RETURNING * INTO a;
    END IF;
    IF p_expected_revision IS DISTINCT FROM current_revision THEN
        RAISE EXCEPTION 'Activity changed; reload before saving' USING ERRCODE='40001';
    END IF;
    PERFORM public.sales_commercial_require_prospect_contact(l.account_id,p_contact);
    SELECT * INTO d FROM public.sales_commercial_prospect_dispositions
        WHERE id=p_disposition AND (is_active OR id=old_revision.disposition_id) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Select an active disposition' USING ERRCODE='23514'; END IF;
    -- Use the classification from the original revision for same-outcome
    -- corrections, preserving historic KPI semantics after admin changes.
    IF old_revision.disposition_id=d.id THEN
        d.code:=old_revision.disposition_code;
        d.name:=old_revision.disposition_name;
        d.milestone_rank:=old_revision.milestone_rank;
        d.connected:=old_revision.connected;
        d.followup_mode:=old_revision.followup_mode;
    END IF;
    IF old_revision.disposition_id IS DISTINCT FROM d.id AND NOT (a.channel=ANY(d.channels)) THEN
        RAISE EXCEPTION 'Disposition is not available for this activity type' USING ERRCODE='23514';
    END IF;
    IF d.followup_mode='manual' AND p_next_call_on IS NULL
       AND old_revision.disposition_id IS DISTINCT FROM d.id THEN
        RAISE EXCEPTION 'Select a callback date' USING ERRCODE='23514';
    END IF;
    base_date:=(a.occurred_at AT TIME ZONE 'America/New_York')::DATE;
    IF p_next_call_on IS NOT NULL AND
       (p_next_call_on < base_date OR p_next_call_on > base_date+3650) THEN
        RAISE EXCEPTION 'Callback date must be on or after the activity date' USING ERRCODE='23514';
    END IF;
    -- Count consecutive outbound attempts since the latest outbound call
    -- with another disposition. Email and other logs do not reset a streak.
    IF d.followup_mode='unanswered' THEN
        SELECT count(*)::INTEGER+1 INTO streak
        FROM public.sales_commercial_prospect_activity_current x
        WHERE x.assignment_id=p_assignment AND x.channel='outbound_call'
            AND x.followup_mode='unanswered'
            AND (x.occurred_at,x.id)<(a.occurred_at,a.id)
            AND NOT EXISTS (
                SELECT 1 FROM public.sales_commercial_prospect_activity_current y
                WHERE y.assignment_id=p_assignment AND y.channel='outbound_call'
                  AND y.followup_mode<>'unanswered'
                  AND (y.occurred_at,y.id)>(x.occurred_at,x.id)
                  AND (y.occurred_at,y.id)<(a.occurred_at,a.id)
            );
        SELECT delay_days,needs_review INTO days,review
            FROM public.sales_commercial_prospect_cadence
            WHERE is_active AND attempt_from<=streak ORDER BY attempt_from DESC LIMIT 1;
        -- Safe fallback if all cadence steps have been disabled.
        IF NOT FOUND THEN days:=d.followup_days; review:=FALSE; END IF;
    ELSE
        days:=d.followup_days; review:=d.followup_mode='review';
    END IF;
    schedule_date:=COALESCE(p_next_call_on,base_date+days);
    -- A note-only correction preserves the established callback by
    -- default. Supply an override to intentionally change the schedule.
    IF old_revision.disposition_id=d.id THEN
        IF p_next_call_on IS NULL THEN schedule_date:=old_revision.next_call_on; END IF;
        review:=old_revision.needs_review;
        streak:=old_revision.unanswered_streak;
    END IF;
    INSERT INTO public.sales_commercial_prospect_activity_revisions
        (activity_id,revision,disposition_id,disposition_code,disposition_name,
         milestone_rank,connected,followup_mode,contact_id,notes,next_call_on,
         schedule_mode,needs_review,unanswered_streak,change_reason,actor_user_id)
    VALUES (a.id,current_revision+1,d.id,d.code,d.name,d.milestone_rank,d.connected,
        d.followup_mode,p_contact,COALESCE(p_notes,''),schedule_date,
        CASE WHEN p_next_call_on IS NOT NULL THEN 'override'
             WHEN old_revision.disposition_id=d.id THEN old_revision.schedule_mode
             ELSE 'cadence' END,review,streak,v_reason,p_actor)
    RETURNING * INTO r;
    RETURN to_jsonb(a)||to_jsonb(r);
END;
$$;

-- A standalone callback reschedule is an audited scheduling event,
-- never a call or another interaction. The most recent activity or
-- standalone scheduling event controls the date on this assignment.
CREATE TABLE public.sales_commercial_prospect_followups (
    id UUID PRIMARY KEY,
    lead_id UUID NOT NULL REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    assignment_id UUID NOT NULL REFERENCES public.sales_commercial_lead_assignments(id) ON DELETE RESTRICT,
    actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    next_call_on DATE NOT NULL,
    reason TEXT NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sc_prospect_followups_assignment_idx ON public.sales_commercial_prospect_followups
    (assignment_id,created_at DESC,id);

CREATE FUNCTION public.sales_commercial_schedule_prospect(
    p_lead UUID,p_actor UUID,p_assignment UUID,p_request UUID,p_next_call_on DATE,p_reason TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    l public.sales_commercial_leads%ROWTYPE;
    r public.sales_commercial_prospect_followups%ROWTYPE;
    today DATE := (now() AT TIME ZONE 'America/New_York')::DATE;
    v_reason TEXT := btrim(COALESCE(p_reason,''));
BEGIN
    l:=public.sales_commercial_require_prospect_assignment(p_lead,p_actor,p_assignment);
    IF p_request IS NULL OR p_next_call_on IS NULL OR v_reason='' THEN
        RAISE EXCEPTION 'Callback date and reason are required' USING ERRCODE='23514';
    END IF;
    SELECT * INTO r FROM public.sales_commercial_prospect_followups WHERE id=p_request;
    IF FOUND THEN
        IF r.lead_id=p_lead AND r.assignment_id=p_assignment AND r.actor_user_id=p_actor
           AND r.next_call_on=p_next_call_on AND r.reason=v_reason THEN RETURN to_jsonb(r); END IF;
        RAISE EXCEPTION 'Scheduling request ID already used' USING ERRCODE='23505';
    END IF;
    IF p_next_call_on<today OR p_next_call_on>today+3650 THEN
        RAISE EXCEPTION 'Choose a callback date on or after today' USING ERRCODE='23514';
    END IF;
    INSERT INTO public.sales_commercial_prospect_followups
        (id,lead_id,assignment_id,actor_user_id,next_call_on,reason)
    VALUES (p_request,p_lead,p_assignment,p_actor,p_next_call_on,v_reason)
    RETURNING * INTO r;
    RETURN to_jsonb(r);
END;
$$;

-- All assigned, eligible leads appear immediately in the queue, even
-- before any activity. New assignments reset scheduling but retain the
-- prospect's milestone and qualification history. Due dates are ET.
CREATE VIEW public.sales_commercial_prospect_queue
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
            ELSE 'upcoming' END AS due_bucket
FROM public.sales_commercial_lead_directory d
JOIN public.sales_commercial_lead_assignments a
    ON a.lead_id=d.id AND a.bdr_user_id=d.assigned_bdr_id AND a.ended_at IS NULL
LEFT JOIN public.sales_commercial_prospect_qualification_current q ON q.lead_id=d.id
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

-- Security: all browser access must traverse authenticated Express API.
-- Read views are service-role-only; RPCs own transactional history.
-- Admin configuration is editable through the service (future admin API).
DO $$
DECLARE t TEXT; f TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
      'sales_commercial_prospect_dispositions','sales_commercial_prospect_cadence',
      'sales_commercial_prospect_queue_settings','sales_commercial_prospect_activities',
      'sales_commercial_prospect_activity_revisions','sales_commercial_prospect_qualifications',
      'sales_commercial_prospect_followups'
    ] LOOP
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role',t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY[
      'sales_commercial_prospect_dispositions','sales_commercial_prospect_cadence',
      'sales_commercial_prospect_queue_settings'
    ] LOOP
      EXECUTE format('CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at()',t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY[
      'sales_commercial_prospect_activity_current','sales_commercial_prospect_qualification_current',
      'sales_commercial_prospect_queue'
    ] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated,service_role',t);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role',t);
    END LOOP;
    FOREACH f IN ARRAY ARRAY[
      'public.sales_commercial_require_prospect_assignment(uuid,uuid,uuid)',
      'public.sales_commercial_require_prospect_contact(uuid,uuid)',
      'public.sales_commercial_create_prospect_contact(uuid,uuid,uuid,text,text,text,text,text,text)',
      'public.sales_commercial_save_prospect_qualification(uuid,uuid,uuid,integer,uuid,jsonb,text)',
      'public.sales_commercial_schedule_prospect(uuid,uuid,uuid,uuid,date,text)',
      'public.sales_commercial_log_prospect_activity(uuid,uuid,uuid,uuid,integer,text,uuid,uuid,text,date,text)'
    ] LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f);
    END LOOP;
END;
$$;
-- Configuration updates deliberately exclude stable codes and keys.
GRANT INSERT ON public.sales_commercial_prospect_dispositions,public.sales_commercial_prospect_cadence TO service_role;
GRANT UPDATE (name,description,milestone_rank,connected,channels,followup_mode,followup_days,sort_order,is_active)
    ON public.sales_commercial_prospect_dispositions TO service_role;
GRANT UPDATE (delay_days,needs_review,is_active) ON public.sales_commercial_prospect_cadence TO service_role;
GRANT UPDATE (sort_mode) ON public.sales_commercial_prospect_queue_settings TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_create_prospect_contact(uuid,uuid,uuid,text,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_save_prospect_qualification(uuid,uuid,uuid,integer,uuid,jsonb,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_schedule_prospect(uuid,uuid,uuid,uuid,date,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_log_prospect_activity(uuid,uuid,uuid,uuid,integer,text,uuid,uuid,text,date,text) TO service_role;

-- Fail the whole migration if sensitive data can be queried directly
-- by browser roles, or if audit rows can be modified by the service.
DO $$
DECLARE t TEXT; f TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
      'sales_commercial_prospect_dispositions','sales_commercial_prospect_cadence',
      'sales_commercial_prospect_queue_settings','sales_commercial_prospect_activities',
      'sales_commercial_prospect_activity_revisions','sales_commercial_prospect_qualifications',
      'sales_commercial_prospect_followups','sales_commercial_prospect_activity_current','sales_commercial_prospect_qualification_current',
      'sales_commercial_prospect_queue'
    ] LOOP
      IF has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
        OR has_table_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege('authenticated','public.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
        OR NOT has_table_privilege('service_role','public.'||t,'SELECT')
      THEN RAISE EXCEPTION 'Unexpected prospecting table permissions: %',t; END IF;
      IF t IN ('sales_commercial_prospect_activities','sales_commercial_prospect_activity_revisions',
               'sales_commercial_prospect_qualifications','sales_commercial_prospect_followups')
       AND (has_table_privilege('service_role','public.'||t,'INSERT,UPDATE,DELETE,TRUNCATE')
           OR has_any_column_privilege('service_role','public.'||t,'INSERT,UPDATE'))
      THEN RAISE EXCEPTION 'Prospecting history must be written through RPCs: %',t; END IF;
    END LOOP;
    FOREACH f IN ARRAY ARRAY[
      'public.sales_commercial_create_prospect_contact(uuid,uuid,uuid,text,text,text,text,text,text)',
      'public.sales_commercial_save_prospect_qualification(uuid,uuid,uuid,integer,uuid,jsonb,text)',
      'public.sales_commercial_schedule_prospect(uuid,uuid,uuid,uuid,date,text)',
      'public.sales_commercial_log_prospect_activity(uuid,uuid,uuid,uuid,integer,text,uuid,uuid,text,date,text)'
    ] LOOP
      IF has_function_privilege('anon',f,'EXECUTE') OR has_function_privilege('authenticated',f,'EXECUTE')
         OR NOT has_function_privilege('service_role',f,'EXECUTE')
      THEN RAISE EXCEPTION 'Unexpected prospecting function permissions: %',f; END IF;
    END LOOP;
END;
$$;

COMMIT;
