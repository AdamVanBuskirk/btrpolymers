// Existing authenticated read APIs only: no new database objects or write calls.
import {prospectsApi} from '../commercial/prospects/prospectApi';
import {handoffApi} from '../commercial/handoffs/handoffApi';
import {targetsApi} from '../commercial/targets/targetsApi';
import type {Target} from '../commercial/targets/targetsApi';
import {opportunityApi} from '../commercial/opportunities/opportunityApi';
import type {WorkScope} from '../commercial/workspaceNavigation';
const params=(scope:WorkScope,values:Record<string,string>)=>new URLSearchParams({scope,page:'1',...values});
export const loadProspecting=(scope:WorkScope,signal:AbortSignal)=>prospectsApi.queue(params(scope,{due:'due',page_size:'6'}),signal);
export const loadHandoffs=(scope:WorkScope,signal:AbortSignal)=>handoffApi.queue(new URLSearchParams({scope:scope==='team'?'team':'inbox',status:'pending',page:'1',page_size:'4'}),signal);
export function firstDue<T extends {id:string}>(overdue:T[],today:T[],max=4):T[]{
 if(max<=0)return [];
 const seen=new Set<string>(),rows:T[]=[];
 for(const row of overdue.concat(today)){
  if(seen.has(row.id))continue;
  seen.add(row.id);rows.push(row);
  if(rows.length>=max)break;
 }
 return rows;
}
export async function loadTargets(scope:WorkScope,signal:AbortSignal){
 const fetch=(due:string,n:number)=>targetsApi.queue('target',params(scope,{status:'open',due,page_size:String(n)}).toString(),signal);
 const [all,overdue,today]=await Promise.all([fetch('all',1),fetch('overdue',4),fetch('today',4)]);
 return {all:all.total,overdue:overdue.total,today:today.total,rows:firstDue(overdue.items,today.items) as Target[]};
}
export async function loadOpportunities(scope:WorkScope,signal:AbortSignal){
 const fetch=(status:string,due:string,need:string,n:number)=>opportunityApi.queue(params(scope,{status,due,need,page_size:String(n)}).toString(),signal);
 const [open,overdue,today,missing]=await Promise.all([fetch('open','all','all',1),fetch('all','overdue','all',4),fetch('all','today','all',4),fetch('open','all','counterparty',1)]);
 return {open:open.total,overdue:overdue.total,today:today.total,missing:missing.total,rows:firstDue(overdue.items,today.items)};
}
