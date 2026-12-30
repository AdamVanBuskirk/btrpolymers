// Read-only projection of legacy source snapshots. Never return raw cells,
// source notes, contact information, or the transaction reference itself.
import {createHash} from 'crypto';
import type {Directory} from './commercialLegacyMatch';
type Row=Record<string,any>;
export type SourceReference={kind:string;worksheet:string;filename:string;record:number;digest:string};
export type ImportAudit={id:string;category:'bdr'|'ae';source:SourceReference;attached:SourceReference[];account_id:string|null;company:string;facility:string;record_kind:string;record_id:string;imported_status:string;current_status:string;imported_owner_id:string|null;current_owner_id:string|null;owner_name:string;imported_at:string;snapshot_on:string;issues:string[];changes:string[]};
const hash=(cells:unknown)=>{
 if(!Array.isArray(cells)||!cells.length||cells.some(c=>!c||typeof c.header!=='string'||typeof c.value!=='string'))throw new Error('Invalid source snapshot');
 return createHash('sha256').update(JSON.stringify(cells.map(c=>[c.header,c.value])),'utf8').digest('hex');
};
export function sourceReference(kind:string,worksheet:string,filename:string,record:number,cells:unknown):SourceReference{
 if(!kind||!worksheet||!filename||!Number.isInteger(record))throw new Error('Invalid source metadata');
 return {kind,worksheet,filename,record,digest:hash(cells)};
}
// Strip the raw snapshot at the page boundary so only hashes remain in memory.
export function projectProspect(s:Row):Row{
 const {raw_cells,...meta}=s;
 return {...meta,source:sourceReference(s.source_kind,s.source_worksheet,s.source_filename,s.source_record,raw_cells)};
}
export function projectPipeline(s:Row):Row{
 const {raw_cells,bdr_evidence,reviewed_settings,...meta}=s;
 if(!Array.isArray(bdr_evidence))throw new Error('Invalid evidence snapshot');
 return {...meta,source:sourceReference(s.source_kind,s.source_worksheet,s.source_filename,s.source_record,raw_cells),
  attached:bdr_evidence.map(e=>sourceReference(e.kind,e.worksheet,e.filename,e.record,e.raw)),
  verified_load:reviewed_settings?.verified_load===true&&!!reviewed_settings?.first_load_on&&!!reviewed_settings?.first_load_reference,
  verified_loss:!!reviewed_settings?.lost_on&&!!reviewed_settings?.loss_reason_id};
}
export function buildReadiness(d:Directory,prospects:Row[],pipeline:Row[],targets:Row[],opportunities:Row[],targetEvents:Row[],oppEvents:Row[],queue:Row[]):ImportAudit[]{
 const byId=(rows:Row[])=>new Map(rows.map(x=>[x.id,x]));
 const accounts=byId(d.accounts),companies=byId(d.companies),facilities=byId(d.facilities),leads=byId(d.leads),employees=byId(d.employees);
 const tMap=byId(targets),oMap=byId(opportunities),qMap=new Map(queue.map(q=>[q.id,q]));
 const tEvents=new Map(targetEvents.map(e=>[e.target_id+':'+e.version,e.event_type])),oEvents=new Map(oppEvents.map(e=>[e.opportunity_id+':'+e.version,e.event_type]));
 const leadByAccount=new Map(d.leads.map(l=>[l.account_id,l]));
 const hasAE=new Set(d.targets.concat(d.opportunities).map(x=>x.account_id));
 const out:ImportAudit[]=[];
 function add(s:Row,category:'bdr'|'ae'){
  const record_kind=category==='bdr'?'lead':s.target_id?'target':'opportunity';
  const record_id=category==='bdr'?s.lead_id:s.target_id||s.opportunity_id;
  const live=record_kind==='lead'?leads.get(record_id):record_kind==='target'?tMap.get(record_id):oMap.get(record_id);
  const account_id=category==='bdr'?live?.account_id||null:s.account_id;
  const account=accounts.get(account_id),company=companies.get(account?.company_id),facility=facilities.get(account?.facility_id);
  const imported_status=category==='bdr'?s.imported_status:s.source_kind==='ae_targets'?'open':s.source_kind;
  const current_status=live?.status||'missing',current_owner_id=(category==='bdr'?live?.assigned_bdr_id:live?.owner_user_id)||null;
  const active=record_kind==='lead'?current_status==='assigned':record_kind==='target'?current_status==='open':['open','won','ongoing'].includes(current_status);
  const issues:string[]=[],changes:string[]=[];
  if(!live)issues.push('Imported record could not be found.');
  if(!account||!company||(account.facility_id&&!facility)||live&&live.account_id!==account_id)issues.push('Account or source scope is missing or inconsistent.');
  else if(!account.is_active||!company.is_active||facility&&!facility.is_active)issues.push('Account, company or facility is archived.');
  if(live&&current_status!==imported_status)changes.push('Status changed since import.');
  if(live&&current_owner_id!==(s.imported_owner_id||null))changes.push('Owner changed since import.');
  if(active&&(!current_owner_id||!employees.get(current_owner_id)?.roles.includes(category==='bdr'?'bdr':'ae')))issues.push('Active record has no eligible current owner.');
  if(active&&record_kind==='lead'){
   const q=qMap.get(record_id);
   if(!q?.next_call_on)issues.push('Assigned prospect has no scheduled callback.');
   if(q&&(!Number.isInteger(q.highest_milestone)||q.highest_milestone<s.milestone_rank))issues.push('Prospecting queue is missing the imported milestone baseline.');
  }
  if(active&&record_kind!=='lead'&&!live?.next_followup_on)issues.push('Active AE record has no scheduled follow-up.');
  const l=leadByAccount.get(account_id);
  if(l&&['available','assigned'].includes(l.status)&&hasAE.has(account_id))issues.push('BDR-available or assigned lead overlaps AE pipeline history.');
  if(category==='ae'){
   if(['won','ongoing'].includes(s.source_kind)&&!s.verified_load)issues.push('Historical win or ongoing entry lacks reviewed completed-load evidence.');
   if(s.source_kind==='lost'&&!s.verified_loss)issues.push('Historical loss lacks reviewed reason/date.');
   if(record_kind==='target'&&(tEvents.get(record_id+':1')!=='created'||tEvents.get(record_id+':2')!=='qualification_saved'))issues.push('Imported target initial audit history is missing or unexpected.');
   if(record_kind==='opportunity'&&oEvents.get(record_id+':1')!=='created')issues.push('Imported opportunity initial audit event is missing or unexpected.');
   if(record_kind==='opportunity'&&['won','ongoing'].includes(current_status)&&!live?.first_load_on)issues.push('Current won/ongoing opportunity lacks a first-load date.');
   if(record_kind==='opportunity'&&current_status==='lost'&&(!live?.lost_at||!live?.loss_reason_id))issues.push('Current lost opportunity lacks loss date or reason.');
  }
  out.push({id:category+':'+record_id,category,source:s.source,attached:s.attached||[],account_id,company:company?.name||'Unknown company',
   facility:facility?.name||(account&&!account.facility_id?'Corporate':'Unknown facility'),record_kind,record_id,imported_status,current_status,
   imported_owner_id:s.imported_owner_id||null,current_owner_id,owner_name:employees.get(current_owner_id)?.name||(current_owner_id?'Inactive / ineligible owner':'Unassigned'),
   imported_at:s.imported_at,snapshot_on:s.snapshot_on,issues,changes});
 }
 prospects.forEach(s=>add(s,'bdr'));pipeline.forEach(s=>add(s,'ae'));
 return out.sort((a,b)=>b.imported_at.localeCompare(a.imported_at)||a.id.localeCompare(b.id));
}
