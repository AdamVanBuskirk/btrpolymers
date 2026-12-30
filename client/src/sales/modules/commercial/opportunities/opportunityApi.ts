import type {LegacyPipelineSnapshotData} from '../LegacyPipelineSnapshot';
import {salesRequest} from '../../../core/api/salesApi';
import type {Page,ProspectUser} from '../prospects/prospectApi';
import type {Contact,ContactDraft,Opportunity,OpportunityType,Qualification,Scope} from '../targets/targetsApi';
export type Classification='advance'|'continuation';
export type OptionKind='activity'|'requirement'|'loss';
export interface Option {id:string;kind:OptionKind;name:string;classification:Classification|null;delay_days:number|null;sort_order:number;is_active:boolean;leadership_attention?:boolean}
export interface Cadence {opportunity_type:OpportunityType;delay_days:number}
export interface Config {options:Option[];cadences:Cadence[]}
export interface Options extends Config {aes:ProspectUser[]}
export interface WorkRecord extends Opportunity {
 current_qualification:Qualification;current_exception:string;version:number;target_owner_user_id:string|null;
 next_followup_on:string|null;due_bucket:'overdue'|'today'|'upcoming'|'none'|'review_due';
 last_activity_at:string|null;last_advance_at:string|null;followup_days_override:number|null;
 first_load_on:string|null;first_load_reference:string;won_at:string|null;ongoing_at:string|null;lost_at:string|null;
 loss_reason_name:string|null;loss_note:string;review_on:string|null;missing_counterparties:number;open_requirements:number;overdue_requirements:number;
}
export interface Detail {legacy_snapshot?:LegacyPipelineSnapshotData|null;record:WorkRecord;contacts:Contact[];can_edit:boolean;can_close:boolean;can_reassign:boolean}
export interface WorkEvent {id:string;version:number;actor_user_id:string;actor_name?:string|null;event_type:string;outcome_name:string|null;classification:Classification|null;default_classification:Classification|null;channel:string|null;notes:string;next_followup_on:string|null;details:Record<string,unknown>;occurred_at:string}
export interface Requirement {id:string;opportunity_id:string;material_id:string|null;material_label:string|null;option_id:string;option_name:string;title:string;notes:string;status:'open'|'complete'|'waived';due_on:string|null;resolution_note:string;resolved_at:string|null;created_at:string;updated_at:string}
export interface Revision {version:number;actor_name?:string|null;data:Qualification;exception:string;recorded_at:string}
export type Action='activity'|'followup'|'cadence'|'reassign'|'won'|'ongoing'|'lost';
export type RequirementAction='create'|'update'|'complete'|'waive'|'reopen';
export interface ActionInput {version:number;action:Action;option_id:string|null;classification:Classification|null;channel:string|null;note:string;date:string|null;days:number|null;recipient_id:string|null;reference:string}
export interface RequirementInput {version:number;action:RequirementAction;requirement_id:string;type_id:string|null;material_id:string|null;title:string;note:string;date:string|null}
const base='/commercial/opportunities';
const get=<T,>(p:string,signal?:AbortSignal)=>salesRequest<T>(base+p,{signal});
const send=<T,>(p:string,method:string,body:object)=>salesRequest<T>(base+p,{method,body:JSON.stringify(body)});
const path=(v:string)=>'/'+encodeURIComponent(v);
const query=(scope:Scope,page?:number)=>'?scope='+scope+(page===undefined?'':'&page='+page);
export const opportunityApi={
 queue:(params:string,signal?:AbortSignal)=>get<Page<WorkRecord>>('/queue?'+params,signal),
 detail:(id:string,scope:Scope,signal?:AbortSignal)=>get<Detail>(path(id)+query(scope),signal),
 options:(signal?:AbortSignal)=>get<Options>('/options',signal),
 config:(signal?:AbortSignal)=>get<Config>('/config',signal),
 saveCadence:(type:OpportunityType,delay_days:number)=>send<Cadence>('/config/cadence'+path(type),'PATCH',{delay_days}),
 saveOption:(v:Omit<Option,'id'>,id?:string)=>{const {kind,...fields}=v;return send<Option>('/config/options'+path(id||kind),id?'PATCH':'POST',fields);},
 history:(id:string,scope:Scope,page:number,signal?:AbortSignal)=>get<Page<WorkEvent>>(path(id)+'/history'+query(scope,page),signal),
 revisions:(id:string,scope:Scope,page:number,signal?:AbortSignal)=>get<Page<Revision>>(path(id)+'/revisions'+query(scope,page),signal),
 requirements:(id:string,scope:Scope,page:number,status:string,signal?:AbortSignal)=>get<Page<Requirement>>(path(id)+'/requirements'+query(scope,page)+'&status='+encodeURIComponent(status),signal),
 action:(id:string,v:ActionInput)=>send<{version:number;status:string}>(path(id)+'/action','POST',v),
 requirement:(id:string,v:RequirementInput)=>send<{version:number;id:string}>(path(id)+'/requirement','POST',v),
 save:(id:string,version:number,data:Qualification,exception:string,note:string)=>send<{version:number}>(path(id)+'/qualification','PUT',{version,data,exception,note}),
 addContact:(id:string,version:number,contact:ContactDraft)=>send<{version:number;id:string}>(path(id)+'/contact','POST',{version,contact}),
};
export const statusLabels:Record<string,string>={open:'Open',won:'Won',ongoing:'Ongoing',lost:'Lost'};
export const classificationLabels:Record<Classification,string>={advance:'Advance',continuation:'Continuation'};
export const labels:Record<OptionKind,string>={activity:'Activity outcomes',requirement:'Requirement types',loss:'Loss reasons'};
export function effectiveDays(record:WorkRecord,options:Options,choice?:Option){return record.followup_days_override??choice?.delay_days??options.cadences.find(c=>c.opportunity_type===record.opportunity_type)?.delay_days??null;}
