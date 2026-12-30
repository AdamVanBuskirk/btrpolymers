-- Phase 6B: effective-week KPI goal revisions and recorded pipeline history.
-- Depends on migration 030. No past dates are populated by this migration.
BEGIN;

CREATE TABLE public.sales_commercial_goal_revisions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 role_code TEXT NOT NULL CHECK(role_code IN ('bdr','ae')),
 user_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 effective_week DATE NOT NULL CHECK(EXTRACT(ISODOW FROM effective_week)=1),
 goals JSONB NOT NULL CHECK(jsonb_typeof(goals)='object'),
 created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sc_goal_effective_idx ON public.sales_commercial_goal_revisions(role_code,user_id,effective_week DESC,created_at DESC,id DESC);
ALTER TABLE public.sales_commercial_goal_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_commercial_goal_revisions FROM PUBLIC,anon,authenticated,service_role;

-- The same metric definitions are used in validation and reporting. Values
-- are minimum full-week counts or percentage points (e.g. 5 means 5%).
CREATE FUNCTION public.sales_commercial_goal_metrics(p_role TEXT)
RETURNS TABLE(metric_key TEXT,is_rate BOOLEAN,sort_order INT)
LANGUAGE SQL IMMUTABLE SET search_path='' AS $$
 SELECT v.metric_key,v.is_rate,v.sort_order FROM (VALUES
  ('bdr','outbound_calls',FALSE,1),('bdr','decision_makers_confirmed',FALSE,2),
  ('bdr','targets_identified',FALSE,3),('bdr','target_call_rate',TRUE,4),
  ('bdr','logged_callback_rate',TRUE,5),
  ('ae','targets_qualified',FALSE,1),('ae','opportunities_created',FALSE,2),
  ('ae','advances',FALSE,3),('ae','won',FALSE,4),('ae','advance_share',TRUE,5)
 ) v(role_code,metric_key,is_rate,sort_order) WHERE v.role_code=p_role ORDER BY v.sort_order;
$$;

CREATE FUNCTION public.sales_commercial_goal_admin_guard(p_actor UUID,p_role TEXT,p_week DATE)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE monday DATE:=date_trunc('week',now() AT TIME ZONE 'America/New_York')::DATE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.sales_users WHERE id=p_actor AND is_active AND role::TEXT='admin') THEN
  RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 IF COALESCE(p_role,'') NOT IN ('bdr','ae') OR p_week IS NULL OR EXTRACT(ISODOW FROM p_week)<>1
   OR p_week<monday-364 OR p_week>monday+364 THEN
  RAISE EXCEPTION 'Invalid goal role or effective week' USING ERRCODE='23514'; END IF;
END;$$;

-- One latest revision effective for the chosen week, including revisions
-- saved earlier for future weeks. No fallback to a newer goal.
CREATE FUNCTION public.sales_commercial_goal_effective(p_role TEXT,p_user UUID,p_week DATE)
RETURNS SETOF public.sales_commercial_goal_revisions
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT g.* FROM public.sales_commercial_goal_revisions g
 WHERE g.role_code=p_role AND g.user_id IS NOT DISTINCT FROM p_user AND g.effective_week<=p_week
 ORDER BY g.effective_week DESC,g.created_at DESC,g.id DESC LIMIT 1;
$$;

CREATE FUNCTION public.sales_commercial_goal_config(p_actor UUID,p_role TEXT,p_user UUID,p_week DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; monday DATE:=date_trunc('week',now() AT TIME ZONE 'America/New_York')::DATE;
BEGIN
 PERFORM public.sales_commercial_goal_admin_guard(p_actor,p_role,p_week);
 IF p_user IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
  WHERE r.role_code=p_role AND r.user_id=p_user AND r.is_active AND u.is_active
 ) THEN RAISE EXCEPTION 'Select an active employee with this role' USING ERRCODE='23514'; END IF;
 SELECT jsonb_build_object(
  'role',p_role,'user_id',p_user,'week',p_week,'current_week',monday,
  'effective',(SELECT to_jsonb(g) FROM public.sales_commercial_goal_effective(p_role,p_user,p_week) g),
  'defaults',COALESCE((SELECT g.goals FROM public.sales_commercial_goal_effective(p_role,NULL,p_week) g),'{}'::JSONB),
  'employees',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',concat_ws(' ',u.first_name,u.last_name)) ORDER BY u.first_name,u.last_name,u.id)
   FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
   WHERE r.role_code=p_role AND r.is_active AND u.is_active),'[]'::JSONB),
  'history',COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.effective_week DESC,h.created_at DESC,h.id DESC) FROM (
   SELECT g.id,g.effective_week,g.goals,g.created_at,concat_ws(' ',u.first_name,u.last_name) AS author
   FROM public.sales_commercial_goal_revisions g JOIN public.sales_users u ON u.id=g.created_by
   WHERE g.role_code=p_role AND g.user_id IS NOT DISTINCT FROM p_user
   ORDER BY g.effective_week DESC,g.created_at DESC,g.id DESC LIMIT 20
  ) h),'[]'::JSONB)
 ) INTO result;
 RETURN result;
END;$$;

-- Append-only edits with an optimistic concurrency check. Closed weeks
-- are immutable. Empty role defaults mean no goals; missing personal
-- keys inherit; explicit personal null means this metric has no goal.
CREATE FUNCTION public.sales_commercial_save_goals(p_actor UUID,p_role TEXT,p_user UUID,p_week DATE,p_goals JSONB,p_expected UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE monday DATE:=date_trunc('week',now() AT TIME ZONE 'America/New_York')::DATE;
 current_id UUID; item RECORD; rate BOOLEAN; n NUMERIC; saved public.sales_commercial_goal_revisions%ROWTYPE;
BEGIN
 PERFORM public.sales_commercial_goal_admin_guard(p_actor,p_role,p_week);
 IF p_week<monday THEN RAISE EXCEPTION 'Completed weeks cannot be edited' USING ERRCODE='23514'; END IF;
 IF p_user IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
  WHERE r.role_code=p_role AND r.user_id=p_user AND r.is_active AND u.is_active
 ) THEN RAISE EXCEPTION 'Select an active employee with this role' USING ERRCODE='23514'; END IF;
 IF p_goals IS NULL OR jsonb_typeof(p_goals)<>'object' THEN RAISE EXCEPTION 'Invalid goals' USING ERRCODE='23514'; END IF;
 FOR item IN SELECT key,value FROM jsonb_each(p_goals) LOOP
  SELECT m.is_rate INTO rate FROM public.sales_commercial_goal_metrics(p_role) m WHERE m.metric_key=item.key;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown KPI' USING ERRCODE='23514'; END IF;
  IF jsonb_typeof(item.value)='null' AND p_user IS NOT NULL THEN CONTINUE; END IF;
  IF jsonb_typeof(item.value)<>'number' THEN RAISE EXCEPTION 'Goals must be numeric' USING ERRCODE='23514'; END IF;
  n:=(item.value#>>'{}')::NUMERIC;
  IF n<=0 OR (rate AND (n>100 OR n<>round(n,2))) OR (NOT rate AND (n>1000000 OR n<>trunc(n))) THEN
   RAISE EXCEPTION 'Enter a positive whole count or rate up to 100 percent' USING ERRCODE='23514'; END IF;
 END LOOP;
 -- Serialize each role/person stream, including the first revision.
 PERFORM pg_advisory_xact_lock(6031,hashtext(p_role||':'||COALESCE(p_user::TEXT,'default')));
 SELECT g.id INTO current_id FROM public.sales_commercial_goal_effective(p_role,p_user,p_week) g;
 IF current_id IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Goals changed; reload and try again' USING ERRCODE='40001'; END IF;
 INSERT INTO public.sales_commercial_goal_revisions(role_code,user_id,effective_week,goals,created_by)
 VALUES(p_role,p_user,p_week,p_goals,p_actor) RETURNING * INTO saved;
 RETURN to_jsonb(saved);
END;$$;

-- Eight actual-vs-goal weeks using the same underlying events as Phase 6A,
-- attributed to their original actor, including corrections to logged calls.
-- Rates are calculated from weekly counts, never averaged across days.
CREATE FUNCTION public.sales_commercial_weekly_scorecard(p_actor UUID,p_role TEXT,p_scope TEXT,p_week DATE)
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
   WHERE p_role='ae' AND o.created_at>=lo AND o.created_at<hi AND (p_scope='team' OR o.created_by=p_actor)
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

-- Point-in-time aggregates, not a copy of opportunity/account/customer
-- records. Team rows use unique flows, never the sum of owner forecasts.
CREATE TABLE public.sales_commercial_pipeline_snapshots (
 snapshot_on DATE NOT NULL,
 scope_key TEXT NOT NULL,
 owner_user_id UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 captured_at TIMESTAMPTZ NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('initial','manual','scheduled')),
 captured_by UUID REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 metrics JSONB NOT NULL CHECK(jsonb_typeof(metrics)='object'),
 forecast JSONB NOT NULL CHECK(jsonb_typeof(forecast)='array'),
 PRIMARY KEY(snapshot_on,scope_key),
 CHECK(scope_key=COALESCE(owner_user_id::TEXT,'team')),
 CHECK((source='manual')=(captured_by IS NOT NULL))
);
CREATE INDEX sc_pipeline_snapshot_scope_idx ON public.sales_commercial_pipeline_snapshots(scope_key,snapshot_on DESC);
ALTER TABLE public.sales_commercial_pipeline_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_commercial_pipeline_snapshots FROM PUBLIC,anon,authenticated,service_role;

-- Internal capture routine. Serialized; replace only the current calendar
-- day's rows. If capture fails, the whole transaction preserves prior rows.
CREATE FUNCTION public.sales_commercial_capture_pipeline(p_source TEXT,p_actor UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE; captured TIMESTAMPTZ; inserted INT;
BEGIN
 IF COALESCE(p_source,'') NOT IN ('initial','manual','scheduled') OR (p_source='manual')<>(p_actor IS NOT NULL) THEN
  RAISE EXCEPTION 'Invalid capture source' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(6031,1);
 captured:=clock_timestamp();
 -- Do not overwrite a different date if a transaction waits across midnight.
 IF (captured AT TIME ZONE 'America/New_York')::DATE<>today THEN
  RAISE EXCEPTION 'Reporting day changed; retry capture' USING ERRCODE='40001'; END IF;
 DELETE FROM public.sales_commercial_pipeline_snapshots WHERE snapshot_on=today;
 WITH opp AS (
  SELECT COALESCE(o.owner_user_id::TEXT,'team') AS scope_key,
   count(*) FILTER(WHERE o.status='open')::INTEGER AS open_opportunities,
   count(*) FILTER(WHERE o.status='won')::INTEGER AS won_current,
   count(*) FILTER(WHERE o.status='ongoing')::INTEGER AS ongoing_current,
   count(*) FILTER(WHERE o.status='open' AND o.next_followup_on<today)::INTEGER AS overdue,
   count(*) FILTER(WHERE o.status='open' AND o.next_followup_on IS NULL)::INTEGER AS unscheduled,
   count(*) FILTER(WHERE o.status='open' AND o.last_advance_at IS NULL)::INTEGER AS no_advance,
   count(*) FILTER(WHERE o.status='open' AND today-(COALESCE(o.last_advance_at,o.created_at) AT TIME ZONE 'America/New_York')::DATE>=7)::INTEGER AS stale,
   count(*) FILTER(WHERE o.status='open' AND o.missing_counterparties>0)::INTEGER AS needs_counterparty,
   count(*) FILTER(WHERE o.status='open' AND o.overdue_requirements>0)::INTEGER AS overdue_requirements,
   count(*) FILTER(WHERE o.status='open' AND EXISTS(SELECT 1 FROM public.sales_commercial_opportunity_requirements r
    JOIN public.sales_commercial_opportunity_options opt ON opt.id=r.option_id
    WHERE r.opportunity_id=o.id AND r.status='open' AND opt.leadership_attention))::INTEGER AS leadership_needed,
   round(avg(GREATEST(0,today-(o.created_at AT TIME ZONE 'America/New_York')::DATE)) FILTER(WHERE o.status='open'),1) AS avg_opportunity_age,
   round(avg(GREATEST(0,today-(o.last_advance_at AT TIME ZONE 'America/New_York')::DATE)) FILTER(WHERE o.status='open' AND o.last_advance_at IS NOT NULL),1) AS avg_days_since_advance
  FROM public.sales_commercial_opportunity_work_directory o WHERE o.scope_active AND o.status IN ('open','won','ongoing')
  GROUP BY GROUPING SETS ((),(o.owner_user_id))
 ), targets AS (
  SELECT COALESCE(t.owner_user_id::TEXT,'team') AS scope_key,count(*)::INTEGER AS open_targets,
   count(*) FILTER(WHERE t.next_followup_on<today)::INTEGER AS target_overdue
  FROM public.sales_commercial_target_directory t WHERE t.status='open' AND t.scope_active
  GROUP BY GROUPING SETS ((),(t.owner_user_id))
 ), handoffs AS (
  SELECT COALESCE(h.owner_user_id::TEXT,'team') AS scope_key,count(*)::INTEGER AS pending_handoffs
  FROM public.sales_commercial_handoffs h JOIN public.sales_commercial_lead_scope_directory s ON s.account_id=h.account_id
  WHERE h.status='pending' AND s.scope_active GROUP BY GROUPING SETS ((),(h.owner_user_id))
 ), forecast_members AS (
  SELECT f.*,member.scope_key
  FROM public.sales_commercial_analytics_forecast_rows f CROSS JOIN LATERAL (
   SELECT DISTINCT v.scope_key FROM (VALUES('team'::TEXT),(f.supplier_owner_id::TEXT),(f.customer_owner_id::TEXT)) v(scope_key)
   WHERE v.scope_key IS NOT NULL
  ) member
 ), forecast_totals AS (
  SELECT scope_key,category,count(*)::INTEGER AS row_count,count(monthly_lbs)::INTEGER AS quantity_count,
   count(monthly_revenue)::INTEGER AS revenue_count,count(monthly_gp)::INTEGER AS gp_count,
   count(probability*monthly_gp)::INTEGER AS weighted_gp_count,
   sum(monthly_lbs) AS monthly_lbs,sum(monthly_revenue) AS monthly_revenue,sum(monthly_gp) AS monthly_gp,
   sum(monthly_lbs*probability) AS weighted_lbs,sum(monthly_revenue*probability) AS weighted_revenue,
   sum(monthly_gp*probability) AS weighted_gp
  FROM forecast_members GROUP BY scope_key,category
 ), forecasts AS (
  SELECT scope_key,jsonb_agg(to_jsonb(f)-'scope_key' ORDER BY f.category) AS forecast FROM forecast_totals f GROUP BY scope_key
 ), scopes AS (
  SELECT 'team'::TEXT AS scope_key
  UNION SELECT r.user_id::TEXT FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
   WHERE r.role_code IN ('ae','leadership') AND r.is_active AND u.is_active
  UNION SELECT u.id::TEXT FROM public.sales_users u WHERE u.is_active AND u.role::TEXT='admin'
  UNION SELECT scope_key FROM opp UNION SELECT scope_key FROM targets UNION SELECT scope_key FROM handoffs UNION SELECT scope_key FROM forecasts
 )
 INSERT INTO public.sales_commercial_pipeline_snapshots(snapshot_on,scope_key,owner_user_id,captured_at,source,captured_by,metrics,forecast)
 SELECT today,s.scope_key,CASE WHEN s.scope_key='team' THEN NULL ELSE s.scope_key::UUID END,captured,p_source,p_actor,
  jsonb_build_object('open_opportunities',COALESCE(o.open_opportunities,0),'won_current',COALESCE(o.won_current,0),'ongoing_current',COALESCE(o.ongoing_current,0),
   'overdue',COALESCE(o.overdue,0),'unscheduled',COALESCE(o.unscheduled,0),'no_advance',COALESCE(o.no_advance,0),'stale',COALESCE(o.stale,0),
   'needs_counterparty',COALESCE(o.needs_counterparty,0),'overdue_requirements',COALESCE(o.overdue_requirements,0),'leadership_needed',COALESCE(o.leadership_needed,0),
   'avg_opportunity_age',o.avg_opportunity_age,'avg_days_since_advance',o.avg_days_since_advance,'open_targets',COALESCE(t.open_targets,0),
   'target_overdue',COALESCE(t.target_overdue,0),'pending_handoffs',COALESCE(h.pending_handoffs,0)),
  COALESCE(f.forecast,'[]'::JSONB)
 FROM scopes s LEFT JOIN opp o ON o.scope_key=s.scope_key LEFT JOIN targets t ON t.scope_key=s.scope_key
 LEFT JOIN handoffs h ON h.scope_key=s.scope_key LEFT JOIN forecasts f ON f.scope_key=s.scope_key;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 RETURN jsonb_build_object('snapshot_on',today,'captured_at',captured,'source',p_source,'rows',inserted);
END;$$;

CREATE FUNCTION public.sales_commercial_capture_pipeline_manual(p_actor UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
BEGIN
 PERFORM public.sales_commercial_analytics_guard(p_actor,'sales','team',today,today);
 RETURN public.sales_commercial_capture_pipeline('manual',p_actor);
END;$$;

-- Install the optional cron job in database/scripts after enabling pg_cron.
-- An hourly scheduler calls the cheap time guard; only 11 PM ET captures.
CREATE FUNCTION public.sales_commercial_capture_pipeline_daily()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXTRACT(HOUR FROM now() AT TIME ZONE 'America/New_York')<>23 THEN
  RETURN jsonb_build_object('skipped',TRUE); END IF;
 RETURN public.sales_commercial_capture_pipeline('scheduled',NULL);
END;$$;

CREATE FUNCTION public.sales_commercial_pipeline_history(p_actor UUID,p_scope TEXT,p_start DATE,p_end DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; wanted TEXT;
BEGIN
 PERFORM public.sales_commercial_analytics_guard(p_actor,'sales',p_scope,p_start,p_end);
 wanted:=CASE WHEN p_scope='team' THEN 'team' ELSE p_actor::TEXT END;
 SELECT jsonb_build_object('start',p_start,'end',p_end,'scope',p_scope,
 'first_snapshot',(SELECT min(s.snapshot_on) FROM public.sales_commercial_pipeline_snapshots s WHERE s.scope_key=wanted),
 'latest_snapshot',(SELECT max(s.snapshot_on) FROM public.sales_commercial_pipeline_snapshots s WHERE s.scope_key=wanted),
 'rows',COALESCE((SELECT jsonb_agg(jsonb_build_object('snapshot_on',s.snapshot_on,'captured_at',s.captured_at,'source',s.source,'metrics',s.metrics,'forecast',s.forecast) ORDER BY s.snapshot_on)
 FROM public.sales_commercial_pipeline_snapshots s WHERE s.scope_key=wanted AND s.snapshot_on BETWEEN p_start AND p_end),'[]'::JSONB))
 INTO result;
 RETURN result;
END;$$;

REVOKE ALL ON FUNCTION public.sales_commercial_goal_metrics(text),
 public.sales_commercial_goal_admin_guard(uuid,text,date),
 public.sales_commercial_goal_effective(text,uuid,date),
 public.sales_commercial_goal_config(uuid,text,uuid,date),
 public.sales_commercial_save_goals(uuid,text,uuid,date,jsonb,uuid),
 public.sales_commercial_weekly_scorecard(uuid,text,text,date),
 public.sales_commercial_capture_pipeline(text,uuid),
 public.sales_commercial_capture_pipeline_manual(uuid),
 public.sales_commercial_capture_pipeline_daily(),
 public.sales_commercial_pipeline_history(uuid,text,date,date)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_goal_config(uuid,text,uuid,date),
 public.sales_commercial_save_goals(uuid,text,uuid,date,jsonb,uuid),
 public.sales_commercial_weekly_scorecard(uuid,text,text,date),
 public.sales_commercial_capture_pipeline_manual(uuid),
 public.sales_commercial_pipeline_history(uuid,text,date,date) TO service_role;

-- Start history with an actual current-day observation.
SELECT public.sales_commercial_capture_pipeline('initial',NULL);
COMMIT;
