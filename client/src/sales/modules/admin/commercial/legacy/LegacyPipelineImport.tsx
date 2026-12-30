import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,AlertCircle,CheckCircle,Download,RefreshCw,Search,ChevronDown} from 'lucide-react';
import {salesRequest} from '../../../../core/api/salesApi';
import SalesLoader from '../../../../core/components/SalesLoader';
import {errorMessage} from '../../../commercial/commercialShared';
import {csvCell,locationLabel,normalize} from './legacyCsv';
import type {ReviewRow,Employee} from './legacyReview';

type Settings={direction:string;scope_mode:string;city:string;state:string;opportunity_type:string;material:string;monthly_lbs:string;buy_price:string;sell_price:string;freight_per_lb:string;warehouse_per_lb:string;probability:string;counterparty_confirmed:boolean;followup_on:string;use_today:boolean;created_on:string;first_load_on:string;first_load_reference:string;verified_load:boolean;loss_on:string;loss_reason_id:string;review_on:string;reviewer_note:string};
type RequestRow=Settings&{key:string;kind:string;worksheet:string;filename:string;record:number;raw:{header:string;value:string}[];snapshot_on:string;owner_id:string;evidence:{worksheet:string;filename:string;record:number;kind:string;raw:{header:string;value:string}[]}[];expected?:Record<string,unknown>};
type Outcome={key:string;status:'ready'|'review'|'already_imported'|'imported';message:string;plan?:Record<string,unknown>;target_id?:string;opportunity_id?:string};
type Reason={id:string;name:string};
const base='/commercial/legacy-migration/pipeline',PAGE=25;
const types=[['program','Program'],['ongoing_spot','Ongoing spot'],['spot','Spot'],['spot_and_program','Spot & program']];
const statusLabels:Record<string,string>={ae_targets:'Target',open:'Open',won:'Won',ongoing:'Ongoing',lost:'Lost'};
const isAE=(v:ReviewRow)=>!v.row.accountEvidenceOnly&&Object.prototype.hasOwnProperty.call(statusLabels,v.row.kind);
const group=(v:ReviewRow)=>v.match.account_id?'a:'+v.match.account_id:v.match.facility_id?'f:'+v.match.facility_id:v.match.comparison_key?'s:'+v.match.comparison_key:'missing:'+v.row.key;
const start=(v:ReviewRow):Settings=>({direction:v.direction==='both'?'':v.direction,scope_mode:'source',city:'',state:'',opportunity_type:'',material:v.row.material,monthly_lbs:'',buy_price:'',sell_price:'',freight_per_lb:'',warehouse_per_lb:'',probability:'',counterparty_confirmed:false,followup_on:'',use_today:false,created_on:'',first_load_on:'',first_load_reference:'',verified_load:false,loss_on:'',loss_reason_id:'',review_on:'',reviewer_note:v.note});
const orig=(v:ReviewRow,...labels:string[])=>{for(const l of labels){const cell=v.row.raw.find(c=>normalize(c.header)===normalize(l));if(cell?.value.trim())return cell.value.trim();}return '';};
const numeric=(s:string)=>/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s.replace(/,/g,'').replace(/^\$/,'').trim())?s.replace(/,/g,'').replace(/^\$/,'').trim():'';
export default function LegacyPipelineImport({rows,asOf,employees,close}:{rows:ReviewRow[];asOf:string;employees:Employee[];close:()=>void}){
 const candidates=rows.filter(v=>v.decision==='keep'&&isAE(v));
 const [settings,setSettings]=useState<Record<string,Settings>>({}),[reasons,setReasons]=useState<Reason[]|null>(null);
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[outcomes,setOutcomes]=useState<Record<string,Outcome>>({}),[requests,setRequests]=useState<Record<string,RequestRow>>({}),[selected,setSelected]=useState<Record<string,boolean>>({});
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[page,setPage]=useState(1),[expanded,setExpanded]=useState('');
 const lock=useRef(false);
 async function options(){try{setError('');const r=await salesRequest<{reasons:Reason[]}>(base+'/options');setReasons(r.reasons);}catch(e){setError(errorMessage(e));}}
 useEffect(()=>{void options();},[]);
 const opts=(v:ReviewRow)=>settings[v.row.key]||start(v);
 const siblings=(v:ReviewRow)=>rows.filter(x=>x.row.key!==v.row.key&&!x.row.accountEvidenceOnly&&group(x)===group(v));
 const blocked=(v:ReviewRow)=>v.match.archived?'Archived company or facility.':siblings(v).some(x=>x.decision==='keep'||x.decision==='unreviewed')?'Another source row at this scope is kept or not reviewed. Resolve in reconciliation first.':'';
 const evidenceFor=(v:ReviewRow,s:Settings)=>{
  // Attach only explicitly reviewed historical evidence at an identical
  // source-US facility. Overrides and named-location matches are not inferred.
  if(s.scope_mode!=='source'||!/^.+\|.+,[a-z]{2}$/.test(v.match.comparison_key))return [];
  return rows.filter(x=>x.row.accountEvidenceOnly&&x.decision==='keep'&&x.match.comparison_key===v.match.comparison_key).map(x=>({worksheet:x.source.label,filename:x.source.filename,record:x.row.record,kind:x.row.kind,raw:x.row.raw}));
 };
 const make=(v:ReviewRow):RequestRow=>({...opts(v),key:v.row.key,kind:v.row.kind,worksheet:v.source.label,filename:v.source.filename,record:v.row.record,raw:v.row.raw,snapshot_on:asOf,owner_id:v.ownerId,evidence:evidenceFor(v,opts(v))});
 const invalidate=(preserveReview=false)=>{setOutcomes(prev=>{const keep:Record<string,Outcome>={};Object.values(prev).filter(x=>x.status==='imported'||x.status==='already_imported'||(preserveReview&&x.status==='review')).forEach(x=>{keep[x.key]=x;});return keep;});setRequests({});setSelected({});};
 const change=(v:ReviewRow,p:Partial<Settings>)=>{if(lock.current)return;setSettings(prev=>({...prev,[v.row.key]:{...opts(v),...p}}));invalidate();};
const state = (v: ReviewRow): Outcome['status'] | 'blocked' | 'pending' =>
  blocked(v) ? 'blocked' : outcomes[v.row.key]?.status || 'pending';
 const ready=candidates.filter(v=>state(v)==='ready'&&outcomes[v.row.key]?.plan);
 const chosen=ready.filter(v=>selected[v.row.key]).length;
 const imported=candidates.filter(v=>['imported','already_imported'].includes(state(v))).length;
 const needs=candidates.filter(v=>['blocked','review'].includes(state(v))).length;
 const eligible=candidates.filter(v=>!blocked(v)&&!['imported','already_imported'].includes(state(v))).length;
 async function run(apply:boolean){
  if(lock.current)return;
  const batchRows=apply?ready.filter(v=>selected[v.row.key]&&requests[v.row.key]).map(v=>({...requests[v.row.key],expected:outcomes[v.row.key].plan})):candidates.filter(v=>!blocked(v)&&!['imported','already_imported'].includes(state(v))).map(make);
  if(!batchRows.length)return;
  if(apply&&!window.confirm('Import '+batchRows.length+' selected AE records? This creates current pipeline records, not historical activity or KPI events.'))return;
  lock.current=true;setBusy(apply?'Importing':'Checking');setError('');setSelected({});
  if(!apply){invalidate();const next:Record<string,RequestRow>={};batchRows.forEach(r=>{next[r.key]=r;});setRequests(next);}
  try{const size=apply?10:30;
   for(let i=0;i<batchRows.length;i+=size){const batch=batchRows.slice(i,i+size);setBusy((apply?'Importing ':'Checking ')+Math.min(i+size,batchRows.length)+' / '+batchRows.length);
    const response=await salesRequest<{results:Outcome[]}>(base+(apply?'/apply':'/preview'),{method:'POST',body:JSON.stringify({rows:batch})});
    const keys=new Set(response.results.map(r=>r.key));
    if(response.results.length!==batch.length||keys.size!==batch.length||batch.some(r=>!keys.has(r.key)))throw Error('Incomplete result. Run preflight again.');
    setOutcomes(prev=>{const next={...prev};response.results.forEach(r=>{next[r.key]=r;});return next;});
    if(apply&&response.results.some(r=>!['imported','already_imported'].includes(r.status))){setError('A row needs review. Remaining batches stopped. Run preflight again.');invalidate(true);break;}
   }
  }catch(e){setError(errorMessage(e)+(apply?' Some rows may already be imported. Run preflight to verify before trying again.':''));invalidate(true);}
  finally{lock.current=false;setBusy('');}
 }
 const filtered=candidates.filter(v=>(filter==='all'||state(v)===filter||filter==='needs'&&['review','blocked'].includes(state(v))||filter==='complete'&&['imported','already_imported'].includes(state(v)))&&(!query.trim()||[v.row.company,locationLabel(v.row),v.source.label,v.row.kind].join(' ').toLowerCase().includes(query.toLowerCase().trim())));
 const pages=Math.max(1,Math.ceil(filtered.length/PAGE)),current=Math.min(page,pages),visible=filtered.slice((current-1)*PAGE,current*PAGE);
 function receipt(){const body=[['Worksheet','CSV record','Account','Location','Source status','Result status','Result','Target ID','Opportunity ID','Reviewed settings JSON'],...candidates.map(v=>[v.source.label,v.row.record,v.row.company,locationLabel(v.row),statusLabels[v.row.kind],state(v),blocked(v)||outcomes[v.row.key]?.message||'',outcomes[v.row.key]?.target_id||'',outcomes[v.row.key]?.opportunity_id||'',JSON.stringify(opts(v))])].map(x=>x.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF',body],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='btr-legacy-ae-import-'+asOf+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const textField=(v:ReviewRow,k:Exclude<keyof Settings,'counterparty_confirmed'|'use_today'|'verified_load'>,label:string,type='text',placeholder='')=><label key={k}>{label}<input type={type} value={String(opts(v)[k])} placeholder={placeholder} onChange={e=>change(v,{[k]:e.target.value})}/></label>;
 const yesField=(v:ReviewRow,k:'counterparty_confirmed'|'use_today'|'verified_load',label:string)=><label className="lm-check"><input type="checkbox" checked={opts(v)[k]} onChange={e=>change(v,k==='use_today'?{use_today:e.target.checked,followup_on:''}:{[k]:e.target.checked})}/>{label}</label>;
 return <>
 <header className="lm-header"><div><h2>Import AE pipeline</h2><p>Targets and opportunities · Snapshot {asOf}</p></div><button className="sales-button-secondary" type="button" disabled={!!busy} onClick={close}><ArrowLeft size={17}/>Back to reconciliation</button></header>
 <div className="lm-notice"><AlertCircle size={19}/><div><strong>Historical records are not new sales activity.</strong><p>Choose the current status, confirm relationship ownership, and verify historical wins against a completed load. Do not add duplicate BDR handoffs, new-win credit or unverified financial actuals.</p></div></div>
 <div className="lm-metrics">{[{label:'Reviewed AE rows',n:candidates.length,key:'all'},{label:'Ready',n:ready.length,key:'ready'},{label:'Needs review',n:needs,key:'needs'},{label:'Imported / present',n:imported,key:'complete'}].map(m=><button className={'lm-metric '+(filter===m.key?'lm-selected':'')} type="button" key={m.key} onClick={()=>{setFilter(m.key);setPage(1);}}><span>{m.label}</span><strong>{m.n}</strong></button>)}</div>
 <section className="lm-panel">
  <div className="lm-sectionhead"><div><h3>Preflight & import</h3><p>Expand a row to review its scope, optional estimates, dates and status requirements. Select only ready rows after preflight.</p></div><span className="lm-total">{chosen} selected</span></div>
  <div className="lm-import-buttons">
   <button className="sales-button-secondary" disabled={!!busy||!reasons||!eligible} type="button" onClick={()=>run(false)}><RefreshCw size={16}/>Run preflight</button>
   <button className="sales-button-secondary" disabled={!!busy||!ready.length} type="button" onClick={()=>{const next:Record<string,boolean>={};ready.forEach(v=>{next[v.row.key]=true;});setSelected(next);}}>Select all ready</button>
   <button className="sales-button-primary" disabled={!!busy||!chosen} type="button" onClick={()=>run(true)}><CheckCircle size={16}/>Import {chosen} selected</button>
   <button className="sales-button-secondary" disabled={!!busy||!candidates.length} type="button" onClick={receipt}><Download size={16}/>Receipt CSV</button>
  </div>
  {!reasons&&!error&&<SalesLoader mode="panel"/>}{!reasons&&error&&<button className="sales-button-secondary" type="button" onClick={options}>Reload settings</button>}
  {busy&&<div className="lm-notice" role="status"><SalesLoader mode="panel"/><span>{busy}</span></div>}{error&&<div className="lm-error" role="alert"><AlertCircle size={16}/>{error}</div>}
 </section>
 <section className="lm-panel">
  <div className="lm-filters"><label className="lm-search"><Search size={16}/><input aria-label="Search AE rows" placeholder="Search company, worksheet or status…" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><select aria-label="Filter results" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1);}}>{[['all','All rows'],['pending','Not checked'],['ready','Ready'],['needs','Needs review'],['complete','Imported / present']].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
  <div className="lm-table-scroll"><table className="lm-table lm-import-table lm-ae-table"><thead><tr><th>Select</th><th>Company / facility</th><th>Status & owner</th><th>Reviewed direction</th><th>Preflight</th></tr></thead><tbody>
  {visible.map(v=>{const r=v.row,s=opts(v),k=r.key,status=state(v),out=outcomes[k],locked=!!busy||['imported','already_imported','blocked'].includes(status);
   return <React.Fragment key={k}><tr className={expanded===k?'lm-expanded':''}>
    <td><input aria-label={'Select '+r.company} type="checkbox" disabled={!!busy||status!=='ready'||!out?.plan} checked={!!selected[k]&&status==='ready'} onChange={e=>setSelected(prev=>({...prev,[k]:e.target.checked}))}/></td>
    <td><button type="button" className="lm-rowbutton" aria-expanded={expanded===k} onClick={()=>setExpanded(expanded===k?'':k)}><strong>{r.company} <ChevronDown size={14}/></strong><span>{locationLabel(r)||'No source location'}</span></button><small>{v.source.label} · CSV {r.record}</small></td>
    <td><strong>{statusLabels[r.kind]}</strong><small>{employees.find(e=>e.id===v.ownerId)?.name||'No AE selected'}</small><small>{r.opportunityType||r.stage}</small></td>
    <td><select aria-label={'Direction for '+r.company} disabled={locked} value={s.direction} onChange={e=>change(v,{direction:e.target.value})}><option value="">Choose direction</option><option value="supplier">Supplier</option><option value="customer">Customer</option></select><small>{s.scope_mode==='source'?'Source scope':s.scope_mode==='corporate'?'Corporate override':'Facility override'}</small></td>
    <td><span className={'lm-pill '+(['ready','imported','already_imported'].includes(status)?'lm-candidate':status==='pending'?'lm-evidence':'lm-review')}>{status.replace(/_/g,' ')}</span><small>{blocked(v)||out?.message||'Run preflight'}</small></td>
   </tr>
   {expanded===k&&<tr><td colSpan={5}><div className="lm-ae-editor">
    <div className="lm-ae-original"><h4>Source worksheet</h4><dl className="lm-raw">{[['Stage',r.stage],['Type',r.opportunityType],['Material',r.material],['Volume',r.volume],['Buy',r.buy],['Freight / WH',r.freight],['Sell',r.sell],['60-day probability',r.probability],['Created',orig(v,'date created','date added')],['First load',r.firstLoad],['Status date',r.statusDate],['Next contact',r.followUp],['Last advance',r.lastAdvance],['Desired next advance',r.nextAdvance],['Contact',r.contact],['Notes',r.notes]].filter(x=>!!x[1]).map(([label,val])=><React.Fragment key={label}><dt>{label}</dt><dd>{val}</dd></React.Fragment>)}</dl>
     <details><summary>All original fields</summary><dl className="lm-raw">{r.raw.filter(x=>x.value.trim()).map((x,i)=><React.Fragment key={i}><dt>{x.header}</dt><dd>{x.value}</dd></React.Fragment>)}</dl></details>
     <p>{evidenceFor(v,s).length} explicitly kept BDR evidence row(s) eligible to attach. No new handoff is created.</p>
    </div>
    <fieldset className="lm-ae-form" disabled={locked}>
     <div className="lm-ae-group"><h4>Identity &amp; follow-up</h4><div className="lm-ae-fields">
      <label>Scope<select value={s.scope_mode} onChange={e=>change(v,{scope_mode:e.target.value})}><option value="source">Use source location</option><option value="facility">Specify US facility</option><option value="corporate">Explicit corporate scope</option></select></label>
      {s.scope_mode==='facility'&&<>{textField(v,'city','Reviewed city')}{textField(v,'state','US state')}</>}
      <label>Opportunity type<select value={s.opportunity_type} onChange={e=>change(v,{opportunity_type:e.target.value})}><option value="">Use source type / unspecified</option>{types.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      {textField(v,'created_on','Verified creation date (override)','date')}
      {r.kind!=='lost'&&<>{!s.use_today&&textField(v,'followup_on','Next follow-up (override)','date')}{yesField(v,'use_today','Schedule today')}</>}
     </div><p className="lm-muted">A scope override requires a reviewer note. A valid original callback is preserved; blank becomes due today. An ambiguous date requires review.</p></div>
     <div className="lm-ae-group"><div className="lm-sectionhead"><h4>Reviewed material &amp; estimates</h4><button className="sales-button-secondary" type="button" onClick={()=>{if(window.confirm('Copy only if you have verified that source values are monthly pounds and US dollars per pound. Combined Freight/WH and 60-day probability are not copied. Continue?'))change(v,{monthly_lbs:numeric(r.volume),buy_price:numeric(r.buy),sell_price:numeric(r.sell),freight_per_lb:orig(v,'freight/wh')?'':numeric(orig(v,'freight'))});}}>Copy verified numeric fields</button></div>
      <div className="lm-ae-fields">{textField(v,'material','Material description')}{textField(v,'monthly_lbs','Monthly pounds','text','e.g. 80000')}{textField(v,'buy_price','Buy $/lb','text','e.g. 0.10')}{textField(v,'sell_price','Sell $/lb','text','e.g. 0.20')}{textField(v,'freight_per_lb','Freight $/lb','text','e.g. 0.025')}{textField(v,'warehouse_per_lb','Warehouse $/lb','text','0 for direct ship')}{textField(v,'probability','Reviewed close probability %','text','Optional')}{yesField(v,'counterparty_confirmed','Counterparty already identified')}</div><p className="lm-muted">Leave estimates unknown if not verified. Enter separate freight and warehouse amounts; use 0 for no warehouse cost. The original 60-day probability and combined charges are retained but not automatically converted.</p>
     </div>
     {(r.kind==='won'||r.kind==='ongoing')&&<div className="lm-ae-group"><h4>Verified first completed load</h4><div className="lm-ae-fields">{textField(v,'first_load_on','Actual first-load date','date')}{textField(v,'first_load_reference','cieTrade / transaction reference')}{yesField(v,'verified_load','I verified the completed transaction')}</div><p className="lm-muted">Date Won alone is not proof of a completed load.</p></div>}
     {r.kind==='lost'&&<div className="lm-ae-group"><h4>Historical loss</h4><div className="lm-ae-fields">{textField(v,'loss_on','Verified lost date (override)','date')}<label>Loss reason<select value={s.loss_reason_id} onChange={e=>change(v,{loss_reason_id:e.target.value})}><option value="">Choose reason</option>{(reasons||[]).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>{textField(v,'review_on','Optional review date','date')}</div></div>}
     <label>Reviewer note<textarea value={s.reviewer_note} rows={3} maxLength={4000} placeholder="Explain scope changes, source issues or loss reason…" onChange={e=>change(v,{reviewer_note:e.target.value})}/></label>
    </fieldset>
   </div></td></tr>}
   </React.Fragment>;
  })}
  {!visible.length&&<tr><td colSpan={5} className="lm-empty">No reviewed AE records match these filters.</td></tr>}
  </tbody></table></div><div className="lm-pagination"><span>{filtered.length} rows</span><div><button className="sales-button-secondary" type="button" disabled={current<=1} onClick={()=>{setPage(current-1);setExpanded('');}}>Previous</button><span>{current} / {pages}</span><button type="button" className="sales-button-secondary" disabled={current>=pages} onClick={()=>{setPage(current+1);setExpanded('');}}>Next</button></div></div>
 </section>
 </>;
}
