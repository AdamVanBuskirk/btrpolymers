-- Run only after phase9_schema_readiness.sql passes. READ ONLY, aggregate counts.
-- FAIL means missing critical configuration; WARN means leadership should review.
-- Counts reflect current records, not whether the migration is complete.
WITH config AS (
 SELECT 'Prospect queue settings' AS check_name, count(*)=1 AS good,count(*) AS item_count FROM public.sales_commercial_prospect_queue_settings
 UNION ALL SELECT 'Target settings',count(*)=1,count(*) FROM public.sales_commercial_target_settings
 UNION ALL SELECT 'Opportunity types with cadence',count(*)=4,count(*) FROM public.sales_commercial_opportunity_cadences
 UNION ALL SELECT 'Enabled unanswered attempt 1 cadence',count(*)=1,count(*) FROM public.sales_commercial_prospect_cadence WHERE attempt_from=1 AND is_active
 UNION ALL SELECT 'Active prospect dispositions',count(*)>0,count(*) FROM public.sales_commercial_prospect_dispositions WHERE is_active
 UNION ALL SELECT 'Active handoff tiers',count(*)>0,count(*) FROM public.sales_commercial_handoff_tiers WHERE is_active
 UNION ALL SELECT 'Active target activities',count(*)>0,count(*) FROM public.sales_commercial_target_outcomes WHERE is_active AND kind='activity'
 UNION ALL SELECT 'Active target closure reasons',count(*)>0,count(*) FROM public.sales_commercial_target_outcomes WHERE is_active AND kind='close'
 UNION ALL SELECT 'Active opportunity advances',count(*)>0,count(*) FROM public.sales_commercial_opportunity_options WHERE is_active AND kind='activity' AND classification='advance'
 UNION ALL SELECT 'Active opportunity continuations',count(*)>0,count(*) FROM public.sales_commercial_opportunity_options WHERE is_active AND kind='activity' AND classification='continuation'
 UNION ALL SELECT 'Active opportunity requirements',count(*)>0,count(*) FROM public.sales_commercial_opportunity_options WHERE is_active AND kind='requirement'
 UNION ALL SELECT 'Active opportunity loss reasons',count(*)>0,count(*) FROM public.sales_commercial_opportunity_options WHERE is_active AND kind='loss'
), staffing AS (
 SELECT r.role_code,count(DISTINCT u.id) AS item_count
 FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
 WHERE r.is_active AND u.is_active GROUP BY r.role_code
), issues AS (
 SELECT 'Assigned leads without an active BDR' AS check_name,count(*) AS item_count
 FROM public.sales_commercial_leads l WHERE l.status='assigned' AND NOT EXISTS (
  SELECT 1 FROM public.sales_users u JOIN public.sales_commercial_user_roles r ON r.user_id=u.id
  WHERE u.id=l.assigned_bdr_id AND u.is_active AND r.is_active AND r.role_code='bdr')
 UNION ALL SELECT 'Assigned leads without active assignment history',count(*) FROM public.sales_commercial_leads l
 WHERE l.status='assigned' AND NOT EXISTS (SELECT 1 FROM public.sales_commercial_lead_assignments a
 WHERE a.lead_id=l.id AND a.ended_at IS NULL AND a.bdr_user_id=l.assigned_bdr_id)
 UNION ALL SELECT 'Assigned leads without next call',count(*) FROM public.sales_commercial_prospect_queue WHERE status='assigned' AND next_call_on IS NULL
 UNION ALL SELECT 'Open targets without follow-up',count(*) FROM public.sales_commercial_targets WHERE status='open' AND next_followup_on IS NULL
 UNION ALL SELECT 'Active opportunities without follow-up',count(*) FROM public.sales_commercial_opportunities WHERE status IN ('open','won','ongoing') AND next_followup_on IS NULL
 UNION ALL SELECT 'Won / ongoing opportunities missing first-load date',count(*) FROM public.sales_commercial_opportunities WHERE status IN ('won','ongoing') AND first_load_on IS NULL
 UNION ALL SELECT 'Pending handoffs owned by inactive or non-AE/non-manager users',count(*) FROM public.sales_commercial_handoffs t WHERE t.status='pending' AND NOT EXISTS (
  SELECT 1 FROM public.sales_users u WHERE u.id=t.owner_user_id AND u.is_active AND
  (u.role='admin' OR EXISTS(SELECT 1 FROM public.sales_commercial_user_roles r WHERE r.user_id=u.id AND r.is_active AND r.role_code IN ('ae','leadership'))))
 UNION ALL SELECT 'Open targets owned by inactive or non-AE/non-manager users',count(*) FROM public.sales_commercial_targets t WHERE t.status='open' AND NOT EXISTS (
  SELECT 1 FROM public.sales_users u WHERE u.id=t.owner_user_id AND u.is_active AND
  (u.role='admin' OR EXISTS(SELECT 1 FROM public.sales_commercial_user_roles r WHERE r.user_id=u.id AND r.is_active AND r.role_code IN ('ae','leadership'))))
 UNION ALL SELECT 'Active opportunities owned by inactive or non-AE/non-manager users',count(*) FROM public.sales_commercial_opportunities t WHERE t.status IN ('open','won','ongoing') AND NOT EXISTS (
  SELECT 1 FROM public.sales_users u WHERE u.id=t.owner_user_id AND u.is_active AND
  (u.role='admin' OR EXISTS(SELECT 1 FROM public.sales_commercial_user_roles r WHERE r.user_id=u.id AND r.is_active AND r.role_code IN ('ae','leadership'))))
), totals AS (
 SELECT 'Leads: '||status AS check_name,count(*) AS item_count FROM public.sales_commercial_leads GROUP BY status
 UNION ALL SELECT 'Handoffs: '||status,count(*) FROM public.sales_commercial_handoffs GROUP BY status
 UNION ALL SELECT 'Targets: '||status,count(*) FROM public.sales_commercial_targets GROUP BY status
 UNION ALL SELECT 'Opportunities: '||status,count(*) FROM public.sales_commercial_opportunities GROUP BY status
 UNION ALL SELECT 'Legacy BDR snapshots',count(*) FROM public.sales_commercial_legacy_prospect_snapshots
 UNION ALL SELECT 'Legacy AE snapshots',count(*) FROM public.sales_commercial_legacy_pipeline_snapshots
 UNION ALL SELECT 'Team pipeline observations',count(*) FROM public.sales_commercial_pipeline_snapshots WHERE scope_key='team'
), result AS (
 SELECT CASE WHEN good THEN 'PASS' ELSE 'FAIL' END AS status,check_name,item_count FROM config
 UNION ALL SELECT CASE WHEN item_count=0 THEN 'PASS' ELSE 'WARN' END,check_name,item_count FROM issues
 UNION ALL SELECT CASE WHEN COALESCE(s.item_count,0)>0 THEN 'PASS' ELSE 'WARN' END,'Active '||r.role_code||' users',COALESCE(s.item_count,0)
 FROM (VALUES ('bdr'),('ae'),('leadership'),('demand_generation'),('am')) r(role_code) LEFT JOIN staffing s USING(role_code)
 UNION ALL SELECT 'INFO',check_name,item_count FROM totals
)
SELECT * FROM result ORDER BY CASE status WHEN 'FAIL' THEN 1 WHEN 'WARN' THEN 2 WHEN 'PASS' THEN 3 ELSE 4 END,check_name;
