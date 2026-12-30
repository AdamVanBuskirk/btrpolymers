import {Router} from 'express';
import {salesDb} from '../middleware/salesAuth';
import {requireCommercialRoleAdmin} from '../middleware/salesCommercialAccess';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';
import {parsePipeline,normalizePipeline} from './commercialLegacyPipeline';
const router=Router();router.use(requireCommercialRoleAdmin);
const today=()=>{const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).split('/');return p[2]+'-'+p[0]+'-'+p[1];};
router.get('/options',async(_req:CommercialRequest,res)=>{try{const {data,error}=await salesDb.from('sales_commercial_opportunity_options').select('id,name').eq('kind','loss').eq('is_active',true).order('name');if(error)throw error;return res.json({reasons:data||[]});}catch{return res.status(503).json({message:'Could not load loss reasons.'});}});
for(const operation of ['preview','apply'])router.post('/'+operation,async(req:CommercialRequest,res)=>{
 const apply=operation==='apply';let rows:ReturnType<typeof parsePipeline>;
 try{rows=parsePipeline(req.body,apply);}catch{return res.status(400).json({message:'Invalid AE import batch. Review the row settings and run preflight.'});}
 const normalized=rows.map(r=>normalizePipeline(r,today()));
 try{const ready=normalized.filter(r=>r.data);let results:Record<string,any>[]=[];
  if(ready.length){const {data,error}=await salesDb.rpc('sales_commercial_import_legacy_pipeline',{p_actor:req.salesUser!.id,p_rows:ready.map(r=>r.data),p_apply:apply});if(error||!Array.isArray(data))throw error||Error('Invalid result');results=data;}
  const map=new Map(results.map(r=>[r.key,r]));return res.json({results:normalized.map(r=>r.error?{key:r.key,status:'review',message:r.error}:map.get(r.key)||{key:r.key,status:'review',message:'Result unavailable; run preflight.'})});
 }catch{return res.status(503).json({message:apply?'Import outcome needs verification. Stop and run preflight again; completed records cannot be duplicated.':'Preflight failed; no writes were made.'});}
});
export default router;
