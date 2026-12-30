import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,AlertCircle,CheckCircle,Download,RefreshCw,Search,ChevronLeft,ChevronRight} from 'lucide-react';
import {salesRequest} from '../../../../core/api/salesApi';
import SalesLoader from '../../../../core/components/SalesLoader';
import {errorMessage} from '../../../commercial/commercialShared';
import {kinds,locationLabel} from './legacyCsv';
import type {Source} from './legacyCsv';
import type {ReviewRow} from './legacyReview';
import {auditExport,compareSources,isResolved,sourceDigests,statusLabels} from './legacyReadinessUtils';
import type {ReadinessResponse,SourceAudit,ImportAudit} from './legacyReadinessUtils';
import './legacy-readiness.scss';

const pageSize=30;
const fmt=(s:string)=>new Date(s).toLocaleString('en-US',{timeZone:'America/New_York'});
const label=(s:string)=>s.replace(/_/g,' ');
export default function LegacyReadiness({rows,sources,asOf,close}:{rows:ReviewRow[];sources:Source[];asOf:string;close:()=>void}){
 const [report,setReport]=useState<ReadinessResponse|null>(null),[comparison,setComparison]=useState<SourceAudit[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sourceError,setSourceError]=useState('');
 const [view,setView]=useState<'source'|'saved'>(rows.length?'source':'saved'),[filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[page,setPage]=useState(1);
 const lock=useRef(false),mounted=useRef(true);
 async function refresh(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setSourceError('');setReport(null);setComparison(null);
  try{
   const r=await salesRequest<ReadinessResponse>('/commercial/legacy-migration/readiness');
   if(!mounted.current)return;
   setReport(r);
   if(rows.length){
    try{const hashes=await sourceDigests(rows);const compared=compareSources(rows,hashes,r.imports);if(mounted.current)setComparison(compared);}
    catch(e){if(mounted.current)setSourceError(errorMessage(e));}
   }
  }catch(e){if(mounted.current)setError(errorMessage(e));}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{mounted.current=true;void refresh();return ()=>{mounted.current=false;};},[]);
 const imports=report?.imports||[],compared=comparison||[],used=new Set(compared.filter(x=>x.matchedReference?.endsWith(':primary')&&x.record).map(x=>x.record?.id));
 const issues=imports.filter(r=>r.issues.length).length,unmatched=imports.filter(r=>!used.has(r.id)).length;
 const resolved=compared.filter(r=>isResolved(r.status)).length,unresolved=compared.length-resolved;
 const counts={verified:compared.filter(r=>r.status==='verified').length,attached:compared.filter(r=>r.status==='attached').length,excluded:compared.filter(r=>r.status==='excluded').length};
 const changeView=(v:'source'|'saved',f='all')=>{setView(v);setFilter(f);setPage(1);};
 const q=query.trim().toLowerCase(),match=(values:unknown[])=>!q||values.join(' ').toLowerCase().includes(q);
 const sourceFiltered=compared.filter(r=>(filter==='all'||filter==='unresolved'&&!isResolved(r.status)||filter==='resolved'&&isResolved(r.status)||r.status===filter)&&match([r.row.row.company,locationLabel(r.row.row),r.row.source.label,statusLabels[r.status],r.message]));
 const savedFiltered=imports.filter(r=>(filter==='all'||filter==='issues'&&r.issues.length>0||filter==='unmatched'&&!used.has(r.id)||filter===r.category)&&match([r.company,r.facility,r.owner_name,r.source.worksheet,r.current_status,r.issues.join(' ')]));
 const total=view==='source'?sourceFiltered.length:savedFiltered.length,pages=Math.max(1,Math.ceil(total/pageSize)),p=Math.min(page,pages);
 const start=(p-1)*pageSize;
 function download(){
  if(!report)return;
  const blob=new Blob(['\uFEFF',auditExport(compared,imports,report.checked_at,asOf)],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='btr-legacy-migration-audit-'+report.checked_at.slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function importRecord(r:ImportAudit|null){
  return r?<><strong>{r.company}</strong><small>{r.facility} · {label(r.record_kind)} · {label(r.current_status)}</small><small>{r.owner_name} · Snapshot {r.snapshot_on}</small></>:<span className="lm-muted">No verified snapshot</span>;
 }
 return <div className="lm-readiness">
  <header className="lm-header"><div><h2>Migration readiness</h2><p>Verify saved imports and reconcile the cutover source worksheets.</p></div><button className="sales-button-secondary" type="button" onClick={close}><ArrowLeft size={17}/>Back to reconciliation</button></header>
  <div className="lm-notice"><AlertCircle size={19}/><div><strong>Read-only verification</strong><p>Exact source-cell fingerprints are compared locally with saved snapshot fingerprints. This does not import, update, delete, or mark records as ready for deployment. Legitimate changes to live ownership or status are shown separately.</p></div></div>
  <div className="lm-audit-actions"><span>{report?'Checked '+fmt(report.checked_at)+' ET':'Check the current migration inventory'}</span><div className="lm-import-buttons"><button className="sales-button-secondary" type="button" disabled={busy} onClick={refresh}><RefreshCw size={16}/>Refresh audit</button><button className="sales-button-primary" type="button" disabled={!report||busy} onClick={download}><Download size={16}/>Download audit CSV</button></div></div>
  {busy&&<div className="lm-loader"><SalesLoader mode="panel"/></div>}
  {error&&<div className="lm-error" role="alert"><AlertCircle size={18}/>{error}</div>}
  {sourceError&&<div className="lm-error" role="alert"><AlertCircle size={18}/>{sourceError}</div>}
  {report&&!busy&&<>
   <div className="lm-metrics lm-audit-metrics">
    <button type="button" className="lm-metric" onClick={()=>changeView('saved')}><span>Saved imports</span><strong>{imports.length.toLocaleString()}</strong><small>{imports.filter(r=>r.category==='bdr').length} BDR · {imports.filter(r=>r.category==='ae').length} AE</small></button>
    <button type="button" className="lm-metric" onClick={()=>changeView('saved','issues')}><span>Import audit flags</span><strong className={issues?'lm-audit-warn':''}>{issues.toLocaleString()}</strong><small>Scope, owner, callback, lifecycle, seed history</small></button>
    <button type="button" className="lm-metric" disabled={!comparison} onClick={()=>changeView('source','resolved')}><span>Source rows accounted for</span><strong>{comparison?resolved.toLocaleString():'—'}</strong><small>{comparison?counts.verified+' verified · '+counts.attached+' evidence · '+counts.excluded+' excluded':'Preview source worksheets first'}</small></button>
    <button type="button" className="lm-metric" disabled={!comparison} onClick={()=>changeView('source','unresolved')}><span>Unresolved source rows</span><strong className={unresolved?'lm-audit-warn':''}>{comparison?unresolved.toLocaleString():'—'}</strong><small>{comparison?'of '+compared.length.toLocaleString()+' loaded source rows':'Not yet compared'}</small></button>
   </div>
   <section className="lm-panel lm-audit-summary">
    <div className="lm-sectionhead"><div><h3>Cutover checklist</h3><p>{asOf?'Selected workbook snapshot: '+asOf:'No workbook snapshot date selected'}</p></div>{comparison&&unresolved===0&&issues===0&&<span className="lm-pill lm-candidate"><CheckCircle size={15}/> No flags in checked data</span>}</div>
    <div className="lm-audit-checks">
     <div><strong>1. Source coverage</strong><span>{sources.length?sources.length+' worksheets loaded · '+sources.reduce((n,s)=>n+s.rows.length,0).toLocaleString()+' rows':'No worksheets loaded'}</span><small>Confirm these are the latest exports for every active BDR and AE tab. Missing sheet types below are informational; empty tabs may be intentional.</small><div className="lm-audit-kinds">{kinds.map(k=><span key={k.key} className={'lm-pill '+(sources.some(s=>s.kind===k.key)?'lm-candidate':'lm-evidence')}>{k.label}: {sources.filter(s=>s.kind===k.key).length}</span>)}</div></div>
     <div><strong>2. Source reconciliation</strong><span>{comparison?resolved+' accounted for · '+unresolved+' unresolved':'Preview reconciliation to compare sources'}</span><small>Verify pending, changed and ambiguous rows, resolve deferred cases, explain exclusions. Source review remains in memory; keep the audit export internal.</small></div>
     <div><strong>3. Saved import inventory</strong><span>{issues?issues+' imported records need review':'No inventory flags detected'}</span><small>{comparison?unmatched+' saved imports have no exact primary source reference in the loaded comparison; they may be earlier imports.':'Load source sheets to compare saved references.'} Review archived scopes, ownership, lifecycle and follow-up problems. No automatic corrections.</small></div>
     <div><strong>4. Metrics and production sign-off</strong><span>Manual verification required</span><small>Compare actual L10/scorecard creation and activity counts with known new events; check pipeline totals and prior snapshots. Legacy imports should not generate new productivity credit. This inventory checks initial audit events, not the live aggregate calculations or all release conditions.</small></div>
    </div>
   </section>
   <section className="lm-panel">
    <div className="lm-audit-tabs" role="group" aria-label="Audit view"><button type="button" aria-pressed={view==='source'} onClick={()=>changeView('source')}>Source reconciliation {comparison?'('+compared.length+')':''}</button><button type="button" aria-pressed={view==='saved'} onClick={()=>changeView('saved')}>Saved import inventory ({imports.length})</button></div>
    {view==='source'&&!comparison?<div className="lm-empty">Load the latest CSV worksheets and run reconciliation preview, then reopen this report. Saved imports can be reviewed without source files.</div>:<>
     <div className="lm-filters lm-audit-filters"><label className="lm-search"><Search size={17}/><input aria-label="Search audit" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder="Search company, facility or result…"/></label><select aria-label="Audit filter" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}>
      <option value="all">All results</option>{view==='source'?<><option value="unresolved">Unresolved</option><option value="resolved">Accounted for</option>{Object.keys(statusLabels).map(s=><option value={s} key={s}>{statusLabels[s as keyof typeof statusLabels]}</option>)}</>:<><option value="issues">Audit flags</option><option value="bdr">BDR imports</option><option value="ae">AE imports</option>{comparison&&<option value="unmatched">No exact primary source reference</option>}</>}
     </select></div>
     <div className="lm-table-scroll"><table className="lm-table lm-audit-table">
      <thead>{view==='source'?<tr><th>Source company / facility</th><th>Worksheet</th><th>Result</th><th>Saved record</th><th>Review</th></tr>:<tr><th>Company / facility</th><th>Source snapshot</th><th>Original / current</th><th>Current owner</th><th>Audit result</th></tr>}</thead>
      <tbody>{view==='source'?sourceFiltered.slice(start,start+pageSize).map(x=><tr key={x.key}><td><strong>{x.row.row.company||'Missing company'}</strong><small>{locationLabel(x.row.row)}</small></td><td>{x.row.source.label}<small>CSV {x.row.row.record} · {label(x.row.row.kind)}</small></td><td><span className={'lm-pill '+(isResolved(x.status)?'lm-candidate':'lm-review')}>{statusLabels[x.status]}</span><small>{x.message}</small></td><td>{importRecord(x.record)}</td><td>{label(x.row.decision)}{x.row.note&&<small>{x.row.note}</small>}</td></tr>):
      savedFiltered.slice(start,start+pageSize).map(r=><tr key={r.id}><td>{importRecord(r)}</td><td>{r.source.worksheet}<small>CSV {r.source.record} · {label(r.source.kind)}</small><small>As of {r.snapshot_on} · {fmt(r.imported_at)} ET</small>{r.attached.length>0&&<small>{r.attached.length} attached evidence row(s)</small>}</td><td>{label(r.imported_status)} → {label(r.current_status)}{r.changes.map(c=><small key={c}>{c}</small>)}</td><td>{r.owner_name}</td><td><span className={'lm-pill '+(r.issues.length?'lm-review':'lm-candidate')}>{r.issues.length?r.issues.length+' flag(s)':'No audit flags'}</span>{r.issues.map(c=><small key={c}>{c}</small>)}{comparison&&!used.has(r.id)&&<small>No exact primary source reference</small>}</td></tr>)}
      {!total&&<tr><td className="lm-empty" colSpan={5}>No results match these filters.</td></tr>}</tbody>
     </table></div>
     <div className="lm-pagination"><span>{total.toLocaleString()} matching records</span><div><button className="lm-icon" type="button" aria-label="Previous page" disabled={p<=1} onClick={()=>setPage(p-1)}><ChevronLeft size={18}/></button><span>{p} / {pages}</span><button className="lm-icon" type="button" aria-label="Next page" disabled={p>=pages} onClick={()=>setPage(p+1)}><ChevronRight size={18}/></button></div></div>
    </>}
   </section>
  </>}
 </div>;
}
