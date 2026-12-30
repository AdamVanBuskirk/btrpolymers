import {Router} from 'express';
import {salesDb} from '../middleware/salesAuth';
import {requireCommercialRoleAdmin} from '../middleware/salesCommercialAccess';
import type {CommercialRequest} from '../middleware/salesCommercialAccess';
import {parseRequests,normalizeLegacy} from './commercialLegacyProspects';
const router=Router();
router.use(requireCommercialRoleAdmin);
const today=()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).split('/');return parts[2]+'-'+parts[0]+'-'+parts[1];};
router.get('/options',async(_req:CommercialRequest,res)=>{
 try{const {data,error}=await salesDb.from('sales_commercial_lead_reasons').select('id,name,disposition').eq('is_active',true).order('name');if(error)throw error;return res.json({reasons:data||[]});}
 catch{return res.status(503).json({message:'Unable to load import reasons.'});}
});
for(const operation of ['preview','apply'])router.post('/'+operation,async(req:CommercialRequest,res)=>{
 const apply=operation==='apply';
 let rows:ReturnType<typeof parseRequests>;
 try{rows=parseRequests(req.body,apply);}catch{return res.status(400).json({message:'Invalid import batch. Check the worksheet, settings and preview.'});}
 const normalized=rows.map(r=>normalizeLegacy(r,today()));
 try{
  const ready=normalized.filter(r=>r.data);
  let dbResults:Record<string,any>[]=[];
  if(ready.length){
   const {data,error}=await salesDb.rpc('sales_commercial_import_legacy_prospects',{p_actor:req.salesUser!.id,p_rows:ready.map(r=>r.data),p_apply:apply});
   if(error||!Array.isArray(data))throw error||new Error('Invalid import result');
   dbResults=data;
  }
  const map=new Map(dbResults.map(r=>[r.key,r]));
  return res.json({results:normalized.map(r=>r.error?{key:r.key,status:'review',message:r.error}:map.get(r.key)||{key:r.key,status:'review',message:'Result unavailable; preview again.'})});
 }catch{
  return res.status(503).json({message:apply?'Import outcome needs verification. Stop and preview again; completed rows cannot be duplicated.':'Unable to complete import preflight. No records were changed.'});
 }
});
export default router;
