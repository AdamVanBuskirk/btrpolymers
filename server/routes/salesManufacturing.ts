import { randomUUID } from 'crypto';
import { Router, Response, raw } from 'express';
import { salesDb, requireIdentity, requireSalesUser, requireSalesAdmin } from '../middleware/salesAuth';
const router = Router();
export const adminManufacturingRouter = Router();
router.use(requireIdentity, requireSalesUser);
adminManufacturingRouter.use(requireSalesAdmin); // mounted behind identity and active-user middleware
for (const r of [router, adminManufacturingRouter]) r.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
// Explicit resource and writable-column allowlists. Never accept arbitrary table names.
const specs: Record<string,{table:string; keys:string[]; fields:string[]; remove:boolean}> = {};
function spec(resource:string, table:string, keys:string, fields:string, remove=false){specs[resource]={table:'sales_'+table,keys:keys.split(' '),fields:fields.split(' '),remove};}
spec('processes','manufacturing_processes','id','code name overview equipment finished_products scrap_generation purchasing_notes selling_notes quality_notes qualification_notes sort_order is_active');
spec('process-attributes','manufacturing_process_attributes','process_id attribute_value_id','process_id attribute_value_id',true);
spec('process-grades','manufacturing_process_grades','process_id grade_id','process_id grade_id notes',true);
spec('questions','manufacturing_process_questions','id','process_id side question rationale sort_order is_active',true);
spec('scrap-streams','scrap_streams','id','process_id code name description generation_notes quality_notes handling_notes sort_order is_active');
spec('scrap-grades','scrap_stream_grades','scrap_stream_id grade_id','scrap_stream_id grade_id notes',true);
spec('scrap-forms','scrap_stream_forms','scrap_stream_id attribute_value_id','scrap_stream_id attribute_value_id',true);
spec('applications','end_applications','id','code name description destination_process_id is_active sort_order');
spec('selling-streams','selling_streams','id','scrap_stream_id grade_id application_id code name buyer_type processing_notes commercial_notes validation_status validation_notes validated_at is_active sort_order');
spec('requirements','selling_stream_requirements','id','selling_stream_id category requirement notes sort_order',true);
spec('pricing-links','selling_stream_pricing_profiles','selling_stream_id pricing_profile_id','selling_stream_id pricing_profile_id',true);
spec('media','manufacturing_media','id','process_id scrap_stream_id media_type subject_type external_url caption alt_text provenance source_url credit license_notes is_active sort_order',true);
spec('terms','industry_terms','id','term definition is_active');
spec('process-terms','manufacturing_process_terms','process_id term_id','process_id term_id',true);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function fail(res:Response,e:any){console.error('Manufacturing API:',e);const status=e?.code==='23505'?409:['23503','23514','23502','22P02','22007','22008','22003'].includes(e?.code)?400:500;return res.status(status).json({message:status===409?'Duplicate record.':status===400?'Invalid data or relationship.':'Unable to process manufacturing request.'});}
async function rows(table:string,keys:string[],fields='*'){const result:any[]=[];for(let i=0;;i+=200){let q=salesDb.from(table).select(fields);for(const k of keys)q=q.order(k);const {data,error}=await q.range(i,i+199);if(error)throw error;result.push(...(data||[]));if(!data||data.length<200)return result;}}
async function catalog(admin:boolean){
 const entries=await Promise.all(Object.entries(specs).map(async ([k,s])=>[k,await rows(s.table,s.keys)] as const));
 const c:Record<string,any[]>=Object.fromEntries(entries);
 const [grades,families,values,groups,pricing]=await Promise.all([
 rows('sales_material_grades',['id'],'id,family_id,name,is_active'),rows('sales_material_families',['id'],'id,name,is_active'),rows('sales_material_attribute_values',['id'],'id,attribute_group_id,name,is_active'),rows('sales_material_attribute_groups',['id'],'id,name,code,is_active'),rows('sales_pricing_profiles',['id'],'id,grade_id,name,is_active')]);
 const ids=(a:any[])=>new Set(a.map(x=>x.id));
 if(!admin){
 const active=(a:any[])=>a.filter(x=>x.is_active);
 const f=ids(active(families)),g=ids(active(grades).filter(x=>f.has(x.family_id))),ag=ids(active(groups)),v=ids(active(values).filter(x=>ag.has(x.attribute_group_id)));
 c.processes=active(c.processes);const p=ids(c.processes);
 c['scrap-streams']=active(c['scrap-streams']).filter(x=>p.has(x.process_id));const s=ids(c['scrap-streams']);
 c.applications=active(c.applications).filter(x=>!x.destination_process_id||p.has(x.destination_process_id));const a=ids(c.applications);
 c['scrap-grades']=c['scrap-grades'].filter(x=>s.has(x.scrap_stream_id)&&g.has(x.grade_id));
 c['selling-streams']=active(c['selling-streams']).filter(x=>s.has(x.scrap_stream_id)&&g.has(x.grade_id)&&a.has(x.application_id)).map(({validation_notes, ...x})=>x);const ss=ids(c['selling-streams']);
 c['process-attributes']=c['process-attributes'].filter(x=>p.has(x.process_id)&&v.has(x.attribute_value_id));
 c['process-grades']=c['process-grades'].filter(x=>p.has(x.process_id)&&g.has(x.grade_id));
 c.questions=active(c.questions).filter(x=>p.has(x.process_id));
 c['scrap-forms']=c['scrap-forms'].filter(x=>s.has(x.scrap_stream_id)&&v.has(x.attribute_value_id));
 c.requirements=c.requirements.filter(x=>ss.has(x.selling_stream_id));
 c['pricing-links']=c['pricing-links'].filter(x=>ss.has(x.selling_stream_id)&&pricing.some(y=>y.id===x.pricing_profile_id&&y.is_active&&g.has(y.grade_id)));
 c.media=active(c.media).filter(x=>x.process_id?p.has(x.process_id):s.has(x.scrap_stream_id));
 c.terms=active(c.terms);const t=ids(c.terms);c['process-terms']=c['process-terms'].filter(x=>p.has(x.process_id)&&t.has(x.term_id));
 c.grades=grades.filter(x=>g.has(x.id));c.families=families.filter(x=>f.has(x.id));c.attribute_values=values.filter(x=>v.has(x.id));c.attribute_groups=groups.filter(x=>ag.has(x.id));c.pricing_profiles=pricing.filter(x=>x.is_active&&g.has(x.grade_id));
 }else{Object.assign(c,{grades,families,attribute_values:values,attribute_groups:groups,pricing_profiles:pricing});}
 c.media=await Promise.all(c.media.map(async ({storage_path,...x})=>{
 const signed=storage_path?await bucket.createSignedUrl(storage_path,900):null;
 return {...x,...(admin?{storage_path}:{}),signed_url:signed?.data?.signedUrl??x.external_url??null};
 }));
 for(const a of Object.values(c))a.sort((x,y)=>(x.sort_order??0)-(y.sort_order??0)||String(x.name??x.term??'').localeCompare(String(y.name??y.term??'')));
 return c;
}
for(const [r,admin] of [[router,false],[adminManufacturingRouter,true]] as const){
 r.get('/catalog',async(_req,res)=>{try{res.json(await catalog(admin));}catch(e){fail(res,e);}});
 r.get('/processes/:id',async(req,res)=>{try{if(!uuid(req.params.id))return res.status(400).json({message:'Invalid ID.'});const c=await catalog(admin);const process=c.processes.find(x=>x.id===req.params.id);if(!process)return res.status(404).json({message:'Process not found.'});const scrap=c['scrap-streams'].filter(x=>x.process_id===process.id);res.json({...process,questions:c.questions.filter(x=>x.process_id===process.id),scrap_streams:scrap,grades:c['process-grades'].filter(x=>x.process_id===process.id),media:c.media.filter(x=>x.process_id===process.id),terms:c.terms.filter(x=>c['process-terms'].some(y=>y.process_id===process.id&&y.term_id===x.id)),selling_streams:c['selling-streams'].filter(x=>scrap.some(y=>y.id===x.scrap_stream_id))});}catch(e){fail(res,e);}});
}
function input(s:typeof specs[string],body:any,patch:boolean){if(!body||typeof body!=='object'||Array.isArray(body))return null;const out:Record<string,any>={};for(const [k,v] of Object.entries(body)){if(!s.fields.includes(k)||(patch&&s.keys.includes(k)))return null;if(k.endsWith('_id')){if(v===null&&['destination_process_id','process_id','scrap_stream_id'].includes(k)){}else if(!uuid(v))return null;}else if(k==='is_active'){if(typeof v!=='boolean')return null;}else if(k==='sort_order'){if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>2147483647)return null;}else if(v===null&&['validated_at','external_url','source_url'].includes(k)){}else if(typeof v!=='string'||v.length>20000)return null;out[k]=v;}return Object.keys(out).length?out:null;}
function resource(k:string){return Object.prototype.hasOwnProperty.call(specs,k)?specs[k]:undefined;}
const bucket=salesDb.storage.from('sales-manufacturing-media');
const imageTypes:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const imageLimit=10*1024*1024;
function imageSignature(b:Buffer,mime:string){
 return mime==='image/jpeg'?b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255:
 mime==='image/png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
 mime==='image/webp'?b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP':false;
}
adminManufacturingRouter.post('/media/upload',raw({type:Object.keys(imageTypes),limit:imageLimit}),async(req,res)=>{try{
 const mime=(req.get('content-type')||'').split(';')[0].trim().toLowerCase();
 const {parent_type,parent_id,subject_type,provenance,caption='',alt_text='',source_url,credit='',license_notes=''}=req.query;
 const b=req.body;
 if(!['process','scrap'].includes(String(parent_type))||!uuid(parent_id)||!Object.prototype.hasOwnProperty.call(imageTypes,mime)||!Buffer.isBuffer(b)||b.length>imageLimit||!imageSignature(b,mime))return res.status(400).json({message:'Invalid parent or image.'});
 const record=input(specs.media,{[parent_type==='process'?'process_id':'scrap_stream_id']:parent_id,media_type:'image',subject_type,provenance,caption,alt_text,source_url:source_url??null,credit,license_notes,is_active:true},false);
 if(!record||!['equipment','finished_product','scrap','diagram','other'].includes(record.subject_type)||!['btr_original','original_illustration','licensed','external_reference'].includes(record.provenance))return res.status(400).json({message:'Invalid media metadata.'});
 if(record.source_url){try{const u=new URL(record.source_url);if(u.protocol!=='https:'||u.username||u.password)throw Error();}catch{return res.status(400).json({message:'Source URL must be HTTPS.'});}}
 if(['licensed','external_reference'].includes(record.provenance)&&(!record.source_url||!record.license_notes.trim()))return res.status(400).json({message:'Source and license notes required.'});
 const {data:parent,error:pe}=await salesDb.from(parent_type==='process'?'sales_manufacturing_processes':'sales_scrap_streams').select('id').eq('id',parent_id).maybeSingle();if(pe)throw pe;if(!parent)return res.status(404).json({message:'Parent not found.'});
 const id=randomUUID(),path=`${parent_type}/${parent_id}/${id}.${imageTypes[mime]}`;
 const uploaded=await bucket.upload(path,b,{contentType:mime,upsert:false});if(uploaded.error)throw uploaded.error;
 const saved=await salesDb.from(specs.media.table).insert({...record,id,storage_path:path}).select('*').single();
 if(saved.error){const cleanup=await bucket.remove([path]);if(cleanup.error)console.error('Manufacturing orphan',path,cleanup.error);throw saved.error;}
 const signed=await bucket.createSignedUrl(path,900);return res.status(201).json({...saved.data,signed_url:signed.data?.signedUrl??null});
 }catch(e){return fail(res,e);}});
adminManufacturingRouter.post('/:resource',async(req,res)=>{try{const s=resource(req.params.resource);if(!s)return res.status(404).end();const b=input(s,req.body,false);if(!b)return res.status(400).json({message:'Invalid fields.'});const {data,error}=await salesDb.from(s.table).insert(b).select('*').single();if(error)throw error;res.status(201).json(data);}catch(e){fail(res,e);}});
adminManufacturingRouter.patch('/:resource/:key',async(req,res)=>{try{const s=resource(req.params.resource);if(!s)return res.status(404).end();const keys=req.params.key.split(',');const b=input(s,req.body,true);if(!b||keys.length!==s.keys.length||!keys.every(uuid))return res.status(400).json({message:'Invalid fields or key.'});let q=salesDb.from(s.table).update(b);s.keys.forEach((k,i)=>{q=q.eq(k,keys[i]);});const {data,error}=await q.select('*').maybeSingle();if(error)throw error;if(!data)return res.status(404).end();res.json(data);}catch(e){fail(res,e);}});
adminManufacturingRouter.delete('/:resource/:key',async(req,res)=>{try{const s=resource(req.params.resource);if(!s)return res.status(404).end();if(!s.remove)return res.status(405).json({message:'Deactivate this record instead.'});const keys=req.params.key.split(',');if(keys.length!==s.keys.length||!keys.every(uuid))return res.status(400).json({message:'Invalid key.'});let storagePath:string|null=null;if(req.params.resource==='media'){const found=await salesDb.from(s.table).select('storage_path').eq('id',keys[0]).maybeSingle();if(found.error)throw found.error;storagePath=found.data?.storage_path??null;}let q=salesDb.from(s.table).delete();s.keys.forEach((k,i)=>{q=q.eq(k,keys[i]);});const {data,error}=await q.select(s.keys.join(',')).maybeSingle();if(error)throw error;if(!data)return res.status(404).end();if(storagePath){const removed=await bucket.remove([storagePath]);if(removed.error)console.error('Manufacturing orphan',storagePath,removed.error);}res.status(204).end();}catch(e){fail(res,e);}});
export default router;
