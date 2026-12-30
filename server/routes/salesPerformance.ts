import {Router} from 'express';
import type {Response} from 'express';
import {salesDb} from '../middleware/salesAuth';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';

const router=Router();
type Role='bdr'|'ae';
type Scope='mine'|'team';
const goalKeys:Record<Role,Record<string,boolean>>={
 bdr:{outbound_calls:false,decision_makers_confirmed:false,targets_identified:false,target_call_rate:true,logged_callback_rate:true},
 ae:{targets_qualified:false,opportunities_created:false,advances:false,won:false,advance_share:true}
};
class PerformanceError extends Error{
 constructor(public status:number,message:string){super(message);Object.setPrototypeOf(this,PerformanceError.prototype);}
}
function actor(req:CommercialRequest){if(!req.salesUser?.is_active)throw new PerformanceError(403,'Active sales login required.');return req.salesUser.id;}
function admin(req:CommercialRequest){
 const id=actor(req);if(req.salesUser?.role!=='admin'||!req.commercialAccess?.can_manage_roles)throw new PerformanceError(403,'Administrator access required.');return id;
}
function manager(req:CommercialRequest){const id=actor(req);if(!req.commercialAccess?.can_manage_handoffs)throw new PerformanceError(403,'Sales leadership access required.');return id;}
function role(v:unknown):Role{if(v!=='bdr'&&v!=='ae')throw new PerformanceError(400,'Invalid commercial role.');return v;}
function scope(req:CommercialRequest,r:Role):Scope{
 actor(req);const p=req.commercialAccess,team=r==='bdr'?!!p?.can_view_prospect_team:!!p?.can_manage_handoffs;
 const mine=r==='bdr'?!!p?.can_work_prospects||team:!!p?.can_view_targets;
 if(!mine)throw new PerformanceError(403,'Performance reporting access required.');
 const v=req.query.scope??(team?'team':'mine');if(v!=='mine'&&v!=='team')throw new PerformanceError(400,'Invalid reporting scope.');
 if(v==='team'&&!team)throw new PerformanceError(403,'Team reporting access required.');return v;
}
function date(v:unknown,label:string){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.slice(0,4)==='0000'||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new PerformanceError(400,'Invalid '+label+'.');return v;
}
function todayET(){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const field=(name:string)=>parts.find(x=>x.type===name)?.value||'';return field('year')+'-'+field('month')+'-'+field('day');
}
const ms=86400000;
function mondayET(){const t=Date.parse(todayET()),day=new Date(t).getUTCDay();return new Date(t-((day+6)%7)*ms).toISOString().slice(0,10);}
function week(v:unknown,mode:'report'|'config'|'save'){
 const current=mondayET(),d=date(v??current,'effective week'),offset=(Date.parse(d)-Date.parse(current))/ms;
 if(new Date(d).getUTCDay()!==1||offset< (mode==='save'?0:-364)||offset>(mode==='report'?0:364))
  throw new PerformanceError(400,mode==='save'?'Choose this Monday or a future Monday within 52 weeks.':'Choose a valid reporting Monday.');
 return d;
}
function period(req:CommercialRequest){
 const today=todayET(),end=date(req.query.end??today,'end date'),start=date(req.query.start??new Date(Date.parse(end)-29*ms).toISOString().slice(0,10),'start date');
 if(start>end||end>today||Date.parse(end)-Date.parse(start)>365*ms)throw new PerformanceError(400,'Choose up to 366 days through today.');
 return {p_start:start,p_end:end};
}
function uuid(v:unknown,label:string):string{
 if(typeof v!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v))throw new PerformanceError(400,'Invalid '+label+'.');return v;
}
function optionalUser(v:unknown){return v===null||v===undefined?null:uuid(v,'employee');}
function record(v:unknown,label:string):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v))throw new PerformanceError(400,'Invalid '+label+'.');return v as Record<string,unknown>;
}
function body(v:unknown,keys:string[]){
 const x=record(v,'request');if(Object.keys(x).some(k=>keys.indexOf(k)===-1))throw new PerformanceError(400,'Unexpected request field.');return x;
}
function goals(v:unknown,r:Role,user:string|null){
 const x=record(v,'goals'),out:Record<string,number|null>={};
 for(const k of Object.keys(x)){
  if(!Object.prototype.hasOwnProperty.call(goalKeys[r],k))throw new PerformanceError(400,'Unknown KPI.');
  const n=x[k],rate=goalKeys[r][k];
  if(n===null&&user){out[k]=null;continue;}
  if(typeof n!=='number'||!Number.isFinite(n)||n<=0||(rate?(n>100||Math.abs(n*100-Math.round(n*100))>1e-7):(!Number.isInteger(n)||n>1000000)))
   throw new PerformanceError(400,'Enter a positive whole count or percentage up to 100 (two decimals).');
  out[k]=n;
 }
 return out;
}
function handle(fn:(req:CommercialRequest,res:Response)=>Promise<unknown>){
 return async(req:CommercialRequest,res:Response)=>{
  try{await fn(req,res);}catch(e){
   if(e instanceof PerformanceError)return res.status(e.status).json({message:e.message});
   const code=(e as {code?:string}|null)?.code;
   if(code==='42501')return res.status(403).json({message:'Performance reporting access denied.'});
   if(code==='40001'||code==='23505')return res.status(409).json({message:'The goal or reporting day changed. Refresh and try again.'});
   if(code==='23514'||code==='22007'||code==='22008'||code==='22P02')return res.status(400).json({message:'Invalid goal, employee or reporting period.'});
   console.error('Commercial performance error',code||'unknown');
   return res.status(500).json({message:'Unable to complete performance request. Verify migration 031 is installed.'});
  }
 };
}
async function rpc(name:string,args:Record<string,unknown>){
 const {data,error}=await salesDb.rpc(name,args);if(error)throw error;if(!data)throw new PerformanceError(500,'Performance report returned no results.');return data;
}
router.get('/scorecard',handle(async(req,res)=>{
 const p_actor=actor(req),p_role=role(req.query.role),p_scope=scope(req,p_role),p_week=week(req.query.week,'report');
 return res.json(await rpc('sales_commercial_weekly_scorecard',{p_actor,p_role,p_scope,p_week}));
}));
router.get('/goals',handle(async(req,res)=>{
 const p_actor=admin(req),p_role=role(req.query.role),p_user=optionalUser(req.query.user_id),p_week=week(req.query.week,'config');
 return res.json(await rpc('sales_commercial_goal_config',{p_actor,p_role,p_user,p_week}));
}));
router.post('/goals',handle(async(req,res)=>{
 const p_actor=admin(req),b=body(req.body,['role','user_id','week','goals','expected']);
 if(typeof b.week!=='string')throw new PerformanceError(400,'An effective week is required.');
 const p_role=role(b.role),p_user=optionalUser(b.user_id),p_week=week(b.week,'save');
 if(!Object.prototype.hasOwnProperty.call(b,'expected'))throw new PerformanceError(400,'Missing expected goal revision.');
 const p_expected=b.expected===null?null:uuid(b.expected,'goal revision'),p_goals=goals(b.goals,p_role,p_user);
 return res.status(201).json(await rpc('sales_commercial_save_goals',{p_actor,p_role,p_user,p_week,p_goals,p_expected}));
}));
router.get('/history',handle(async(req,res)=>{
 const p_actor=actor(req),p_scope=scope(req,'ae');
 return res.json(await rpc('sales_commercial_pipeline_history',{p_actor,p_scope,...period(req)}));
}));
router.post('/history/capture',handle(async(req,res)=>{
 const p_actor=manager(req);
 return res.json(await rpc('sales_commercial_capture_pipeline_manual',{p_actor}));
}));
export default router;
