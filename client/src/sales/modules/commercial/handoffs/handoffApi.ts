import {salesRequest} from '../../../core/api/salesApi';
import type {Contact,Material,Page,ProspectUser} from '../prospects/prospectApi';
export type HandoffScope='sent'|'inbox'|'team';
export type HandoffStatus='pending'|'target'|'closed';
export type RouteReason='account_owner'|'corporate_owner'|'project_ae'|'round_robin';
export type RouteMode='requesting_ae'|'round_robin';
export type Action='create_target'|'close'|'reassign';
export interface Tier {id:string;name:string;description:string;sort_order:number;is_active:boolean}
export interface Project {id:string;name:string;description:string;route_mode:RouteMode;requesting_ae_id:string|null;is_active:boolean}
export type ProjectChoice=Pick<Project,'id'|'name'|'description'|'route_mode'|'is_active'>;
export interface Intake {tiers:Tier[];project:Project|null}
export interface Projects {projects:Project[];aes:ProspectUser[]}
export interface LeadProject {project:Project|null;projects:ProjectChoice[]}
export interface HandoffRow {
 id:string;lead_id:string;company_name:string;facility_name:string|null;city:string|null;state_region:string|null;
 bdr_name:string|null;owner_name:string|null;owner_user_id:string;bdr_user_id:string;tier_name:string;project_name:string|null;
 route_reason:RouteReason;qualification_complete:boolean;warm_transfer:boolean;appointment_set:boolean;status:HandoffStatus;
 created_at:string;target_id:string|null;owner_eligible:boolean;
}
export interface HandoffRecord extends HandoffRow {
 version:number;qualification_revision:number|null;appointment_details:string;notes:string;exception_reason:string;
 scope_snapshot:{company_name:string;facility_name:string|null;city:string|null;state_region:string|null;country_code:string|null;industry:string|null;main_phone:string;company_website:string;supplier_interest:boolean;customer_interest:boolean;priority:string;lead_notes:string};
 qualification_snapshot:{notes:string;materials:(Material&{grade_name?:string|null})[]};
 decision_maker_snapshot:Contact|null;resolution_note?:string;resolved_at:string|null;target_created_at:string|null;
}
export interface Event {handoff_id:string;version:number;event_type:'routed'|'reassigned'|'target_created'|'closed';actor_user_id:string;from_owner_user_id:string|null;to_owner_user_id:string;note:string;occurred_at:string}
export interface HandoffDetail {handoff:HandoffRecord;events:Event[];aes:ProspectUser[];can_resolve:boolean;can_reassign:boolean}
export interface ActivitySummary {id:string;channel:string;occurred_at:string;disposition_name:string;notes:string;revision:number;next_call_on:string}
export interface Submit {
 request_id:string;assignment_id:string;lead_version:number;qualification_revision:number;tier_id:string;warm_transfer:boolean;
 appointment_set:boolean;appointment_details:string;notes:string;exception_reason:string;
}
export type TierValues=Omit<Tier,'id'>;
export type ProjectValues=Omit<Project,'id'>;
const base='/commercial/handoffs';
const get=<T,>(p:string,signal?:AbortSignal)=>salesRequest<T>(base+p,{signal});
const mutate=<T,>(p:string,method:'POST'|'PUT'|'PATCH',data:object)=>salesRequest<T>(base+p,{method,body:JSON.stringify(data)});
const path=(id:string)=>'/'+encodeURIComponent(id);
export const handoffApi={
 intake:(id:string,signal?:AbortSignal)=>get<Intake>('/intake'+path(id),signal),
 submit:(id:string,data:Submit)=>mutate<{id:string;route_reason:RouteReason;owner_user_id:string}>('/submit'+path(id),'POST',data),
 queue:(params:URLSearchParams,signal?:AbortSignal)=>get<Page<HandoffRow>>('/queue?'+params.toString(),signal),
 detail:(id:string,scope:HandoffScope,signal?:AbortSignal)=>get<HandoffDetail>(path(id)+'?scope='+scope,signal),
 activities:(id:string,scope:HandoffScope,page:number,signal?:AbortSignal)=>get<Page<ActivitySummary>>(path(id)+'/activities?scope='+scope+'&page='+page+'&page_size=30',signal),
 action:(id:string,version:number,action:Action,note:string,recipient_id:string|null)=>mutate<HandoffRecord>(path(id)+'/action','POST',{version,action,note,recipient_id}),
 tiers:(signal?:AbortSignal)=>get<Tier[]>('/config/tiers',signal),
 createTier:(v:TierValues)=>mutate<Tier>('/config/tiers','POST',v),
 updateTier:(id:string,v:TierValues)=>mutate<Tier>('/config/tiers'+path(id),'PATCH',v),
 projects:(signal?:AbortSignal)=>get<Projects>('/projects',signal),
 createProject:(v:ProjectValues)=>mutate<Project>('/projects','POST',v),
 updateProject:(id:string,v:ProjectValues)=>mutate<Project>('/projects'+path(id),'PATCH',v),
 leadProject:(id:string,signal?:AbortSignal)=>get<LeadProject>('/lead-project'+path(id),signal),
 setProject:(id:string,version:number,project_id:string|null)=>mutate<{version:number;project_id:string|null}>('/lead-project'+path(id),'PUT',{version,project_id})
};
export const routeLabels:Record<RouteReason,string>={account_owner:'Existing account owner',corporate_owner:'Corporate account owner',project_ae:'Project requester',round_robin:'Tiered round robin'};
export const statusLabels:Record<HandoffStatus,string>={pending:'Awaiting AE review',target:'Target created',closed:'Closed'};
export const projectRouteLabels:Record<RouteMode,string>={requesting_ae:'Requesting AE',round_robin:'Tiered round robin'};
