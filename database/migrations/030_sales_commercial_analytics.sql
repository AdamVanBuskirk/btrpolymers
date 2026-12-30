-- Phase 6A: read-only analytics on the commercial workflow introduced in 020–029.
-- Date ranges are inclusive ET calendar dates. Current-queue metrics always
-- describe today's snapshot, regardless of the historical activity period.
BEGIN;
ALTER TABLE public.sales_commercial_opportunity_options
 ADD COLUMN leadership_attention BOOLEAN NOT NULL DEFAULT FALSE,
 ADD CONSTRAINT sc_opp_leadership_requirement_only CHECK(kind='requirement' OR NOT leadership_attention);
UPDATE public.sales_commercial_opportunity_options SET leadership_attention=TRUE
 WHERE kind='requirement' AND lower(btrim(name))='leadership assistance';
GRANT INSERT(leadership_attention),UPDATE(leadership_attention) ON public.sales_commercial_opportunity_options TO service_role;

-- Scoped read-only RPC authorization is independent of Express. Aggregate
-- disclosures are limited to existing BDR/AE roles and their managers.
CREATE FUNCTION public.sales_commercial_analytics_guard(p_actor UUID,p_area TEXT,p_scope TEXT,p_start DATE,p_end DATE)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE platform_role TEXT; manager BOOLEAN; demand BOOLEAN; bdr BOOLEAN; ae BOOLEAN;
 today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
BEGIN
 SELECT role::TEXT INTO platform_role FROM public.sales_users WHERE id=p_actor AND is_active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Analytics access denied' USING ERRCODE='42501'; END IF;
 SELECT COALESCE(bool_or(role_code='leadership'),FALSE),COALESCE(bool_or(role_code='demand_generation'),FALSE),
  COALESCE(bool_or(role_code='bdr'),FALSE),COALESCE(bool_or(role_code='ae'),FALSE)
 INTO manager,demand,bdr,ae FROM public.sales_commercial_user_roles WHERE user_id=p_actor AND is_active;
 manager:=manager OR platform_role='admin';
 IF COALESCE(p_scope,'') NOT IN ('mine','team') OR COALESCE(p_area,'') NOT IN ('prospecting','sales','forecast') THEN
  RAISE EXCEPTION 'Invalid analytics scope' USING ERRCODE='23514'; END IF;
 IF p_area='prospecting' THEN
  IF NOT (manager OR demand OR bdr) OR (p_scope='team' AND NOT (manager OR demand)) THEN
   RAISE EXCEPTION 'Prospecting analytics access denied' USING ERRCODE='42501'; END IF;
 ELSIF NOT (manager OR ae) OR (p_scope='team' AND NOT manager) THEN
  RAISE EXCEPTION 'Sales analytics access denied' USING ERRCODE='42501';
 END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_start>p_end OR p_end>today OR p_end-p_start>365 THEN
  RAISE EXCEPTION 'Choose a reporting period of up to 366 days through today' USING ERRCODE='23514'; END IF;
END;$$;

-- First effective milestone across the entire lead history (not per
-- period or assignment). Repeated calls and reassignments cannot inflate
-- the number of prospects in which a decision-maker was first reached.
-- A correction may legitimately restate the original activity date.
CREATE VIEW public.sales_commercial_analytics_first_milestones WITH(security_invoker=true) AS
 SELECT DISTINCT ON (a.lead_id,m.milestone_rank)
  a.lead_id,m.milestone_rank,a.bdr_user_id,a.occurred_at,a.id AS activity_id
 FROM public.sales_commercial_prospect_activity_current a
 CROSS JOIN LATERAL (VALUES(1),(2),(3)) m(milestone_rank)
 WHERE a.milestone_rank>=m.milestone_rank
 ORDER BY a.lead_id,m.milestone_rank,a.occurred_at,a.id;

CREATE FUNCTION public.sales_commercial_prospecting_analytics(p_actor UUID,p_scope TEXT,p_start DATE,p_end DATE)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; lo TIMESTAMPTZ; hi TIMESTAMPTZ; today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
 weekly BOOLEAN:=p_end-p_start>30;
BEGIN
 PERFORM public.sales_commercial_analytics_guard(p_actor,'prospecting',p_scope,p_start,p_end);
 lo:=p_start::TIMESTAMP AT TIME ZONE 'America/New_York'; hi:=(p_end+1)::TIMESTAMP AT TIME ZONE 'America/New_York';
 WITH
 calls AS (
  SELECT id,lead_id,bdr_user_id AS user_id,channel,connected,occurred_at
  FROM public.sales_commercial_prospect_activity_current
  WHERE occurred_at>=lo AND occurred_at<hi AND (p_scope='team' OR bdr_user_id=p_actor)
 ), milestones AS (
  SELECT lead_id,bdr_user_id AS user_id,milestone_rank,occurred_at
  FROM public.sales_commercial_analytics_first_milestones
  WHERE occurred_at>=lo AND occurred_at<hi AND (p_scope='team' OR bdr_user_id=p_actor)
 ), handoffs AS (
  SELECT h.id,h.bdr_user_id AS user_id,h.created_at AS occurred_at,h.warm_transfer,h.appointment_set,
   h.qualification_complete,h.tier_name,t.id AS target_id,o.id AS opportunity_id,
   o.status AS opportunity_status
  FROM public.sales_commercial_handoffs h
  LEFT JOIN public.sales_commercial_targets t ON t.handoff_id=h.id
  LEFT JOIN public.sales_commercial_opportunities o ON o.target_id=t.id
  WHERE h.created_at>=lo AND h.created_at<hi AND (p_scope='team' OR h.bdr_user_id=p_actor)
 ), queue AS (
  SELECT q.id,q.assigned_bdr_id AS user_id,q.highest_milestone,q.needs_review,q.next_call_on
  FROM public.sales_commercial_prospect_queue q
  WHERE p_scope='team' OR q.assigned_bdr_id=p_actor
 ), facts AS (
  SELECT user_id,occurred_at,CASE channel WHEN 'outbound_call' THEN 'outbound' WHEN 'inbound_call' THEN 'inbound' ELSE 'other' END AS metric
  FROM calls
  UNION ALL SELECT user_id,occurred_at,'connected' FROM calls WHERE channel='outbound_call' AND connected
  UNION ALL SELECT user_id,occurred_at,CASE milestone_rank WHEN 1 THEN 'identified' WHEN 2 THEN 'decision_maker' ELSE 'prequalified' END FROM milestones
  UNION ALL SELECT user_id,occurred_at,'handoff' FROM handoffs
  UNION ALL SELECT user_id,occurred_at,'warm_transfer' FROM handoffs WHERE warm_transfer
  UNION ALL SELECT user_id,occurred_at,'appointment' FROM handoffs WHERE appointment_set
  UNION ALL SELECT user_id,occurred_at,'cohort_target' FROM handoffs WHERE target_id IS NOT NULL
  UNION ALL SELECT user_id,occurred_at,'cohort_opportunity' FROM handoffs WHERE opportunity_id IS NOT NULL
  UNION ALL SELECT user_id,occurred_at,'cohort_won' FROM handoffs WHERE opportunity_status IN ('won','ongoing')
 ), people AS (
  SELECT p_actor AS user_id WHERE p_scope='mine'
  UNION SELECT r.user_id FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
   WHERE p_scope='team' AND r.role_code='bdr' AND r.is_active AND u.is_active
  UNION SELECT user_id FROM facts
  UNION SELECT user_id FROM queue
 ), counts AS (
  SELECT user_id,count(*) FILTER(WHERE metric='outbound')::INTEGER AS outbound_calls,
   count(*) FILTER(WHERE metric='inbound')::INTEGER AS inbound_calls,
   count(*) FILTER(WHERE metric='connected')::INTEGER AS connected_calls,
   count(*) FILTER(WHERE metric='identified')::INTEGER AS contacts_identified,
   count(*) FILTER(WHERE metric='decision_maker')::INTEGER AS decision_makers_confirmed,
   count(*) FILTER(WHERE metric='prequalified')::INTEGER AS prequalified,
   count(*) FILTER(WHERE metric='handoff')::INTEGER AS targets_identified,
   count(*) FILTER(WHERE metric='warm_transfer')::INTEGER AS warm_transfers,
   count(*) FILTER(WHERE metric='appointment')::INTEGER AS appointments,
   count(*) FILTER(WHERE metric='cohort_target')::INTEGER AS cohort_targets,
   count(*) FILTER(WHERE metric='cohort_opportunity')::INTEGER AS cohort_opportunities,
   count(*) FILTER(WHERE metric='cohort_won')::INTEGER AS cohort_won
  FROM facts GROUP BY user_id
 ), queues AS (
  SELECT user_id,count(*)::INTEGER AS assigned,
   count(*) FILTER(WHERE next_call_on<today)::INTEGER AS overdue,
   count(*) FILTER(WHERE next_call_on=today)::INTEGER AS due_today,
   count(*) FILTER(WHERE needs_review)::INTEGER AS review,
   count(*) FILTER(WHERE highest_milestone=0)::INTEGER AS not_progressed
  FROM queue GROUP BY user_id
 ), reps AS (
  SELECT p.user_id,concat_ws(' ',u.first_name,u.last_name) AS name,u.is_active,
   COALESCE(c.outbound_calls,0) AS outbound_calls,COALESCE(c.inbound_calls,0) AS inbound_calls,COALESCE(c.connected_calls,0) AS connected_calls,
   COALESCE(c.contacts_identified,0) AS contacts_identified,COALESCE(c.decision_makers_confirmed,0) AS decision_makers_confirmed,
   COALESCE(c.prequalified,0) AS prequalified,COALESCE(c.targets_identified,0) AS targets_identified,
   COALESCE(c.warm_transfers,0) AS warm_transfers,COALESCE(c.appointments,0) AS appointments,
   COALESCE(c.cohort_targets,0) AS cohort_targets,COALESCE(c.cohort_opportunities,0) AS cohort_opportunities,COALESCE(c.cohort_won,0) AS cohort_won,
   COALESCE(q.assigned,0) AS assigned,COALESCE(q.overdue,0) AS overdue,COALESCE(q.due_today,0) AS due_today,
   COALESCE(q.review,0) AS review,COALESCE(q.not_progressed,0) AS not_progressed
  FROM people p JOIN public.sales_users u ON u.id=p.user_id
  LEFT JOIN counts c ON c.user_id=p.user_id LEFT JOIN queues q ON q.user_id=p.user_id
 ), totals AS (
  SELECT COALESCE(sum(outbound_calls),0) AS outbound_calls,COALESCE(sum(inbound_calls),0) AS inbound_calls,
   COALESCE(sum(connected_calls),0) AS connected_calls,COALESCE(sum(contacts_identified),0) AS contacts_identified,
   COALESCE(sum(decision_makers_confirmed),0) AS decision_makers_confirmed,COALESCE(sum(prequalified),0) AS prequalified,
   COALESCE(sum(targets_identified),0) AS targets_identified,COALESCE(sum(warm_transfers),0) AS warm_transfers,
   COALESCE(sum(appointments),0) AS appointments,COALESCE(sum(cohort_targets),0) AS cohort_targets,
   COALESCE(sum(cohort_opportunities),0) AS cohort_opportunities,COALESCE(sum(cohort_won),0) AS cohort_won,
   COALESCE(sum(assigned),0) AS assigned,COALESCE(sum(overdue),0) AS overdue,COALESCE(sum(due_today),0) AS due_today,
   COALESCE(sum(review),0) AS review,COALESCE(sum(not_progressed),0) AS not_progressed
  FROM reps
 ), buckets AS (
  SELECT DISTINCT CASE WHEN weekly THEN date_trunc('week',d)::DATE ELSE d::DATE END AS day
  FROM generate_series(p_start::TIMESTAMP,p_end::TIMESTAMP,interval '1 day') d
 ), trend_facts AS (
  SELECT CASE WHEN weekly THEN date_trunc('week',occurred_at AT TIME ZONE 'America/New_York')::DATE ELSE (occurred_at AT TIME ZONE 'America/New_York')::DATE END AS day,
   count(*) FILTER(WHERE metric='outbound')::INTEGER AS outbound_calls,
   count(*) FILTER(WHERE metric='decision_maker')::INTEGER AS decision_makers_confirmed,
   count(*) FILTER(WHERE metric='handoff')::INTEGER AS targets_identified
  FROM facts GROUP BY 1
 ), trend AS (
  SELECT b.day,COALESCE(t.outbound_calls,0) AS outbound_calls,COALESCE(t.decision_makers_confirmed,0) AS decision_makers_confirmed,
   COALESCE(t.targets_identified,0) AS targets_identified FROM buckets b LEFT JOIN trend_facts t ON t.day=b.day
 ), tiers AS (
  SELECT tier_name,count(*)::INTEGER AS handoffs FROM handoffs GROUP BY tier_name
 )
 SELECT jsonb_build_object('start',p_start,'end',p_end,'as_of',today,'granularity',CASE WHEN weekly THEN 'week' ELSE 'day' END,
  'totals',(SELECT to_jsonb(t) FROM totals t),
  'reps',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.name,r.user_id) FROM reps r),'[]'::JSONB),
  'trend',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.day) FROM trend t),'[]'::JSONB),
  'tiers',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.handoffs DESC,t.tier_name) FROM tiers t),'[]'::JSONB),
  'available_leads',CASE WHEN p_scope='team' THEN (SELECT count(*) FROM public.sales_commercial_lead_directory WHERE status='available' AND scope_active) ELSE NULL END)
 INTO result;
 RETURN result;
END;$$;

-- Historical actions are attributed to their actual actor (not the latest
-- owner). Snapshot metrics and review rows use the CURRENT assigned AE.
-- No raw activity notes or contact data are returned.
CREATE FUNCTION public.sales_commercial_sales_analytics(p_actor UUID,p_scope TEXT,p_start DATE,p_end DATE,p_stale_days INT,p_attention TEXT,p_page INT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; lo TIMESTAMPTZ; hi TIMESTAMPTZ; today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE;
 weekly BOOLEAN:=p_end-p_start>30;
BEGIN
 PERFORM public.sales_commercial_analytics_guard(p_actor,'sales',p_scope,p_start,p_end);
 IF p_stale_days IS NULL OR p_stale_days NOT BETWEEN 1 AND 365 OR COALESCE(p_attention,'') NOT IN
  ('attention','all','overdue','stale','no_advance','counterparty','leadership','requirements','unscheduled')
  OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Invalid review filters' USING ERRCODE='23514'; END IF;
 lo:=p_start::TIMESTAMP AT TIME ZONE 'America/New_York'; hi:=(p_end+1)::TIMESTAMP AT TIME ZONE 'America/New_York';
 WITH facts_unscoped AS (
  SELECT routed_ae_id AS user_id,created_at AS occurred_at,'handoff_received'::TEXT AS metric FROM public.sales_commercial_handoffs WHERE created_at>=lo AND created_at<hi
  UNION ALL SELECT created_by,created_at,'target_created' FROM public.sales_commercial_targets WHERE created_at>=lo AND created_at<hi
  UNION ALL SELECT actor_user_id,occurred_at,CASE event_type WHEN 'activity' THEN 'target_activity' WHEN 'qualified' THEN 'target_qualified' ELSE 'target_closed' END
   FROM public.sales_commercial_target_events WHERE occurred_at>=lo AND occurred_at<hi AND event_type IN ('activity','qualified','closed')
  UNION ALL SELECT created_by,created_at,'opportunity_created' FROM public.sales_commercial_opportunities WHERE created_at>=lo AND created_at<hi
  UNION ALL SELECT actor_user_id,occurred_at,CASE WHEN event_type='activity' THEN classification ELSE event_type END
   FROM public.sales_commercial_opportunity_events WHERE occurred_at>=lo AND occurred_at<hi AND event_type IN ('activity','won','lost','ongoing')
 ), facts AS (
  SELECT * FROM facts_unscoped WHERE p_scope='team' OR user_id=p_actor
 ), period_reps AS (
  SELECT user_id,count(*) FILTER(WHERE metric='handoff_received')::INTEGER AS handoffs_received,
   count(*) FILTER(WHERE metric='target_created')::INTEGER AS targets_created,count(*) FILTER(WHERE metric='target_activity')::INTEGER AS target_activities,
   count(*) FILTER(WHERE metric='target_qualified')::INTEGER AS targets_qualified,count(*) FILTER(WHERE metric='target_closed')::INTEGER AS targets_closed,
   count(*) FILTER(WHERE metric='opportunity_created')::INTEGER AS opportunities_created,
   count(*) FILTER(WHERE metric='advance')::INTEGER AS advances,count(*) FILTER(WHERE metric='continuation')::INTEGER AS continuations,
   count(*) FILTER(WHERE metric='won')::INTEGER AS won,count(*) FILTER(WHERE metric='lost')::INTEGER AS lost,
   count(*) FILTER(WHERE metric='ongoing')::INTEGER AS ongoing_started
  FROM facts GROUP BY user_id
 ), handoff_now AS (
  SELECT h.owner_user_id AS user_id,count(*)::INTEGER AS pending_handoffs
  FROM public.sales_commercial_handoffs h JOIN public.sales_commercial_lead_scope_directory s ON s.account_id=h.account_id
  WHERE h.status='pending' AND s.scope_active AND (p_scope='team' OR h.owner_user_id=p_actor) GROUP BY h.owner_user_id
 ), target_now AS (
  SELECT owner_user_id AS user_id,count(*)::INTEGER AS open_targets,
   count(*) FILTER(WHERE next_followup_on<today)::INTEGER AS target_overdue,
   count(*) FILTER(WHERE next_followup_on=today)::INTEGER AS target_today,
   round(avg(GREATEST(0,today-(created_at AT TIME ZONE 'America/New_York')::DATE)),1) AS avg_target_age
  FROM public.sales_commercial_target_directory WHERE status='open' AND scope_active AND (p_scope='team' OR owner_user_id=p_actor) GROUP BY owner_user_id
 ), opp_all AS (
  SELECT o.id,o.owner_user_id AS user_id,o.owner_name,o.company_name,o.facility_name,o.city,o.state_region,o.status,o.scope_active,
   o.created_at,o.next_followup_on,o.last_advance_at,o.last_activity_at,o.estimated_close_on,o.probability,o.opportunity_type,
   o.missing_counterparties,o.open_requirements,o.overdue_requirements,
   GREATEST(0,today-(o.created_at AT TIME ZONE 'America/New_York')::DATE) AS age_days,
   CASE WHEN o.last_advance_at IS NOT NULL THEN GREATEST(0,today-(o.last_advance_at AT TIME ZONE 'America/New_York')::DATE) END AS days_since_advance,
   GREATEST(0,today-(COALESCE(o.last_advance_at,o.created_at) AT TIME ZONE 'America/New_York')::DATE)>=p_stale_days AS stale,
   COALESCE(o.next_followup_on<today,FALSE) AS overdue,
   o.next_followup_on IS NULL AS unscheduled,
   EXISTS(SELECT 1 FROM public.sales_commercial_opportunity_requirements r JOIN public.sales_commercial_opportunity_options opt ON opt.id=r.option_id
    WHERE r.opportunity_id=o.id AND r.status='open' AND opt.leadership_attention) AS leadership_needed
  FROM public.sales_commercial_opportunity_work_directory o WHERE p_scope='team' OR o.owner_user_id=p_actor
 ), opp_open AS (
  SELECT * FROM opp_all WHERE status='open' AND scope_active
 ), opp_now AS (
  SELECT user_id,count(*) FILTER(WHERE scope_active AND status='open')::INTEGER AS open_opportunities,
   count(*) FILTER(WHERE scope_active AND status='won')::INTEGER AS won_current,
   count(*) FILTER(WHERE scope_active AND status='ongoing')::INTEGER AS ongoing_current,
   count(*) FILTER(WHERE NOT scope_active AND status='open')::INTEGER AS archived_open,
   count(*) FILTER(WHERE scope_active AND status='open' AND overdue)::INTEGER AS opportunity_overdue,
   count(*) FILTER(WHERE scope_active AND status='open' AND next_followup_on=today)::INTEGER AS opportunity_today,
   count(*) FILTER(WHERE scope_active AND status='open' AND unscheduled)::INTEGER AS unscheduled,
   count(*) FILTER(WHERE scope_active AND status='open' AND stale)::INTEGER AS stale,
   count(*) FILTER(WHERE scope_active AND status='open' AND last_advance_at IS NULL)::INTEGER AS no_advance,
   count(*) FILTER(WHERE scope_active AND status='open' AND missing_counterparties>0)::INTEGER AS needs_counterparty,
   count(*) FILTER(WHERE scope_active AND status='open' AND open_requirements>0)::INTEGER AS needs_requirements,
   count(*) FILTER(WHERE scope_active AND status='open' AND overdue_requirements>0)::INTEGER AS requirements_overdue,
   count(*) FILTER(WHERE scope_active AND status='open' AND leadership_needed)::INTEGER AS leadership_needed,
   round(avg(age_days) FILTER(WHERE scope_active AND status='open'),1) AS avg_opportunity_age,
   round(avg(days_since_advance) FILTER(WHERE scope_active AND status='open'),1) AS avg_days_since_advance
  FROM opp_all GROUP BY user_id
 ), people AS (
  SELECT p_actor AS user_id WHERE p_scope='mine'
  UNION SELECT r.user_id FROM public.sales_commercial_user_roles r JOIN public.sales_users u ON u.id=r.user_id
   WHERE p_scope='team' AND r.role_code='ae' AND r.is_active AND u.is_active
  UNION SELECT user_id FROM period_reps UNION SELECT user_id FROM handoff_now UNION SELECT user_id FROM target_now UNION SELECT user_id FROM opp_now
 ), reps AS (
  SELECT p.user_id,concat_ws(' ',u.first_name,u.last_name) AS name,u.is_active,
   COALESCE(f.handoffs_received,0) AS handoffs_received,COALESCE(f.targets_created,0) AS targets_created,
   COALESCE(f.target_activities,0) AS target_activities,COALESCE(f.targets_qualified,0) AS targets_qualified,COALESCE(f.targets_closed,0) AS targets_closed,
   COALESCE(f.opportunities_created,0) AS opportunities_created,COALESCE(f.advances,0) AS advances,COALESCE(f.continuations,0) AS continuations,
   COALESCE(f.won,0) AS won,COALESCE(f.lost,0) AS lost,COALESCE(f.ongoing_started,0) AS ongoing_started,
   COALESCE(h.pending_handoffs,0) AS pending_handoffs,COALESCE(t.open_targets,0) AS open_targets,
   COALESCE(t.target_overdue,0) AS target_overdue,COALESCE(t.target_today,0) AS target_today,t.avg_target_age,
   COALESCE(o.open_opportunities,0) AS open_opportunities,COALESCE(o.won_current,0) AS won_current,
   COALESCE(o.ongoing_current,0) AS ongoing_current,COALESCE(o.archived_open,0) AS archived_open,
   COALESCE(o.opportunity_overdue,0) AS opportunity_overdue,COALESCE(o.opportunity_today,0) AS opportunity_today,
   COALESCE(o.unscheduled,0) AS unscheduled,COALESCE(o.stale,0) AS stale,COALESCE(o.no_advance,0) AS no_advance,
   COALESCE(o.needs_counterparty,0) AS needs_counterparty,COALESCE(o.needs_requirements,0) AS needs_requirements,
   COALESCE(o.requirements_overdue,0) AS requirements_overdue,COALESCE(o.leadership_needed,0) AS leadership_needed,
   o.avg_opportunity_age,o.avg_days_since_advance
  FROM people p JOIN public.sales_users u ON u.id=p.user_id
  LEFT JOIN period_reps f ON f.user_id=p.user_id LEFT JOIN handoff_now h ON h.user_id=p.user_id
  LEFT JOIN target_now t ON t.user_id=p.user_id LEFT JOIN opp_now o ON o.user_id=p.user_id
 ), totals AS (
  SELECT COALESCE(sum(handoffs_received),0) AS handoffs_received,COALESCE(sum(targets_created),0) AS targets_created,
   COALESCE(sum(target_activities),0) AS target_activities,COALESCE(sum(targets_qualified),0) AS targets_qualified,COALESCE(sum(targets_closed),0) AS targets_closed,
   COALESCE(sum(opportunities_created),0) AS opportunities_created,COALESCE(sum(advances),0) AS advances,
   COALESCE(sum(continuations),0) AS continuations,COALESCE(sum(won),0) AS won,COALESCE(sum(lost),0) AS lost,
   COALESCE(sum(ongoing_started),0) AS ongoing_started,COALESCE(sum(pending_handoffs),0) AS pending_handoffs,
   COALESCE(sum(open_targets),0) AS open_targets,COALESCE(sum(target_overdue),0) AS target_overdue,COALESCE(sum(target_today),0) AS target_today,
   (SELECT round(avg(GREATEST(0,today-(t.created_at AT TIME ZONE 'America/New_York')::DATE)),1) FROM public.sales_commercial_target_directory t
    WHERE t.status='open' AND t.scope_active AND (p_scope='team' OR t.owner_user_id=p_actor)) AS avg_target_age,
   COALESCE(sum(open_opportunities),0) AS open_opportunities,COALESCE(sum(won_current),0) AS won_current,COALESCE(sum(ongoing_current),0) AS ongoing_current,
   COALESCE(sum(archived_open),0) AS archived_open,COALESCE(sum(opportunity_overdue),0) AS opportunity_overdue,
   COALESCE(sum(opportunity_today),0) AS opportunity_today,COALESCE(sum(unscheduled),0) AS unscheduled,
   COALESCE(sum(stale),0) AS stale,COALESCE(sum(no_advance),0) AS no_advance,COALESCE(sum(needs_counterparty),0) AS needs_counterparty,
   COALESCE(sum(needs_requirements),0) AS needs_requirements,COALESCE(sum(requirements_overdue),0) AS requirements_overdue,
   COALESCE(sum(leadership_needed),0) AS leadership_needed,
   (SELECT round(avg(age_days),1) FROM opp_open) AS avg_opportunity_age,
   (SELECT round(avg(days_since_advance),1) FROM opp_open) AS avg_days_since_advance
  FROM reps
 ), buckets AS (
  SELECT DISTINCT CASE WHEN weekly THEN date_trunc('week',d)::DATE ELSE d::DATE END AS day
  FROM generate_series(p_start::TIMESTAMP,p_end::TIMESTAMP,interval '1 day') d
 ), trend_facts AS (
  SELECT CASE WHEN weekly THEN date_trunc('week',occurred_at AT TIME ZONE 'America/New_York')::DATE ELSE (occurred_at AT TIME ZONE 'America/New_York')::DATE END AS day,
   count(*) FILTER(WHERE metric='advance')::INTEGER AS advances,count(*) FILTER(WHERE metric='continuation')::INTEGER AS continuations,
   count(*) FILTER(WHERE metric='opportunity_created')::INTEGER AS opportunities_created,count(*) FILTER(WHERE metric='won')::INTEGER AS won,
   count(*) FILTER(WHERE metric='lost')::INTEGER AS lost
  FROM facts GROUP BY 1
 ), trend AS (
  SELECT b.day,COALESCE(t.advances,0) AS advances,COALESCE(t.continuations,0) AS continuations,
   COALESCE(t.opportunities_created,0) AS opportunities_created,COALESCE(t.won,0) AS won,COALESCE(t.lost,0) AS lost
  FROM buckets b LEFT JOIN trend_facts t ON t.day=b.day
 ), review AS (
  SELECT id,user_id,owner_name,company_name,facility_name,city,state_region,opportunity_type,age_days,days_since_advance,stale,overdue,unscheduled,
   next_followup_on,last_advance_at,last_activity_at,estimated_close_on,probability,missing_counterparties,open_requirements,overdue_requirements,leadership_needed
  FROM opp_open
  WHERE CASE p_attention
   WHEN 'all' THEN TRUE WHEN 'overdue' THEN overdue WHEN 'stale' THEN stale WHEN 'no_advance' THEN last_advance_at IS NULL
   WHEN 'counterparty' THEN missing_counterparties>0 WHEN 'leadership' THEN leadership_needed
   WHEN 'requirements' THEN open_requirements>0 WHEN 'unscheduled' THEN unscheduled
   ELSE overdue OR stale OR unscheduled OR missing_counterparties>0 OR overdue_requirements>0 OR leadership_needed END
 ), review_page AS (
  SELECT * FROM review ORDER BY leadership_needed DESC,overdue DESC,stale DESC,overdue_requirements DESC,next_followup_on NULLS LAST,age_days DESC,id
  LIMIT 25 OFFSET (p_page-1)*25
 ), reasons AS (
  SELECT COALESCE(e.outcome_name,'Unspecified') AS reason,count(*)::INTEGER AS count
  FROM public.sales_commercial_opportunity_events e
  WHERE e.event_type='lost' AND e.occurred_at>=lo AND e.occurred_at<hi AND (p_scope='team' OR e.actor_user_id=p_actor)
  GROUP BY 1
 )
 SELECT jsonb_build_object('start',p_start,'end',p_end,'as_of',today,'granularity',CASE WHEN weekly THEN 'week' ELSE 'day' END,
 'stale_days',p_stale_days,'totals',(SELECT to_jsonb(t) FROM totals t),
 'reps',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.name,r.user_id) FROM reps r),'[]'::JSONB),
 'trend',COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.day) FROM trend t),'[]'::JSONB),
 'review',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.leadership_needed DESC,r.overdue DESC,r.stale DESC,r.overdue_requirements DESC,r.next_followup_on NULLS LAST,r.age_days DESC,r.id) FROM review_page r),'[]'::JSONB),
 'review_total',(SELECT count(*) FROM review),'review_page',p_page,'review_page_size',25,
 'loss_reasons',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.count DESC,r.reason) FROM reasons r),'[]'::JSONB))
 INTO result;
 RETURN result;
END;$$;

-- Canonical forecast rows. A matched flow is counted once, including a
-- flow between two open opportunities or between open and established
-- business. Two open probabilities are multiplied (independence assumption).
-- Unreserved supply and demand are separate scenarios, NEVER summed
-- together or added as a second value for the already reserved pounds.
CREATE VIEW public.sales_commercial_analytics_forecast_rows WITH(security_invoker=true) AS
 SELECT a.id,'matched'::TEXT AS category,a.status AS reservation_status,
  a.supplier_owner_id,a.customer_owner_id,a.supplier_opportunity_id,a.customer_opportunity_id,
  a.supplier->>'company_name' AS supplier_company,a.customer->>'company_name' AS customer_company,
  COALESCE(NULLIF(a.supplier->>'material',''),a.supplier->>'grade_name','Unspecified material') AS supplier_material,
  COALESCE(NULLIF(a.customer->>'material',''),a.customer->>'grade_name','Unspecified material') AS customer_material,
  a.monthly_lbs,a.monthly_revenue,a.monthly_gp,
  (CASE WHEN s.status='open' THEN s.probability/100 ELSE 1::NUMERIC END)*
   (CASE WHEN c.status='open' THEN c.probability/100 ELSE 1::NUMERIC END) AS probability,
  CASE WHEN (s.status='open' AND s.estimated_close_on IS NULL) OR (c.status='open' AND c.estimated_close_on IS NULL) THEN NULL
   ELSE GREATEST(CASE WHEN s.status='open' THEN s.estimated_close_on END,CASE WHEN c.status='open' THEN c.estimated_close_on END) END AS estimated_close_on,
  (s.opportunity_type='spot' OR c.opportunity_type='spot') AS spot_involved
 FROM public.sales_commercial_matching_allocations a
 JOIN public.sales_commercial_opportunities s ON s.id=a.supplier_opportunity_id
 JOIN public.sales_commercial_opportunities c ON c.id=a.customer_opportunity_id
 WHERE a.eligible AND a.status IN ('planned','confirmed') AND (s.status='open' OR c.status='open')
 UNION ALL
 SELECT stream.id,CASE WHEN m.direction='supplier' THEN 'unreserved_supply' ELSE 'unreserved_demand' END,'unreserved',
  CASE WHEN m.direction='supplier' THEN o.owner_user_id END,CASE WHEN m.direction='customer' THEN o.owner_user_id END,
  CASE WHEN m.direction='supplier' THEN o.id END,CASE WHEN m.direction='customer' THEN o.id END,
  CASE WHEN m.direction='supplier' THEN stream.company_name END,CASE WHEN m.direction='customer' THEN stream.company_name END,
  CASE WHEN m.direction='supplier' THEN COALESCE(NULLIF(m.material,''),m.grade_name,'Unspecified material') END,
  CASE WHEN m.direction='customer' THEN COALESCE(NULLIF(m.material,''),m.grade_name,'Unspecified material') END,
  stream.available_lbs,
  stream.available_lbs*m.sell_price,
  stream.available_lbs*(m.sell_price-m.buy_price-m.freight_per_lb-m.warehouse_per_lb),
  o.probability/100,o.estimated_close_on,(o.opportunity_type='spot')
 FROM public.sales_commercial_matching_streams stream
 JOIN public.sales_commercial_opportunity_materials m ON m.id=stream.id
 JOIN public.sales_commercial_opportunities o ON o.id=m.opportunity_id
 WHERE stream.eligible AND o.status='open' AND (stream.available_lbs>0 OR stream.available_lbs IS NULL);

CREATE FUNCTION public.sales_commercial_forecast_analytics(p_actor UUID,p_scope TEXT,p_category TEXT,p_page INT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; today DATE:=(now() AT TIME ZONE 'America/New_York')::DATE; horizon DATE;
BEGIN
 PERFORM public.sales_commercial_analytics_guard(p_actor,'forecast',p_scope,today,today);
 IF COALESCE(p_category,'') NOT IN ('matched','unreserved_supply','unreserved_demand') OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000 THEN
  RAISE EXCEPTION 'Invalid forecast filter' USING ERRCODE='23514'; END IF;
 horizon:=(date_trunc('month',today::TIMESTAMP)+interval '6 months')::DATE;
 WITH scoped AS (
  SELECT r.*,
   CASE WHEN estimated_close_on IS NULL THEN 'unscheduled' WHEN estimated_close_on<today THEN 'overdue'
    WHEN estimated_close_on>=horizon THEN 'later' ELSE to_char(estimated_close_on,'YYYY-MM') END AS bucket,
   monthly_lbs*probability AS weighted_lbs,monthly_revenue*probability AS weighted_revenue,monthly_gp*probability AS weighted_gp
  FROM public.sales_commercial_analytics_forecast_rows r
  WHERE p_scope='team' OR supplier_owner_id=p_actor OR customer_owner_id=p_actor
 ), rollup AS (
  SELECT category,bucket,GROUPING(bucket) AS total_row,count(*)::INTEGER AS row_count,
   count(monthly_lbs)::INTEGER AS quantity_count,count(monthly_revenue)::INTEGER AS revenue_count,count(monthly_gp)::INTEGER AS gp_count,
   count(probability)::INTEGER AS probability_count,count(weighted_lbs)::INTEGER AS weighted_lbs_count,
   count(weighted_revenue)::INTEGER AS weighted_revenue_count,count(weighted_gp)::INTEGER AS weighted_gp_count,
   count(estimated_close_on)::INTEGER AS close_date_count,count(*) FILTER(WHERE reservation_status='confirmed')::INTEGER AS confirmed_count,
   count(*) FILTER(WHERE spot_involved)::INTEGER AS spot_count,
   sum(monthly_lbs) AS monthly_lbs,sum(monthly_revenue) AS monthly_revenue,sum(monthly_gp) AS monthly_gp,
   sum(weighted_lbs) AS weighted_lbs,sum(weighted_revenue) AS weighted_revenue,sum(weighted_gp) AS weighted_gp
  FROM scoped GROUP BY GROUPING SETS ((category),(category,bucket))
 ), detail AS (
  SELECT id,category,reservation_status,supplier_owner_id,customer_owner_id,supplier_opportunity_id,customer_opportunity_id,
   supplier_company,customer_company,supplier_material,customer_material,monthly_lbs,monthly_revenue,monthly_gp,probability,
   estimated_close_on,spot_involved,bucket,weighted_lbs,weighted_revenue,weighted_gp
  FROM scoped WHERE category=p_category
  ORDER BY weighted_gp DESC NULLS LAST,estimated_close_on NULLS LAST,id LIMIT 25 OFFSET (p_page-1)*25
 ), excluded_holds AS (
  SELECT count(*)::INTEGER AS count FROM public.sales_commercial_matching_allocations a
  JOIN public.sales_commercial_opportunities s ON s.id=a.supplier_opportunity_id
  JOIN public.sales_commercial_opportunities c ON c.id=a.customer_opportunity_id
  WHERE a.status<>'released' AND NOT a.eligible AND (s.status='open' OR c.status='open')
   AND (p_scope='team' OR a.supplier_owner_id=p_actor OR a.customer_owner_id=p_actor)
 )
 SELECT jsonb_build_object('as_of',today,'horizon',horizon,'category',p_category,
  'summary',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'total_row'-'bucket' ORDER BY r.category) FROM rollup r WHERE total_row=1),'[]'::JSONB),
  'buckets',COALESCE((SELECT jsonb_agg(to_jsonb(r)-'total_row' ORDER BY CASE r.bucket WHEN 'overdue' THEN 0 WHEN 'later' THEN 2 WHEN 'unscheduled' THEN 3 ELSE 1 END,r.bucket,r.category) FROM rollup r WHERE total_row=0),'[]'::JSONB),
  'rows',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.weighted_gp DESC NULLS LAST,r.estimated_close_on NULLS LAST,r.id) FROM detail r),'[]'::JSONB),
  'total',(SELECT count(*) FROM scoped WHERE category=p_category),'page',p_page,'page_size',25,
  'excluded_holds',(SELECT count FROM excluded_holds))
 INTO result;
 RETURN result;
END;$$;

-- View/RPC access is service-side only, not exposed to browser roles.
REVOKE ALL ON public.sales_commercial_analytics_first_milestones,public.sales_commercial_analytics_forecast_rows FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_analytics_guard(uuid,text,text,date,date),
 public.sales_commercial_prospecting_analytics(uuid,text,date,date),
 public.sales_commercial_sales_analytics(uuid,text,date,date,integer,text,integer),
 public.sales_commercial_forecast_analytics(uuid,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_prospecting_analytics(uuid,text,date,date),
 public.sales_commercial_sales_analytics(uuid,text,date,date,integer,text,integer),
 public.sales_commercial_forecast_analytics(uuid,text,text,integer) TO service_role;
COMMIT;
