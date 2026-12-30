import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Upload,FileSpreadsheet,Download,Search,ChevronLeft,ChevronRight,AlertCircle,Trash2,RefreshCw} from 'lucide-react';
import {salesRequest} from '../../../../core/api/salesApi';
import SalesLoader from '../../../../core/components/SalesLoader';
import {etToday} from '../../../commercial/prospects/prospectApi';
import {errorMessage} from '../../../commercial/commercialShared';
import {inferKind,kinds,parseSheet,roleOf,locationLabel} from './legacyCsv';
import type {Source,Kind,Direction,Decision} from './legacyCsv';
import {matchLabels,reviewRows,reviewExport} from './legacyReview';
import type {Result,Choice,ReviewRow,Employee} from './legacyReview';
import './legacy-migration.scss';
import LegacyProspectImport from './LegacyProspectImport';
import LegacyPipelineImport from './LegacyPipelineImport';
import LegacyReadiness from './LegacyReadiness';

const PAGE=40, MAX=5000, MAX_FILE=8*1024*1024;
const dates=()=>etToday();
const roles=(employees:Employee[],role:string)=>employees.filter(e=>e.roles.indexOf(role)!==-1);
const directions=[{id:'',label:'Select direction'},{id:'supplier',label:'Supplier'},{id:'customer',label:'Customer'},{id:'both',label:'Both — review materials'}];
const decisions:{id:Decision;label:string}[]=[{id:'unreviewed',label:'Not reviewed'},{id:'keep',label:'Keep for migration'},{id:'defer',label:'Needs follow-up'},{id:'exclude',label:'Exclude'}];
function ownerLabel(id:string|null|undefined,employees:Employee[]){return id?(employees.find(e=>e.id===id)?.name||'Existing owner (not eligible / not active)'):'—';}
function OwnerSelect({value,onChange,employees,role,disabled,inherit}:{value:string;onChange:(v:string)=>void;employees:Employee[];role:string;disabled?:boolean;inherit?:boolean}){
 return <select aria-label="Proposed owner" disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}>{inherit&&<option value="__inherit">Use worksheet default</option>}<option value="">Select {role.toUpperCase()} owner</option>{roles(employees,role).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>;
}
function DirectionSelect({value,onChange,inherit}:{value:string;onChange:(v:string)=>void;inherit?:boolean}){
 return <select aria-label="Proposed direction" value={value} onChange={e=>onChange(e.target.value)}>{inherit&&<option value="__inherit">Use worksheet default</option>}{directions.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select>;
}
function Detail({v,employees,choice,change}:{v:ReviewRow;employees:Employee[];choice:Choice;change:(patch:Choice)=>void}){
 const r=v.row,m=v.match;
 const fields:[string,string][]=[['Legacy owner / origin',r.sourceOwner],['Priority',r.priority],['Progress',r.progress],['Last disposition',r.disposition],['Stage',r.stage],['Legacy date',r.date],['Follow-up',r.followUp],['Material',r.material],['Legacy volume',r.volume],['Load frequency',r.loadFrequency],['Load weight',r.loadWeight],['Opportunity type',r.opportunityType],['Grade',r.grade],['60-day probability',r.probability],['Buy price (raw)',r.buy],['Freight or Freight/WH (raw)',r.freight],['Sell price (raw)',r.sell],['Last advance',r.lastAdvance],['Last advance date',r.lastAdvanceDate],['First load',r.firstLoad],['Status date',r.statusDate],['Desired advance',r.nextAdvance],['Company phone',r.mainPhone],['Contact',r.contact],['Contact phone',r.contactPhone],['Contact email',r.contactEmail],['Notes',r.notes]];
 return <div className="lm-detail">
  <div><h4>Original worksheet values</h4><div className="lm-fieldgrid">{fields.filter(x=>x[1]).map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div><details><summary>All original columns</summary><dl className="lm-raw">{r.raw.filter(x=>x.value.trim()).map((x,i)=><React.Fragment key={i}><dt>{x.header}</dt><dd>{x.value}</dd></React.Fragment>)}</dl></details></div>
  <div><h4>Current platform</h4><div className="lm-fieldgrid"><div><span>Company</span><strong>{m.matched_company||'—'}</strong></div><div><span>Facility</span><strong>{m.matched_facility||'—'}</strong></div><div><span>Account owner</span><strong>{ownerLabel(m.account_owner_id,employees)}</strong></div><div><span>Corporate owner</span><strong>{ownerLabel(m.corporate_owner_id,employees)}</strong></div><div><span>Lead status</span><strong>{m.lead?.status||'—'}</strong></div><div><span>Assigned BDR</span><strong>{ownerLabel(m.lead?.assigned_bdr_id,employees)}</strong></div></div>
   {m.pipeline.length>0&&<ul className="lm-issues">{m.pipeline.map(p=><li key={p.kind+':'+p.id}>{p.kind} · {p.status} · {ownerLabel(p.owner_user_id,employees)}</li>)}</ul>}
   {v.issues.length>0&&<><h4>Review issues</h4><ul className="lm-issues">{v.issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul></>}
  </div>
  <div className="lm-resolution"><h4>Migration planning</h4>
   {!r.accountEvidenceOnly&&<><label>Owner override<OwnerSelect value={choice.ownerId===undefined?'__inherit':choice.ownerId} employees={employees} role={roleOf(r.kind)} inherit onChange={value=>change({ownerId:value==='__inherit'?undefined:value})}/></label>
   {!r.direction&&<label>Direction override<DirectionSelect value={choice.direction===undefined?'__inherit':choice.direction} inherit onChange={value=>change({direction:value==='__inherit'?undefined:value as Direction})}/></label>}</>}
   <label>Review decision<select value={v.decision} onChange={e=>change({decision:e.target.value as Decision})}>{decisions.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
   <label>Reviewer notes<textarea value={v.note} maxLength={4000} rows={3} onChange={e=>change({note:e.target.value})} placeholder="How should this row be reconciled?"/></label>
   <small>No action here creates or modifies a live sales record.</small>
  </div>
 </div>;
}
export default function LegacyMigration(){
 const [sources,setSources]=useState<Source[]>([]);
 const [importOpen,setImportOpen]=useState(false);
 const [pipelineOpen,setPipelineOpen]=useState(false);
 const [readinessOpen,setReadinessOpen]=useState(false);
 const [kind,setKind]=useState<Kind|''>(''),[label,setLabel]=useState(''),[pending,setPending]=useState<File|null>(null),[asOf,setAsOf]=useState('');
 const [result,setResult]=useState<Result|null>(null),[choices,setChoices]=useState<Record<string,Choice>>({});
 const [bulk,setBulk]=useState<Decision>('defer');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[sheet,setSheet]=useState('all'),[decision,setDecision]=useState('all'),[page,setPage]=useState(1),[expanded,setExpanded]=useState('');
 const fileRef=useRef<HTMLInputElement>(null),counter=useRef(0),lock=useRef(false);
 const total=sources.reduce((n,s)=>n+s.rows.length,0);
 useEffect(()=>{if(!total)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn);},[total]);
 const reviewed=useMemo(()=>result?reviewRows(sources,result,choices):[],[sources,result,choices]);
 const filtered=useMemo(()=>reviewed.filter(v=>{
  const q=query.trim().toLowerCase();
  return (sheet==='all'||v.source.id===sheet)&&(filter==='all'||v.category===filter)&&(decision==='all'||v.decision===decision)&&(!q||[v.row.company,locationLabel(v.row),v.row.material,v.source.label,v.row.proposed,v.row.sourceOwner,ownerLabel(v.ownerId,result?.employees||[]),v.issues.join(' ')].join(' ').toLowerCase().indexOf(q)!==-1);
 }),[reviewed,query,filter,sheet,decision,result]);
 const totalPages=Math.max(1,Math.ceil(filtered.length/PAGE)),currentPage=Math.min(page,totalPages);
 const visible=filtered.slice((currentPage-1)*PAGE,currentPage*PAGE);
 const count=(cat:ReviewRow['category'])=>reviewed.filter(r=>r.category===cat).length;
 const complete=reviewed.filter(r=>r.decision!=='unreviewed').length;
 function resetPreview(){setResult(null);setChoices({});setPage(1);setExpanded('');setSheet('all');}
 function confirmReset(){return !result||!complete||window.confirm('Changing the loaded worksheets clears this review. Download your review CSV first if you need to retain it. Continue?');}
 function pick(file:File|undefined){
  if(!file||lock.current)return;
  setError('');
  if(!file.name.toLowerCase().endsWith('.csv')||file.size>MAX_FILE){setPending(null);setError('Select a CSV under 8 MB.');return;}
  setPending(file);setKind(inferKind(file.name));setLabel(file.name.replace(/\.csv$/i,''));
 }
 async function add(){
  if(!pending||!kind||!label.trim()||lock.current)return;
  if(!confirmReset())return;
  const name=label.trim();
  if(sources.some(s=>s.label.toLowerCase()===name.toLowerCase())){setError('Each worksheet label must be unique.');return;}
  lock.current=true;setBusy(true);setError('');
  try{
   const source=parseSheet(await pending.text(),kind,'sheet'+(++counter.current),pending.name,name);
   if(total+source.rows.length>MAX)throw new Error('Maximum 5,000 business rows across all loaded worksheets.');
   setSources(prev=>prev.concat(source));resetPreview();setPending(null);setKind('');setLabel('');if(fileRef.current)fileRef.current.value='';
  }catch(e){setError(errorMessage(e));}
  finally{setBusy(false);lock.current=false;}
 }
 function remove(id:string){if(lock.current||!confirmReset())return;setSources(prev=>prev.filter(s=>s.id!==id));resetPreview();}
 function updateSource(id:string,patch:Partial<Pick<Source,'ownerId'|'direction'>>){setSources(prev=>prev.map(s=>s.id===id?{...s,...patch}:s));}
 function change(key:string,patch:Choice){setChoices(prev=>({...prev,[key]:{...prev[key],...patch}}));}
 async function preview(){
  if(!total||lock.current)return;
  if(!confirmReset())return;
  lock.current=true;setBusy(true);setError('');resetPreview();
  try{
   // Only names & locations leave the browser. Raw sheets, contacts,
   // phone, commercial rates, notes and review choices remain local.
   const rows=sources.reduce<{key:string;company:string;city:string;state:string;location:string}[]>((list,s)=>list.concat(s.rows.map(({key,company,city,state,location})=>({key,company,city,state,location}))),[]);
   const response=await salesRequest<Result>('/commercial/legacy-migration/preview',{method:'POST',body:JSON.stringify({rows})});
   const keys=new Set(response.results.map(r=>r.key));
   if(response.results.length!==rows.length||keys.size!==rows.length||rows.some(r=>!keys.has(r.key)))throw new Error('Incomplete reconciliation. Run preview again.');
   setResult(response);setFilter('all');setDecision('all');
  }catch(e){setError(errorMessage(e));}
  finally{setBusy(false);lock.current=false;}
 }
 function applyBulk(){
  if(!filtered.length||!window.confirm('Set the review decision for all '+filtered.length+' filtered records? This only changes the review, never the database.'))return;
  setChoices(prev=>{const next={...prev};for(const v of filtered)next[v.row.key]={...next[v.row.key],decision:bulk};return next;});
 }
 function download(){
  if(!result||!asOf||asOf>dates())return;
  const blob=new Blob(['\uFEFF',reviewExport(reviewed,result.employees,asOf,result.checked_at)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='btr-legacy-migration-review-'+asOf+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 if(readinessOpen)return <div className="lm-page"><LegacyReadiness rows={reviewed} sources={sources} asOf={asOf} close={()=>setReadinessOpen(false)}/></div>;
 if(pipelineOpen&&result)return <div className="lm-page"><LegacyPipelineImport rows={reviewed} asOf={asOf} employees={result.employees} close={()=>setPipelineOpen(false)}/></div>;
 if(importOpen&&result)return <div className="lm-page"><LegacyProspectImport rows={reviewed} asOf={asOf} employees={result.employees} close={()=>setImportOpen(false)}/></div>;
 return <div className="lm-page">
  <header className="lm-header"><div><h2>Legacy migration</h2><p>Reconcile the prospecting and opportunity workbooks before moving records into the platform.</p></div><button className="sales-button-secondary" type="button" disabled={busy} onClick={()=>setReadinessOpen(true)}>Migration readiness</button></header>
  <div className="lm-notice"><AlertCircle size={19}/><div><strong>Reconciliation preview does not create or change records.</strong><p>Export each relevant worksheet as CSV with its original headers. Upload all sheets you want to compare in the same session. Names and locations are checked against the existing platform; notes and other source fields remain in your browser until you open the controlled prospect or AE pipeline import and run preflight. Download the review before leaving this page.</p></div></div>
  <section className="lm-panel">
   <div className="lm-sectionhead"><div><h3>Worksheets</h3><p>Select one worksheet at a time. BDR prequalified targets are retained as evidence, not new AE targets.</p></div><span className="lm-total">{total.toLocaleString()} rows</span></div>
   <div className="lm-upload">
    <label className="lm-file"><FileSpreadsheet size={23}/><span>{pending?.name||'Choose CSV worksheet'}</span><input ref={fileRef} type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>pick(e.target.files?.[0])}/></label>
    <label>Worksheet type<select value={kind} disabled={busy} onChange={e=>setKind(e.target.value as Kind|'')}><option value="">Select worksheet type</option>{kinds.map(k=><option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
    <label>Source worksheet label<input value={label} maxLength={200} disabled={busy} onChange={e=>setLabel(e.target.value)} placeholder="e.g. Cristina Suppliers"/></label>
    <button className="sales-button-secondary" type="button" disabled={!pending||!kind||!label.trim()||busy} onClick={add}><Upload size={16}/>Add worksheet</button>
   </div>
   {sources.length>0&&<div className="lm-sources">{sources.map(s=><div className="lm-source" key={s.id}><div><strong>{s.label}</strong><span>{kinds.find(k=>k.key===s.kind)?.label} · {s.rows.length.toLocaleString()} records</span></div>
    {result&&roleOf(s.kind)!=='evidence'&&<OwnerSelect value={s.ownerId} employees={result.employees} role={roleOf(s.kind)} onChange={v=>updateSource(s.id,{ownerId:v})} disabled={busy}/>}
    {result&&roleOf(s.kind)==='ae'&&<DirectionSelect value={s.direction} onChange={v=>updateSource(s.id,{direction:v as Direction})}/>}
    <button type="button" className="lm-icon" aria-label={'Remove '+s.label} title="Remove worksheet" disabled={busy} onClick={()=>remove(s.id)}><Trash2 size={17}/></button>
   </div>)}</div>}
   <div className="lm-actions"><label>Workbook snapshot as-of date<input type="date" value={asOf} max={dates()} onChange={e=>setAsOf(e.target.value)}/></label><div><button className="sales-button-primary" type="button" disabled={!total||busy} onClick={preview}><RefreshCw size={16}/>{result?'Refresh reconciliation':'Preview reconciliation'}</button></div></div>
   <small className="lm-muted">Snapshot date is a label for your migration review. It does not filter out records or change their original dates.</small>
  </section>
  {error&&<div role="alert" className="lm-error"><AlertCircle size={18}/>{error}</div>}
  {busy&&<div className="lm-loader"><SalesLoader mode="panel"/></div>}
  {result&&!busy&&<>
   <div className="lm-metrics">
    {[{label:'Source records',n:reviewed.length,key:'all'},{label:'Needs reconciliation',n:count('review'),key:'review'},{label:'No flagged issues',n:count('candidate'),key:'candidate'},{label:'Handoff evidence',n:count('evidence'),key:'evidence'}].map(x=><button key={x.key} className={'lm-metric '+(filter===x.key?'lm-selected':'')} onClick={()=>{setFilter(x.key);setPage(1);}} type="button"><span>{x.label}</span><strong>{x.n.toLocaleString()}</strong></button>)}
   </div>
   <section className="lm-panel lm-review">
    <div className="lm-sectionhead"><div><h3>Reconciliation review</h3><p>{complete.toLocaleString()} of {reviewed.length.toLocaleString()} reviewed · Checked {new Date(result.checked_at).toLocaleString('en-US',{timeZone:'America/New_York'})} ET</p></div><div className="lm-import-buttons"><button className="sales-button-secondary" type="button" disabled={!asOf||asOf>dates()} onClick={download}><Download size={17}/>Download review CSV</button><button className="sales-button-primary" type="button" disabled={!asOf||asOf>dates()||!reviewed.some(v=>v.decision==='keep'&&!v.row.accountEvidenceOnly&&(v.row.kind==='bdr_supplier'||v.row.kind==='bdr_customer'))} onClick={()=>setImportOpen(true)}>Review BDR import</button><button className="sales-button-primary" type="button" disabled={!asOf||asOf>dates()||!reviewed.some(v=>v.decision==='keep'&&!v.row.accountEvidenceOnly&&['ae_targets','open','won','ongoing','lost'].includes(v.row.kind))} onClick={()=>setPipelineOpen(true)}>Review AE import</button></div></div>
    {!asOf&&<p className="lm-muted">Set the workbook snapshot date to enable download.</p>}
    <div className="lm-filters">
     <label className="lm-search"><Search size={17}/><input aria-label="Search review" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="Search company, location, material…"/></label>
     <select aria-label="Worksheet filter" value={sheet} onChange={e=>{setSheet(e.target.value);setPage(1);}}><option value="all">All worksheets</option>{sources.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select>
     <select aria-label="Issue filter" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}><option value="all">All review categories</option><option value="review">Needs reconciliation</option><option value="candidate">No flagged issues</option><option value="evidence">Handoff evidence</option></select>
     <select aria-label="Decision filter" value={decision} onChange={e=>{setDecision(e.target.value);setPage(1);}}><option value="all">All decisions</option>{decisions.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select>
    </div>
    <div className="lm-bulk"><p className="lm-muted">Open a row to review original values and resolve issues. No flagged issues does not guarantee a record is safe to import.</p><div><select aria-label="Bulk review decision" value={bulk} onChange={e=>setBulk(e.target.value as Decision)}>{decisions.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select><button type="button" className="sales-button-secondary" disabled={!filtered.length} onClick={applyBulk}>Set for {filtered.length} filtered</button></div></div>
    <div className="lm-table-scroll"><table className="lm-table"><thead><tr><th>Company / facility</th><th>Worksheet / record</th><th>Proposed record</th><th>Proposed owner</th><th>Platform match</th><th>Review</th></tr></thead><tbody>
     {visible.map(v=><React.Fragment key={v.row.key}><tr className={expanded===v.row.key?'lm-expanded':''}>
      <td><button type="button" className="lm-rowbutton" onClick={()=>setExpanded(expanded===v.row.key?'':v.row.key)} aria-expanded={expanded===v.row.key}><strong>{v.row.company||'Missing company'}</strong><span>{locationLabel(v.row)}</span></button></td>
      <td>{v.source.label}<small>CSV record {v.row.record}</small></td><td>{v.row.proposed}<small>{v.direction||'Direction unspecified'}</small></td>
      <td>{v.row.accountEvidenceOnly?v.row.sourceOwner||'—':ownerLabel(v.ownerId,result.employees)}</td>
      <td>{matchLabels[v.match.kind]}<small>{v.match.archived?'Archived scope':v.match.account_id?'Existing account':v.match.matched_company||''}</small></td>
      <td><button type="button" className={'lm-pill lm-'+v.category} onClick={()=>setExpanded(expanded===v.row.key?'':v.row.key)}>{v.category==='evidence'?'Evidence':v.category==='review'?v.issues.length+' issue'+(v.issues.length===1?'':'s'):'No flagged issues'}</button><small>{decisions.find(d=>d.id===v.decision)?.label}</small></td>
     </tr>{expanded===v.row.key&&<tr><td colSpan={6}><Detail v={v} employees={result.employees} choice={choices[v.row.key]||{}} change={patch=>change(v.row.key,patch)}/></td></tr>}</React.Fragment>)}
     {!visible.length&&<tr><td colSpan={6} className="lm-empty">No records match these filters.</td></tr>}
    </tbody></table></div>
    <div className="lm-pagination"><span>{filtered.length.toLocaleString()} matching rows</span><div><button className="lm-icon" type="button" aria-label="Previous page" disabled={currentPage<=1} onClick={()=>{setPage(currentPage-1);setExpanded('');}}><ChevronLeft size={18}/></button><span>{currentPage} / {totalPages}</span><button className="lm-icon" type="button" aria-label="Next page" disabled={currentPage>=totalPages} onClick={()=>{setPage(currentPage+1);setExpanded('');}}><ChevronRight size={18}/></button></div></div>
   </section>
  </>}
 </div>;
}
