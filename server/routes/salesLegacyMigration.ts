import {Router} from 'express';
import type {Response} from 'express';
import {salesDb} from '../middleware/salesAuth';
import {requireCommercialRoleAdmin} from '../middleware/salesCommercialAccess';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';
import {reconcile} from './commercialLegacyMatch';
import {buildReadiness,projectProspect,projectPipeline} from './commercialLegacyReadiness';
import legacyProspectImport from './salesLegacyProspectImport';
import legacyPipelineImport from './salesLegacyPipelineImport';
import type {Directory,MatchInput,Employee} from './commercialLegacyMatch';

const router=Router();
// Although Phase 7A is read-only, only a platform administrator may
// access the cross-owner reconciliation directory.
router.use(requireCommercialRoleAdmin);
router.use('/prospects',legacyProspectImport);
router.use('/pipeline',legacyPipelineImport);
const MAX_ROWS=5000, PAGE=500, MAX_DIRECTORY=50000;
type Row=Record<string,any>;
function parse(value:unknown):MatchInput[]{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1||!Array.isArray((value as Row).rows))throw new Error('invalid');
 const rows=(value as Row).rows as unknown[];
 if(!rows.length||rows.length>MAX_ROWS)throw new Error('invalid');
 const keys=new Set<string>();
 return rows.map(v=>{
  if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('invalid');
  const x=v as Row,fields=['key','company','city','state','location'];
  if(Object.keys(x).length!==fields.length||fields.some(f=>typeof x[f]!=='string'||x[f].length>(f==='key'?100:300)))throw new Error('invalid');
  if(!/^[A-Za-z0-9:_-]+$/.test(x.key)||keys.has(x.key))throw new Error('invalid');
  keys.add(x.key);
  return {key:x.key,company:x.company.trim(),city:x.city.trim(),state:x.state.trim(),location:x.location.trim()};
 });
}
async function readAll(table:string,columns:string,order:string[],filter?:(q:any)=>any,project?:(r:Row)=>Row,pageSize=PAGE,limit=MAX_DIRECTORY):Promise<Row[]>{
 const out:Row[]=[];
 let expected:number|null=null;
 while(out.length<=limit){
  let q=salesDb.from(table).select(columns,{count:'exact'});
  if(filter)q=filter(q);
  for(const field of order)q=q.order(field,{ascending:true});
  const {data,error,count}=await q.range(out.length,out.length+pageSize-1);
  if(error)throw error;
  if(typeof count!=='number'||count>limit)throw new Error('Directory exceeds preview limit or count unavailable');
  if(expected!==null&&expected!==count)throw new Error('Directory changed during preview');
  expected=count;
  const rows=data||[];
  if(out.length+rows.length>expected||(!rows.length&&out.length!==expected))throw new Error('Incomplete directory');
  out.push(...(project?rows.map(project):rows));
  if(out.length===expected)return out;
 }
 throw new Error('Directory exceeds preview limit');
}
async function directory():Promise<Directory>{
 // Do not load notes, phone, email or source files. All DB operations
 // are explicit SELECTs using the same admin gate as Commercial Roles.
 const [companies,facilities,accounts,owners,leads,handoffs,targets,opportunities,users,roles]=await Promise.all([
  readAll('sales_commercial_companies','id,name,is_active',['id']),
  readAll('sales_commercial_facilities','id,company_id,name,city,state_region,country_code,is_active',['id']),
  readAll('sales_commercial_accounts','id,company_id,facility_id,is_active',['id']),
  readAll('sales_commercial_account_ownership','account_id,owner_user_id',['account_id'],q=>q.is('ended_at',null)),
  readAll('sales_commercial_leads','id,account_id,status,assigned_bdr_id',['id']),
  readAll('sales_commercial_handoffs','id,account_id,status,owner_user_id',['id']),
  readAll('sales_commercial_targets','id,account_id,status,owner_user_id',['id']),
  readAll('sales_commercial_opportunities','id,account_id,status,owner_user_id',['id']),
  readAll('sales_users','id,first_name,last_name,is_active',['id']),
  readAll('sales_commercial_user_roles','user_id,role_code',['user_id','role_code'],q=>q.eq('is_active',true)),
 ]);
 const roleMap=new Map<string,string[]>();
 for(const r of roles){const list=roleMap.get(r.user_id)||[];list.push(r.role_code);roleMap.set(r.user_id,list);}
 const employees:Employee[]=users.filter(u=>u.is_active).map(u=>({id:u.id,name:[u.first_name,u.last_name].filter(Boolean).join(' ')||'Unnamed employee',roles:roleMap.get(u.id)||[]})).filter(u=>u.roles.some(r=>r==='ae'||r==='bdr')).sort((a,b)=>a.name.localeCompare(b.name));
 return {companies,facilities,accounts,owners,leads,handoffs,targets,opportunities,employees} as Directory;
}
// Admin only; bounded, paginated, read-only audit. Raw cells are hashed
// before accumulating the result, and no source content is returned.
router.get('/readiness',async(_req:CommercialRequest,res:Response)=>{
 try{
  const [d,prospects,pipeline,targets,opportunities,targetEvents,oppEvents,queue]=await Promise.all([
   directory(),
   readAll('sales_commercial_legacy_prospect_snapshots','lead_id,source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_status,imported_owner_id,imported_at,milestone_rank,raw_cells',['lead_id'],undefined,projectProspect,25,5000),
   readAll('sales_commercial_legacy_pipeline_snapshots','account_id,target_id,opportunity_id,source_kind,source_worksheet,source_filename,source_record,snapshot_on,imported_owner_id,imported_at,reviewed_settings,raw_cells,bdr_evidence',['account_id'],undefined,projectPipeline,25,5000),
   readAll('sales_commercial_targets','id,account_id,status,owner_user_id,next_followup_on',['id']),
   readAll('sales_commercial_opportunities','id,account_id,status,owner_user_id,next_followup_on,first_load_on,lost_at,loss_reason_id',['id']),
   readAll('sales_commercial_target_events','id,target_id,version,event_type',['id'],q=>q.in('version',[1,2])),
   readAll('sales_commercial_opportunity_events','id,opportunity_id,version,event_type',['id'],q=>q.eq('version',1)),
   readAll('sales_commercial_prospect_queue','id,next_call_on,highest_milestone',['id']),
  ]);
  return res.json({checked_at:new Date().toISOString(),imports:buildReadiness(d,prospects,pipeline,targets,opportunities,targetEvents,oppEvents,queue)});
 }catch{
  return res.status(503).json({message:'Unable to verify migration inventory. No records were changed. Refresh or check migrations 032 and 033.'});
 }
});
router.post('/preview',async(req:CommercialRequest,res:Response)=>{
 let rows:MatchInput[];
 try{rows=parse(req.body);}catch{return res.status(400).json({message:'Provide 1–5,000 unique rows with valid company and location fields.'});}
 try{
  const d=await directory();
  return res.json({results:reconcile(rows,d),employees:d.employees,checked_at:new Date().toISOString()});
 }catch{
  // No workbook data or sensitive database error details in logs.
  return res.status(503).json({message:'Unable to complete the reconciliation. No records were written. Try again or contact an administrator.'});
 }
});
export default router;
