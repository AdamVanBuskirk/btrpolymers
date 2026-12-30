BEGIN;

-- BTR Sales Platform: Phase 2A - Lead Management & Distribution
-- Requires migration 020. Additive only. No lead data imports, employee
-- assignments, role changes or changes to existing commercial masters.
DO $$
BEGIN
    IF to_regclass('public.sales_commercial_accounts') IS NULL
       OR to_regclass('public.sales_commercial_user_roles') IS NULL
       OR to_regclass('public.sales_commercial_account_ownership') IS NULL
       OR to_regprocedure('public.sales_materials_set_updated_at()') IS NULL THEN
        RAISE EXCEPTION 'Migration 021 requires commercial foundation migration 020';
    END IF;
END;
$$;

-- Configurable provenance. Stable code is used for imports, while the
-- display name and activation can be managed in Administration.
CREATE TABLE public.sales_commercial_lead_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{0,59}$'),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.sales_commercial_lead_sources (code, name) VALUES
    ('plastic_news', 'Plastics News'),
    ('industry_directory', 'Industry directory'),
    ('linkedin', 'LinkedIn'),
    ('trade_show', 'Trade show'),
    ('referral', 'Referral'),
    ('inbound', 'Inbound inquiry'),
    ('purchased_list', 'Purchased list'),
    ('manual_research', 'Manual research'),
    ('existing_account', 'Existing account'),
    ('other', 'Other');

-- Hold = temporary obstacle; disqualification = not commercially
-- viable unless circumstances change. No arbitrary cadence is seeded.
CREATE TABLE public.sales_commercial_lead_reasons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL CHECK (code ~ '^[a-z][a-z0-9_]{0,59}$'),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 150),
    disposition TEXT NOT NULL CHECK (disposition IN ('on_hold', 'disqualified')),
    default_review_days INTEGER CHECK (default_review_days BETWEEN 1 AND 3650),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, disposition),
    CHECK (disposition = 'on_hold' OR default_review_days IS NULL)
);

INSERT INTO public.sales_commercial_lead_reasons (code, name, disposition) VALUES
    ('unreachable', 'Unable to reach decision-maker', 'on_hold'),
    ('under_contract', 'Under contract with another vendor', 'on_hold'),
    ('not_ready', 'Timing or availability', 'on_hold'),
    ('not_interested_now', 'Not interested at this time', 'on_hold'),
    ('temporary_volume', 'Volume temporarily too low', 'on_hold'),
    ('temporary_pricing', 'Pricing temporarily uncompetitive', 'on_hold'),
    ('other_hold', 'Other temporary barrier', 'on_hold'),
    ('out_of_business', 'Company or facility closed', 'disqualified'),
    ('irrelevant_material', 'No relevant materials', 'disqualified'),
    ('insufficient_volume', 'Insufficient volume', 'disqualified'),
    ('uncompetitive_pricing', 'Uncompetitive pricing', 'disqualified'),
    ('material_quality', 'Unsuitable material or quality', 'disqualified'),
    ('freight_economics', 'Unworkable freight or load economics', 'disqualified'),
    ('other_disqualified', 'Other disqualification', 'disqualified');

-- Lead pool: exactly one canonical lead per account scope. Corporate
-- and facility prospects are independent, but buying and selling at the
-- same scope must share a single BDR assignment. Interest flags do not
-- assert that a genuine commercial relationship already exists.
--
-- Handoffs, targets, opportunities, activity history and project routing
-- are intentionally introduced in later workflow migrations.
CREATE TABLE public.sales_commercial_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL UNIQUE
        REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
    supplier_interest BOOLEAN NOT NULL DEFAULT TRUE,
    customer_interest BOOLEAN NOT NULL DEFAULT FALSE,
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
    notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 10000),
    status TEXT NOT NULL DEFAULT 'available'
        CHECK (status IN ('available', 'assigned', 'on_hold', 'disqualified')),
    assigned_bdr_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    reason_id UUID,
    status_note TEXT NOT NULL DEFAULT '' CHECK (char_length(status_note) <= 2000),
    review_on DATE,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (supplier_interest OR customer_interest),
    CHECK ((status = 'assigned') = (assigned_bdr_id IS NOT NULL)),
    CHECK ((status IN ('on_hold', 'disqualified')) = (reason_id IS NOT NULL)),
    CHECK (review_on IS NULL OR status = 'on_hold'),
    FOREIGN KEY (reason_id, status)
        REFERENCES public.sales_commercial_lead_reasons(id, disposition) ON DELETE RESTRICT
);

CREATE INDEX sales_commercial_leads_queue_idx
    ON public.sales_commercial_leads (status, priority, created_at, id);
CREATE INDEX sales_commercial_leads_bdr_queue_idx
    ON public.sales_commercial_leads (assigned_bdr_id, priority, created_at, id)
    WHERE status = 'assigned';
CREATE INDEX sales_commercial_leads_review_idx
    ON public.sales_commercial_leads (review_on, id)
    WHERE status = 'on_hold' AND review_on IS NOT NULL;

-- A lead may have more than one origin. External keys must be stable
-- within a source; they prevent duplicate import rows. For an origin with
-- no external ID, one empty-key origin is permitted per lead/source.
-- Reference is intended for provenance (e.g., workbook/tab/row ID),
-- not copies of sensitive raw spreadsheet data.
CREATE TABLE public.sales_commercial_lead_origins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    source_id UUID NOT NULL REFERENCES public.sales_commercial_lead_sources(id) ON DELETE RESTRICT,
    external_key TEXT NOT NULL DEFAULT '' CHECK (char_length(external_key) <= 200),
    source_reference TEXT NOT NULL DEFAULT '' CHECK (char_length(source_reference) <= 2000),
    created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (lead_id, source_id, external_key)
);
CREATE UNIQUE INDEX sales_commercial_lead_origin_external_unique
    ON public.sales_commercial_lead_origins (source_id, external_key)
    WHERE external_key <> '';
CREATE INDEX sales_commercial_lead_origins_source_idx
    ON public.sales_commercial_lead_origins (source_id, lead_id);

-- Immutable history, managed through the same transaction as the current
-- assignment. A lead can be reassigned, released, held, or disqualified;
-- earlier ownership never disappears.
CREATE TABLE public.sales_commercial_lead_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    bdr_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    assigned_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    assignment_note TEXT NOT NULL DEFAULT '' CHECK (char_length(assignment_note) <= 2000),
    ended_at TIMESTAMPTZ,
    ended_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    end_note TEXT NOT NULL DEFAULT '' CHECK (char_length(end_note) <= 2000),
    CHECK (ended_at IS NULL OR ended_at >= assigned_at),
    CHECK ((ended_at IS NULL AND ended_by IS NULL AND end_note = '')
        OR (ended_at IS NOT NULL AND ended_by IS NOT NULL))
);
CREATE UNIQUE INDEX sales_commercial_lead_single_bdr
    ON public.sales_commercial_lead_assignments (lead_id) WHERE ended_at IS NULL;
CREATE INDEX sales_commercial_lead_assignments_history_idx
    ON public.sales_commercial_lead_assignments (lead_id, assigned_at DESC, id);
CREATE INDEX sales_commercial_lead_assignments_user_idx
    ON public.sales_commercial_lead_assignments (bdr_user_id, assigned_at DESC);

-- State events preserve the previous and new disposition, assignment
-- and review date. Version numbers can have gaps due to metadata edits.
CREATE TABLE public.sales_commercial_lead_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.sales_commercial_leads(id) ON DELETE RESTRICT,
    lead_version INTEGER NOT NULL CHECK (lead_version >= 1),
    event_type TEXT NOT NULL CHECK (event_type IN ('created', 'transition')),
    previous_status TEXT CHECK (previous_status IN ('available', 'assigned', 'on_hold', 'disqualified')),
    new_status TEXT NOT NULL CHECK (new_status IN ('available', 'assigned', 'on_hold', 'disqualified')),
    previous_bdr_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    new_bdr_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    previous_reason_id UUID REFERENCES public.sales_commercial_lead_reasons(id) ON DELETE RESTRICT,
    new_reason_id UUID REFERENCES public.sales_commercial_lead_reasons(id) ON DELETE RESTRICT,
    previous_review_on DATE,
    new_review_on DATE,
    note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
    actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (lead_id, lead_version),
    CHECK ((event_type = 'created' AND previous_status IS NULL AND lead_version = 1)
        OR (event_type = 'transition' AND previous_status IS NOT NULL AND lead_version > 1))
);
CREATE INDEX sales_commercial_lead_events_history_idx
    ON public.sales_commercial_lead_events (lead_id, occurred_at DESC, id);

-- Source/reason codes and reason dispositions are durable once defined.
-- The labels, activation and optional review defaults are configurable.
CREATE FUNCTION public.sales_commercial_guard_lead_catalog()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.code IS DISTINCT FROM OLD.code THEN
        RAISE EXCEPTION 'Lead catalog identity cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'sales_commercial_lead_reasons'
        AND (to_jsonb(NEW)->>'disposition') IS DISTINCT FROM (to_jsonb(OLD)->>'disposition') THEN
        RAISE EXCEPTION 'Reason disposition cannot be changed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER lead_source_identity_guard BEFORE UPDATE ON public.sales_commercial_lead_sources
    FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_guard_lead_catalog();
CREATE TRIGGER lead_reason_identity_guard BEFORE UPDATE ON public.sales_commercial_lead_reasons
    FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_guard_lead_catalog();

-- Database-side authorization supplements the Express access checks.
-- AE may originate a lead once exposed in their workflow; management
-- (administrator, leadership or demand generation) controls distribution.
CREATE FUNCTION public.sales_commercial_require_lead_manager(
    p_actor UUID, p_allow_ae BOOLEAN DEFAULT FALSE
)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_role TEXT;
BEGIN
    SELECT role::TEXT INTO v_role FROM public.sales_users
        WHERE id = p_actor AND is_active FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active sales user required' USING ERRCODE = '42501';
    END IF;
    IF v_role = 'admin' THEN RETURN; END IF;
    PERFORM 1 FROM public.sales_commercial_user_roles
        WHERE user_id = p_actor AND is_active
          AND (role_code IN ('leadership','demand_generation') OR (p_allow_ae AND role_code = 'ae'))
        FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lead management access required' USING ERRCODE = '42501';
    END IF;
END;
$$;

-- Lock and validate a commercial scope before new outreach. Archived
-- scopes can still be held/disqualified, but not released into the active pool or reassigned.
CREATE FUNCTION public.sales_commercial_require_active_lead_scope(p_account UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    PERFORM 1
    FROM public.sales_commercial_accounts a
    JOIN public.sales_commercial_companies c ON c.id = a.company_id
    WHERE a.id = p_account AND a.is_active AND c.is_active
      AND (a.facility_id IS NULL OR EXISTS (
          SELECT 1 FROM public.sales_commercial_facilities f
          WHERE f.id = a.facility_id AND f.company_id = a.company_id AND f.is_active
      ))
    FOR SHARE OF a, c;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'An active company and commercial account scope are required'
            USING ERRCODE = '23514';
    END IF;
    -- Lock plant row too so an archive cannot race new lead assignment.
    PERFORM 1 FROM public.sales_commercial_facilities f
        JOIN public.sales_commercial_accounts a ON a.facility_id = f.id
        WHERE a.id = p_account AND f.is_active FOR SHARE OF f;
    IF NOT FOUND AND EXISTS (
        SELECT 1 FROM public.sales_commercial_accounts WHERE id = p_account AND facility_id IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Reactivate the facility first' USING ERRCODE = '23514';
    END IF;
END;
$$;

-- Atomic creation includes provenance and a creation event. A repeat
-- account or external source key raises a unique violation; the future
-- API will show the existing lead instead of silently making a duplicate.
CREATE FUNCTION public.sales_commercial_create_lead(
    p_account_id UUID, p_source_id UUID, p_actor_user_id UUID,
    p_supplier_interest BOOLEAN DEFAULT TRUE, p_customer_interest BOOLEAN DEFAULT FALSE,
    p_priority TEXT DEFAULT 'normal', p_notes TEXT DEFAULT '',
    p_external_key TEXT DEFAULT '', p_source_reference TEXT DEFAULT ''
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_lead public.sales_commercial_leads%ROWTYPE;
BEGIN
    PERFORM public.sales_commercial_require_lead_manager(p_actor_user_id, TRUE);
    PERFORM public.sales_commercial_require_active_lead_scope(p_account_id);
    PERFORM 1 FROM public.sales_commercial_lead_sources
        WHERE id = p_source_id AND is_active FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Select an active lead source' USING ERRCODE = '23514'; END IF;

    INSERT INTO public.sales_commercial_leads (
        account_id, supplier_interest, customer_interest, priority, notes, created_by, updated_by
    ) VALUES (
        p_account_id, p_supplier_interest, p_customer_interest, p_priority, COALESCE(p_notes,''),
        p_actor_user_id, p_actor_user_id
    ) RETURNING * INTO v_lead;
    INSERT INTO public.sales_commercial_lead_origins
        (lead_id, source_id, external_key, source_reference, created_by)
    VALUES (v_lead.id, p_source_id, COALESCE(btrim(p_external_key),''), COALESCE(p_source_reference,''), p_actor_user_id);
    INSERT INTO public.sales_commercial_lead_events
        (lead_id, lead_version, event_type, new_status, actor_user_id)
    VALUES (v_lead.id, v_lead.version, 'created', 'available', p_actor_user_id);
    RETURN to_jsonb(v_lead);
END;
$$;

-- Add another origin without duplicating the canonical lead. Repeating
-- identical origin keys on the same lead returns the existing origin;
-- the external unique index rejects a key linked to another lead.
CREATE FUNCTION public.sales_commercial_add_lead_origin(
    p_lead_id UUID, p_source_id UUID, p_actor_user_id UUID,
    p_external_key TEXT DEFAULT '', p_source_reference TEXT DEFAULT ''
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_origin public.sales_commercial_lead_origins%ROWTYPE;
    v_external_key TEXT := COALESCE(btrim(p_external_key),'');
BEGIN
    PERFORM public.sales_commercial_require_lead_manager(p_actor_user_id);
    PERFORM 1 FROM public.sales_commercial_leads WHERE id = p_lead_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found' USING ERRCODE = 'P0002'; END IF;
    PERFORM 1 FROM public.sales_commercial_lead_sources WHERE id = p_source_id AND is_active FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Select an active lead source' USING ERRCODE = '23514'; END IF;
    SELECT * INTO v_origin FROM public.sales_commercial_lead_origins
        WHERE lead_id = p_lead_id AND source_id = p_source_id AND external_key = v_external_key;
    IF FOUND THEN RETURN to_jsonb(v_origin); END IF;
    INSERT INTO public.sales_commercial_lead_origins
        (lead_id, source_id, external_key, source_reference, created_by)
    VALUES (p_lead_id, p_source_id, v_external_key, COALESCE(p_source_reference,''), p_actor_user_id)
    RETURNING * INTO v_origin;
    RETURN to_jsonb(v_origin);
END;
$$;

-- Edit commercial intent and pool priority without overwriting a status
-- change made by another employee. The expected version is mandatory.
CREATE FUNCTION public.sales_commercial_edit_lead(
    p_lead_id UUID, p_actor_user_id UUID, p_expected_version INTEGER,
    p_supplier_interest BOOLEAN, p_customer_interest BOOLEAN,
    p_priority TEXT, p_notes TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_lead public.sales_commercial_leads%ROWTYPE;
BEGIN
    PERFORM public.sales_commercial_require_lead_manager(p_actor_user_id);
    SELECT * INTO v_lead FROM public.sales_commercial_leads WHERE id = p_lead_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found' USING ERRCODE = 'P0002'; END IF;
    IF p_expected_version IS DISTINCT FROM v_lead.version THEN
        RAISE EXCEPTION 'Lead changed; reload before saving' USING ERRCODE = '40001';
    END IF;
    UPDATE public.sales_commercial_leads SET
        supplier_interest = p_supplier_interest, customer_interest = p_customer_interest,
        priority = p_priority, notes = COALESCE(p_notes,''), updated_by = p_actor_user_id,
        version = version + 1
    WHERE id = p_lead_id RETURNING * INTO v_lead;
    RETURN to_jsonb(v_lead);
END;
$$;

-- Serialize all assignment changes through the lead row. The expected
-- version prevents silent overwrites. Assignment, release, hold, reopen
-- and disqualification update current state and historical rows together.
-- No automatic scheduling is applied today; review_on is a date for the
-- future resurfacing queue and not a promise of automatic outreach.
CREATE FUNCTION public.sales_commercial_transition_lead(
    p_lead_id UUID, p_actor_user_id UUID, p_expected_version INTEGER,
    p_status TEXT, p_bdr_user_id UUID DEFAULT NULL,
    p_reason_id UUID DEFAULT NULL, p_note TEXT DEFAULT '', p_review_on DATE DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_old public.sales_commercial_leads%ROWTYPE;
    v_new public.sales_commercial_leads%ROWTYPE;
    v_open public.sales_commercial_lead_assignments%ROWTYPE;
    v_time TIMESTAMPTZ;
    v_note TEXT := COALESCE(btrim(p_note),'');
    v_state_note TEXT;
BEGIN
    PERFORM public.sales_commercial_require_lead_manager(p_actor_user_id);
    IF p_status IS NULL OR p_status NOT IN ('available','assigned','on_hold','disqualified') THEN
        RAISE EXCEPTION 'Invalid lead status' USING ERRCODE = '23514';
    END IF;
    IF char_length(v_note) > 2000 THEN
        RAISE EXCEPTION 'Lead disposition note is too long' USING ERRCODE = '23514';
    END IF;
    IF (p_status = 'assigned') <> (p_bdr_user_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Select a BDR only for an assigned lead' USING ERRCODE = '23514';
    END IF;
    IF (p_status IN ('on_hold','disqualified')) <> (p_reason_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Select a reason only for held or disqualified leads' USING ERRCODE = '23514';
    END IF;
    IF p_review_on IS NOT NULL AND p_status <> 'on_hold' THEN
        RAISE EXCEPTION 'A review date is only permitted for held leads' USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_old FROM public.sales_commercial_leads WHERE id = p_lead_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found' USING ERRCODE = 'P0002'; END IF;
    IF p_expected_version IS DISTINCT FROM v_old.version THEN
        RAISE EXCEPTION 'Lead changed; reload before saving' USING ERRCODE = '40001';
    END IF;
    -- Require explicit reopening before assigning a permanently
    -- disqualified lead. Management can reopen when facts change.
    IF v_old.status = 'disqualified' AND p_status NOT IN ('disqualified','available') THEN
        RAISE EXCEPTION 'Reopen the disqualified lead before assignment or hold' USING ERRCODE = '23514';
    END IF;
    IF v_old.status = 'disqualified' AND p_status = 'available' AND v_note = '' THEN
        RAISE EXCEPTION 'Explain why the disqualified lead is being reopened' USING ERRCODE = '23514';
    END IF;
    IF p_status IN ('assigned','available') THEN
        PERFORM public.sales_commercial_require_active_lead_scope(v_old.account_id);
    END IF;
    IF p_status = 'assigned' THEN
        PERFORM 1 FROM public.sales_users u
            JOIN public.sales_commercial_user_roles r ON r.user_id = u.id
            WHERE u.id = p_bdr_user_id AND u.is_active AND r.role_code = 'bdr' AND r.is_active
            FOR SHARE OF u,r;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Select an active employee with the BDR responsibility' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF p_reason_id IS NOT NULL THEN
        PERFORM 1 FROM public.sales_commercial_lead_reasons
            WHERE id = p_reason_id AND disposition = p_status
              AND (is_active OR id = v_old.reason_id)
            FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Select a valid disposition reason' USING ERRCODE = '23514'; END IF;
    END IF;

    SELECT * INTO v_open FROM public.sales_commercial_lead_assignments
        WHERE lead_id = p_lead_id AND ended_at IS NULL FOR UPDATE;
    IF v_open.bdr_user_id IS DISTINCT FROM v_old.assigned_bdr_id THEN
        RAISE EXCEPTION 'Current BDR assignment history is inconsistent' USING ERRCODE = '23514';
    END IF;
    v_state_note := CASE WHEN p_status IN ('on_hold','disqualified') THEN v_note ELSE '' END;

    IF v_old.status = p_status
       AND v_old.assigned_bdr_id IS NOT DISTINCT FROM p_bdr_user_id
       AND v_old.reason_id IS NOT DISTINCT FROM p_reason_id
       AND v_old.review_on IS NOT DISTINCT FROM p_review_on
       AND v_old.status_note = v_state_note THEN
        RETURN to_jsonb(v_old);
    END IF;

    v_time := clock_timestamp();
    IF v_old.assigned_bdr_id IS DISTINCT FROM p_bdr_user_id THEN
        IF v_open.id IS NOT NULL THEN
            v_time := GREATEST(v_time, v_open.assigned_at);
            UPDATE public.sales_commercial_lead_assignments
                SET ended_at = v_time, ended_by = p_actor_user_id, end_note = v_note
                WHERE id = v_open.id;
        END IF;
        IF p_bdr_user_id IS NOT NULL THEN
            INSERT INTO public.sales_commercial_lead_assignments
                (lead_id, bdr_user_id, assigned_by, assigned_at, assignment_note)
            VALUES (p_lead_id, p_bdr_user_id, p_actor_user_id, v_time, v_note);
        END IF;
    END IF;

    UPDATE public.sales_commercial_leads SET
        status = p_status, assigned_bdr_id = p_bdr_user_id,
        reason_id = p_reason_id, status_note = v_state_note, review_on = p_review_on,
        updated_by = p_actor_user_id, version = version + 1
    WHERE id = p_lead_id RETURNING * INTO v_new;

    INSERT INTO public.sales_commercial_lead_events (
        lead_id, lead_version, event_type, previous_status, new_status,
        previous_bdr_id, new_bdr_id, previous_reason_id, new_reason_id,
        previous_review_on, new_review_on, note, actor_user_id, occurred_at
    ) VALUES (
        v_new.id, v_new.version, 'transition', v_old.status, v_new.status,
        v_old.assigned_bdr_id, v_new.assigned_bdr_id, v_old.reason_id, v_new.reason_id,
        v_old.review_on, v_new.review_on, v_note, p_actor_user_id, v_time
    );
    RETURN to_jsonb(v_new);
END;
$$;

-- Security: no browser-visible tables or RPCs. Existing Express service
-- can read catalog and lead state. Writes to leads/history must go through
-- the transition functions; configuration is managed separately.
DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'sales_commercial_lead_sources', 'sales_commercial_lead_reasons',
        'sales_commercial_leads', 'sales_commercial_lead_origins',
        'sales_commercial_lead_assignments', 'sales_commercial_lead_events'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
        EXECUTE format('GRANT SELECT ON TABLE public.%I TO service_role', t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY[
        'sales_commercial_lead_sources','sales_commercial_lead_reasons','sales_commercial_leads'
    ] LOOP
        EXECUTE format('CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at()', t);
    END LOOP;
END;
$$;
GRANT INSERT, UPDATE ON public.sales_commercial_lead_sources, public.sales_commercial_lead_reasons TO service_role;

REVOKE ALL ON FUNCTION public.sales_commercial_guard_lead_catalog()
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_require_lead_manager(UUID,BOOLEAN)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_require_active_lead_scope(UUID)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_create_lead(UUID,UUID,UUID,BOOLEAN,BOOLEAN,TEXT,TEXT,TEXT,TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_add_lead_origin(UUID,UUID,UUID,TEXT,TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_edit_lead(UUID,UUID,INTEGER,BOOLEAN,BOOLEAN,TEXT,TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_transition_lead(UUID,UUID,INTEGER,TEXT,UUID,UUID,TEXT,DATE)
    FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.sales_commercial_create_lead(UUID,UUID,UUID,BOOLEAN,BOOLEAN,TEXT,TEXT,TEXT,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_add_lead_origin(UUID,UUID,UUID,TEXT,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_edit_lead(UUID,UUID,INTEGER,BOOLEAN,BOOLEAN,TEXT,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_transition_lead(UUID,UUID,INTEGER,TEXT,UUID,UUID,TEXT,DATE) TO service_role;

-- Guard against inherited/default privileges and accidental direct writes.
DO $$
DECLARE t TEXT; f TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'sales_commercial_lead_sources', 'sales_commercial_lead_reasons',
        'sales_commercial_leads', 'sales_commercial_lead_origins',
        'sales_commercial_lead_assignments', 'sales_commercial_lead_events'
    ] LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = t AND c.relrowsecurity
        ) OR has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR has_table_privilege('authenticated', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR NOT has_table_privilege('service_role', 'public.' || t, 'SELECT') THEN
            RAISE EXCEPTION 'Unexpected lead table permissions: %', t;
        END IF;
        IF t NOT IN ('sales_commercial_lead_sources','sales_commercial_lead_reasons')
           AND has_table_privilege('service_role', 'public.' || t, 'INSERT,UPDATE,DELETE,TRUNCATE') THEN
            RAISE EXCEPTION 'Direct writes to lead state/history are not allowed: %', t;
        END IF;
    END LOOP;
    FOREACH f IN ARRAY ARRAY[
        'public.sales_commercial_create_lead(uuid,uuid,uuid,boolean,boolean,text,text,text,text)',
        'public.sales_commercial_add_lead_origin(uuid,uuid,uuid,text,text)',
        'public.sales_commercial_edit_lead(uuid,uuid,integer,boolean,boolean,text,text)',
        'public.sales_commercial_transition_lead(uuid,uuid,integer,text,uuid,uuid,text,date)'
    ] LOOP
        IF has_function_privilege('anon', f, 'EXECUTE')
           OR has_function_privilege('authenticated', f, 'EXECUTE')
           OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
            RAISE EXCEPTION 'Unexpected lead function permissions: %', f;
        END IF;
    END LOOP;
END;
$$;

COMMIT;
