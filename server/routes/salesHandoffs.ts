import { Router } from 'express';
import type { Response } from 'express';
import { salesDb } from '../middleware/salesAuth';
import {requireCommercialRoleAdmin,requireLeadManager} from '../middleware/salesCommercialAccess';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';

const router=Router();
const T={tiers:'sales_commercial_handoff_tiers',projects:'sales_commercial_prospect_projects',
  links:'sales_commercial_lead_projects',queue:'sales_commercial_prospect_queue',
  directory:'sales_commercial_handoff_directory',leads:'sales_commercial_leads',
  events:'sales_commercial_handoff_events',activities:'sales_commercial_prospect_activity_current'};
type Row=Record<string,any>;
type Input=Record<string,unknown>;
class HandoffError extends Error {
  constructor(public status:number,message:string){super(message);Object.setPrototypeOf(this,HandoffError.prototype);}
}
const routingMessages=['Existing account owner is unavailable','Assigned project is archived','Project AE is unavailable','No active AE is available'];
function handle(fn:(req:CommercialRequest,res:Response)=>Promise<unknown>){
 return async(req:CommercialRequest,res:Response)=>{
  try{await fn(req,res);}catch(e){
   if(e instanceof HandoffError)return res.status(e.status).json({message:e.message});
   const err=e as {code?:string;message?:string}|null, code=err?.code;
   if(code==='P0001'&&routingMessages.indexOf(err?.message||'')!==-1)
    return res.status(409).json({message:err!.message+'. Contact leadership to resolve routing; the lead remains assigned to its BDR.'});
   if(code==='42501')return res.status(403).json({message:'Handoff action not permitted.'});
   if(code==='P0002')return res.status(404).json({message:'Handoff record not found.'});
   if(code==='40001'||code==='40P01'||code==='55P03')return res.status(409).json({message:'The record changed or is busy. Refresh before trying again.'});
   if(code==='23505')return res.status(409).json({message:'This handoff or configuration already exists.'});
   if(['23503','23514','23502','22P02','22001'].indexOf(code||'')!==-1)
    return res.status(400).json({message:'Invalid handoff data, missing exception reason or unavailable assignment. Refresh and check your entries.'});
   console.error('Handoff API error',code||'unknown');
   return res.status(500).json({message:'Unable to process handoff request.'});
  }
 };
}
function actor(req:CommercialRequest){
 if(!req.salesUser?.is_active)throw new HandoffError(403,'Active sales login required.');
 return req.salesUser.id;
}
function uuid(v:unknown,label:string){
 if(typeof v!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))throw new HandoffError(400,'Invalid '+label+' ID.');
 return v.toLowerCase();
}
function optionalId(v:unknown,label:string){return v===null?null:uuid(v,label);}
function input(v:unknown,keys:string[]):Input{
 if(!v||typeof v!=='object'||Array.isArray(v))throw new HandoffError(400,'A JSON object is required.');
 const b=v as Input;if(Object.keys(b).some(k=>keys.indexOf(k)===-1))throw new HandoffError(400,'Unsupported request field.');
 return b;
}
function str(v:unknown,max:number,label:string,required=false){
 if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))throw new HandoffError(400,'Invalid '+label+'.');
 return v.trim();
}
function bool(v:unknown,label:string){if(typeof v!=='boolean')throw new HandoffError(400,'Invalid '+label+'.');return v;}
function int(v:unknown,min:number,max:number,label:string){
 if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)throw new HandoffError(400,'Invalid '+label+'.');return v;
}
function choice<T extends string>(v:unknown,allowed:readonly T[],label:string):T {
 if(typeof v!=='string'||allowed.indexOf(v as T)===-1)throw new HandoffError(400,'Invalid '+label+'.');return v as T;
}
function queryString(v:unknown,max:number){return v===undefined?'':str(v,max,'query');}
function queryInt(v:unknown,fallback:number,max:number){if(v===undefined)return fallback;if(typeof v!=='string'||!/^\d+$/.test(v))throw new HandoffError(400,'Invalid page.');return int(Number(v),1,max,'page');}
function paging(req:CommercialRequest){const page=queryInt(req.query.page,1,100000),page_size=queryInt(req.query.page_size,30,100);return {page,page_size,start:(page-1)*page_size};}
async function list(factory:()=>any):Promise<Row[]>{
 const out:Row[]=[];
 for(let start=0;;start+=500){
  const {data,error}=await factory().range(start,start+499);if(error)throw error;
  out.push(...(data||[]));if((data||[]).length<500)return out;
 }
}
async function one(q:any):Promise<Row|null>{const {data,error}=await q.maybeSingle();if(error)throw error;return data||null;}
async function page(q:any,p:{page:number;page_size:number;start:number}){
 const {data,error,count}=await q.range(p.start,p.start+p.page_size-1);if(error)throw error;
 return {items:data||[],total:count||0,page:p.page,page_size:p.page_size};
}
async function rpc(name:string,args:Row){const {data,error}=await salesDb.rpc(name,args);if(error)throw error;return data;}
async function save(table:string,values:Row,id?:string){
 const row=await one((id?salesDb.from(table).update(values).eq('id',id):salesDb.from(table).insert(values)).select('*'));
 if(!row)throw new HandoffError(404,'Configuration record not found.');return row;
}
async function activeAEs(){
 const [users,roles]=await Promise.all([
  list(()=>salesDb.from('sales_users').select('id,first_name,last_name').eq('is_active',true).order('id')),
  list(()=>salesDb.from('sales_commercial_user_roles').select('user_id').eq('role_code','ae').eq('is_active',true).order('user_id'))
 ]);
 const ids=new Set(roles.map(r=>r.user_id));return users.filter(u=>ids.has(u.id));
}
async function requireAE(user:string){
 if(!(await activeAEs()).some(u=>u.id===user))throw new HandoffError(400,'Select an active AE.');
}
const canManage=(req:CommercialRequest)=>req.commercialAccess?.can_manage_handoffs===true;
const canBDR=(req:CommercialRequest)=>req.commercialAccess?.can_work_prospects===true;
const canTargets=(req:CommercialRequest)=>req.commercialAccess?.can_view_targets===true;
const canTeam=(req:CommercialRequest)=>req.commercialAccess?.can_view_prospect_team===true;
type Scope='sent'|'inbox'|'team';
function scope(req:CommercialRequest):Scope{
 actor(req);
 const s=choice(req.query.scope|| (canTargets(req)?(canManage(req)?'team':'inbox'):'sent'),['sent','inbox','team'] as const,'scope');
 if((s==='sent'&&!canBDR(req))||(s==='inbox'&&!canTargets(req))||(s==='team'&&!canTeam(req)))
  throw new HandoffError(403,'Handoff workspace access required.');
 return s;
}
function scoped(req:CommercialRequest,q:any,s:Scope){
 return s==='sent'?q.eq('bdr_user_id',actor(req)):s==='inbox'?q.eq('owner_user_id',actor(req)):q;
}
async function getScoped(req:CommercialRequest,id:string,s:Scope){
 const row=await one(scoped(req,salesDb.from(T.directory).select('*').eq('id',id),s));
 if(!row)throw new HandoffError(404,'Handoff not found in this workspace.');return row;
}
async function projectFor(lead:string){
 const link=await one(salesDb.from(T.links).select('project_id').eq('lead_id',lead));
 return link?one(salesDb.from(T.projects).select('id,name,description,route_mode,requesting_ae_id,is_active').eq('id',link.project_id)):null;
}
async function tiers(active:boolean){
 return list(()=>{let q=salesDb.from(T.tiers).select('*');if(active)q=q.eq('is_active',true);return q.order('sort_order').order('id');});
}
const safeList='id,lead_id,company_name,facility_name,city,state_region,bdr_name,owner_name,owner_user_id,bdr_user_id,tier_name,project_name,route_reason,qualification_complete,warm_transfer,appointment_set,status,created_at,target_id,owner_eligible';

// Admin quality tier catalog.
router.get('/config/tiers',requireCommercialRoleAdmin,handle(async(_req,res)=>res.json(await tiers(false))));
function tierValues(v:unknown){
 const b=input(v,['name','description','sort_order','is_active']);
 return {name:str(b.name,100,'tier name',true),description:str(b.description,2000,'description'),
   sort_order:int(b.sort_order,0,100000,'sort order'),is_active:bool(b.is_active,'active')};
}
router.post('/config/tiers',requireCommercialRoleAdmin,handle(async(req,res)=>res.status(201).json(await save(T.tiers,tierValues(req.body)))));
router.patch('/config/tiers/:id',requireCommercialRoleAdmin,handle(async(req,res)=>res.json(await save(T.tiers,tierValues(req.body),uuid(req.params.id,'tier')))));

// Leadership / Demand Generation project administration. Routing
// projects must specify an active AE or use the independent tier rotation.
router.get('/projects',requireLeadManager,handle(async(_req,res)=>{
 const [projects,aes]=await Promise.all([list(()=>salesDb.from(T.projects).select('*').order('name').order('id')),activeAEs()]);
 return res.json({projects,aes});
}));
async function projectValues(v:unknown){
 const b=input(v,['name','description','route_mode','requesting_ae_id','is_active']);
 const route_mode=choice(b.route_mode,['requesting_ae','round_robin'] as const,'routing mode');
 const requesting_ae_id=optionalId(b.requesting_ae_id,'AE'),is_active=bool(b.is_active,'active');
 if((route_mode==='requesting_ae')!==!!requesting_ae_id)throw new HandoffError(400,'Select an AE only for requester routing.');
 if(requesting_ae_id&&is_active)await requireAE(requesting_ae_id);
 return {name:str(b.name,150,'project name',true),description:str(b.description,2000,'description'),route_mode,requesting_ae_id,is_active};
}
router.post('/projects',requireLeadManager,handle(async(req,res)=>res.status(201).json(await save(T.projects,{...await projectValues(req.body),created_by:actor(req)}))));
router.patch('/projects/:id',requireLeadManager,handle(async(req,res)=>res.json(await save(T.projects,await projectValues(req.body),uuid(req.params.id,'project')))));
router.get('/lead-project/:leadId',requireLeadManager,handle(async(req,res)=>{
 const leadId=uuid(req.params.leadId,'lead');
 const lead=await one(salesDb.from(T.leads).select('id,status,version').eq('id',leadId));
 if(!lead)throw new HandoffError(404,'Lead not found.');
 const [project,projects]=await Promise.all([projectFor(leadId),list(()=>salesDb.from(T.projects).select('id,name,description,route_mode,is_active').eq('is_active',true).order('name').order('id'))]);
 return res.json({project,projects});
}));
router.put('/lead-project/:leadId',requireLeadManager,handle(async(req,res)=>{
 const b=input(req.body,['version','project_id']);
 return res.json(await rpc('sales_commercial_set_lead_project',{p_lead:uuid(req.params.leadId,'lead'),p_actor:actor(req),
   p_version:int(b.version,1,2147483646,'version'),p_project:optionalId(b.project_id,'project')}));
}));

// The BDR cannot select an AE or project on the submission form.
router.get('/intake/:leadId',handle(async(req,res)=>{
 if(!canBDR(req))throw new HandoffError(403,'BDR access required.');
 const id=uuid(req.params.leadId,'lead'),user=actor(req);
 const load=()=>one(salesDb.from(T.queue).select('id,assignment_id,version,qualification_revision').eq('id',id).eq('assigned_bdr_id',user));
 const row=await load();if(!row)throw new HandoffError(404,'Prospect not assigned to you.');
 const [quality,project]=await Promise.all([tiers(true),projectFor(id)]);
 const current=await load();
 if(!current||current.assignment_id!==row.assignment_id||current.version!==row.version||current.qualification_revision!==row.qualification_revision)throw new HandoffError(409,'Prospect changed. Refresh before transferring.');
 return res.json({tiers:quality,project});
}));
router.post('/submit/:leadId',handle(async(req,res)=>{
 if(!canBDR(req))throw new HandoffError(403,'BDR access required.');
 const b=input(req.body,['request_id','assignment_id','lead_version','qualification_revision','tier_id','warm_transfer','appointment_set','appointment_details','notes','exception_reason']);
 const appointment=bool(b.appointment_set,'appointment'),details=str(b.appointment_details,1000,'appointment details',appointment);
 if(!appointment&&details)throw new HandoffError(400,'Appointment details require an appointment.');
 const warm=bool(b.warm_transfer,'warm transfer');
 const exception=str(b.exception_reason,2000,'exception reason',!appointment&&!warm);
 const result=await rpc('sales_commercial_submit_handoff',{
  p_request:uuid(b.request_id,'request'),p_lead:uuid(req.params.leadId,'lead'),p_actor:actor(req),p_assignment:uuid(b.assignment_id,'assignment'),
  p_lead_version:int(b.lead_version,1,2147483646,'lead version'),p_qualification_revision:int(b.qualification_revision,0,2147483646,'qualification revision'),
  p_tier:uuid(b.tier_id,'quality tier'),p_warm:warm,p_appointment:appointment,p_appointment_details:details,p_notes:str(b.notes,10000,'notes'),p_exception:exception
 });
 return res.status(201).json({id:result.id,route_reason:result.route_reason,owner_user_id:result.owner_user_id});
}));

router.get('/queue',handle(async(req,res)=>{
 const s=scope(req),p=paging(req),status=choice(req.query.status||'all',['all','pending','target','closed'] as const,'status');
 const q=queryString(req.query.q,200);
 let query=scoped(req,salesDb.from(T.directory).select(safeList,{count:'exact'}),s);
 if(status!=='all')query=query.eq('status',status);
 if(q)query=query.ilike('search_text','%'+q.replace(/[\\%_]/g,'\\$&')+'%');
 return res.json(await page(query.order('created_at',{ascending:false}).order('id'),p));
}));
router.get('/:id/activities',handle(async(req,res)=>{
 const s=scope(req),id=uuid(req.params.id,'handoff'),record=await getScoped(req,id,s);
 const result=await page(salesDb.from(T.activities).select('id,channel,occurred_at,disposition_name,notes,revision,next_call_on').eq('lead_id',record.lead_id)
  .order('occurred_at',{ascending:false}).order('id'),paging(req));
 await getScoped(req,id,s);return res.json(result);
}));
router.get('/:id',handle(async(req,res)=>{
 const s=scope(req),id=uuid(req.params.id,'handoff'),record=await getScoped(req,id,s);
 const [events,aes]=await Promise.all([
  list(()=>salesDb.from(T.events).select('*').eq('handoff_id',id).order('version',{ascending:false})),
  canManage(req)&&s!=='sent'&&record.status==='pending'?activeAEs():Promise.resolve([])
 ]);
 const current=await getScoped(req,id,s);
 if(current.version!==record.version)throw new HandoffError(409,'Handoff changed. Refresh.');
 // BDR sees their submitted details and status, not private AE notes.
 if(s==='sent'){delete current.resolution_note;}
 return res.json({handoff:current,events:s==='sent'?events.filter(e=>e.event_type==='routed'):events,aes,
   can_resolve:s!=='sent'&&canTargets(req)&&current.status==='pending'&&current.owner_user_id===actor(req)&&current.owner_eligible,
   can_reassign:s!=='sent'&&canManage(req)&&current.status==='pending'});
}));
router.post('/:id/action',handle(async(req,res)=>{
 const b=input(req.body,['version','action','note','recipient_id']);
 const action=choice(b.action,['create_target','close','reassign'] as const,'action');
 if(action==='reassign'?!canManage(req):!canTargets(req))throw new HandoffError(403,'Action not permitted.');
 const recipient=optionalId(b.recipient_id,'recipient');
 if((action==='reassign')!==!!recipient)throw new HandoffError(400,'Select an AE only for reassignment.');
 const id=uuid(req.params.id,'handoff');
 // Resolve permissions again transactionally in the database.
 const s:Scope=action==='reassign'?'team':'inbox';
 await getScoped(req,id,s);
 return res.json(await rpc('sales_commercial_resolve_handoff',{
  p_id:id,p_actor:actor(req),p_version:int(b.version,1,2147483646,'version'),p_action:action,
  p_note:str(b.note,2000,'reason',action!=='create_target'),p_recipient:recipient
 }));
}));
router.use((_req,res)=>res.status(404).json({message:'Handoff API route not found.'}));
export default router;
