import type {LegacyProspectSnapshotData} from '../LegacyProspectSnapshot';
import {salesRequest} from '../../../core/api/salesApi';
import type {LeadRow} from '../leads/leadApi';

export type Channel='outbound_call'|'inbound_call'|'email'|'other';
export type FollowupMode='unanswered'|'standard'|'review'|'manual';
export type SortMode='date_then_priority'|'priority_then_date';
export type Milestone='new'|'given_contact'|'contact_answered'|'qualifying_info';
export type DueBucket='overdue'|'today'|'upcoming';
export type Scope='mine'|'team';
export interface ProspectUser{id:string;first_name:string|null;last_name:string|null}
export interface Disposition{
  id:string;code:string;name:string;description:string;milestone_rank:number;connected:boolean;channels:Channel[];
  followup_mode:FollowupMode;followup_days:number;sort_order:number;is_active:boolean;
}
export interface Cadence{attempt_from:number;delay_days:number;needs_review:boolean;is_active:boolean}
export interface Settings{id:boolean;sort_mode:SortMode}
export interface CatalogFamily{id:string;name:string;code:string;is_active:boolean}
export interface CatalogGrade extends CatalogFamily{family_id:string}
export interface Options{
  dispositions:Disposition[];cadence:Cadence[];settings:Settings;families:CatalogFamily[];grades:CatalogGrade[];bdrs:ProspectUser[];
  projects?:{id:string;name:string}[];channels:Channel[];access:{can_work:boolean;can_view_team:boolean;can_configure:boolean};
}
export interface Config{dispositions:Disposition[];cadence:Cadence[];settings:Settings;channels:Channel[];followup_modes:FollowupMode[];sort_modes:SortMode[]}
export interface Prospect extends LeadRow{
  project_id?:string|null;project_name?:string|null;project_description?:string|null;assignment_id:string;assigned_at:string;qualification_revision:number|null;decision_maker_id:string|null;
  highest_milestone:number;milestone:Milestone;last_activity_id:string|null;last_activity_at:string|null;
  last_disposition:string|null;next_call_on:string;needs_review:boolean;unanswered_streak:number;due_bucket:DueBucket;
}
export interface Contact{
  id:string;company_id:string;name:string;job_title:string;email:string;direct_phone:string;phone_extension:string;mobile_phone:string;
}
export interface Material{
  direction:'supplier'|'customer';material?:string|null;grade_id?:string|null;load_frequency?:string|null;
  average_load_lbs?:number|null;monthly_lbs?:number|null;notes?:string|null;
}
export interface Qualification{
  lead_id:string;assignment_id:string;revision:number;decision_maker_id:string|null;notes:string;materials:Material[];
  actor_user_id:string;recorded_at:string;
}
export interface ActivityIdentity{id:string;lead_id:string;assignment_id:string;bdr_user_id:string;channel:Channel;occurred_at:string}
export interface ActivityFields{
  revision:number;disposition_id:string;disposition_code:string;disposition_name:string;milestone_rank:number;
  connected:boolean;followup_mode:FollowupMode;contact_id:string|null;notes:string;next_call_on:string;
  schedule_mode:'cadence'|'override';needs_review:boolean;unanswered_streak:number;
}
export interface Activity extends ActivityIdentity,ActivityFields{last_edited_by:string;last_edited_at:string}
export interface ActivityRevision extends ActivityFields{activity_id:string;change_reason:string;actor_user_id:string;recorded_at:string}
export interface Followup{id:string;lead_id:string;assignment_id:string;actor_user_id:string;next_call_on:string;reason:string;created_at:string}
export interface Page<T>{items:T[];total:number;page:number;page_size:number}
export interface HistoryPage<T> extends Page<T>{users:ProspectUser[]}
export interface RevisionPage extends HistoryPage<ActivityRevision>{activity:ActivityIdentity}
export interface Queue extends Page<Prospect>{
  stats:{total:number;overdue:number;today:number;upcoming:number;needs_review:number};scope:Scope;sort:SortMode;
}
export interface Detail{legacy_snapshot?:LegacyProspectSnapshotData|null;prospect:Prospect;contacts:Contact[];qualification:Qualification|null;activities:Page<Activity>;followups:Page<Followup>;users:ProspectUser[];can_edit:boolean}
export interface ViewScope{scope:Scope;bdr_id?:string}
export interface ActivityInput{
  assignment_id:string;expected_revision:number;channel:Channel;disposition_id:string;contact_id:string|null;notes:string;next_call_on:string|null;
}
export interface ContactInput{assignment_id:string;name:string;job_title:string;email:string;direct_phone:string;phone_extension:string;mobile_phone:string}
export interface QualificationInput{assignment_id:string;expected_revision:number;decision_maker_id:string|null;notes:string;materials:Material[]}
export interface FollowupInput{assignment_id:string;request_id:string;next_call_on:string;reason:string}
const base='/commercial/prospecting';
const get=<T,>(path:string,signal?:AbortSignal)=>salesRequest<T>(base+path,{signal});
const mutate=<T,>(path:string,method:'POST'|'PATCH'|'PUT',data:object)=>salesRequest<T>(base+path,{method,body:JSON.stringify(data)});
const pathFor=(id:string)=>'/'+encodeURIComponent(id);
function viewParams(view:ViewScope,page?:number){
  const p=new URLSearchParams({scope:view.scope});
  if(view.scope==='team'&&view.bdr_id)p.set('bdr_id',view.bdr_id);
  if(page!==undefined){p.set('page',String(page));p.set('page_size','30');}
  return '?'+p.toString();
}
export const prospectsApi={
  options:(signal?:AbortSignal)=>get<Options>('/options',signal),
  queue:(params:URLSearchParams,signal?:AbortSignal)=>get<Queue>('/queue?'+params.toString(),signal),
  detail:(id:string,view:ViewScope,signal?:AbortSignal)=>get<Detail>(pathFor(id)+viewParams(view),signal),
  activities:(id:string,view:ViewScope,page:number,signal?:AbortSignal)=>get<HistoryPage<Activity>>(pathFor(id)+'/activities'+viewParams(view,page),signal),
  revisions:(id:string,activity:string,view:ViewScope,page:number,signal?:AbortSignal)=>get<RevisionPage>(pathFor(id)+'/activities'+pathFor(activity)+'/revisions'+viewParams(view,page),signal),
  followups:(id:string,view:ViewScope,page:number,signal?:AbortSignal)=>get<HistoryPage<Followup>>(pathFor(id)+'/followups'+viewParams(view,page),signal),
  qualifications:(id:string,view:ViewScope,page:number,signal?:AbortSignal)=>get<HistoryPage<Qualification>>(pathFor(id)+'/qualification/history'+viewParams(view,page),signal),
  log:(id:string,data:ActivityInput&{activity_id:string})=>mutate<Activity>(pathFor(id)+'/activities','POST',data),
  correct:(id:string,activity:string,data:ActivityInput&{change_reason:string})=>mutate<Activity>(pathFor(id)+'/activities'+pathFor(activity),'PATCH',data),
  contact:(id:string,data:ContactInput)=>mutate<Contact>(pathFor(id)+'/contacts','POST',data),
  qualify:(id:string,data:QualificationInput)=>mutate<Qualification>(pathFor(id)+'/qualification','PUT',data),
  schedule:(id:string,data:FollowupInput)=>mutate<Followup>(pathFor(id)+'/followups','POST',data),
  config:(signal?:AbortSignal)=>get<Config>('/config',signal),
  createDisposition:(data:object)=>mutate<Disposition>('/config/dispositions','POST',data),
  editDisposition:(id:string,data:object)=>mutate<Disposition>('/config/dispositions'+pathFor(id),'PATCH',data),
  createCadence:(data:object)=>mutate<Cadence>('/config/cadence','POST',data),
  editCadence:(attempt:number,data:object)=>mutate<Cadence>('/config/cadence/'+attempt,'PATCH',data),
  editSort:(sort_mode:SortMode)=>mutate<Settings>('/config/queue','PATCH',{sort_mode}),
};
export const channelLabels:Record<Channel,string>={outbound_call:'Outbound call',inbound_call:'Inbound call',email:'Email',other:'Other activity'};
export const modeLabels:Record<FollowupMode,string>={unanswered:'Unanswered cadence',standard:'Default interval',review:'Needs review',manual:'Choose date'};
export const milestoneLabels:Record<Milestone,string>={new:'New',given_contact:'Contact identified',contact_answered:'Decision-maker reached',qualifying_info:'Qualifying info gathered'};
export const rankLabels=['No milestone','Contact identified','Decision-maker reached','Qualifying info gathered'];
export const sortLabels:Record<SortMode,string>={date_then_priority:'Next call, then priority',priority_then_date:'Priority, then next call'};
export const dueLabels:Record<DueBucket,string>={overdue:'Overdue',today:'Today',upcoming:'Upcoming'};
export const userName=(users:ProspectUser[],id:string|null|undefined)=>{
 const u=users.find(x=>x.id===id);return u?([u.first_name,u.last_name].filter(Boolean).join(' ')||'Team member'):'Former or unavailable user';
};
export const gradeName=(options:Options,id:string|null|undefined)=>{
 if(!id)return '';
 const g=options.grades.find(x=>x.id===id);
 return g?[options.families.find(f=>f.id===g.family_id)?.name,g.name].filter(Boolean).join(' / '):'Unavailable material grade';
};
export function resolveScope(params:URLSearchParams,options:Options):ViewScope{
  const scope:Scope=options.access.can_view_team&&(!options.access.can_work||params.get('scope')==='team')?'team':'mine';
  const bdr=scope==='team'?params.get('bdr_id')||undefined:undefined;
  return {scope,bdr_id:bdr&&options.bdrs.some(u=>u.id===bdr)?bdr:undefined};
}
export function etToday(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(now).split('/');
  return parts[2]+'-'+parts[0]+'-'+parts[1];
}
export function timeLabel(value:string|null|undefined){
  if(!value)return '—';
  const d=new Date(value);
  return Number.isNaN(d.getTime())?'—':d.toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
}
export function newRequestId():string {
  // Cryptographically random RFC 4122 UUID; no extra dependency.
  const bytes=window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const h=Array.from(bytes).map(b=>('0'+b.toString(16)).slice(-2)).join('');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
