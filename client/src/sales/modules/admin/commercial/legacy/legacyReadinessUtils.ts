import type {ReviewRow} from './legacyReview';
import {csvCell,locationLabel} from './legacyCsv';
export type SourceReference={kind:string;worksheet:string;filename:string;record:number;digest:string};
export type ImportAudit={id:string;category:'bdr'|'ae';source:SourceReference;attached:SourceReference[];account_id:string|null;company:string;facility:string;record_kind:string;record_id:string;imported_status:string;current_status:string;imported_owner_id:string|null;current_owner_id:string|null;owner_name:string;imported_at:string;snapshot_on:string;issues:string[];changes:string[]};
export type ReadinessResponse={checked_at:string;imports:ImportAudit[]};
export type SourceStatus='verified'|'attached'|'import_issue'|'changed'|'ambiguous'|'existing_scope'|'unreviewed'|'deferred'|'excluded'|'pending_import'|'evidence_pending';
export type SourceAudit={key:string;row:ReviewRow;status:SourceStatus;message:string;record:ImportAudit|null;matchedReference:string|null};
export const statusLabels:Record<SourceStatus,string>={verified:'Import verified',attached:'Evidence attached',import_issue:'Imported · review',changed:'Source changed',ambiguous:'Ambiguous source',existing_scope:'Existing scope',unreviewed:'Not reviewed',deferred:'Deferred',excluded:'Excluded',pending_import:'Pending import',evidence_pending:'Evidence not attached'};
export const isResolved=(status:SourceStatus)=>['verified','attached','excluded'].includes(status);
const sheet=(kind:string,label:string)=>JSON.stringify([kind,label.trim().toLowerCase()]);
const identity=(ref:SourceReference)=>sheet(ref.kind,ref.worksheet)+'|'+ref.digest;
const slot=(ref:SourceReference)=>sheet(ref.kind,ref.worksheet)+'|'+ref.record;
type Hit={record:ImportAudit;reference:SourceReference;id:string;evidence:boolean};
const add=<T,>(map:Map<string,T[]>,k:string,x:T)=>{const list=map.get(k)||[];list.push(x);map.set(k,list);};
export async function sourceDigests(rows:ReviewRow[]):Promise<Record<string,string>>{
 if(!window.crypto?.subtle)throw new Error('Source verification requires HTTPS or localhost. The saved import inventory is still available.');
 const out:Record<string,string>={};
 // Bound simultaneous hashing work; raw source data never leaves the browser.
 for(let i=0;i<rows.length;i+=50)await Promise.all(rows.slice(i,i+50).map(async v=>{
  const bytes=new TextEncoder().encode(JSON.stringify(v.row.raw.map(c=>[c.header,c.value])));
  const digest=await window.crypto.subtle.digest('SHA-256',bytes);
  out[v.row.key]=Array.from(new Uint8Array(digest),b=>('0'+b.toString(16)).slice(-2)).join('');
 }));
 return out;
}
export function compareSources(rows:ReviewRow[],digests:Record<string,string>,imports:ImportAudit[]):SourceAudit[]{
 const exact=new Map<string,Hit[]>(),positions=new Map<string,Hit[]>(),scope=new Map<string,ImportAudit[]>(),sourceCounts=new Map<string,number>();
 function index(record:ImportAudit,reference:SourceReference,evidence:boolean,i:number){
  const hit={record,reference,evidence,id:record.id+':'+(evidence?'evidence:'+i:'primary')};
  add(exact,identity(reference),hit);add(positions,slot(reference),hit);
 }
 imports.forEach(r=>{index(r,r.source,false,0);r.attached.forEach((e,i)=>index(r,e,true,i));if(r.account_id)add(scope,r.account_id,r);});
 const refs=rows.map(v=>({kind:v.row.kind,worksheet:v.source.label,filename:v.source.filename,record:v.row.record,digest:digests[v.row.key]}));
 rows.forEach((v,i)=>{if(!refs[i].digest)throw new Error('Incomplete source verification. Refresh report.');if(v.decision!=='exclude'||!v.note.trim()){const k=identity(refs[i]);sourceCounts.set(k,(sourceCounts.get(k)||0)+1);}});
 return rows.map((row,i)=>{
  const ref=refs[i],same=(exact.get(identity(ref))||[]).filter(h=>h.evidence===row.row.accountEvidenceOnly),sourceCount=sourceCounts.get(identity(ref))||0;
  const result=(status:SourceStatus,message:string,record:ImportAudit|null=null,matchedReference:string|null=null):SourceAudit=>({key:row.row.key,row,status,message,record,matchedReference});
  if(row.decision==='exclude'&&row.note.trim()&&sourceCount>0)return result('excluded','Reviewed duplicate excluded; another source row retains the matching content.');
  if(same.length>1||sourceCount>1)return result('ambiguous','Identical source content occurs more than once. Resolve duplicates rather than counting one saved record twice.');
  if(same.length===1){
   const h=same[0],r=h.record;
   if(row.decision==='exclude'||row.decision==='defer')return result('import_issue','Saved snapshot exists, but the current review says exclude or defer. Review the discrepancy; no record was removed.',r,h.id);
   if(r.issues.length)return result('import_issue',r.issues.join(' | '),r,h.id);
   if(!h.evidence&&row.decision==='keep'&&row.ownerId&&r.current_owner_id&&row.ownerId!==r.current_owner_id)return result('import_issue','Proposed and current owner differ. Verify whether live ownership or the source review should change.',r,h.id);
   const moved=h.reference.record!==ref.record||h.reference.filename!==ref.filename;
   return result(h.evidence?'attached':'verified',(h.evidence?'Exact source cells retained on a reviewed AE snapshot.':'Exact source cells retained in the saved import.')+(moved?' Source position or filename changed.':'')+(r.changes.length?' '+r.changes.join(' '):''),r,h.id);
  }
  if(row.decision==='exclude')return row.note.trim()?result('excluded','Explicitly excluded with reviewer explanation.'):result('unreviewed','Add an explanation for the exclusion in reconciliation.');
  if(row.decision==='defer')return result('deferred',row.note.trim()?'Deferred for manual reconciliation.':'Add a reviewer explanation and resolve before cutover.');
  const atPosition=positions.get(slot(ref))||[];
  if(atPosition.length)return result('changed','A snapshot occupies this worksheet position with different source cells or evidence type; inspect before importing.',atPosition.length===1?atPosition[0].record:null);
  const existing=row.match.account_id?scope.get(row.match.account_id)||[]:[];
  if(existing.length||row.match.lead||row.match.pipeline.length)return result('existing_scope','Existing commercial records or imports are present at this scope; no exact source verification. Reconcile without duplicate outreach.',existing.length===1?existing[0]:null);
  if(row.decision==='unreviewed')return result('unreviewed','Choose a review decision in reconciliation.');
  if(row.row.accountEvidenceOnly)return result('evidence_pending','Evidence was kept but not found attached to an imported AE record.');
  if(row.match.archived)return result('existing_scope','Existing scope is archived. Review before importing.');
  return result('pending_import','Kept for migration; no exact saved source snapshot found. Use the controlled import and preflight.');
 });
}
export function auditExport(rows:SourceAudit[],imports:ImportAudit[],checkedAt:string,cutoff:string){
 const header=['Report section','Checked at','Workbook snapshot selected','Company','Facility','Source worksheet','CSV file','CSV record','Source type','Decision','Result','Imported snapshot','Imported status','Current status','Current owner','Account ID','Record type','Record ID','Issues / result','Changes','Reviewer note'];
 const data=rows.map(x=>{const v=x.row,r=x.record;return ['Source',checkedAt,cutoff,v.row.company,locationLabel(v.row),v.source.label,v.source.filename,v.row.record,v.row.kind,v.decision,statusLabels[x.status],r?.snapshot_on,r?.imported_status,r?.current_status,r?.owner_name,r?.account_id,r?.record_kind,r?.record_id,x.message,r?.changes.join(' | '),v.note];});
 const inventory=imports.map(r=>['Saved import',checkedAt,cutoff,r.company,r.facility,r.source.worksheet,r.source.filename,r.source.record,r.source.kind,'',r.issues.length?'Review':'No audit flags',r.snapshot_on,r.imported_status,r.current_status,r.owner_name,r.account_id,r.record_kind,r.record_id,r.issues.join(' | '),r.changes.join(' | '),'']);
 return [header,...data,...inventory].map(r=>r.map(csvCell).join(',')).join('\r\n');
}
