import type {LegacyPipelineSnapshotData} from '../LegacyPipelineSnapshot';
import {salesRequest} from '../../../core/api/salesApi';
import {newRequestId} from '../prospects/prospectApi';
import type {ProspectUser,Page} from '../prospects/prospectApi';
export type Scope='mine'|'team';
export type Kind='target'|'opportunity';
export type OpportunityType='program'|'ongoing_spot'|'spot'|'spot_and_program';
export const typeLabels:Record<OpportunityType,string>={program:'Program',ongoing_spot:'Ongoing Spot',spot:'Spot',spot_and_program:'Spot & Program'};
export interface Material {id:string;direction:'supplier'|'customer';material:string;grade_id:string|null;grade_name?:string|null;packaging:string;quality:string;load_frequency:string;average_load_lbs:number|null;monthly_lbs:number|null;buy_price:number|null;sell_price:number|null;freight_per_lb:number|null;through_warehouse:boolean;warehouse_per_lb:number;needs_counterparty:boolean;notes:string}
export interface Qualification {decision_maker_id:string|null;opportunity_type:OpportunityType|null;probability:number|null;estimated_close_on:string|null;credit_terms:string;notes:string;materials:Material[]}
export interface Settings {initial_days:number;target_spread:number;warehouse_rate:number}
export interface Outcome {id:string;kind:'activity'|'close';name:string;delay_days:number;sort_order:number;is_active:boolean}
export interface Config {settings:Settings;outcomes:Outcome[]}
export interface Options extends Config {grades:{id:string;label:string;is_active:boolean}[];industries:string[];aes:ProspectUser[]}
export interface Contact {id:string;name:string;job_title:string;email:string;direct_phone:string;mobile_phone:string;phone_extension:string}
export type ContactDraft=Pick<Contact,'name'|'job_title'|'email'|'direct_phone'>;
export interface ScopeRow {company_id:string;company_name:string;facility_id:string|null;facility_name:string|null;city:string|null;state_region:string|null;account_id:string|null;lead_status:string|null;industry:string|null}
export interface DirectScope {company_id:string|null;facility_id:string|null;company_name:string;industry:string|null;main_phone:string;facility_name:string;city:string;state_region:string}
export interface Row {id:string;account_id:string;company_id:string;company_name:string;facility_id:string|null;facility_name:string|null;city:string|null;state_region:string|null;industry:string|null;owner_user_id:string;owner_name:string;status:string;created_at:string;material_count:number;scope_active:boolean;origin:string;main_phone?:string;company_website?:string}
export interface Target extends Row {version:number;handoff_id:string|null;handoff_owner_user_id:string|null;handoff_notes:string|null;handoff_appointment:string|null;handoff_exception:string|null;next_followup_on:string|null;due_bucket:string;review_on:string|null;opportunity_id:string|null;qualification:Qualification;notes:string;close_reason_name:string|null;close_note:string;updated_at:string;tier_name:string|null}
export interface Opportunity extends Row {target_id:string|null;opportunity_type:OpportunityType;probability:number|null;estimated_close_on:string|null;qualification_snapshot:Qualification;qualification_exception:string}
export interface Detail<T> {legacy_snapshot?:LegacyPipelineSnapshotData|null;record:T;contacts:Contact[];can_edit?:boolean;can_reassign?:boolean}
export interface Event {id:string;version:number;event_type:string;actor_user_id:string;actor_name?:string|null;outcome_name:string|null;channel:string|null;notes:string;next_followup_on:string|null;occurred_at:string;details:Record<string,unknown>}
export interface Revision {revision:number;recorded_at:string;actor_user_id:string;actor_name?:string|null;data:Qualification}
export type Action='activity'|'callback'|'close'|'reassign';
export interface ActionInput {version:number;action:Action;outcome_id:string|null;channel:string|null;note:string;date:string|null;recipient_id:string|null}
const base='/commercial/targets';
const get=<T,>(p:string,signal?:AbortSignal)=>salesRequest<T>(base+p,{signal});
const mutate=<T,>(p:string,method:string,data:object)=>salesRequest<T>(base+p,{method,body:JSON.stringify(data)});
const path=(id:string)=>'/'+encodeURIComponent(id);
export const targetsApi={
 options:(signal?:AbortSignal)=>get<Options>('/options',signal),
 config:(signal?:AbortSignal)=>get<Config>('/config',signal),
 saveSettings:(v:Settings)=>mutate<Settings>('/config','PATCH',v),
 saveOutcome:(v:Omit<Outcome,'id'>,id?:string)=>{const {kind,...rest}=v;return mutate<Outcome>('/config/outcomes'+(id?path(id):''),id?'PATCH':'POST',id?rest:{kind,...rest});},
 scopes:(q:string,signal?:AbortSignal)=>get<ScopeRow[]>('/scopes?q='+encodeURIComponent(q),signal),
 queue:(kind:Kind,q:string,signal?:AbortSignal)=>get<Page<Target|Opportunity>>((kind==='target'?'/queue':'/opportunities/queue')+'?'+q,signal),
 detail:(id:string,scope:Scope,signal?:AbortSignal)=>get<Detail<Target>>(path(id)+'?scope='+scope,signal),
 opportunity:(id:string,scope:Scope,signal?:AbortSignal)=>get<Detail<Opportunity>>('/opportunities'+path(id)+'?scope='+scope,signal),
 history:(id:string,scope:Scope,page:number,signal?:AbortSignal)=>get<Page<Event>>(path(id)+'/history?scope='+scope+'&page='+page,signal),
 revisions:(id:string,scope:Scope,page:number,signal?:AbortSignal)=>get<Page<Revision>>(path(id)+'/revisions?scope='+scope+'&page='+page,signal),
 save:(id:string,version:number,data:Qualification)=>mutate<{version:number}>(path(id)+'/qualification','PUT',{version,data}),
 action:(id:string,v:ActionInput)=>mutate<{version:number}>(path(id)+'/action','POST',v),
 addContact:(id:string,version:number,contact:ContactDraft)=>mutate<{id:string}>(path(id)+'/contact','POST',{version,contact}),
 convert:(id:string,version:number,request_id:string,exception:string)=>mutate<{id:string}>(path(id)+'/convert','POST',{version,request_id,exception}),
 direct:(kind:Kind,request_id:string,scope:DirectScope,data:Qualification,exception:string,contact:ContactDraft|null)=>mutate<{id:string;kind:Kind}>('/direct','POST',{kind,request_id,scope,data,exception,contact})
};
export const blankMaterial=():Material=>({id:newRequestId(),direction:'supplier',material:'',grade_id:null,packaging:'',quality:'',load_frequency:'',average_load_lbs:null,monthly_lbs:null,buy_price:null,sell_price:null,freight_per_lb:null,through_warehouse:false,warehouse_per_lb:0,needs_counterparty:true,notes:''});
export const blankQualification=():Qualification=>({decision_maker_id:null,opportunity_type:null,probability:null,estimated_close_on:null,credit_terms:'',notes:'',materials:[]});
export const blankContact=():ContactDraft=>({name:'',job_title:'',email:'',direct_phone:''});
export const blankScope=():DirectScope=>({company_id:null,facility_id:null,company_name:'',industry:null,main_phone:'',facility_name:'',city:'',state_region:''});
export function spread(m:Material){return m.buy_price==null||m.sell_price==null||m.freight_per_lb==null||m.warehouse_per_lb==null?null:Number((m.sell_price-m.buy_price-m.freight_per_lb-m.warehouse_per_lb).toFixed(6));}
export function estimate(q:Qualification){
 const sum=(fn:(m:Material)=>number|null)=>{const known=q.materials.map(fn).filter((n):n is number=>n!==null);return {value:known.length?known.reduce((a,b)=>a+b,0):null,count:known.length};};
 const volume=sum(m=>m.monthly_lbs),revenue=sum(m=>m.monthly_lbs==null||m.sell_price==null?null:m.monthly_lbs*m.sell_price);
 const profit=sum(m=>{const s=spread(m);return m.monthly_lbs==null||s==null?null:m.monthly_lbs*s;});
 return {volume,revenue,profit,weighted:profit.value==null||q.probability==null?null:profit.value*q.probability/100,weightedRevenue:revenue.value==null||q.probability==null?null:revenue.value*q.probability/100,missing:q.materials.filter(m=>m.needs_counterparty).length,total:q.materials.length};
}
export function gaps(q:Qualification,threshold:number,hasNewContact=false){
 const out:string[]=[];if(!q.decision_maker_id&&!hasNewContact)out.push('Decision-maker not identified');
 q.materials.forEach((m,i)=>{const p='Material '+(i+1)+': ',s=spread(m);if(!m.material.trim()&&!m.grade_id)out.push(p+'material not identified');
 if(!(Number(m.monthly_lbs)>0)&&!(Number(m.average_load_lbs)>0&&m.load_frequency.trim()))out.push(p+'volume not established');
 if((m.direction==='supplier'?m.buy_price:m.sell_price)==null)out.push(p+'price on qualified side missing');
 if(s!==null&&s<threshold)out.push(p+'estimated spread below target');if(s===null&&!m.needs_counterparty)out.push(p+'economics incomplete despite identified counterparty');});return out;
}
export const ready=(q:Qualification)=>!!q.opportunity_type&&q.materials.some(m=>!!m.material.trim()||!!m.grade_id);
export const money=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
export const pounds=(n:number|null)=>n===null?'—':n.toLocaleString('en-US',{maximumFractionDigits:0})+' lbs';
export const cents=(n:number|null)=>n===null?'—':(n*100).toLocaleString('en-US',{maximumFractionDigits:3})+'¢';
