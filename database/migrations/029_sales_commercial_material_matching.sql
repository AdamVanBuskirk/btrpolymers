-- Phase 5B. Requires 028. All quantities are estimated monthly pounds;
-- one allocation row is one flow, not a second opportunity or actual load.
BEGIN;

CREATE TABLE public.sales_commercial_material_allocations (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 supplier_material_id UUID NOT NULL REFERENCES public.sales_commercial_opportunity_materials(id) ON DELETE RESTRICT,
 customer_material_id UUID NOT NULL REFERENCES public.sales_commercial_opportunity_materials(id) ON DELETE RESTRICT,
 monthly_lbs NUMERIC(18,3) NOT NULL CHECK(monthly_lbs>0 AND monthly_lbs<=1000000000),
 status TEXT NOT NULL CHECK(status IN ('planned','confirmed','released')),
 buy_price NUMERIC(12,6) CHECK(buy_price BETWEEN -100 AND 100),
 sell_price NUMERIC(12,6) CHECK(sell_price BETWEEN -100 AND 100),
 freight_per_lb NUMERIC(12,6) CHECK(freight_per_lb BETWEEN 0 AND 100),
 through_warehouse BOOLEAN NOT NULL DEFAULT FALSE,
 warehouse_per_lb NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK(warehouse_per_lb BETWEEN 0 AND 100),
 compatibility_note TEXT NOT NULL DEFAULT '' CHECK(char_length(compatibility_note)<=2000),
 notes TEXT NOT NULL DEFAULT '' CHECK(char_length(notes)<=2000),
 release_reason TEXT NOT NULL DEFAULT '' CHECK(char_length(release_reason)<=2000),
 version INT NOT NULL DEFAULT 1 CHECK(version>0),
 created_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 updated_by UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 released_at TIMESTAMPTZ,
 CHECK(supplier_material_id<>customer_material_id),
 CHECK(through_warehouse OR warehouse_per_lb=0),
 CHECK(status<>'confirmed' OR (buy_price IS NOT NULL AND sell_price IS NOT NULL AND freight_per_lb IS NOT NULL)),
 CHECK((status='released')=(released_at IS NOT NULL)),
 CHECK(status<>'released' OR btrim(release_reason)<>'')
);
CREATE UNIQUE INDEX sc_matching_active_pair ON public.sales_commercial_material_allocations(supplier_material_id,customer_material_id) WHERE status<>'released';
CREATE INDEX sc_matching_supplier ON public.sales_commercial_material_allocations(supplier_material_id) WHERE status<>'released';
CREATE INDEX sc_matching_customer ON public.sales_commercial_material_allocations(customer_material_id) WHERE status<>'released';

CREATE TABLE public.sales_commercial_material_allocation_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 allocation_id UUID NOT NULL REFERENCES public.sales_commercial_material_allocations(id) ON DELETE RESTRICT,
 version INT NOT NULL CHECK(version>0),
 actor_user_id UUID NOT NULL REFERENCES public.sales_users(id) ON DELETE RESTRICT,
 action TEXT NOT NULL CHECK(action IN ('create','update','release')),
 before_data JSONB,
 after_data JSONB NOT NULL,
 change_note TEXT NOT NULL CHECK(char_length(btrim(change_note)) BETWEEN 1 AND 2000),
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(allocation_id,version)
);

CREATE VIEW public.sales_commercial_material_allocation_history WITH(security_invoker=true) AS
 SELECT e.*,concat_ws(' ',u.first_name,u.last_name) AS actor_name
 FROM public.sales_commercial_material_allocation_events e JOIN public.sales_users u ON u.id=e.actor_user_id;

-- Reservation accounting includes both planned and confirmed flows.
-- Retain reservations if an account is archived; such flows are flagged
-- ineligible for forecasting until resolved, and owners can release them.
CREATE VIEW public.sales_commercial_material_reservations WITH(security_invoker=true) AS
 SELECT material_id,sum(monthly_lbs) AS reserved_lbs,
  COALESCE(sum(monthly_lbs) FILTER(WHERE status='confirmed'),0) AS confirmed_lbs
 FROM (
  SELECT supplier_material_id AS material_id,monthly_lbs,status FROM public.sales_commercial_material_allocations WHERE status<>'released'
  UNION ALL
  SELECT customer_material_id,monthly_lbs,status FROM public.sales_commercial_material_allocations WHERE status<>'released'
 ) entries GROUP BY material_id;

-- Deliberately exclude contacts, qualification notes, prices for the opposite
-- side of each stream, and other private account detail from the shared board.
CREATE VIEW public.sales_commercial_matching_streams WITH(security_invoker=true) AS
 SELECT m.id,m.source_material_id,m.opportunity_id,m.direction,m.material,m.grade_id,m.grade_name,m.packaging,m.quality,m.monthly_lbs,
  CASE WHEN m.direction='supplier' THEN m.buy_price ELSE m.sell_price END AS side_price,
  m.needs_counterparty,m.is_active,m.average_load_lbs,m.load_frequency,
  o.owner_user_id,o.owner_name,o.company_id,o.company_name,o.facility_name,o.city,o.state_region,o.status AS opportunity_status,o.scope_active,
  o.version AS opportunity_version,
  (m.is_active AND o.scope_active AND o.status IN ('open','won','ongoing')) AS eligible,
  COALESCE(r.reserved_lbs,0) AS reserved_lbs,COALESCE(r.confirmed_lbs,0) AS confirmed_lbs,
  CASE WHEN m.monthly_lbs IS NULL THEN NULL ELSE GREATEST(0,m.monthly_lbs-COALESCE(r.reserved_lbs,0)) END AS available_lbs,
  concat_ws(' ',o.company_name,o.facility_name,o.city,o.state_region,m.material,m.grade_name,m.packaging) AS search_text
 FROM public.sales_commercial_opportunity_materials m
 JOIN public.sales_commercial_opportunity_work_directory o ON o.id=m.opportunity_id
 LEFT JOIN public.sales_commercial_material_reservations r ON r.material_id=m.id;

-- Canonical economics: each flow appears ONCE regardless of two endpoints.
-- Prices are explicit allocation snapshots, not live rewrites of either
-- opportunity. Incomplete economics remain NULL, never silently zero.
CREATE VIEW public.sales_commercial_matching_allocations WITH(security_invoker=true) AS
 SELECT a.*,s.opportunity_id AS supplier_opportunity_id,c.opportunity_id AS customer_opportunity_id,
  s.owner_user_id AS supplier_owner_id,c.owner_user_id AS customer_owner_id,
  ARRAY[s.owner_user_id,c.owner_user_id] AS owner_ids,ARRAY[s.opportunity_id,c.opportunity_id] AS opportunity_ids,
  to_jsonb(s)-'search_text' AS supplier,to_jsonb(c)-'search_text' AS customer,
  (s.eligible AND c.eligible AND a.status<>'released') AS eligible,
  CASE WHEN a.sell_price IS NOT NULL THEN a.sell_price*a.monthly_lbs END AS monthly_revenue,
  CASE WHEN a.buy_price IS NOT NULL AND a.sell_price IS NOT NULL AND a.freight_per_lb IS NOT NULL
   THEN a.sell_price-a.buy_price-a.freight_per_lb-a.warehouse_per_lb END AS spread_per_lb,
  CASE WHEN a.buy_price IS NOT NULL AND a.sell_price IS NOT NULL AND a.freight_per_lb IS NOT NULL
   THEN (a.sell_price-a.buy_price-a.freight_per_lb-a.warehouse_per_lb)*a.monthly_lbs END AS monthly_gp,
  concat_ws(' ',s.search_text,c.search_text) AS search_text
 FROM public.sales_commercial_material_allocations a
 JOIN public.sales_commercial_matching_streams s ON s.id=a.supplier_material_id
 JOIN public.sales_commercial_matching_streams c ON c.id=a.customer_material_id;

-- Team row and per-owner rows. UNION (not UNION ALL) within owner membership
-- ensures a flow between the same AE's two opportunities is counted only once.
CREATE VIEW public.sales_commercial_matching_rollup WITH(security_invoker=true) AS
 WITH flow AS (
  SELECT id,supplier_owner_id,customer_owner_id,status,eligible,monthly_lbs,monthly_gp
  FROM public.sales_commercial_matching_allocations WHERE status<>'released'
 ), membership AS (
  SELECT NULL::UUID AS owner_user_id,id,status,eligible,monthly_lbs,monthly_gp FROM flow
  UNION ALL
  SELECT member.owner_user_id,f.id,f.status,f.eligible,f.monthly_lbs,f.monthly_gp
  FROM flow f CROSS JOIN LATERAL (
   SELECT f.supplier_owner_id AS owner_user_id UNION SELECT f.customer_owner_id
  ) member
 )
 SELECT owner_user_id,
  count(*) FILTER(WHERE eligible)::INTEGER AS active_count,
  count(*) FILTER(WHERE NOT eligible)::INTEGER AS held_count,
  COALESCE(sum(monthly_lbs) FILTER(WHERE eligible AND status='planned'),0) AS planned_lbs,
  COALESCE(sum(monthly_lbs) FILTER(WHERE eligible AND status='confirmed'),0) AS confirmed_lbs,
  count(*) FILTER(WHERE eligible AND monthly_gp IS NOT NULL)::INTEGER AS priced_count,
  sum(monthly_gp) FILTER(WHERE eligible) AS monthly_gp
 FROM membership GROUP BY owner_user_id;

-- Phase 5A estimate/lifecycle operations already lock their opportunity.
-- Prevent edits that would silently invalidate an existing reservation.
CREATE FUNCTION public.sales_commercial_matching_material_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE reserved NUMERIC;
BEGIN
 SELECT COALESCE(sum(monthly_lbs),0) INTO reserved FROM public.sales_commercial_material_allocations
  WHERE status<>'released' AND (supplier_material_id=OLD.id OR customer_material_id=OLD.id);
 IF reserved=0 THEN RETURN NEW; END IF;
 IF NOT NEW.is_active OR NEW.direction IS DISTINCT FROM OLD.direction OR NEW.grade_id IS DISTINCT FROM OLD.grade_id
  OR btrim(lower(NEW.material)) IS DISTINCT FROM btrim(lower(OLD.material)) THEN
  RAISE EXCEPTION 'Release material allocations before removing or changing the matched material' USING ERRCODE='23514'; END IF;
 IF NEW.monthly_lbs IS NULL OR NEW.monthly_lbs<reserved THEN
  RAISE EXCEPTION 'Monthly pounds cannot be lower than active material allocations' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER sc_matching_material_guard BEFORE UPDATE ON public.sales_commercial_opportunity_materials
 FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_matching_material_guard();

CREATE FUNCTION public.sales_commercial_matching_loss_guard()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='lost' AND OLD.status<>'lost' AND EXISTS(
  SELECT 1 FROM public.sales_commercial_opportunity_materials m
  JOIN public.sales_commercial_material_allocations a ON (a.supplier_material_id=m.id OR a.customer_material_id=m.id)
  WHERE m.opportunity_id=OLD.id AND a.status<>'released'
 ) THEN RAISE EXCEPTION 'Release active material allocations before marking the opportunity lost' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER sc_matching_loss_guard BEFORE UPDATE OF status ON public.sales_commercial_opportunities
 FOR EACH ROW EXECUTE FUNCTION public.sales_commercial_matching_loss_guard();

-- Every allocation mutation locks both parent opportunities in UUID order.
-- This serializes capacity checks against concurrent sales estimate changes,
-- sibling allocations and loss transitions. Endpoint IDs are immutable.
CREATE FUNCTION public.sales_commercial_save_material_allocation(
 p_id UUID,p_actor UUID,p_action TEXT,p_version INT,p_supplier UUID,p_customer UUID,
 p_supplier_version INT,p_customer_version INT,p_monthly_lbs NUMERIC,p_status TEXT,
 p_buy NUMERIC,p_sell NUMERIC,p_freight NUMERIC,p_through_warehouse BOOLEAN,p_warehouse NUMERIC,
 p_compatibility TEXT,p_notes TEXT,p_change_note TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.sales_commercial_opportunity_materials%ROWTYPE; c public.sales_commercial_opportunity_materials%ROWTYPE;
 so public.sales_commercial_opportunities%ROWTYPE; co public.sales_commercial_opportunities%ROWTYPE;
 a public.sales_commercial_material_allocations%ROWTYPE; before_row JSONB; s_used NUMERIC;c_used NUMERIC; compatible BOOLEAN;
BEGIN
 IF NOT public.sales_commercial_handoff_recipient(p_actor,TRUE) THEN
  RAISE EXCEPTION 'AE access required' USING ERRCODE='42501'; END IF;
 IF p_action IS NULL OR p_action NOT IN ('create','update','release') OR p_id IS NULL OR p_supplier IS NULL OR p_customer IS NULL
  OR p_version IS NULL OR char_length(btrim(COALESCE(p_change_note,''))) NOT BETWEEN 1 AND 2000 THEN
  RAISE EXCEPTION 'Action and change note required' USING ERRCODE='23514'; END IF;
 SELECT * INTO s FROM public.sales_commercial_opportunity_materials WHERE id=p_supplier;
 IF NOT FOUND THEN RAISE EXCEPTION 'Supplier material not found' USING ERRCODE='P0002'; END IF;
 SELECT * INTO c FROM public.sales_commercial_opportunity_materials WHERE id=p_customer;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer material not found' USING ERRCODE='P0002'; END IF;
 IF s.opportunity_id=c.opportunity_id THEN RAISE EXCEPTION 'Choose materials on two different opportunities' USING ERRCODE='23514'; END IF;
 PERFORM id FROM public.sales_commercial_opportunities WHERE id IN(s.opportunity_id,c.opportunity_id) ORDER BY id FOR UPDATE;
 -- Read the latest estimates after waiting for all competing mutations.
 SELECT * INTO STRICT s FROM public.sales_commercial_opportunity_materials WHERE id=p_supplier;
 SELECT * INTO STRICT c FROM public.sales_commercial_opportunity_materials WHERE id=p_customer;
 SELECT * INTO STRICT so FROM public.sales_commercial_opportunities WHERE id=s.opportunity_id;
 SELECT * INTO STRICT co FROM public.sales_commercial_opportunities WHERE id=c.opportunity_id;
 IF p_actor IS DISTINCT FROM so.owner_user_id AND p_actor IS DISTINCT FROM co.owner_user_id THEN
  PERFORM public.sales_commercial_require_handoff_manager(p_actor);
 END IF;

 IF p_action<>'create' THEN
  SELECT * INTO a FROM public.sales_commercial_material_allocations WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR a.supplier_material_id<>p_supplier OR a.customer_material_id<>p_customer THEN
   RAISE EXCEPTION 'Allocation not found' USING ERRCODE='P0002'; END IF;
  IF a.version<>p_version THEN RAISE EXCEPTION 'Allocation changed' USING ERRCODE='40001'; END IF;
  IF a.status='released' THEN RAISE EXCEPTION 'Released allocation is read-only' USING ERRCODE='23514'; END IF;
  before_row:=to_jsonb(a);
 ELSIF p_version<>0 THEN RAISE EXCEPTION 'Invalid new allocation version' USING ERRCODE='23514';
 END IF;

 IF p_action='release' THEN
  -- Release is allowed even if a scope was archived or ownership changed.
  UPDATE public.sales_commercial_material_allocations SET status='released',release_reason=btrim(p_change_note),
   released_at=clock_timestamp(),version=version+1,updated_by=p_actor,updated_at=clock_timestamp()
   WHERE id=p_id RETURNING * INTO a;
 ELSE
  IF so.version IS DISTINCT FROM p_supplier_version OR co.version IS DISTINCT FROM p_customer_version THEN
   RAISE EXCEPTION 'Opportunity changed' USING ERRCODE='40001'; END IF;
  IF NOT s.is_active OR NOT c.is_active OR s.direction<>'supplier' OR c.direction<>'customer'
   OR so.status NOT IN ('open','won','ongoing') OR co.status NOT IN ('open','won','ongoing') THEN
   RAISE EXCEPTION 'Choose active supplier and customer materials' USING ERRCODE='23514'; END IF;
  PERFORM public.sales_commercial_require_active_lead_scope(so.account_id);
  PERFORM public.sales_commercial_require_active_lead_scope(co.account_id);
  IF p_monthly_lbs IS NULL OR p_monthly_lbs<=0 OR p_monthly_lbs>1000000000 OR p_monthly_lbs<>round(p_monthly_lbs,3)
   OR COALESCE(p_status,'') NOT IN ('planned','confirmed') OR p_through_warehouse IS NULL OR p_warehouse IS NULL
   OR p_warehouse NOT BETWEEN 0 AND 100 OR p_warehouse<>round(p_warehouse,6)
   OR (NOT p_through_warehouse AND p_warehouse<>0)
   OR (p_buy IS NOT NULL AND (p_buy NOT BETWEEN -100 AND 100 OR p_buy<>round(p_buy,6)))
   OR (p_sell IS NOT NULL AND (p_sell NOT BETWEEN -100 AND 100 OR p_sell<>round(p_sell,6)))
   OR (p_freight IS NOT NULL AND (p_freight NOT BETWEEN 0 AND 100 OR p_freight<>round(p_freight,6)))
   OR (p_status='confirmed' AND (p_buy IS NULL OR p_sell IS NULL OR p_freight IS NULL))
   OR char_length(COALESCE(p_compatibility,''))>2000 OR char_length(COALESCE(p_notes,''))>2000 THEN
   RAISE EXCEPTION 'Invalid allocation quantity, status or economics' USING ERRCODE='23514'; END IF;
  compatible:=CASE WHEN s.grade_id IS NOT NULL OR c.grade_id IS NOT NULL THEN
   s.grade_id IS NOT NULL AND c.grade_id IS NOT NULL AND s.grade_id=c.grade_id
   ELSE btrim(lower(s.material))<>'' AND btrim(lower(s.material))=btrim(lower(c.material)) END;
  IF NOT compatible AND btrim(COALESCE(p_compatibility,''))='' THEN
   RAISE EXCEPTION 'Explain material compatibility before matching different or unspecified grades' USING ERRCODE='23514'; END IF;
  SELECT COALESCE(sum(monthly_lbs),0) INTO s_used FROM public.sales_commercial_material_allocations WHERE supplier_material_id=s.id AND status<>'released' AND id<>p_id;
  SELECT COALESCE(sum(monthly_lbs),0) INTO c_used FROM public.sales_commercial_material_allocations WHERE customer_material_id=c.id AND status<>'released' AND id<>p_id;
  IF s.monthly_lbs IS NULL OR c.monthly_lbs IS NULL THEN RAISE EXCEPTION 'Enter monthly pounds on both opportunities before matching' USING ERRCODE='23514'; END IF;
  IF s_used+p_monthly_lbs>s.monthly_lbs OR c_used+p_monthly_lbs>c.monthly_lbs THEN
   RAISE EXCEPTION 'Allocation exceeds available supplier or customer pounds' USING ERRCODE='23514'; END IF;
  IF p_action='create' THEN
   INSERT INTO public.sales_commercial_material_allocations(id,supplier_material_id,customer_material_id,monthly_lbs,status,buy_price,sell_price,freight_per_lb,
    through_warehouse,warehouse_per_lb,compatibility_note,notes,created_by,updated_by)
   VALUES(p_id,p_supplier,p_customer,p_monthly_lbs,p_status,p_buy,p_sell,p_freight,p_through_warehouse,p_warehouse,
    btrim(COALESCE(p_compatibility,'')),btrim(COALESCE(p_notes,'')),p_actor,p_actor) RETURNING * INTO a;
  ELSE
   UPDATE public.sales_commercial_material_allocations SET monthly_lbs=p_monthly_lbs,status=p_status,buy_price=p_buy,sell_price=p_sell,freight_per_lb=p_freight,
    through_warehouse=p_through_warehouse,warehouse_per_lb=p_warehouse,compatibility_note=btrim(COALESCE(p_compatibility,'')),notes=btrim(COALESCE(p_notes,'')),
    version=version+1,updated_by=p_actor,updated_at=clock_timestamp() WHERE id=p_id RETURNING * INTO a;
  END IF;
 END IF;
 INSERT INTO public.sales_commercial_material_allocation_events(allocation_id,version,actor_user_id,action,before_data,after_data,change_note)
  VALUES(a.id,a.version,p_actor,p_action,before_row,to_jsonb(a),btrim(p_change_note));
 RETURN jsonb_build_object('id',a.id,'version',a.version,'status',a.status);
END;$$;

-- Same work-directory schema as Phase 5A; confirmed matches reduce the
-- manually flagged missing-counterparty count only once full volume is covered
-- by eligible confirmed flows. Planned allocations do not clear the flag.
CREATE OR REPLACE VIEW public.sales_commercial_opportunity_work_directory WITH(security_invoker=true) AS
 SELECT o.*,s.company_id,s.company_name,s.facility_id,s.facility_name,s.city,s.state_region,s.industry,s.main_phone,s.company_website,s.scope_active,s.search_text,
 concat_ws(' ',u.first_name,u.last_name) AS owner_name,h.bdr_user_id,t.owner_user_id AS target_owner_user_id,
 jsonb_array_length(o.current_qualification->'materials') AS material_count,
 (SELECT count(*) FROM public.sales_commercial_opportunity_materials m WHERE m.opportunity_id=o.id AND m.is_active AND m.needs_counterparty
  AND (m.monthly_lbs IS NULL OR m.monthly_lbs<=0 OR m.monthly_lbs>COALESCE((
   SELECT sum(a.monthly_lbs) FROM public.sales_commercial_material_allocations a
   JOIN public.sales_commercial_opportunity_materials other ON other.id=CASE WHEN a.supplier_material_id=m.id THEN a.customer_material_id ELSE a.supplier_material_id END
   JOIN public.sales_commercial_opportunities opp ON opp.id=other.opportunity_id
   JOIN public.sales_commercial_lead_scope_directory sc ON sc.account_id=opp.account_id
   WHERE a.status='confirmed' AND (a.supplier_material_id=m.id OR a.customer_material_id=m.id)
    AND other.is_active AND sc.scope_active AND opp.status IN ('open','won','ongoing')
  ),0)))::INTEGER AS missing_counterparties,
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

ALTER TABLE public.sales_commercial_material_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_commercial_material_allocation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sales_commercial_material_allocations,public.sales_commercial_material_allocation_events,
 public.sales_commercial_material_reservations,public.sales_commercial_matching_streams,public.sales_commercial_matching_allocations,public.sales_commercial_material_allocation_history,public.sales_commercial_matching_rollup FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.sales_commercial_material_allocations,public.sales_commercial_material_allocation_events,
 public.sales_commercial_material_reservations,public.sales_commercial_matching_streams,public.sales_commercial_matching_allocations,public.sales_commercial_material_allocation_history,public.sales_commercial_matching_rollup TO service_role;
REVOKE ALL ON FUNCTION public.sales_commercial_matching_material_guard(),public.sales_commercial_matching_loss_guard(),
 public.sales_commercial_save_material_allocation(uuid,uuid,text,integer,uuid,uuid,integer,integer,numeric,text,numeric,numeric,numeric,boolean,numeric,text,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.sales_commercial_save_material_allocation(uuid,uuid,text,integer,uuid,uuid,integer,integer,numeric,text,numeric,numeric,numeric,boolean,numeric,text,text,text) TO service_role;
COMMIT;
