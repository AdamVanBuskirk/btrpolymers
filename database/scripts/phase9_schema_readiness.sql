-- BTR Phase 9: READ-ONLY schema / access readiness for migrations 020–033.
-- Run in Supabase SQL Editor in development and then the intended production project.
-- This is NOT a migration. Returns one row per finding; no customer data or credentials.
-- PASS = these catalog checks only. FAIL = stop deployment and investigate.
-- No grants, DDL, function invocations, or commercial writes.
WITH expected_rel(name,kind,migration) AS (VALUES
    ('sales_commercial_account_ownership', 'table', 20),
    ('sales_commercial_account_processes', 'table', 20),
    ('sales_commercial_accounts', 'table', 20),
    ('sales_commercial_analytics_first_milestones', 'view', 30),
    ('sales_commercial_analytics_forecast_rows', 'view', 30),
    ('sales_commercial_companies', 'table', 20),
    ('sales_commercial_contact_facilities', 'table', 20),
    ('sales_commercial_contacts', 'table', 20),
    ('sales_commercial_facilities', 'table', 20),
    ('sales_commercial_goal_revisions', 'table', 31),
    ('sales_commercial_handoff_directory', 'view', 26),
    ('sales_commercial_handoff_events', 'table', 26),
    ('sales_commercial_handoff_tiers', 'table', 26),
    ('sales_commercial_handoffs', 'table', 26),
    ('sales_commercial_industries', 'table', 22),
    ('sales_commercial_lead_assignments', 'table', 21),
    ('sales_commercial_lead_directory', 'view', 23),
    ('sales_commercial_lead_events', 'table', 21),
    ('sales_commercial_lead_origins', 'table', 21),
    ('sales_commercial_lead_projects', 'table', 26),
    ('sales_commercial_lead_reasons', 'table', 21),
    ('sales_commercial_lead_scope_directory', 'view', 23),
    ('sales_commercial_lead_sources', 'table', 21),
    ('sales_commercial_leads', 'table', 21),
    ('sales_commercial_legacy_pipeline_snapshots', 'table', 33),
    ('sales_commercial_legacy_prospect_snapshots', 'table', 32),
    ('sales_commercial_library_supplier_links', 'table', 20),
    ('sales_commercial_matching_allocations', 'view', 29),
    ('sales_commercial_matching_rollup', 'view', 29),
    ('sales_commercial_matching_streams', 'view', 29),
    ('sales_commercial_material_allocation_events', 'table', 29),
    ('sales_commercial_material_allocation_history', 'view', 29),
    ('sales_commercial_material_allocations', 'table', 29),
    ('sales_commercial_material_reservations', 'view', 29),
    ('sales_commercial_opportunities', 'table', 27),
    ('sales_commercial_opportunity_cadences', 'table', 28),
    ('sales_commercial_opportunity_directory', 'view', 27),
    ('sales_commercial_opportunity_events', 'table', 28),
    ('sales_commercial_opportunity_materials', 'table', 27),
    ('sales_commercial_opportunity_options', 'table', 28),
    ('sales_commercial_opportunity_requirements', 'table', 28),
    ('sales_commercial_opportunity_revisions', 'table', 28),
    ('sales_commercial_opportunity_work_directory', 'view', 28),
    ('sales_commercial_pipeline_snapshots', 'table', 31),
    ('sales_commercial_prospect_activities', 'table', 25),
    ('sales_commercial_prospect_activity_current', 'view', 25),
    ('sales_commercial_prospect_activity_revisions', 'table', 25),
    ('sales_commercial_prospect_cadence', 'table', 25),
    ('sales_commercial_prospect_dispositions', 'table', 25),
    ('sales_commercial_prospect_followups', 'table', 25),
    ('sales_commercial_prospect_projects', 'table', 26),
    ('sales_commercial_prospect_qualification_current', 'view', 25),
    ('sales_commercial_prospect_qualifications', 'table', 25),
    ('sales_commercial_prospect_queue', 'view', 25),
    ('sales_commercial_prospect_queue_settings', 'table', 25),
    ('sales_commercial_relationship_contacts', 'table', 20),
    ('sales_commercial_relationships', 'table', 20),
    ('sales_commercial_target_directory', 'view', 27),
    ('sales_commercial_target_events', 'table', 27),
    ('sales_commercial_target_outcomes', 'table', 27),
    ('sales_commercial_target_qualification_current', 'view', 27),
    ('sales_commercial_target_qualifications', 'table', 27),
    ('sales_commercial_target_settings', 'table', 27),
    ('sales_commercial_targets', 'table', 26),
    ('sales_commercial_user_roles', 'table', 20)
), expected_fn(signature,migration,service_expected) AS (VALUES
    ('public.sales_commercial_add_lead_origin(uuid,uuid,uuid,text,text)', 21, true),
    ('public.sales_commercial_add_target_contact(uuid,uuid,jsonb)', 27, false),
    ('public.sales_commercial_ae_lead_guard()', 27, false),
    ('public.sales_commercial_analytics_guard(uuid,text,text,date,date)', 30, false),
    ('public.sales_commercial_capture_pipeline(text,uuid)', 31, false),
    ('public.sales_commercial_capture_pipeline_daily()', 31, false),
    ('public.sales_commercial_capture_pipeline_manual(uuid)', 31, true),
    ('public.sales_commercial_convert_target(uuid,uuid,integer,uuid,text)', 27, true),
    ('public.sales_commercial_create_lead(uuid,uuid,uuid,boolean,boolean,text,text,text,text)', 21, true),
    ('public.sales_commercial_create_prospect_contact(uuid,uuid,uuid,text,text,text,text,text,text)', 25, true),
    ('public.sales_commercial_create_target_contact(uuid,uuid,integer,jsonb)', 27, true),
    ('public.sales_commercial_direct_target(uuid,uuid,text,jsonb,jsonb,text,jsonb)', 27, true),
    ('public.sales_commercial_edit_lead(uuid,uuid,integer,boolean,boolean,text,text)', 21, true),
    ('public.sales_commercial_forecast_analytics(uuid,text,text,integer)', 30, true),
    ('public.sales_commercial_goal_admin_guard(uuid,text,date)', 31, false),
    ('public.sales_commercial_goal_config(uuid,text,uuid,date)', 31, true),
    ('public.sales_commercial_goal_effective(text,uuid,date)', 31, false),
    ('public.sales_commercial_goal_metrics(text)', 31, false),
    ('public.sales_commercial_guard_account_scope()', 20, false),
    ('public.sales_commercial_guard_company_industry()', 22, false),
    ('public.sales_commercial_guard_lead_catalog()', 21, false),
    ('public.sales_commercial_guard_relationship_scope()', 20, false),
    ('public.sales_commercial_handoff_lead_guard()', 26, false),
    ('public.sales_commercial_handoff_recipient(uuid,boolean)', 26, false),
    ('public.sales_commercial_import_facilities(uuid,jsonb,boolean)', 24, true),
    ('public.sales_commercial_import_legacy_pipeline(uuid,jsonb,boolean)', 33, true),
    ('public.sales_commercial_import_legacy_prospects(uuid,jsonb,boolean)', 32, true),
    ('public.sales_commercial_insert_opportunity(uuid,uuid,uuid,uuid,jsonb,text)', 27, false),
    ('public.sales_commercial_legacy_alias(text)', 32, false),
    ('public.sales_commercial_legacy_domain(text)', 32, false),
    ('public.sales_commercial_legacy_normalized(text)', 32, false),
    ('public.sales_commercial_legacy_phone(text)', 32, false),
    ('public.sales_commercial_legacy_state(text)', 32, false),
    ('public.sales_commercial_lock_opportunity(uuid,uuid,integer,boolean)', 28, false),
    ('public.sales_commercial_lock_target(uuid,uuid,integer,boolean)', 27, false),
    ('public.sales_commercial_log_prospect_activity(uuid,uuid,uuid,uuid,integer,text,uuid,uuid,text,date,text)', 25, true),
    ('public.sales_commercial_matching_loss_guard()', 29, false),
    ('public.sales_commercial_matching_material_guard()', 29, false),
    ('public.sales_commercial_normalize_target_data(uuid,jsonb)', 27, false),
    ('public.sales_commercial_opportunity_action(uuid,uuid,integer,text,uuid,text,text,text,date,integer,uuid,text)', 28, true),
    ('public.sales_commercial_opportunity_contact(uuid,uuid,integer,jsonb)', 28, true),
    ('public.sales_commercial_opportunity_initialize()', 28, false),
    ('public.sales_commercial_opportunity_requirement(uuid,uuid,integer,text,uuid,uuid,uuid,text,text,date)', 28, true),
    ('public.sales_commercial_opportunity_seed_events()', 28, false),
    ('public.sales_commercial_pipeline_history(uuid,text,date,date)', 31, true),
    ('public.sales_commercial_prospecting_analytics(uuid,text,date,date)', 30, true),
    ('public.sales_commercial_require_active_lead_scope(uuid)', 21, false),
    ('public.sales_commercial_require_handoff_manager(uuid)', 26, false),
    ('public.sales_commercial_require_lead_manager(uuid,boolean)', 21, false),
    ('public.sales_commercial_require_pipeline_scope(uuid,uuid)', 27, false),
    ('public.sales_commercial_require_prospect_assignment(uuid,uuid,uuid)', 25, false),
    ('public.sales_commercial_require_prospect_contact(uuid,uuid)', 25, false),
    ('public.sales_commercial_resolve_handoff(uuid,uuid,integer,text,text,uuid)', 26, true),
    ('public.sales_commercial_sales_analytics(uuid,text,date,date,integer,text,integer)', 30, true),
    ('public.sales_commercial_save_goals(uuid,text,uuid,date,jsonb,uuid)', 31, true),
    ('public.sales_commercial_save_material_allocation(uuid,uuid,text,integer,uuid,uuid,integer,integer,numeric,text,numeric,numeric,numeric,boolean,numeric,text,text,text)', 29, true),
    ('public.sales_commercial_save_opportunity(uuid,uuid,integer,jsonb,text,text)', 28, true),
    ('public.sales_commercial_save_prospect_qualification(uuid,uuid,uuid,integer,uuid,jsonb,text)', 25, true),
    ('public.sales_commercial_save_target(uuid,uuid,integer,jsonb)', 27, true),
    ('public.sales_commercial_schedule_prospect(uuid,uuid,uuid,uuid,date,text)', 25, true),
    ('public.sales_commercial_set_account_owner(uuid,uuid,uuid,text)', 20, true),
    ('public.sales_commercial_set_lead_project(uuid,uuid,integer,uuid)', 26, true),
    ('public.sales_commercial_submit_handoff(uuid,uuid,uuid,uuid,integer,integer,uuid,boolean,boolean,text,text,text)', 26, true),
    ('public.sales_commercial_target_action(uuid,uuid,integer,text,uuid,text,text,date,uuid)', 27, true),
    ('public.sales_commercial_target_after_insert()', 27, false),
    ('public.sales_commercial_target_gaps(jsonb,numeric)', 27, false),
    ('public.sales_commercial_target_insert_guard()', 27, false),
    ('public.sales_commercial_target_seed(uuid,uuid,uuid)', 27, false),
    ('public.sales_commercial_transition_lead(uuid,uuid,integer,text,uuid,uuid,text,date)', 21, true),
    ('public.sales_commercial_weekly_scorecard(uuid,text,text,date)', 31, true)
), expected_col(relation_name,column_name,migration) AS (VALUES
    ('sales_commercial_opportunities', 'current_exception', 28),
    ('sales_commercial_opportunities', 'current_qualification', 28),
    ('sales_commercial_opportunities', 'first_load_on', 28),
    ('sales_commercial_opportunities', 'first_load_reference', 28),
    ('sales_commercial_opportunities', 'followup_days_override', 28),
    ('sales_commercial_opportunities', 'last_activity_at', 28),
    ('sales_commercial_opportunities', 'last_advance_at', 28),
    ('sales_commercial_opportunities', 'loss_note', 28),
    ('sales_commercial_opportunities', 'loss_reason_id', 28),
    ('sales_commercial_opportunities', 'loss_reason_name', 28),
    ('sales_commercial_opportunities', 'lost_at', 28),
    ('sales_commercial_opportunities', 'next_followup_on', 28),
    ('sales_commercial_opportunities', 'ongoing_at', 28),
    ('sales_commercial_opportunities', 'review_on', 28),
    ('sales_commercial_opportunities', 'updated_at', 28),
    ('sales_commercial_opportunities', 'updated_by', 28),
    ('sales_commercial_opportunities', 'version', 28),
    ('sales_commercial_opportunities', 'won_at', 28),
    ('sales_commercial_opportunity_materials', 'is_active', 28),
    ('sales_commercial_opportunity_options', 'leadership_attention', 30),
    ('sales_commercial_targets', 'close_note', 27),
    ('sales_commercial_targets', 'close_reason_id', 27),
    ('sales_commercial_targets', 'close_reason_name', 27),
    ('sales_commercial_targets', 'closed_at', 27),
    ('sales_commercial_targets', 'next_followup_on', 27),
    ('sales_commercial_targets', 'origin', 27),
    ('sales_commercial_targets', 'review_on', 27),
    ('sales_commercial_targets', 'updated_at', 27),
    ('sales_commercial_targets', 'updated_by', 27),
    ('sales_commercial_targets', 'version', 27)
), rel AS (
 SELECT c.oid,c.relname,c.relkind,c.relrowsecurity,c.reloptions
 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relname LIKE 'sales\_commercial\_%' ESCAPE '\'
 AND c.relkind IN ('r','p','v','m')
), fn AS (
 SELECT p.oid,p.proname,p.prosecdef,p.proconfig
 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.proname LIKE 'sales\_commercial\_%' ESCAPE '\'
), browser_roles AS (
 SELECT oid,rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated')
), service AS (
 SELECT oid FROM pg_catalog.pg_roles WHERE rolname='service_role'
), findings AS (
 SELECT 'FAIL' AS status,'Missing or wrong relation kind' AS check_name,e.name AS object_name,
        'Expected migration '||e.migration AS detail
 FROM expected_rel e LEFT JOIN rel r ON r.relname=e.name
 WHERE r.oid IS NULL OR (e.kind='table' AND r.relkind NOT IN ('r','p')) OR (e.kind='view' AND r.relkind<>'v')
 UNION ALL
 SELECT 'FAIL','Missing function signature',e.signature,'Expected migration '||e.migration
 FROM expected_fn e WHERE pg_catalog.to_regprocedure(e.signature) IS NULL
 UNION ALL
 SELECT 'FAIL','Missing column',e.relation_name||'.'||e.column_name,'Expected migration '||e.migration
 FROM expected_col e LEFT JOIN rel r ON r.relname=e.relation_name
 WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=r.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attname=e.column_name)
 UNION ALL
 SELECT 'FAIL','Missing Supabase role',x.role_name,'Required database role'
 FROM (VALUES ('anon'),('authenticated'),('service_role')) x(role_name)
 WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles p WHERE p.rolname=x.role_name)
 UNION ALL
 SELECT 'FAIL','RLS not enabled',r.relname,'Expected RLS on every commercial table'
 FROM rel r WHERE relkind IN ('r','p') AND NOT relrowsecurity
 UNION ALL
 SELECT 'FAIL','Unexpected view security',r.relname,'Expected security_invoker=true'
 FROM rel r WHERE relkind='v' AND NOT COALESCE('security_invoker=true'=ANY(reloptions),false)
 UNION ALL
 SELECT 'FAIL','Browser table/view grant',r.relname,b.rolname||' has direct relation or column privileges'
 FROM rel r CROSS JOIN browser_roles b
 WHERE pg_catalog.has_table_privilege(b.oid,r.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR pg_catalog.has_any_column_privilege(b.oid,r.oid,'SELECT,INSERT,UPDATE,REFERENCES')
 UNION ALL
 SELECT 'FAIL','Browser function grant',f.oid::regprocedure::text,b.rolname||' can execute'
 FROM fn f CROSS JOIN browser_roles b WHERE pg_catalog.has_function_privilege(b.oid,f.oid,'EXECUTE')
 UNION ALL
 SELECT 'FAIL','Service relation read access',r.relname,'service_role is missing SELECT'
 FROM rel r JOIN expected_rel e ON e.name=r.relname CROSS JOIN service s
 WHERE r.relname NOT IN ('sales_commercial_analytics_first_milestones','sales_commercial_analytics_forecast_rows',
                         'sales_commercial_goal_revisions','sales_commercial_pipeline_snapshots')
 AND NOT pg_catalog.has_table_privilege(s.oid,r.oid,'SELECT')
 UNION ALL
 SELECT 'FAIL','Service RPC access mismatch',e.signature,
        CASE WHEN e.service_expected THEN 'service_role needs EXECUTE' ELSE 'Unexpected service_role EXECUTE on internal helper' END
 FROM expected_fn e JOIN fn f ON f.oid=pg_catalog.to_regprocedure(e.signature) CROSS JOIN service s
 WHERE pg_catalog.has_function_privilege(s.oid,f.oid,'EXECUTE') IS DISTINCT FROM e.service_expected
 UNION ALL
 SELECT 'FAIL','SECURITY DEFINER search_path',f.oid::regprocedure::text,'Expected an empty explicit search_path'
 FROM fn f WHERE f.prosecdef AND NOT EXISTS (
   SELECT 1 FROM unnest(COALESCE(f.proconfig,ARRAY[]::text[])) cfg
   WHERE cfg IN ('search_path=','search_path=""')
 )
 UNION ALL
 SELECT 'WARN','Additional commercial relation',r.relname,'Review whether intentional'
 FROM rel r WHERE NOT EXISTS (SELECT 1 FROM expected_rel e WHERE e.name=r.relname)
 UNION ALL
 SELECT 'WARN','Additional commercial function',f.oid::regprocedure::text,'Review whether intentional'
 FROM fn f WHERE NOT EXISTS (SELECT 1 FROM expected_fn e WHERE pg_catalog.to_regprocedure(e.signature)=f.oid)
)
SELECT status,check_name,object_name,detail FROM findings
UNION ALL
SELECT 'PASS','Catalog readiness','Commercial schema','Expected relations, signatures, RLS and access checks passed; review any warnings.'
WHERE NOT EXISTS (SELECT 1 FROM findings WHERE status='FAIL')
ORDER BY status,check_name,object_name;
