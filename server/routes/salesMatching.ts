import {Router} from 'express';
import type {Response} from 'express';
import {salesDb} from '../middleware/salesAuth';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';

const router=Router();
const T={streams:'sales_commercial_matching_streams',allocations:'sales_commercial_matching_allocations',history:'sales_commercial_material_allocation_history',settings:'sales_commercial_target_settings',rollup:'sales_commercial_matching_rollup'};
class MatchingError extends Error{
 constructor(public status:number,message:string){super(message);Object.setPrototypeOf(this,MatchingError.prototype);}
}
function handle(fn:(req:CommercialRequest,res:Response)=>Promise<unknown>){
 return async(req:CommercialRequest,res:Response)=>{
  try{actor(req);await fn(req,res);}catch(e){
   if(e instanceof MatchingError)return res.status(e.status).json({message:e.message});
   const err=e as {code?:string;message?:string}|null,code=err?.code;
   if(code==='42501')return res.status(403).json({message:'You must own one of the opportunities or have leadership access.'});
   if(code==='P0002')return res.status(404).json({message:'Material or allocation not found.'});
   if(code==='40001'||code==='40P01'||code==='55P03')return res.status(409).json({message:'The allocation or opportunity changed. Refresh the matching board and try again.'});
   if(code==='23505')return res.status(409).json({message:'An active allocation already exists for these two materials.'});
   if(['23514','23502','23503','22P02','22001'].indexOf(code||'')!==-1){
    const allowed=['Allocation exceeds available supplier or customer pounds','Enter monthly pounds on both opportunities before matching','Explain material compatibility before matching different or unspecified grades',
     'Choose materials on two different opportunities','Choose active supplier and customer materials','Released allocation is read-only','Invalid allocation quantity, status or economics'];
    return res.status(400).json({message:allowed.indexOf(err?.message||'')!==-1?err!.message:'Check allocation details and active account scope.'});
   }
   console.error('Matching API error',code||'unknown');
   return res.status(500).json({message:'Unable to process material matching request.'});
  }
 };
}
function actor(req:CommercialRequest){
 if(!req.salesUser?.is_active||!req.commercialAccess?.can_view_targets)throw new MatchingError(403,'AE or leadership access required.');
 return req.salesUser.id;
}
function uuid(v:unknown,label:string){if(typeof v!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v))throw new MatchingError(400,'Invalid '+label+' ID.');return v.toLowerCase();}
function choice<T extends string>(v:unknown,options:readonly T[],label:string):T{
 if(typeof v!=='string'||options.indexOf(v as T)<0)throw new MatchingError(400,'Invalid '+label+'.');return v as T;
}
function text(v:unknown,max:number,label:string,required=false){if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))throw new MatchingError(400,'Invalid '+label+'.');return v.trim();}
function positive(v:unknown,fallback:number,max:number){if(v===undefined)return fallback;if(typeof v!=='string'||!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<1||Number(v)>max)throw new MatchingError(400,'Invalid page.');return Number(v);}
function version(v:unknown,zero=false){if(typeof v!=='number'||!Number.isSafeInteger(v)||v<(zero?0:1)||v>2147483646)throw new MatchingError(400,'Invalid version.');return v;}
function number(v:unknown,min:number,max:number,label:string,decimals:number,nullable=true){
 if(v===null&&nullable)return null;
 if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||Number(v.toFixed(decimals))!==v)throw new MatchingError(400,'Invalid '+label+'.');return v;
}
function bool(v:unknown){if(typeof v!=='boolean')throw new MatchingError(400,'Invalid warehouse route.');return v;}
function body(v:unknown,allowed:string[]){
 if(!v||typeof v!=='object'||Array.isArray(v))throw new MatchingError(400,'A JSON object is required.');
 const b=v as Record<string,unknown>;if(Object.keys(b).some(k=>allowed.indexOf(k)<0))throw new MatchingError(400,'Unsupported request field.');return b;
}
function search(q:any,v:unknown){
 const term=v===undefined?'':text(v,200,'search');
 return term?q.ilike('search_text','%'+term.replace(/[%_\\]/g,'\\$&')+'%'):q;
}
async function page(req:CommercialRequest,q:any){
 const page=positive(req.query.page,1,100000),page_size=positive(req.query.page_size,25,100),offset=(page-1)*page_size;
 const {data,error,count}=await q.range(offset,offset+page_size-1);if(error)throw error;return {items:data||[],total:count||0,page,page_size};
}
async function one(q:any){const {data,error}=await q.maybeSingle();if(error)throw error;if(!data)throw new MatchingError(404,'Matching record not found.');return data;}
function ownerFilter(q:any,id:string){return q.contains('owner_ids',[id]);}
function opportunityFilter(q:any,id:string){return q.contains('opportunity_ids',[id]);}
function allocationScope(req:CommercialRequest,q:any){
 const scope=choice(req.query.scope||'mine',['mine','team'] as const,'scope');
 if(scope==='team'&&!req.commercialAccess?.can_manage_handoffs)throw new MatchingError(403,'Team allocation access required.');
 return scope==='mine'?ownerFilter(q,actor(req)):q;
}
const streamFields='id,source_material_id,opportunity_id,direction,material,grade_id,grade_name,packaging,quality,monthly_lbs,side_price,needs_counterparty,is_active,average_load_lbs,load_frequency,owner_user_id,owner_name,company_id,company_name,facility_name,city,state_region,opportunity_status,scope_active,opportunity_version,eligible,reserved_lbs,confirmed_lbs,available_lbs';
const allocationFields='id,supplier_material_id,customer_material_id,monthly_lbs,status,buy_price,sell_price,freight_per_lb,through_warehouse,warehouse_per_lb,compatibility_note,notes,release_reason,version,created_at,updated_at,released_at,supplier_opportunity_id,customer_opportunity_id,supplier_owner_id,customer_owner_id,supplier,customer,eligible,monthly_revenue,spread_per_lb,monthly_gp';

// AE team can discover a narrowly projected material directory across
// owners. Detailed contact / qualification / activity access remains scoped.
router.get('/streams',handle(async(req,res)=>{
 const direction=choice(req.query.direction||'supplier',['supplier','customer'] as const,'direction'),
  scope=choice(req.query.scope||'all',['all','mine'] as const,'scope'),
  availability=choice(req.query.availability||'all',['all','available','unknown','reserved'] as const,'availability');
 let q=salesDb.from(T.streams).select(streamFields,{count:'exact'}).eq('direction',direction).eq('eligible',true);
 if(scope==='mine')q=q.eq('owner_user_id',actor(req));
 if(availability==='available')q=q.gt('available_lbs',0);
 if(availability==='unknown')q=q.is('monthly_lbs',null);
 if(availability==='reserved')q=q.gt('reserved_lbs',0);
 if(req.query.opportunity_id!==undefined)q=q.eq('opportunity_id',uuid(req.query.opportunity_id,'opportunity'));
 if(req.query.exclude_opportunity!==undefined)q=q.neq('opportunity_id',uuid(req.query.exclude_opportunity,'opportunity'));
 if(req.query.grade_id!==undefined)q=q.eq('grade_id',uuid(req.query.grade_id,'grade'));
 return res.json(await page(req,search(q,req.query.q).order('company_name').order('material').order('id')));
}));
router.get('/streams/:id',handle(async(req,res)=>{
 const r=await one(salesDb.from(T.streams).select(streamFields).eq('id',uuid(req.params.id,'material')).eq('eligible',true));
 return res.json(r);
}));
router.get('/settings',handle(async(_req,res)=>{
 return res.json(await one(salesDb.from(T.settings).select('target_spread,warehouse_rate').eq('id',true)));
}));
router.get('/summary',handle(async(req,res)=>{
 const scope=choice(req.query.scope||'mine',['mine','team'] as const,'scope');
 if(scope==='team'&&!req.commercialAccess?.can_manage_handoffs)throw new MatchingError(403,'Team allocation access required.');
 let q=salesDb.from(T.rollup).select('active_count,held_count,planned_lbs,confirmed_lbs,priced_count,monthly_gp');
 q=scope==='team'?q.is('owner_user_id',null):q.eq('owner_user_id',actor(req));
 const {data,error}=await q.maybeSingle();if(error)throw error;
 return res.json(data||{active_count:0,held_count:0,planned_lbs:0,confirmed_lbs:0,priced_count:0,monthly_gp:null});
}));
router.get('/allocations',handle(async(req,res)=>{
 const status=choice(req.query.status||'active',['active','planned','confirmed','released','all'] as const,'status');
 let q=allocationScope(req,salesDb.from(T.allocations).select(allocationFields,{count:'exact'}));
 if(status==='active')q=q.neq('status','released');else if(status!=='all')q=q.eq('status',status);
 if(req.query.opportunity_id!==undefined)q=opportunityFilter(q,uuid(req.query.opportunity_id,'opportunity'));
 return res.json(await page(req,search(q,req.query.q).order('updated_at',{ascending:false}).order('id')));
}));
async function visibleAllocation(req:CommercialRequest,id:string){
 return one(allocationScope(req,salesDb.from(T.allocations).select(allocationFields).eq('id',id)));
}
router.get('/allocations/:id',handle(async(req,res)=>res.json(await visibleAllocation(req,uuid(req.params.id,'allocation')))));
router.get('/allocations/:id/history',handle(async(req,res)=>{
 const id=uuid(req.params.id,'allocation');await visibleAllocation(req,id);
 const result=await page(req,salesDb.from(T.history).select('*',{count:'exact'}).eq('allocation_id',id).order('version',{ascending:false}));
 await visibleAllocation(req,id);return res.json(result);
}));
router.post('/allocations',handle(async(req,res)=>{
 const b=body(req.body,['id','action','version','supplier_material_id','customer_material_id','supplier_version','customer_version','monthly_lbs','status','buy_price','sell_price','freight_per_lb','through_warehouse','warehouse_per_lb','compatibility_note','notes','change_note']);
 const action=choice(b.action,['create','update','release'] as const,'action'),v=version(b.version,action==='create');
 if(action==='create'&&v!==0)throw new MatchingError(400,'New allocations must use version zero.');
 const supplier=uuid(b.supplier_material_id,'supplier material'),customer=uuid(b.customer_material_id,'customer material');
 if(supplier===customer)throw new MatchingError(400,'Choose two different materials.');
 const release=action==='release';
 const lbs=release?null:number(b.monthly_lbs,.001,1e9,'monthly pounds',3,false),
  buy=release?null:number(b.buy_price,-100,100,'buy price',6),sell=release?null:number(b.sell_price,-100,100,'sell price',6),
  freight=release?null:number(b.freight_per_lb,0,100,'freight cost',6),through=release?false:bool(b.through_warehouse),
  warehouse=release?0:number(b.warehouse_per_lb,0,100,'warehouse cost',6,false),
  status=release?'released':choice(b.status,['planned','confirmed'] as const,'status');
 if(!through&&warehouse!==0)throw new MatchingError(400,'Direct shipping cannot have a warehouse charge.');
 if(status==='confirmed'&&(buy===null||sell===null||freight===null))throw new MatchingError(400,'Confirmed allocations require buy, sell and freight estimates.');
 const {data,error}=await salesDb.rpc('sales_commercial_save_material_allocation',{
  p_id:uuid(b.id,'allocation'),p_actor:actor(req),p_action:action,p_version:v,p_supplier:supplier,p_customer:customer,
  p_supplier_version:release?null:version(b.supplier_version),p_customer_version:release?null:version(b.customer_version),
  p_monthly_lbs:lbs,p_status:status,p_buy:buy,p_sell:sell,p_freight:freight,p_through_warehouse:through,p_warehouse: warehouse,
  p_compatibility:release?'':text(b.compatibility_note,2000,'compatibility note'),p_notes:release?'':text(b.notes,2000,'notes'),
  p_change_note:text(b.change_note,2000,'change note',true)
 });if(error)throw error;
 return res.status(action==='create'?201:200).json(data);
}));
export default router;
