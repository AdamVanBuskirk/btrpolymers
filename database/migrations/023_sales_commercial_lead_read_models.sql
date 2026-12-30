BEGIN;

-- Service-only read models support database-side filtering, sorting,
-- pagination and counts without reading the entire spreadsheet into
-- the server or browser. No data is imported, copied or duplicated.
-- Requires migrations 020, 021 and 022.
CREATE VIEW public.sales_commercial_lead_scope_directory
WITH (security_invoker = true) AS
WITH scopes AS (
    SELECT c.id AS company_id, NULL::UUID AS facility_id
    FROM public.sales_commercial_companies c
    UNION ALL
    SELECT f.company_id, f.id AS facility_id
    FROM public.sales_commercial_facilities f
)
SELECT
    CASE WHEN s.facility_id IS NULL THEN 'corporate:' || s.company_id::TEXT
         ELSE 'facility:' || s.facility_id::TEXT END AS scope_key,
    s.company_id, c.name AS company_name, c.industry, c.website AS company_website,
    c.main_phone AS company_phone,
    s.facility_id, f.name AS facility_name, f.city, f.state_region, f.country_code,
    f.postal_code, f.address_line_1, f.address_line_2, f.main_phone AS facility_phone,
    COALESCE(NULLIF(f.main_phone,''), c.main_phone) AS main_phone,
    a.id AS account_id, l.id AS lead_id, l.status AS lead_status,
    c.is_active AND COALESCE(f.is_active, TRUE) AND COALESCE(a.is_active, TRUE) AS scope_active,
    concat_ws(' ', c.name, c.industry, c.website, c.main_phone,
              f.name, f.city, f.state_region, f.postal_code, f.main_phone) AS search_text
FROM scopes s
JOIN public.sales_commercial_companies c ON c.id = s.company_id
LEFT JOIN public.sales_commercial_facilities f ON f.id = s.facility_id AND f.company_id = s.company_id
LEFT JOIN public.sales_commercial_accounts a ON a.company_id = s.company_id
    AND a.facility_id IS NOT DISTINCT FROM s.facility_id
LEFT JOIN public.sales_commercial_leads l ON l.account_id = a.id;

CREATE VIEW public.sales_commercial_lead_directory
WITH (security_invoker = true) AS
SELECT
    l.*,
    s.scope_key, s.company_id, s.company_name, s.industry, s.company_website,
    s.company_phone, s.facility_id, s.facility_name, s.city, s.state_region,
    s.country_code, s.postal_code, s.address_line_1, s.address_line_2,
    s.facility_phone, s.main_phone, s.scope_active, s.search_text,
    COALESCE(NULLIF(btrim(concat_ws(' ', u.first_name, u.last_name)),''), u.email) AS assigned_bdr_name,
    COALESCE(u.is_active AND EXISTS (
        SELECT 1 FROM public.sales_commercial_user_roles r
        WHERE r.user_id = l.assigned_bdr_id AND r.role_code = 'bdr' AND r.is_active
    ), FALSE) AS assigned_bdr_eligible,
    CASE l.priority WHEN 'high' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END AS priority_rank,
    COALESCE(l.status = 'on_hold' AND l.review_on <= (now() AT TIME ZONE 'America/New_York')::DATE, FALSE) AS review_due,
    ARRAY(SELECT DISTINCT o.source_id FROM public.sales_commercial_lead_origins o
          WHERE o.lead_id = l.id ORDER BY o.source_id) AS source_ids,
    ARRAY(SELECT p.process_id FROM public.sales_commercial_account_processes p
          WHERE p.account_id = l.account_id AND p.is_active ORDER BY p.process_id) AS process_ids
FROM public.sales_commercial_leads l
JOIN public.sales_commercial_lead_scope_directory s ON s.account_id = l.account_id
LEFT JOIN public.sales_users u ON u.id = l.assigned_bdr_id;

REVOKE ALL ON public.sales_commercial_lead_scope_directory, public.sales_commercial_lead_directory
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.sales_commercial_lead_scope_directory, public.sales_commercial_lead_directory
    TO service_role;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['public.sales_commercial_lead_scope_directory','public.sales_commercial_lead_directory'] LOOP
        IF has_table_privilege('anon', t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR has_table_privilege('authenticated', t, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
            OR NOT has_table_privilege('service_role', t, 'SELECT')
            OR has_table_privilege('service_role', t, 'INSERT,UPDATE,DELETE') THEN
            RAISE EXCEPTION 'Unexpected lead directory access: %',t;
        END IF;
    END LOOP;
END;
$$;
COMMIT;
