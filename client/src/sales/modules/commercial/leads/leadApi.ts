import type {LegacyProspectSnapshotData} from '../LegacyProspectSnapshot';
import { salesRequest } from '../../../core/api/salesApi';
import type { Company, Facility, Industry, Process, Values } from '../commercialApi';

export type LeadStatus='available'|'assigned'|'on_hold'|'disqualified'|'handed_off'|'ae_owned';
export type Priority='low'|'normal'|'high';
export interface LeadSource {id:string;code:string;name:string;description:string;is_active:boolean;}
export interface LeadReason {id:string;code:string;name:string;disposition:'on_hold'|'disqualified';default_review_days:number|null;is_active:boolean;}
export interface LeadUser {id:string;first_name:string|null;last_name:string|null;email:string;is_active:boolean;}
export interface LeadOptions {sources:LeadSource[];reasons:LeadReason[];industries:Industry[];bdrs:LeadUser[];processes:Process[];}
export interface Scope {
  scope_key:string; company_id:string; company_name:string; industry:string|null;
  company_website:string;company_phone:string;facility_id:string|null;facility_name:string|null;
  city:string|null;state_region:string|null;country_code:string|null;postal_code:string|null;
  address_line_1:string|null;address_line_2:string|null;facility_phone:string|null;main_phone:string;
  account_id:string|null;lead_id:string|null;lead_status:LeadStatus|null;scope_active:boolean;
}
export interface LeadRow extends Omit<Scope,'lead_id'|'lead_status'|'account_id'> {
  id:string;account_id:string;supplier_interest:boolean;customer_interest:boolean;priority:Priority;
  notes:string;status:LeadStatus;assigned_bdr_id:string|null;assigned_bdr_name:string|null;
  assigned_bdr_eligible:boolean;reason_id:string|null;status_note:string;review_on:string|null;
  version:number;created_at:string;updated_at:string;created_by:string;updated_by:string;
  review_due:boolean;source_ids:string[];process_ids:string[];priority_rank:number;
}
export interface LeadOrigin {id:string;lead_id:string;source_id:string;external_key:string;source_reference:string;created_by:string;created_at:string;}
export interface LeadAssignment {id:string;lead_id:string;bdr_user_id:string;assigned_by:string;assigned_at:string;assignment_note:string;ended_at:string|null;ended_by:string|null;end_note:string;}
export interface LeadEvent {id:string;lead_version:number;event_type:'created'|'transition';previous_status:LeadStatus|null;new_status:LeadStatus;previous_bdr_id:string|null;new_bdr_id:string|null;previous_reason_id:string|null;new_reason_id:string|null;previous_review_on:string|null;new_review_on:string|null;note:string;actor_user_id:string;occurred_at:string;}
export interface LeadDetail {legacy_snapshot?:LegacyProspectSnapshotData|null;lead:LeadRow;origins:LeadOrigin[];assignments:LeadAssignment[];events:LeadEvent[];users:LeadUser[];}
export interface LeadStats {available:number;assigned:number;on_hold:number;disqualified:number;handed_off:number;ae_owned:number;total:number;due_for_review:number;archived_scope:number;needs_reassignment:number;}
export interface Page<T> {items:T[];total:number;page:number;page_size:number;}
export interface LeadMeta {supplier_interest:boolean;customer_interest:boolean;priority:Priority;notes:string;}
export interface LeadSelection {id:string;version:number;}
export interface BulkItem {id:string;ok:boolean;status?:number;code?:string;message?:string;}
export interface BulkResult {assigned:number;failed:number;results:BulkItem[];}
export interface Transition {version:number;status:LeadStatus;assigned_bdr_id:string|null;reason_id:string|null;note:string;review_on?:string|null;}
const base='/commercial/leads';
const get=<T,>(path='',signal?:AbortSignal)=>salesRequest<T>(base+path,{signal});
const mutate=<T,>(path:string,method:'POST'|'PATCH'|'PUT',data:object)=>salesRequest<T>(base+path,{method,body:JSON.stringify(data)});
export const leadsApi={
  options:(signal?:AbortSignal)=>get<LeadOptions>('/options',signal),
  stats:(signal?:AbortSignal)=>get<LeadStats>('/stats',signal),
  list:(params:URLSearchParams,signal?:AbortSignal)=>get<Page<LeadRow>>('?'+params.toString(),signal),
  scopes:(q:string,page:number,signal?:AbortSignal)=>get<Page<Scope>>('/scopes?'+new URLSearchParams({q,page:String(page),page_size:'20'}).toString(),signal),
  company:(v:Values)=>mutate<Company>('/companies','POST',v),
  facility:(companyId:string,v:Values)=>mutate<Facility>('/companies/'+companyId+'/facilities','POST',v),
  create:(scope:Pick<Scope,'company_id'|'facility_id'>,sourceId:string,meta:LeadMeta,reference:string)=>
    mutate<{id:string}>('','POST',{company_id:scope.company_id,facility_id:scope.facility_id,source_id:sourceId,...meta,source_reference:reference}),
  detail:(id:string,signal?:AbortSignal)=>get<LeadDetail>('/'+id,signal),
  edit:(id:string,version:number,meta:LeadMeta)=>mutate<LeadRow>('/'+id,'PATCH',{version,...meta}),
  transition:(id:string,data:Transition)=>mutate<LeadRow>('/'+id+'/status','PUT',data),
  addOrigin:(id:string,source_id:string,source_reference:string)=>mutate<LeadOrigin>('/'+id+'/origins','POST',{source_id,source_reference}),
  assign:(items:LeadSelection[],assigned_bdr_id:string,note:string)=>mutate<BulkResult>('/bulk-assign','POST',{items,assigned_bdr_id,note}),
  createSource:(v:object)=>mutate<LeadSource>('/sources','POST',v),
  editSource:(id:string,v:object)=>mutate<LeadSource>('/sources/'+id,'PATCH',v),
  createReason:(v:object)=>mutate<LeadReason>('/reasons','POST',v),
  editReason:(id:string,v:object)=>mutate<LeadReason>('/reasons/'+id,'PATCH',v),
};
export const statuses:Record<LeadStatus,string>={available:'Available',assigned:'Assigned',on_hold:'On hold',disqualified:'Disqualified',handed_off:'Handed off',ae_owned:'AE owned'};
export const priorities:Record<Priority,string>={high:'High',normal:'Normal',low:'Low'};
export function userName(users:LeadUser[],id:string|null|undefined) {
  if(!id)return 'Unassigned';
  const u=users.find(x=>x.id===id);
  return u?([u.first_name,u.last_name].filter(Boolean).join(' ')||u.email):'Former or unavailable user';
}
export const scopeLabel=(s:Pick<Scope,'company_name'|'facility_name'>)=>s.company_name+(s.facility_name?' · '+s.facility_name:' · Corporate');
export const locationLabel=(s:Pick<Scope,'city'|'state_region'|'country_code'>)=>[s.city,s.state_region,s.country_code&&s.country_code!=='US'?s.country_code:null].filter(Boolean).join(', ');
export function calendarDate(value:string|null) {
  // SQL DATE is a business calendar value, not a UTC timestamp.
  if(!value)return '—';
  const parts=value.split('-');
  return parts.length===3?parts[1]+'/'+parts[2]+'/'+parts[0]:value;
}
