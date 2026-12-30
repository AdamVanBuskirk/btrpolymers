import {Router} from 'express';
import type {Response} from 'express';
import {salesDb} from '../middleware/salesAuth';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';

const router=Router();
type Area='prospecting'|'sales'|'forecast';
class AnalyticsError extends Error{
 constructor(public status:number,message:string){super(message);Object.setPrototypeOf(this,AnalyticsError.prototype);}
}
function actor(req:CommercialRequest){if(!req.salesUser?.is_active)throw new AnalyticsError(403,'Active sales login required.');return req.salesUser.id;}
function choice<T extends string>(v:unknown,a:readonly T[],field:string):T{
 if(typeof v!=='string'||a.indexOf(v as T)<0)throw new AnalyticsError(400,'Invalid '+field+'.');return v as T;
}
function scope(req:CommercialRequest,area:Area){
 actor(req);const p=req.commercialAccess,team=area==='prospecting'?!!p?.can_view_prospect_team:!!p?.can_manage_handoffs;
 const mine=area==='prospecting'?!!p?.can_work_prospects||team:!!p?.can_view_targets;
 if(!mine)throw new AnalyticsError(403,'Analytics access required.');
 const result=choice(req.query.scope??(team?'team':'mine'),['mine','team'] as const,'scope');
 if(result==='team'&&!team)throw new AnalyticsError(403,'Team analytics access required.');return result;
}
function date(v:unknown,label:string){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.slice(0,4)==='0000'||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new AnalyticsError(400,'Invalid '+label+'.');return v;
}
function todayET(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const field=(name:string)=>parts.find(x=>x.type===name)?.value||'';return field('year')+'-'+field('month')+'-'+field('day');}
function period(req:CommercialRequest){
 const today=todayET(),end=date(req.query.end??today,'end date'),start=date(req.query.start??new Date(Date.parse(end)-6*86400000).toISOString().slice(0,10),'start date');
 if(start>end||end>today||Date.parse(end)-Date.parse(start)>365*86400000)throw new AnalyticsError(400,'Choose a reporting period of up to 366 days through today.');
 return {p_start:start,p_end:end};
}
function integer(v:unknown,fallback:number,max:number,label:string){
 if(v===undefined)return fallback;
 if(typeof v!=='string'||!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<1||Number(v)>max)throw new AnalyticsError(400,'Invalid '+label+'.');return Number(v);
}
function handle(fn:(req:CommercialRequest,res:Response)=>Promise<unknown>){
 return async(req:CommercialRequest,res:Response)=>{
  try{await fn(req,res);}catch(e){
   if(e instanceof AnalyticsError)return res.status(e.status).json({message:e.message});
   const code=(e as {code?:string}|null)?.code;
   if(code==='42501')return res.status(403).json({message:'Analytics access denied.'});
   if(code==='23514'||code==='22007'||code==='22008'||code==='22P02')return res.status(400).json({message:'Invalid reporting period or filter.'});
   console.error('Commercial analytics error',code||'unknown');
   return res.status(500).json({message:'Unable to load commercial analytics. Verify that migration 030 is installed.'});
  }
 };
}
async function rpc(name:string,args:Record<string,unknown>){
 const {data,error}=await salesDb.rpc(name,args);if(error)throw error;if(!data)throw new AnalyticsError(500,'Analytics returned no results.');return data;
}
router.get('/prospecting',handle(async(req,res)=>{
 const p_scope=scope(req,'prospecting');
 return res.json(await rpc('sales_commercial_prospecting_analytics',{p_actor:actor(req),p_scope,...period(req)}));
}));
router.get('/sales',handle(async(req,res)=>{
 const p_scope=scope(req,'sales'),p_stale_days=integer(req.query.stale_days,7,365,'staleness threshold'),
  p_attention=choice(req.query.attention??'attention',['attention','all','overdue','stale','no_advance','counterparty','leadership','requirements','unscheduled'] as const,'review filter'),
  p_page=integer(req.query.page,1,100000,'page');
 return res.json(await rpc('sales_commercial_sales_analytics',{p_actor:actor(req),p_scope,...period(req),p_stale_days,p_attention,p_page}));
}));
router.get('/forecast',handle(async(req,res)=>{
 const p_scope=scope(req,'forecast'),p_category=choice(req.query.category??'matched',['matched','unreserved_supply','unreserved_demand'] as const,'forecast category'),p_page=integer(req.query.page,1,100000,'page');
 return res.json(await rpc('sales_commercial_forecast_analytics',{p_actor:actor(req),p_scope,p_category,p_page}));
}));
export default router;
