BEGIN;

-- =====================================================
-- BTR Sales Platform
-- Migration 020: Commercial Intelligence Foundation
-- =====================================================
-- Additive only. Requires existing sales_users, sales_suppliers
-- and manufacturing migration 015 (already present in the platform).
-- No imports, no changes to the existing auth or knowledge tables.
--
-- Company = legal/corporate entity.
-- Facility = physical site of a company.
-- Account = commercial scope (corporate or one facility).
-- Relationship = supplier or customer side of that scope.
-- The primary long-term owner belongs to the account, not a side.
-- BDR prospect ownership is intentionally a later, separate workflow.

-- Fail clearly (and roll back) if run on a database that is missing
-- the previously deployed sales schema.
DO $$
BEGIN
    IF to_regclass('public.sales_users') IS NULL
       OR to_regclass('public.sales_suppliers') IS NULL
       OR to_regclass('public.sales_manufacturing_processes') IS NULL
       OR to_regprocedure('public.sales_materials_set_updated_at()') IS NULL THEN
        RAISE EXCEPTION 'Migration 020 requires the existing sales platform and migrations 001, 011 and 015';
    END IF;
END;
$$;

-- 1. Company and facility master records

CREATE TABLE public.sales_commercial_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    legal_name TEXT NOT NULL DEFAULT '' CHECK (char_length(legal_name) <= 250),
    website TEXT NOT NULL DEFAULT '' CHECK (char_length(website) <= 2048),
    main_phone TEXT NOT NULL DEFAULT '' CHECK (char_length(main_phone) <= 80),
    industry TEXT NOT NULL DEFAULT '' CHECK (char_length(industry) <= 150),
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Names and phone numbers are indexed for duplicate warnings, not
-- declared globally unique: unrelated companies may share a name.
CREATE INDEX sales_commercial_companies_name_idx
    ON public.sales_commercial_companies (lower(name));
CREATE INDEX sales_commercial_companies_legal_name_idx
    ON public.sales_commercial_companies (lower(legal_name)) WHERE legal_name <> '';
CREATE INDEX sales_commercial_companies_phone_idx
    ON public.sales_commercial_companies (main_phone) WHERE main_phone <> '';

CREATE TABLE public.sales_commercial_facilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.sales_commercial_companies(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    address_line_1 TEXT NOT NULL DEFAULT '' CHECK (char_length(address_line_1) <= 250),
    address_line_2 TEXT NOT NULL DEFAULT '' CHECK (char_length(address_line_2) <= 250),
    city TEXT NOT NULL DEFAULT '' CHECK (char_length(city) <= 150),
    state_region TEXT NOT NULL DEFAULT '' CHECK (char_length(state_region) <= 100),
    postal_code TEXT NOT NULL DEFAULT '' CHECK (char_length(postal_code) <= 40),
    country_code TEXT NOT NULL DEFAULT 'US' CHECK (country_code ~ '^[A-Z]{2}$'),
    main_phone TEXT NOT NULL DEFAULT '' CHECK (char_length(main_phone) <= 80),
    website TEXT NOT NULL DEFAULT '' CHECK (char_length(website) <= 2048),
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Enables same-company composite references below.
    UNIQUE (id, company_id)
);

CREATE INDEX sales_commercial_facilities_company_idx
    ON public.sales_commercial_facilities (company_id, lower(name));
CREATE INDEX sales_commercial_facilities_location_idx
    ON public.sales_commercial_facilities (country_code, state_region, city);
CREATE INDEX sales_commercial_facilities_phone_idx
    ON public.sales_commercial_facilities (main_phone) WHERE main_phone <> '';

-- 2. Commercial account scopes and relationship sides
--
-- An account is the canonical ownership/dedup scope, not a duplicate
-- company address record. The scope exists independently of any lead,
-- prospect, target, qualified opportunity, or completed transaction.

CREATE TABLE public.sales_commercial_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.sales_commercial_companies(id) ON DELETE RESTRICT,
    facility_id UUID,
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT sales_commercial_accounts_facility_fk
        FOREIGN KEY (facility_id, company_id)
        REFERENCES public.sales_commercial_facilities(id, company_id) ON DELETE RESTRICT,
    UNIQUE (id, company_id)
);

-- A NULL facility means the company-wide / corporate scope.
-- Partial unique indexes also enforce uniqueness for NULL.
CREATE UNIQUE INDEX sales_commercial_accounts_corporate_unique
    ON public.sales_commercial_accounts (company_id) WHERE facility_id IS NULL;
CREATE UNIQUE INDEX sales_commercial_accounts_facility_unique
    ON public.sales_commercial_accounts (facility_id) WHERE facility_id IS NOT NULL;
CREATE INDEX sales_commercial_accounts_company_idx
    ON public.sales_commercial_accounts (company_id);

CREATE TABLE public.sales_commercial_relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL,
    company_id UUID NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('supplier', 'customer')),
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT sales_commercial_relationships_account_fk
        FOREIGN KEY (account_id, company_id)
        REFERENCES public.sales_commercial_accounts(id, company_id) ON DELETE RESTRICT,
    UNIQUE (account_id, direction),
    UNIQUE (id, company_id),
    UNIQUE (id, direction)
);

CREATE INDEX sales_commercial_relationships_company_idx
    ON public.sales_commercial_relationships (company_id, direction);
CREATE INDEX sales_commercial_relationships_direction_idx
    ON public.sales_commercial_relationships (direction, is_active);

-- Prevent changing the identity of a commercial scope or relationship
-- after it has been used. Corrections/reconciliation can be handled
-- explicitly in a future merge workflow; never silently move history.
CREATE FUNCTION public.sales_commercial_guard_account_scope()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id OR
       NEW.company_id IS DISTINCT FROM OLD.company_id OR
       NEW.facility_id IS DISTINCT FROM OLD.facility_id THEN
        RAISE EXCEPTION 'Commercial account scope cannot be changed'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER sales_commercial_accounts_scope_guard
    BEFORE UPDATE ON public.sales_commercial_accounts
    FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_guard_account_scope();

CREATE FUNCTION public.sales_commercial_guard_relationship_scope()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id OR
       NEW.account_id IS DISTINCT FROM OLD.account_id OR
       NEW.company_id IS DISTINCT FROM OLD.company_id OR
       NEW.direction IS DISTINCT FROM OLD.direction THEN
        RAISE EXCEPTION 'Commercial relationship scope and direction cannot be changed'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER sales_commercial_relationships_scope_guard
    BEFORE UPDATE ON public.sales_commercial_relationships
    FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_guard_relationship_scope();

-- 3. Contacts and multiple facility/relationship associations
--
-- A corporate decision-maker can act for more than one plant.
-- A contact is stored once per company and linked to sites as needed.

CREATE TABLE public.sales_commercial_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.sales_commercial_companies(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    job_title TEXT NOT NULL DEFAULT '' CHECK (char_length(job_title) <= 200),
    email TEXT NOT NULL DEFAULT '' CHECK (char_length(email) <= 320),
    direct_phone TEXT NOT NULL DEFAULT '' CHECK (char_length(direct_phone) <= 80),
    phone_extension TEXT NOT NULL DEFAULT '' CHECK (char_length(phone_extension) <= 30),
    mobile_phone TEXT NOT NULL DEFAULT '' CHECK (char_length(mobile_phone) <= 80),
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, company_id)
);

CREATE INDEX sales_commercial_contacts_company_idx
    ON public.sales_commercial_contacts (company_id, lower(name));
CREATE INDEX sales_commercial_contacts_email_idx
    ON public.sales_commercial_contacts (lower(email)) WHERE email <> '';

CREATE TABLE public.sales_commercial_contact_facilities (
    contact_id UUID NOT NULL,
    facility_id UUID NOT NULL,
    company_id UUID NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (contact_id, facility_id),
    FOREIGN KEY (contact_id, company_id)
        REFERENCES public.sales_commercial_contacts(id, company_id) ON DELETE RESTRICT,
    FOREIGN KEY (facility_id, company_id)
        REFERENCES public.sales_commercial_facilities(id, company_id) ON DELETE RESTRICT
);

CREATE INDEX sales_commercial_contact_facilities_facility_idx
    ON public.sales_commercial_contact_facilities (facility_id);

CREATE TABLE public.sales_commercial_relationship_contacts (
    relationship_id UUID NOT NULL,
    contact_id UUID NOT NULL,
    company_id UUID NOT NULL,
    is_decision_maker BOOLEAN NOT NULL DEFAULT FALSE,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (relationship_id, contact_id),
    FOREIGN KEY (relationship_id, company_id)
        REFERENCES public.sales_commercial_relationships(id, company_id) ON DELETE RESTRICT,
    FOREIGN KEY (contact_id, company_id)
        REFERENCES public.sales_commercial_contacts(id, company_id) ON DELETE RESTRICT
);

-- More than one decision-maker is permitted, but only one active
-- primary contact per supplier/customer relationship.
CREATE UNIQUE INDEX sales_commercial_relationship_primary_contact_unique
    ON public.sales_commercial_relationship_contacts (relationship_id)
    WHERE is_primary AND is_active;
CREATE INDEX sales_commercial_relationship_contacts_contact_idx
    ON public.sales_commercial_relationship_contacts (contact_id);

-- 4. Internal commercial responsibilities (separate from platform
-- auth's existing admin/employee roles). No employees are assigned
-- automatically; the next step will enforce access in the server.
-- One employee may hold more than one responsibility.

CREATE TABLE public.sales_commercial_user_roles (
    user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    role_code TEXT NOT NULL CHECK (
        role_code IN ('leadership', 'demand_generation', 'bdr', 'ae', 'am')
    ),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, role_code)
);

CREATE INDEX sales_commercial_user_roles_role_idx
    ON public.sales_commercial_user_roles (role_code, is_active);

-- 5. Exclusive primary commercial ownership with assignment history.
--
-- Zero open rows = unassigned. One open row = primary relationship
-- owner for ALL commercial sides of that account. Corporate and
-- facility scopes are independent. Temporary BDR lead ownership and
-- additional collaborators will be separate entities.

CREATE TABLE public.sales_commercial_account_ownership (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
    owner_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    assigned_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    assignment_reason TEXT NOT NULL DEFAULT '' CHECK (char_length(assignment_reason) <= 2000),
    ended_at TIMESTAMPTZ,
    ended_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    end_reason TEXT NOT NULL DEFAULT '' CHECK (char_length(end_reason) <= 2000),
    CHECK (ended_at IS NULL OR ended_at >= assigned_at),
    CHECK (
        (ended_at IS NULL AND ended_by IS NULL AND end_reason = '')
        OR (ended_at IS NOT NULL AND ended_by IS NOT NULL)
    )
);

CREATE UNIQUE INDEX sales_commercial_account_owner_open_unique
    ON public.sales_commercial_account_ownership (account_id) WHERE ended_at IS NULL;
CREATE INDEX sales_commercial_account_owner_history_idx
    ON public.sales_commercial_account_ownership (account_id, assigned_at DESC);
CREATE INDEX sales_commercial_account_owner_user_idx
    ON public.sales_commercial_account_ownership (owner_user_id) WHERE ended_at IS NULL;

-- Service-only transactional assignment function. The authorized
-- Express handler supplies the authenticated actor (never the browser).
-- Lock the account to serialize concurrent assignments; closing a
-- prior row and opening a new one happen in the same transaction.
-- Pass NULL for p_owner_user_id to remove the current assignment.
-- Passing the current owner is a no-op; reassignment never deletes history.
CREATE FUNCTION public.sales_commercial_set_account_owner(
    p_account_id UUID,
    p_owner_user_id UUID,
    p_actor_user_id UUID,
    p_reason TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_account public.sales_commercial_accounts%ROWTYPE;
    v_current public.sales_commercial_account_ownership%ROWTYPE;
    v_result public.sales_commercial_account_ownership%ROWTYPE;
    v_time TIMESTAMPTZ;
    v_reason TEXT := COALESCE(btrim(p_reason), '');
BEGIN
    IF char_length(v_reason) > 2000 THEN
        RAISE EXCEPTION 'Ownership reason is too long' USING ERRCODE = '23514';
    END IF;

    PERFORM 1 FROM public.sales_users
        WHERE id = p_actor_user_id AND is_active FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active assignment actor required' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_account FROM public.sales_commercial_accounts
        WHERE id = p_account_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Commercial account not found' USING ERRCODE = 'P0002';
    END IF;

    IF p_owner_user_id IS NOT NULL THEN
        IF NOT v_account.is_active THEN
            RAISE EXCEPTION 'Cannot assign an inactive commercial account'
                USING ERRCODE = '23514';
        END IF;
        PERFORM 1 FROM public.sales_users
            WHERE id = p_owner_user_id AND is_active FOR SHARE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Select an active sales user' USING ERRCODE = '23514';
        END IF;
    END IF;

    SELECT * INTO v_current
        FROM public.sales_commercial_account_ownership
        WHERE account_id = p_account_id AND ended_at IS NULL
        FOR UPDATE;

    IF v_current.owner_user_id IS NOT DISTINCT FROM p_owner_user_id THEN
        IF v_current.id IS NULL THEN RETURN NULL; END IF;
        RETURN to_jsonb(v_current);
    END IF;

    -- Use wall-clock time after acquiring the account lock.
    v_time := clock_timestamp();
    IF v_current.id IS NOT NULL THEN
        UPDATE public.sales_commercial_account_ownership
        SET ended_at = GREATEST(v_time, v_current.assigned_at),
            ended_by = p_actor_user_id,
            end_reason = v_reason
        WHERE id = v_current.id;
        v_time := GREATEST(v_time, v_current.assigned_at);
    END IF;

    IF p_owner_user_id IS NULL THEN RETURN NULL; END IF;

    INSERT INTO public.sales_commercial_account_ownership (
        account_id, owner_user_id, assigned_by, assigned_at, assignment_reason
    )
    VALUES (p_account_id, p_owner_user_id, p_actor_user_id, v_time, v_reason)
    RETURNING * INTO v_result;
    RETURN to_jsonb(v_result);
END;
$$;

-- 6. Integration hooks to the knowledge libraries.
-- These ONLY reference existing tables, and do not add rows or columns
-- to them. There is no automatic assumption that a knowledge-library
-- supplier is a known CRM company or facility.

CREATE TABLE public.sales_commercial_account_processes (
    account_id UUID NOT NULL REFERENCES public.sales_commercial_accounts(id) ON DELETE RESTRICT,
    process_id UUID NOT NULL REFERENCES public.sales_manufacturing_processes(id) ON DELETE RESTRICT,
    notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (account_id, process_id)
);

CREATE INDEX sales_commercial_account_processes_process_idx
    ON public.sales_commercial_account_processes (process_id, is_active);

CREATE TABLE public.sales_commercial_library_supplier_links (
    supplier_id UUID PRIMARY KEY REFERENCES public.sales_suppliers(id) ON DELETE RESTRICT,
    relationship_id UUID NOT NULL,
    direction TEXT NOT NULL DEFAULT 'supplier' CHECK (direction = 'supplier'),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    updated_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (relationship_id, direction)
        REFERENCES public.sales_commercial_relationships(id, direction) ON DELETE RESTRICT
);

CREATE INDEX sales_commercial_library_supplier_links_rel_idx
    ON public.sales_commercial_library_supplier_links (relationship_id);

-- 7. Consistent timestamps and security.
-- Existing application pattern: service_role is held only by Express;
-- anon/authenticated browser clients have no direct read or write
-- access to these tables, even if signed into Supabase.
-- No RLS policies expose any new table to a browser role.

DO $$
DECLARE
    v_table TEXT;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'sales_commercial_companies',
        'sales_commercial_facilities',
        'sales_commercial_accounts',
        'sales_commercial_relationships',
        'sales_commercial_contacts',
        'sales_commercial_contact_facilities',
        'sales_commercial_relationship_contacts',
        'sales_commercial_user_roles',
        'sales_commercial_account_processes',
        'sales_commercial_library_supplier_links'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER commercial_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.sales_materials_set_updated_at()',
            v_table
        );
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
        EXECUTE format(
            'REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role',
            v_table
        );
        EXECUTE format(
            'GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO service_role',
            v_table
        );
    END LOOP;
END;
$$;

ALTER TABLE public.sales_commercial_account_ownership ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sales_commercial_account_ownership
    FROM PUBLIC, anon, authenticated, service_role;
-- The service may read history but may only change it atomically via the RPC.
GRANT SELECT ON TABLE public.sales_commercial_account_ownership TO service_role;

REVOKE ALL ON FUNCTION public.sales_commercial_set_account_owner(UUID, UUID, UUID, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_set_account_owner(UUID, UUID, UUID, TEXT)
    TO service_role;

REVOKE ALL ON FUNCTION public.sales_commercial_guard_account_scope()
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_guard_relationship_scope()
    FROM PUBLIC, anon, authenticated, service_role;

-- Guard against unexpectedly inherited/default browser permissions.
-- This checks the new objects only, before committing the migration.
DO $$
DECLARE
    v_table RECORD;
BEGIN
    FOR v_table IN
        SELECT c.oid, c.relname, c.relrowsecurity
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND c.relname IN (
              'sales_commercial_companies',
              'sales_commercial_facilities',
              'sales_commercial_accounts',
              'sales_commercial_relationships',
              'sales_commercial_contacts',
              'sales_commercial_contact_facilities',
              'sales_commercial_relationship_contacts',
              'sales_commercial_user_roles',
              'sales_commercial_account_ownership',
              'sales_commercial_account_processes',
              'sales_commercial_library_supplier_links'
          )
    LOOP
        IF NOT v_table.relrowsecurity
           OR has_table_privilege('anon', v_table.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
           OR has_table_privilege('authenticated', v_table.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
            RAISE EXCEPTION 'Unexpected browser access to %', v_table.relname;
        END IF;
    END LOOP;

    IF has_function_privilege('anon',
          'public.sales_commercial_set_account_owner(uuid,uuid,uuid,text)', 'EXECUTE')
       OR has_function_privilege('authenticated',
          'public.sales_commercial_set_account_owner(uuid,uuid,uuid,text)', 'EXECUTE')
       OR NOT has_function_privilege('service_role',
          'public.sales_commercial_set_account_owner(uuid,uuid,uuid,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Unexpected ownership function permissions';
    END IF;
END;
$$;

COMMIT;

