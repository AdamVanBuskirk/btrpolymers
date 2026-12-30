import {salesRequest} from '../../../core/api/salesApi';
export type Scope='mine'|'team';
export type Area='prospecting'|'sales'|'forecast';
export type Attention='attention'|'all'|'overdue'|'stale'|'no_advance'|'counterparty'|'leadership'|'requirements'|'unscheduled';
export type Category='matched'|'unreserved_supply'|'unreserved_demand';
export type Period={start:string;end:string};
export type Preset='this_week'|'last_week'|'last_30'|'custom';
export interface Person {user_id:string;name:string;is_active:boolean}
export interface ProspectMetrics {
 outbound_calls:number;inbound_calls:number;connected_calls:number;contacts_identified:number;decision_makers_confirmed:number;prequalified:number;targets_identified:number;warm_transfers:number;appointments:number;
 cohort_targets:number;cohort_opportunities:number;cohort_won:number;assigned:number;overdue:number;due_today:number;review:number;not_progressed:number;
}
export interface SalesMetrics {
 handoffs_received:number;targets_created:number;target_activities:number;targets_qualified:number;targets_closed:number;
 opportunities_created:number;advances:number;continuations:number;won:number;lost:number;ongoing_started:number;
 pending_handoffs:number;open_targets:number;target_overdue:number;target_today:number;avg_target_age:number|null;
 open_opportunities:number;won_current:number;ongoing_current:number;archived_open:number;opportunity_overdue:number;opportunity_today:number;
 unscheduled:number;stale:number;no_advance:number;needs_counterparty:number;needs_requirements:number;requirements_overdue:number;leadership_needed:number;
 avg_opportunity_age:number|null;avg_days_since_advance:number|null;
}
export interface PeriodReport {start:string;end:string;as_of:string;granularity:'day'|'week'}
export interface ProspectTrend {day:string;outbound_calls:number;decision_makers_confirmed:number;targets_identified:number}
export interface SalesTrend {day:string;advances:number;continuations:number;opportunities_created:number;won:number;lost:number}
export interface ProspectReport extends PeriodReport {
 totals:ProspectMetrics;reps:(ProspectMetrics&Person)[];trend:ProspectTrend[];tiers:{tier_name:string;handoffs:number}[];available_leads:number|null;
}
export interface ReviewRow {
 id:string;user_id:string;owner_name:string;company_name:string;facility_name:string|null;city:string|null;state_region:string|null;opportunity_type:string;
 age_days:number;days_since_advance:number|null;stale:boolean;overdue:boolean;unscheduled:boolean;next_followup_on:string|null;last_advance_at:string|null;
 last_activity_at:string|null;estimated_close_on:string|null;probability:number|null;missing_counterparties:number;open_requirements:number;
 overdue_requirements:number;leadership_needed:boolean;
}
export interface SalesReport extends PeriodReport {
 totals:SalesMetrics;reps:(SalesMetrics&Person)[];trend:SalesTrend[];stale_days:number;review:ReviewRow[];review_total:number;review_page:number;review_page_size:number;loss_reasons:{reason:string;count:number}[];
}
export interface ForecastMetrics {
 category:Category;row_count:number;quantity_count:number;revenue_count:number;gp_count:number;probability_count:number;
 weighted_lbs_count:number;weighted_revenue_count:number;weighted_gp_count:number;close_date_count:number;confirmed_count:number;spot_count:number;
 monthly_lbs:number|null;monthly_revenue:number|null;monthly_gp:number|null;weighted_lbs:number|null;weighted_revenue:number|null;weighted_gp:number|null;
}
export interface ForecastBucket extends ForecastMetrics {bucket:string}
export interface ForecastRow {
 id:string;category:Category;reservation_status:'planned'|'confirmed'|'unreserved';
 supplier_owner_id:string|null;customer_owner_id:string|null;supplier_opportunity_id:string|null;customer_opportunity_id:string|null;
 supplier_company:string|null;customer_company:string|null;supplier_material:string|null;customer_material:string|null;
 monthly_lbs:number|null;monthly_revenue:number|null;monthly_gp:number|null;weighted_lbs:number|null;weighted_revenue:number|null;weighted_gp:number|null;
 probability:number|null;estimated_close_on:string|null;spot_involved:boolean;bucket:string;
}
export interface ForecastReport {as_of:string;horizon:string;category:Category;summary:ForecastMetrics[];buckets:ForecastBucket[];rows:ForecastRow[];total:number;page:number;page_size:number;excluded_holds:number}
const base='/commercial/analytics/';
const read=<T,>(area:Area,query:Record<string,string>,signal?:AbortSignal)=>salesRequest<T>(base+area+'?'+new URLSearchParams(query).toString(),{signal});
export const analyticsApi={
 prospecting:(scope:Scope,period:Period,signal?:AbortSignal)=>read<ProspectReport>('prospecting',{scope,...period},signal),
 sales:(scope:Scope,period:Period,staleDays:number,attention:Attention,page:number,signal?:AbortSignal)=>read<SalesReport>('sales',{scope,...period,stale_days:String(staleDays),attention,page:String(page)},signal),
 forecast:(scope:Scope,category:Category,page:number,signal?:AbortSignal)=>read<ForecastReport>('forecast',{scope,category,page:String(page)},signal)
};
export const categoryNames:Record<Category,string>={matched:'Matched flows',unreserved_supply:'Unreserved supply',unreserved_demand:'Unreserved demand'};
export const categoryDescriptions:Record<Category,string>={matched:'Each allocated flow with at least one open opportunity.',unreserved_supply:'Supply-side estimates on pounds not allocated to a customer.',unreserved_demand:'Demand-side estimates on pounds not allocated to a supplier.'};
export const categories:Category[]=['matched','unreserved_supply','unreserved_demand'];
export const attentionLabels:Record<Attention,string>={attention:'Needs attention',all:'All open opportunities',overdue:'Overdue follow-up',stale:'Stale progress',no_advance:'No advances yet',counterparty:'Missing counterparty',leadership:'Leadership review',requirements:'Open requirements',unscheduled:'No follow-up scheduled'};
export const ratio=(n:number,d:number)=>d>0?100*n/d:null;
export const pct=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{maximumFractionDigits:1})+'%';
export const integer=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{maximumFractionDigits:0});
export const days=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{maximumFractionDigits:1})+'d';
export const dollars=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
export const lbs=(n:number|null)=>n===null?'—':integer(n)+' lbs';
export function deltaDate(date:string,delta:number){return new Date(Date.parse(date)+delta*86400000).toISOString().slice(0,10);}
export function presetPeriod(preset:Exclude<Preset,'custom'>,today:string):Period{
 const weekday=new Date(today+'T00:00:00Z').getUTCDay(),monday=deltaDate(today,-((weekday+6)%7));
 return preset==='this_week'?{start:monday,end:today}:preset==='last_week'?{start:deltaDate(monday,-7),end:deltaDate(monday,-1)}:{start:deltaDate(today,-29),end:today};
}
export function validPeriod(p:Period,today:string){
 const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 return valid(p.start)&&valid(p.end)&&p.start<=p.end&&p.end<=today&&Date.parse(p.end)-Date.parse(p.start)<=365*86400000;
}
export function bucketLabel(b:string){
 if(b==='overdue')return 'Past estimated close';
 if(b==='later')return 'Beyond six months';
 if(b==='unscheduled')return 'No close date';
 const dt=new Date(b+'-01T12:00:00Z');return Number.isNaN(dt.getTime())?b:dt.toLocaleDateString('en-US',{month:'short',year:'numeric',timeZone:'UTC'});
}
export function shortDate(d:string|null){
 if(!d)return '—';const dt=new Date(d+'T12:00:00Z');return Number.isNaN(dt.getTime())?'—':dt.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
}
