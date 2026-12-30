import type {Decision,Direction,LegacyRow,Source} from './legacyCsv';
import {csvCell,normalize,roleOf,locationLabel} from './legacyCsv';
export type Employee={id:string;name:string;roles:string[]};
export type Match={
 key:string;comparison_key:string;kind:'new_company'|'company_ambiguous'|'unresolved_location'|'facility_ambiguous'|'new_facility'|'facility_match'|'corporate_match';
 company_id:string|null;facility_id:string|null;account_id:string|null;matched_company:string;matched_facility:string;match_count:number;archived:boolean;
 account_owner_id:string|null;corporate_owner_id:string|null;lead:{id:string;status:string;assigned_bdr_id:string|null}|null;
 pipeline:{id:string;kind:'handoff'|'target'|'opportunity';status:string;owner_user_id:string}[];notes:string[];
};
export type Result={results:Match[];employees:Employee[];checked_at:string};
export type Choice={ownerId?:string;direction?:Direction;decision?:Decision;note?:string};
export type ReviewRow={row:LegacyRow;source:Source;match:Match;ownerId:string;direction:Direction;decision:Decision;note:string;issues:string[];groupSize:number;relatedEvidence:number;category:'review'|'candidate'|'evidence'};
export const matchLabels:Record<Match['kind'],string>={new_company:'No exact company match',company_ambiguous:'Ambiguous company',unresolved_location:'Unresolved location',facility_ambiguous:'Ambiguous facility',new_facility:'No exact facility match',facility_match:'Existing facility',corporate_match:'Corporate scope'};
function groupKey(r:LegacyRow,m:Match){
 if(!r.company)return 'missing:'+r.key;
 if(m.account_id)return 'a:'+m.account_id;
 if(m.facility_id)return 'f:'+m.facility_id;
 if(m.kind==='corporate_match'&&m.company_id)return 'c:'+m.company_id;
 const loc=normalize(locationLabel(r));
 // Location normalization is deliberately conservative; other possible
 // company aliases or spelling variants are a human reconciliation step.
 return 's:'+(m.comparison_key||normalize(r.company)+'|'+loc.replace(/\s*,\s*/g,','));
}
export function reviewRows(sources:Source[],result:Result,choices:Record<string,Choice>):ReviewRow[]{
 const matches=new Map(result.results.map(m=>[m.key,m]));
 const siblings=new Map<string,{count:number;evidence:number}>();
 for(const source of sources)for(const r of source.rows){
  const m=matches.get(r.key);if(!m)continue;
  const k=groupKey(r,m),counts=siblings.get(k)||{count:0,evidence:0};
  if(r.accountEvidenceOnly)counts.evidence++;else counts.count++;
  siblings.set(k,counts);
 }
 const out:ReviewRow[]=[];
 for(const source of sources)for(const row of source.rows){
  const match=matches.get(row.key);if(!match)continue;
  const c=choices[row.key]||{},role=roleOf(row.kind),ownerId=c.ownerId===undefined?source.ownerId:c.ownerId,
   direction=row.direction||(c.direction===undefined?source.direction:c.direction),group=siblings.get(groupKey(row,match))||{count:0,evidence:0};
  const issues=row.warnings.concat(match.notes);
  if(!row.accountEvidenceOnly){
   if(!ownerId||!result.employees.some(e=>e.id===ownerId&&e.roles.indexOf(role)!==-1))issues.push('Select an active '+role.toUpperCase()+' owner.');
   if(!direction)issues.push('Specify supplier/customer direction; not inferred from price fields.');
   if(direction==='both')issues.push('Confirm each material stream direction separately.');
   if(match.account_owner_id&&match.account_owner_id!==ownerId)issues.push('Proposed owner conflicts with existing account ownership.');
   if(match.corporate_owner_id&&match.corporate_owner_id!==ownerId)issues.push('Existing corporate owner differs; check ownership precedence.');
   if(match.lead?.assigned_bdr_id&&match.lead.assigned_bdr_id!==ownerId&&role==='bdr')issues.push('Existing lead is assigned to a different BDR.');
   if(group.count>1)issues.push(group.count+' source rows share this scope. Reconcile sides, materials and stages as one relationship, not separate outreach.');
  }
  if(group.evidence&&!row.accountEvidenceOnly)issues.push(group.evidence+' related BDR handoff evidence row(s); review attribution.');
  const category=row.accountEvidenceOnly?'evidence':issues.length?'review':'candidate';
  out.push({row,source,match,ownerId,direction,decision:c.decision||'unreviewed',note:c.note||'',issues,groupSize:group.count,relatedEvidence:group.evidence,category});
 }
 return out;
}
export function reviewExport(rows:ReviewRow[],employees:Employee[],asOf:string,checkedAt:string){
 const names=new Map(employees.map(e=>[e.id,e.name]));
 const header=['Source worksheet','Source CSV','Source record','Snapshot as-of','Preview checked at','Company','City','State','Source facility/location','Legacy source owner','Legacy priority','Legacy progress','Legacy disposition','Legacy stage','Proposed type','Material','Legacy volume','Load frequency','Load weight','Legacy date','Follow-up','Legacy opportunity type','Legacy grade','60-day probability raw','Buy price raw','Freight or Freight/WH raw','Sell price raw','Last advance','Last advance date','First load','Legacy status date','Desired advance','Main phone','Contact','Contact phone','Contact email','Notes','Evidence only','Match status','Company ID','Facility ID','Account ID','Matched company','Matched facility','Existing account owner ID','Existing corporate owner ID','Lead ID','Lead status','Assigned BDR ID','Existing pipeline JSON','Related source rows','Related evidence rows','Proposed owner ID','Proposed owner name','Proposed direction','Review category','Review issues','Review decision','Reviewer notes','Original cells JSON'];
 const data=rows.map(v=>{const r=v.row,m=v.match;return [v.source.label,v.source.filename,r.record,asOf,checkedAt,r.company,r.city,r.state,r.location,r.sourceOwner,r.priority,r.progress,r.disposition,r.stage,r.proposed,r.material,r.volume,r.loadFrequency,r.loadWeight,r.date,r.followUp,r.opportunityType,r.grade,r.probability,r.buy,r.freight,r.sell,r.lastAdvance,r.lastAdvanceDate,r.firstLoad,r.statusDate,r.nextAdvance,r.mainPhone,r.contact,r.contactPhone,r.contactEmail,r.notes,r.accountEvidenceOnly?'yes':'no',matchLabels[m.kind],m.company_id,m.facility_id,m.account_id,m.matched_company,m.matched_facility,m.account_owner_id,m.corporate_owner_id,m.lead?.id,m.lead?.status,m.lead?.assigned_bdr_id,JSON.stringify(m.pipeline),v.groupSize,v.relatedEvidence,v.ownerId,names.get(v.ownerId)||'',v.direction,v.category,v.issues.join(' | '),v.decision,v.note,JSON.stringify(r.raw)];});
 return [header,...data].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
