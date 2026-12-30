import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,AlertCircle,CheckCircle,Download,RefreshCw,Search} from 'lucide-react';
import {salesRequest} from '../../../../core/api/salesApi';
import SalesLoader from '../../../../core/components/SalesLoader';
import {errorMessage} from '../../../commercial/commercialShared';
import {csvCell,locationLabel,normalize} from './legacyCsv';
import type {ReviewRow,Employee} from './legacyReview';

type Settings={reason:string;reviewOn:string;callbackOn:string;today:boolean;contact:boolean};
type RequestRow={key:string;kind:'bdr_supplier'|'bdr_customer';worksheet:string;filename:string;record:number;snapshot_on:string;owner_id:string|null;reason_id:string|null;review_on:string|null;callback_on:string|null;use_today:boolean;import_contact:boolean;reviewer_note:string;raw:{header:string;value:string}[];expected?:Record<string,unknown>};
type Outcome={key:string;status:'ready'|'review'|'already_imported'|'imported'|'blocked'|'pending';message:string;plan?:Record<string,unknown>;lead_id?:string|null};
type Reason={id:string;name:string;disposition:'on_hold'|'disqualified'};
const BASE='/commercial/legacy-migration/prospects';
const defaults:Settings={reason:'',reviewOn:'',callbackOn:'',today:false,contact:false};
const proposed=(r:ReviewRow)=>normalize(r.row.priority)==='on hold'?'on_hold':normalize(r.row.priority)==='disqualified'?'disqualified':'assigned';
const statusLabel=(v:string)=>v==='assigned'?'Assigned BDR':v==='on_hold'?'On hold':v==='disqualified'?'Disqualified':v;
const blocked=(r:ReviewRow)=>r.groupSize>1?'Multiple rows share this account; reconcile in Phase 7A.':r.relatedEvidence>0?'Related AE handoff evidence; defer to AE migration.':r.match.archived?'Archived company or facility.':r.match.pipeline.length?'Existing AE pipeline records.':['company_ambiguous','facility_ambiguous','unresolved_location','corporate_match'].indexOf(r.match.kind)>=0?'Resolve company/facility match first.':'';
const PAGE=30;
export default function LegacyProspectImport({rows,asOf,employees,close}:{rows:ReviewRow[];asOf:string;employees:Employee[];close:()=>void}){
 const candidates=rows.filter(r=>r.decision==='keep'&&!r.row.accountEvidenceOnly&&(r.row.kind==='bdr_supplier'||r.row.kind==='bdr_customer'));
 const excluded=candidates.filter(r=>!!blocked(r));
 const [settings,setSettings]=useState<Record<string,Settings>>({}),[defaultHold,setDefaultHold]=useState(''),[defaultDisqualified,setDefaultDisqualified]=useState(''),[contacts,setContacts]=useState(false);
 const [reasons,setReasons]=useState<Reason[]|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[outcomes,setOutcomes]=useState<Record<string,Outcome>>({}),[requests,setRequests]=useState<Record<string,RequestRow>>({}),[selected,setSelected]=useState<Record<string,boolean>>({});
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[page,setPage]=useState(1);
 const lock=useRef(false);
 async function options(){setError('');try{const r=await salesRequest<{reasons:Reason[]}>(BASE+'/options');setReasons(r.reasons);}catch(e){setError(errorMessage(e));}}
 useEffect(()=>{void options();},[]);
 const opts=(r:ReviewRow)=>settings[r.row.key]||{...defaults,contact:contacts};
 const reasonFor=(r:ReviewRow,s:Settings)=>s.reason||(proposed(r)==='on_hold'?defaultHold:defaultDisqualified);
 const invalidate=(preserveReview=false)=>{setOutcomes(prev=>{const keep:Record<string,Outcome>={};Object.values(prev).filter(x=>x.status==='imported'||x.status==='already_imported'||(preserveReview&&x.status==='review')).forEach(x=>{keep[x.key]=x;});return keep;});setRequests({});setSelected({});};
 const change=(r:ReviewRow,patch:Partial<Settings>)=>{if(lock.current)return;setSettings(prev=>({...prev,[r.row.key]:{...opts(r),...patch}}));invalidate();};
 const make=(v:ReviewRow):RequestRow=>{
  const r=v.row,s=opts(v),status=proposed(v);
  return {key:r.key,kind:r.kind as RequestRow['kind'],worksheet:v.source.label,filename:v.source.filename,record:r.record,snapshot_on:asOf,owner_id:status==='assigned'?v.ownerId||null:null,
   reason_id:status==='assigned'?null:reasonFor(v,s)||null,review_on:status==='on_hold'?s.reviewOn||null:null,callback_on:status==='assigned'?s.callbackOn||null:null,use_today:status==='assigned'&&s.today,import_contact:status==='assigned'&&s.contact,reviewer_note:v.note,raw:r.raw};
 };
 async function run(apply:boolean){
  if(lock.current)return;
  const batchRows=apply?candidates.filter(v=>selected[v.row.key]&&outcomes[v.row.key]?.status==='ready'&&requests[v.row.key]).map(v=>({...requests[v.row.key],expected:outcomes[v.row.key].plan})):
   candidates.filter(v=>!blocked(v)&&!['imported','already_imported'].includes(outcomes[v.row.key]?.status||'')).map(make);
  if(!batchRows.length)return;
  if(apply&&!window.confirm('Import '+batchRows.length+' selected prospects into live sales records? Only the reviewed rows will be written. Continue?'))return;
  lock.current=true;setBusy(apply?'Importing prospects':'Checking prospects');setError('');setSelected({});
  if(!apply){invalidate();const next:Record<string,RequestRow>={};batchRows.forEach(r=>{next[r.key]=r;});setRequests(next);}
  try{
   const size=apply?15:50;
   for(let i=0;i<batchRows.length;i+=size){
    const batch=batchRows.slice(i,i+size);
    setBusy((apply?'Importing':'Checking')+' '+Math.min(i+size,batchRows.length)+' / '+batchRows.length);
    const response=await salesRequest<{results:Outcome[]}>(BASE+(apply?'/apply':'/preview'),{method:'POST',body:JSON.stringify({rows:batch})});
    const resultKeys=new Set(response.results.map(r=>r.key));
    if(response.results.length!==batch.length||resultKeys.size!==batch.length||batch.some(r=>!resultKeys.has(r.key)))throw new Error('Incomplete batch response. Run preflight again to verify the current state.');
    setOutcomes(prev=>{const next={...prev};response.results.forEach(r=>{next[r.key]=r;});return next;});
    if(apply&&response.results.some(r=>r.status!=='imported'&&r.status!=='already_imported')){setError('Some rows need review. Remaining batches were stopped; run preflight again before continuing.');invalidate(true);break;}
   }
  }catch(e){setError(errorMessage(e)+(apply?' Some records may have been imported. Run preflight again to verify; completed rows are protected from duplication.':''));invalidate(true);}
  finally{lock.current=false;setBusy('');}
 }
 const stateFor=(v:ReviewRow)=>blocked(v)?'blocked':outcomes[v.row.key]?.status||'pending';
 const ready=candidates.filter(v=>stateFor(v)==='ready'&&outcomes[v.row.key]?.plan);
 const chosen=ready.filter(v=>selected[v.row.key]).length;
 const imported=candidates.filter(v=>['imported','already_imported'].includes(stateFor(v))).length;
 const needs=candidates.filter(v=>['review','blocked'].includes(stateFor(v))).length;
 const filtered=candidates.filter(v=>(filter==='all'||stateFor(v)===filter||(filter==='needs_review'&&['review','blocked'].includes(stateFor(v))||filter==='completed'&&['imported','already_imported'].includes(stateFor(v))))&&(!query.trim()||[v.row.company,locationLabel(v.row),v.source.label].join(' ').toLowerCase().includes(query.trim().toLowerCase())));
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE)),current=Math.min(page,pages),visible=filtered.slice((current-1)*PAGE,current*PAGE);
 function receipt(){const body=[['Worksheet','CSV record','Company','Location','Status','Result','Lead ID'],...candidates.map(v=>[v.source.label,v.row.record,v.row.company,locationLabel(v.row),stateFor(v),blocked(v)||outcomes[v.row.key]?.message||'',outcomes[v.row.key]?.lead_id||''])].map(r=>r.map(csvCell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',body],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='btr-legacy-prospect-import-'+asOf+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <>
  <header className="lm-header"><div><h2>Import BDR prospects</h2><p>Reviewed supplier and customer call lists · Snapshot {asOf}</p></div><button className="sales-button-secondary" disabled={!!busy} type="button" onClick={close}><ArrowLeft size={17}/>Back to reconciliation</button></header>
  <div className="lm-notice"><AlertCircle size={19}/><div><strong>Preview first. Import only the rows you select.</strong><p>Historical notes and progress are retained separately from live activity. Existing ownership and worked leads will not be overwritten. Related AE records and duplicate worksheet scopes remain deferred.</p></div></div>
  <div className="lm-metrics">{[{label:'Approved BDR rows',n:candidates.length,key:'all'},{label:'Ready to import',n:ready.length,key:'ready'},{label:'Needs review',n:needs,key:'needs_review'},{label:'Imported or already present',n:imported,key:'completed'}].map(m=><button className={'lm-metric '+(filter===m.key?'lm-selected':'')} type="button" key={m.key} onClick={()=>{setFilter(m.key);setPage(1);}}><span>{m.label}</span><strong>{m.n.toLocaleString()}</strong></button>)}</div>
  <section className="lm-panel">
   <div className="lm-sectionhead"><div><h3>Import settings</h3><p>Set shared reasons, then override individual rows below. Blank callbacks become due today; ambiguous dates require an explicit choice.</p></div></div>
   <fieldset className="lm-import-settings" disabled={!!busy||!reasons}>
    {([{label:'Default hold reason',status:'on_hold',value:defaultHold,set:setDefaultHold},{label:'Default disqualification reason',status:'disqualified',value:defaultDisqualified,set:setDefaultDisqualified}]).map(x=><label key={x.status}>{x.label}<select value={x.value} onChange={e=>{x.set(e.target.value);invalidate();}}><option value="">Choose reason</option>{(reasons||[]).filter(r=>r.disposition===x.status).map(r=><option value={r.id} key={r.id}>{r.name}</option>)}</select></label>)}
    <label className="lm-check"><input type="checkbox" checked={contacts} onChange={e=>{const checked=e.target.checked;setContacts(checked);setSettings(prev=>{const next:Record<string,Settings>={};Object.keys(prev).forEach(k=>{next[k]={...prev[k],contact:checked};});return next;});invalidate();}}/> Create named contacts when valid and not duplicates (optional)</label>
   </fieldset>
   {!reasons&&!error&&<SalesLoader mode="panel"/>}
   {!reasons&&error&&<button type="button" className="sales-button-secondary" onClick={options}>Reload settings</button>}
   <div className="lm-actions"><small className="lm-muted">{excluded.length} blocked before preflight · {chosen} selected for import</small><div className="lm-import-buttons">
     <button className="sales-button-secondary" type="button" disabled={!!busy||!reasons||candidates.length===excluded.length+imported} onClick={()=>run(false)}><RefreshCw size={16}/>Run preflight</button>
     <button className="sales-button-secondary" type="button" disabled={!!busy||!ready.length} onClick={()=>{const next:Record<string,boolean>={};ready.forEach(v=>{next[v.row.key]=true;});setSelected(next);}}>Select all ready</button>
     <button className="sales-button-primary" type="button" disabled={!!busy||!chosen} onClick={()=>run(true)}><CheckCircle size={16}/>Import {chosen} selected</button>
     <button className="sales-button-secondary" type="button" disabled={!!busy||!Object.keys(outcomes).length} onClick={receipt}><Download size={16}/>Receipt CSV</button>
   </div></div>
   {busy&&<div role="status" className="lm-notice"><SalesLoader mode="panel"/><span>{busy}</span></div>}
   {error&&<div role="alert" className="lm-error"><AlertCircle size={16}/>{error}</div>}
  </section>
  <section className="lm-panel">
   <div className="lm-filters"><label className="lm-search"><Search size={16}/><input aria-label="Search prospects" placeholder="Company, location or worksheet…" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><select aria-label="Filter import status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}>{[['all','All rows'],['pending','Not checked'],['ready','Ready'],['needs_review','Needs review'],['completed','Imported or already present'],['imported','Imported'],['already_imported','Already imported']].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
   <div className="lm-table-scroll"><table className="lm-table lm-import-table"><thead><tr><th>Select</th><th>Company / source</th><th>Status / owner</th><th>Review settings</th><th>Preflight result</th></tr></thead><tbody>
    {visible.map(v=>{const key=v.row.key,s=opts(v),status=proposed(v),state=stateFor(v),out=outcomes[key],fixed=['imported','already_imported','blocked'].includes(state);return <tr key={key}>
     <td><input type="checkbox" aria-label={'Select '+v.row.company} disabled={!!busy||state!=='ready'||!out?.plan} checked={!!selected[key]&&state==='ready'} onChange={e=>setSelected(prev=>({...prev,[key]:e.target.checked}))}/></td>
     <td><strong>{v.row.company}</strong><small>{locationLabel(v.row)} · {v.source.label} / {v.row.record}</small><small>{v.row.progress||'No historical milestone'}</small></td>
     <td>{statusLabel(status)}<small>{status==='assigned'?(employees.find(e=>e.id===v.ownerId)?.name||'No active BDR selected'):'Not assigned'}</small></td>
     <td><fieldset disabled={!!busy||fixed} className="lm-row-settings">{status==='assigned'?<>
      <small>Original callback: {v.row.followUp||'blank'}</small><label>Override callback<input type="date" value={s.callbackOn} disabled={s.today} onChange={e=>change(v,{callbackOn:e.target.value})}/></label>
      <label className="lm-check"><input type="checkbox" checked={s.today} onChange={e=>change(v,{today:e.target.checked,callbackOn:''})}/>Use today</label>
      <label className="lm-check"><input type="checkbox" checked={s.contact} onChange={e=>change(v,{contact:e.target.checked})}/>Create contact if valid</label>
     </>:<><label>Reason<select value={s.reason} onChange={e=>change(v,{reason:e.target.value})}><option value="">Use default reason</option>{(reasons||[]).filter(r=>r.disposition===status).map(r=><option value={r.id} key={r.id}>{r.name}</option>)}</select></label>{status==='on_hold'&&<label>Review date (optional)<input type="date" value={s.reviewOn} onChange={e=>change(v,{reviewOn:e.target.value})}/></label>}</>}</fieldset></td>
     <td><span className={'lm-pill '+(['ready','imported','already_imported'].includes(state)?'lm-candidate':state==='pending'?'lm-evidence':'lm-review')}>{state.replace(/_/g,' ')}</span><small>{blocked(v)||out?.message||'Run preflight'}</small>{state==='ready'&&out?.plan&&<small>Callback: {String(out.plan.callback_on||'—')} · Contact: {String(out.plan.contact_action||'—').replace(/_/g,' ')}{out.plan.facility_phone_action==='fill_blank'?' · Fill blank facility phone':''}</small>}</td>
    </tr>;})}
    {!visible.length&&<tr><td colSpan={5} className="lm-empty">No prospects match. Review BDR rows in reconciliation first.</td></tr>}
   </tbody></table></div>
   <div className="lm-pagination"><span>{filtered.length} rows</span><div><button type="button" className="sales-button-secondary" disabled={current<=1} onClick={()=>setPage(current-1)}>Previous</button><span>{current} / {pages}</span><button type="button" className="sales-button-secondary" disabled={current>=pages} onClick={()=>setPage(current+1)}>Next</button></div></div>
  </section>
 </>;
}
