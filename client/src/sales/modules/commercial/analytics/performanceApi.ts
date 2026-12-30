import {salesRequest} from '../../../core/api/salesApi';
import type {Category,Period,Scope} from './analyticsApi';
import {deltaDate,integer,presetPeriod,shortDate} from './analyticsApi';

export type GoalRole='bdr'|'ae';
export const roleLabels:Record<GoalRole,string>={bdr:'BDR',ae:'AE'};
export interface GoalMetric {key:string;label:string;rate:boolean;description:string}
export const goalMetrics:Record<GoalRole,GoalMetric[]>={
 bdr:[
  {key:'outbound_calls',label:'Outbound calls',rate:false,description:'Logged outbound prospecting calls.'},
  {key:'decision_makers_confirmed',label:'Decision-makers confirmed',rate:false,description:'First recorded decision-maker reached per lead.'},
  {key:'targets_identified',label:'Targets identified',rate:false,description:'Prospects actually handed off to an AE.'},
  {key:'target_call_rate',label:'Targets / calls',rate:true,description:'Handoffs divided by outbound calls in the week.'},
  {key:'logged_callback_rate',label:'Logged callback rate',rate:true,description:'Inbound calls divided by all logged calls; not official Quo results.'}
 ],
 ae:[
  {key:'targets_qualified',label:'Targets qualified',rate:false,description:'Target qualification events performed by the AE.'},
  {key:'opportunities_created',label:'New opportunities',rate:false,description:'Qualified opportunities created by the AE.'},
  {key:'advances',label:'Advances',rate:false,description:'Meaningful opportunity advances recorded.'},
  {key:'won',label:'Won opportunities',rate:false,description:'Won events recorded by the AE; not financial actuals.'},
  {key:'advance_share',label:'Advance share',rate:true,description:'Advances divided by all advances and continuations.'}
 ]
};
export type GoalValues=Record<string,number|null>;
export interface GoalRevision {id:string;effective_week:string;goals:GoalValues;created_at:string;created_by?:string;author?:string}
export interface GoalConfig {
 role:GoalRole;user_id:string|null;week:string;current_week:string;effective:GoalRevision|null;defaults:GoalValues;
 employees:{id:string;name:string}[];history:GoalRevision[];
}
export interface GoalInput {role:GoalRole;user_id:string|null;week:string;goals:GoalValues;expected:string|null}
export interface GoalCell {actual:number|null;goal:number|null;source:'personal'|'default'|'disabled'|'none'}
export interface ScoreRow {week:string;user_id:string;name:string;is_active:boolean;active_role:boolean;metrics:Record<string,GoalCell>}
export interface ScoreReport {role:GoalRole;scope:Scope;week:string;through:string;current_week:string;weeks:string[];rows:ScoreRow[]}
export interface SnapshotMetrics {
 open_opportunities:number;won_current:number;ongoing_current:number;overdue:number;unscheduled:number;no_advance:number;stale:number;
 needs_counterparty:number;overdue_requirements:number;leadership_needed:number;avg_opportunity_age:number|null;avg_days_since_advance:number|null;
 open_targets:number;target_overdue:number;pending_handoffs:number;
}
export interface SnapshotForecast {
 category:Category;row_count:number;quantity_count:number;revenue_count:number;gp_count:number;weighted_gp_count:number;
 monthly_lbs:number|null;monthly_revenue:number|null;monthly_gp:number|null;weighted_lbs:number|null;weighted_revenue:number|null;weighted_gp:number|null;
}
export interface SnapshotRow {snapshot_on:string;captured_at:string;source:'initial'|'manual'|'scheduled';metrics:SnapshotMetrics;forecast:SnapshotForecast[]}
export interface HistoryReport {start:string;end:string;scope:Scope;first_snapshot:string|null;latest_snapshot:string|null;rows:SnapshotRow[]}
export interface CaptureResult {snapshot_on:string;captured_at:string;source:'manual';rows:number}
const root='/commercial/performance/';
const read=<T,>(p:string,q:Record<string,string>,signal?:AbortSignal)=>salesRequest<T>(root+p+'?'+new URLSearchParams(q).toString(),{signal});
export const performanceApi={
 scorecard:(role:GoalRole,scope:Scope,week:string,signal?:AbortSignal)=>read<ScoreReport>('scorecard',{role,scope,week},signal),
 config:(role:GoalRole,user:string|null,week:string,signal?:AbortSignal)=>read<GoalConfig>('goals',{role,week,...(user?{user_id:user}:{})},signal),
 save:(input:GoalInput)=>salesRequest<GoalRevision>(root+'goals',{method:'POST',body:JSON.stringify(input)}),
 history:(scope:Scope,period:Period,signal?:AbortSignal)=>read<HistoryReport>('history',{scope,...period},signal),
 capture:()=>salesRequest<CaptureResult>(root+'history/capture',{method:'POST',body:'{}'})
};
export const currentMonday=(today:string)=>presetPeriod('this_week',today).start;
export const weekLabel=(week:string)=>shortDate(week)+' – '+shortDate(deltaDate(week,6))+', '+deltaDate(week,6).slice(0,4);
export function weekChoices(today:string,past=52,future=0){
 const monday=currentMonday(today);return Array.from({length:past+future+1},(_,i)=>deltaDate(monday,(future-i)*7));
}
export const metricValue=(metric:GoalMetric,value:number|null)=>metric.rate?(value===null?'—':value.toLocaleString('en-US',{maximumFractionDigits:2})+'%'):integer(value);
export type GoalState='none'|'unmeasured'|'met'|'progress'|'missed';
export function goalState(cell:GoalCell|undefined,inProgress:boolean):GoalState{
 if(!cell||cell.goal===null)return 'none';if(cell.actual===null)return 'unmeasured';if(cell.actual>=cell.goal)return 'met';return inProgress?'progress':'missed';
}
export const goalStateLabels:Record<GoalState,string>={none:'No goal',unmeasured:'No denominator',met:'At goal',progress:'In progress',missed:'Below goal'};
export function progressPercent(cell:GoalCell|undefined){return cell&&cell.goal!==null&&cell.goal>0&&cell.actual!==null?Math.max(0,Math.min(100,cell.actual/cell.goal*100)):null;}
export const owns=(obj:GoalValues,key:string)=>Object.prototype.hasOwnProperty.call(obj,key);
export function validGoal(raw:string,rate:boolean){
 const s=raw.trim();if(!s)return false;
 if(!(rate?/^\d+(\.\d{1,2})?$/:/^\d+$/).test(s))return false;
 const n=Number(s);return Number.isFinite(n)&&n>0&&(rate?n<=100:Number.isInteger(n)&&n<=1000000);
}
export function captureTime(s:string){const dt=new Date(s);return Number.isNaN(dt.getTime())?'—':dt.toLocaleString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',timeZoneName:'short'});}
