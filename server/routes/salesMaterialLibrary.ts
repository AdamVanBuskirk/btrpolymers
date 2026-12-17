import { Router, Response } from 'express';
import { salesDb, requireIdentity, requireSalesUser } from '../middleware/salesAuth';

const router = Router();
router.use(requireIdentity, requireSalesUser);
router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function viewingUrl(row:any):Promise<string|null>{
 if(row.external_url)return row.external_url;
 if(!row.storage_path)return null;
 const signed=await salesDb.storage.from('sales-material-media').createSignedUrl(row.storage_path,900);
 return signed.data?.signedUrl??null;
}
const prefix = 'sales_material_';
// Explicit paging avoids PostgREST's default 1000-row truncation.
async function rows(table:string, fields:string, filters:Record<string,string|boolean>={}) {
  const result: any[] = [];
  for(let offset=0;;offset+=200){
    let q=salesDb.from(prefix+table).select(fields);
    for(const [key,value] of Object.entries(filters)) q=q.eq(key,value);
    if(table==='example_attributes') q=q.order('attribute_value_id').order('example_id'); else q=q.order('id');
    const {data,error}=await q.range(offset,offset+199);
    if(error) throw error;
    result.push(...(data||[]));
    if(!data || data.length<200) return result;
  }
}
function fail(res:Response,e:unknown){console.error('Material library:',e);res.status(500).json({message:'Unable to load material library.'});}
const taxonomyFields='id,code,name,description,sort_order';
const exampleFields='id,grade_id,supplier_id,sales_suppliers(name),title,description,sort_order,identification_confidence';
const sort=(a:any,b:any)=>a.sort_order-b.sort_order || String(a.name||a.title||'').localeCompare(String(b.name||b.title||''));
async function taxonomy(){
 const [families,allGrades]=await Promise.all([rows('families',taxonomyFields,{is_active:true}),rows('grades',taxonomyFields+',family_id',{is_active:true})]);
 const ids=new Set(families.map(f=>f.id));
 return {families:families.sort(sort),grades:allGrades.filter(g=>ids.has(g.family_id)).sort(sort)};
}
async function examples(gradeId?:string){return rows('examples',exampleFields,{is_active:true,status:'published',...(gradeId?{grade_id:gradeId}:{})});}
async function knowledge(key:'family_id'|'grade_id',id:string){
 const [sections,content]=await Promise.all([rows('knowledge_sections','id,code,name,applies_to,sort_order',{is_active:true}),rows('knowledge_content','id,section_id,content',{[key]:id,status:'published'})]);
 const scope=key==='family_id'?'family':'grade';
 return sections.filter(s=>s.applies_to==='both'||s.applies_to===scope).sort(sort).flatMap(s=>{const c=content.find(c=>c.section_id===s.id);return c?[{...s,content:c.content}]:[];});
}
async function observations(key:'grade_id'|'example_id',id:string){
 const [defs,obs]=await Promise.all([rows('identification_definitions','id,code,name,category,unit,input_type,sort_order',{is_active:true}),rows('identification_observations','id,definition_id,value,source_type,source_reference,notes',{[key]:id,status:'published'})]);
 return defs.sort(sort).flatMap(d=>{const o=obs.find(o=>o.definition_id===d.id);return o?[{...d,observation:o}]:[];});
}
// Only enrich examples already authorized by the taxonomy and publication checks.
async function enrichExamples(items:any[]){
 const ids=new Set(items.map(e=>e.id));
 const [groups,values,links,media]=await Promise.all([
  rows('attribute_groups','id,name,sort_order',{is_active:true}),
  rows('attribute_values','id,attribute_group_id,name,sort_order',{is_active:true}),
  rows('example_attributes','example_id,attribute_value_id'),
  rows('example_media','id,example_id,storage_path,external_url,caption,sort_order,is_primary',{media_type:'image'})
 ]);
 const groupIds=new Set(groups.map(g=>g.id));
 const activeValues=values.filter(v=>groupIds.has(v.attribute_group_id));
 const valueMap=new Map(activeValues.map(v=>[v.id,v]));
 const selected=new Map<string,Set<string>>();
 for(const l of links){if(!ids.has(l.example_id)||!valueMap.has(l.attribute_value_id))continue;let set=selected.get(l.example_id);if(!set){set=new Set();selected.set(l.example_id,set);}set.add(l.attribute_value_id);}
 const photos=new Map<string,any>();
 for(const m of media.sort((a,b)=>Number(b.is_primary)-Number(a.is_primary)||sort(a,b)||a.id.localeCompare(b.id))){if(ids.has(m.example_id)&&!photos.has(m.example_id))photos.set(m.example_id,m);}
 const enriched: (any & {attribute_value_ids:string[]})[]=[];
 // Limit concurrent storage requests; no storage paths are returned.
 for(let i=0;i<items.length;i+=12){enriched.push(...await Promise.all(items.slice(i,i+12).map(async e=>{
  const m=photos.get(e.id);let thumbnail_url:string|null=null;
  if(m)thumbnail_url=await viewingUrl(m);
  const attribute_value_ids=Array.from(selected.get(e.id)||[]);
  const {sales_suppliers,...safe}=e;return {...safe,supplier_name:sales_suppliers?.name??null,thumbnail_url,thumbnail_caption:m?.caption||'',attribute_value_ids,attribute_labels:attribute_value_ids.map(id=>valueMap.get(id)?.name||'')};
 })));}
 const used=new Set(enriched.flatMap(e=>e.attribute_value_ids));
 return {examples:enriched,attribute_groups:groups.sort(sort).map(g=>({...g,values:activeValues.filter(v=>v.attribute_group_id===g.id&&used.has(v.id)).sort(sort)})).filter(g=>g.values.length)};
}
router.get('/',async(_req,res)=>{try{
 const t=await taxonomy();const ids=new Set(t.grades.map(g=>g.id));
 res.json({...t,...await enrichExamples((await examples()).filter(e=>ids.has(e.grade_id)).sort(sort))});
}catch(e){fail(res,e);}});
router.get('/families/:id',async(req,res)=>{try{
 if(!uuid.test(req.params.id))return res.status(400).json({message:'Invalid family ID.'});
 const t=await taxonomy();const family=t.families.find(f=>f.id===req.params.id);if(!family)return res.status(404).json({message:'Family not found.'});
 const grades=t.grades.filter(g=>g.family_id===family.id);
 const [k,published]=await Promise.all([knowledge('family_id',family.id),rows('examples','id,grade_id,supplier_id',{is_active:true,status:'published'})]);
 const counts=new Map<string,number>();
 for(const e of published) counts.set(e.grade_id,(counts.get(e.grade_id)||0)+1);
 res.json({family,grades:grades.map(g=>({...g,example_count:counts.get(g.id)||0,supplier_count:new Set(published.filter(e=>e.grade_id===g.id&&e.supplier_id).map(e=>e.supplier_id)).size})),knowledge:k});
}catch(e){fail(res,e);}});
router.get('/grades/:id',async(req,res)=>{try{
 if(!uuid.test(req.params.id))return res.status(400).json({message:'Invalid grade ID.'});
 const t=await taxonomy();const grade=t.grades.find(g=>g.id===req.params.id);if(!grade)return res.status(404).json({message:'Grade not found.'});
 const [k,o,e]=await Promise.all([knowledge('grade_id',grade.id),observations('grade_id',grade.id),examples(grade.id)]);
 res.json({grade,family:t.families.find(f=>f.id===grade.family_id),knowledge:k,observations:o,...await enrichExamples(e.sort(sort))});
}catch(e){fail(res,e);}});
router.get('/examples/:id',async(req,res)=>{try{
 if(!uuid.test(req.params.id))return res.status(400).json({message:'Invalid example ID.'});
 const t=await taxonomy();
 const [example]=await rows('examples',exampleFields+',identification_notes,purchasing_notes,selling_notes,quality_notes,identification_evidence',{id:req.params.id,is_active:true,status:'published'});
 const grade=t.grades.find(g=>g.id===example?.grade_id);if(!example||!grade)return res.status(404).json({message:'Example not found.'});
 const [links,groups,values,media,o]=await Promise.all([
 rows('example_attributes','attribute_value_id',{example_id:example.id}),
 rows('attribute_groups','id,name,sort_order',{is_active:true}),
 rows('attribute_values','id,attribute_group_id,name,sort_order',{is_active:true}),
 rows('example_media','id,storage_path,external_url,embed_provider,media_type,mime_type,caption,sort_order,is_primary',{example_id:example.id}),observations('example_id',example.id)]);
 const selected=new Set(links.map(l=>l.attribute_value_id));
 const attributes=groups.sort(sort).map(g=>({...g,values:values.filter(v=>v.attribute_group_id===g.id&&selected.has(v.id)).sort(sort)})).filter(g=>g.values.length);
 const signed=await Promise.all(media.sort(sort).map(async m=>{const {storage_path,external_url,...metadata}=m;return {...metadata,signed_url:await viewingUrl(m)};}));
 const {sales_suppliers,...safe}=example;res.json({example:{...safe,supplier_name:sales_suppliers?.name??null},grade,family:t.families.find(f=>f.id===grade.family_id),attributes,media:signed,observations:o});
}catch(e){fail(res,e);}});
export default router;
