import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {Upload,FileSpreadsheet,Download,Search,ChevronLeft,ChevronRight,AlertCircle,CheckCircle2} from 'lucide-react';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {salesRequest} from '../../../core/api/salesApi';
import SalesLoader from '../../../core/components/SalesLoader';
import {ActionEditor,Empty,errorMessage} from '../commercialShared';
import {parseLeadCsv,reviewCsv} from './leadImportCsv';
import type {ImportRow,ImportResult} from './leadImportCsv';
import './lead-import.scss';

const endpoint='/commercial/leads/import';
const request=(operation:'preview'|'apply',data:object)=>salesRequest<{results:ImportResult[]}>(endpoint+'/'+operation,{method:'POST',body:JSON.stringify(data)});

export default function LeadImport(){
  const [rows,setRows]=useState<ImportRow[]>([]);
  const [filename,setFilename]=useState('');
  const [results,setResults]=useState<ImportResult[]>([]);
  const [selected,setSelected]=useState<number[]>([]);
  const [status,setStatus]=useState('all');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [error,setError]=useState('');
  const [progress,setProgress]=useState('');
  const lock=useRef(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const map=useMemo(()=>new Map(rows.map(r=>[r.row_number,r])),[rows]);
  const ready=results.filter(r=>r.status==='ready');
  const reviewed=results.filter(r=>r.status==='review');
  const imported=results.filter(r=>r.status==='imported');
  const selectedIds=new Set(selected);
  const visible=results.filter(r=>{
    if(status!=='all'&&r.status!==status)return false;
    const row=map.get(r.row_number);const q=search.trim().toLowerCase();
    return !q||[row?.cells[3],row?.cells[4],row?.cells[5],r.message,String(r.row_number)].join(' ').toLowerCase().includes(q);
  });
  const totalPages=Math.max(1,Math.ceil(visible.length/50));
  const currentPage=Math.min(page,totalPages);
  const list=visible.slice((currentPage-1)*50,currentPage*50);
  const eligible=list.filter(r=>r.status==='ready');
  const allPage=eligible.length>0&&eligible.every(r=>selectedIds.has(r.row_number));
  useEffect(()=>{
    if(!busy)return;
    const listener=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',listener);
    return ()=>window.removeEventListener('beforeunload',listener);
  },[busy]);
  async function pick(file:File|undefined){
    if(!file||lock.current)return;
    setError('');setRows([]);setResults([]);setSelected([]);setFilename('');setPage(1);setStatus('all');setSearch('');
    if(file.size>8*1024*1024||!file.name.toLowerCase().endsWith('.csv')){setError('Choose a CSV file under 8 MB.');return;}
    lock.current=true;setBusy(true);
    try{const parsed=parseLeadCsv(await file.text());setRows(parsed);setFilename(file.name);}
    catch(e){setError(errorMessage(e));}
    finally{lock.current=false;setBusy(false);}
  }
  async function preview(){
    if(lock.current||!rows.length)return;
    lock.current=true;setBusy(true);setError('');setResults([]);setSelected([]);setProgress('Checking sources, company and facility matches…');
    try{
      const result=await request('preview',{rows});
      if(result.results.length!==rows.length)throw new Error('Incomplete preview. Please retry.');
      setResults(result.results);setPage(1);setStatus('all');
    }catch(e){setError(errorMessage(e));}
    finally{lock.current=false;setBusy(false);setProgress('');}
  }
  async function apply(){
    if(lock.current)return;
    const chosen=ready.filter(r=>selectedIds.has(r.row_number)&&r.plan);
    if(!chosen.length)return;
    lock.current=true;setBusy(true);setError('');
    let done=0;
    try{
      for(let i=0;i<chosen.length;i+=25){
        const batch=chosen.slice(i,i+25);
        setProgress('Importing '+done+' of '+chosen.length+' selected leads…');
        try{
          const response=await request('apply',{rows:batch.map(r=>map.get(r.row_number)!),plans:batch.map(r=>({row_number:r.row_number,...r.plan!}))});
          if(response.results.length!==batch.length)throw new Error('Incomplete batch response.');
          const byNumber=new Map(response.results.map(r=>[r.row_number,r]));
          setResults(previous=>previous.map(r=>byNumber.has(r.row_number)?{...r,...byNumber.get(r.row_number)!}:r));
          setSelected(previous=>previous.filter(id=>!byNumber.has(id)));
          done+=batch.length;
        }catch(e){
          const batchIds=new Set(batch.map(r=>r.row_number));
          setResults(previous=>previous.map(r=>batchIds.has(r.row_number)?{...r,status:'review' as const,message:'Batch outcome uncertain or blocked. Run preview again before retrying.'}:r));
          setSelected(previous=>previous.filter(id=>!batchIds.has(id)));
          setError('Stopped after '+done+' completed rows. '+errorMessage(e)+' Preview again before retrying; prior successful imports are not duplicated.');
          break;
        }
      }
    }finally{setConfirm(false);lock.current=false;setBusy(false);setProgress('');setStatus('all');setPage(1);}
  }
  function exportReview(){
    const blob=new Blob(['\uFEFF',reviewCsv(rows,results)],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='plastic-news-import-review.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const selectPage=()=>setSelected(prev=>allPage?prev.filter(id=>!eligible.some(r=>r.row_number===id)):Array.from(new Set(prev.concat(eligible.map(r=>r.row_number)))));
  return <div className="commercial-page lead-page lead-import">
    <SalesBreadcrumbs items={[{label:'Leads',to:'/sales/leads'},{label:'Import leads'}]}/>
    <header className="commercial-heading"><div><h1>Import leads</h1><p>Accounts / Plastic News</p></div>{!busy&&<Link className="sales-button-secondary" to="/sales/leads">Back to leads</Link>}</header>
    <section className="commercial-panel">
      <div className="lead-import-intake">
        <div className="lead-import-file"><FileSpreadsheet size={27}/><div><strong>{filename||'Choose your Plastic News CSV'}</strong><small>{rows.length?rows.length.toLocaleString()+' records':'Export only the Plastic News tab as CSV with its original headers.'}</small></div></div>
        <input type="file" ref={fileInput} accept=".csv,text/csv" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';void pick(f);}}/>
        <div className="commercial-actions"><button type="button" className="sales-button-secondary" disabled={busy} onClick={()=>fileInput.current?.click()}><Upload size={16}/>Choose CSV</button><button type="button" className="sales-button-primary" disabled={busy||!rows.length} onClick={preview}><Search size={16}/>{results.length?'Preview again':'Preview import'}</button></div>
      </div>
      <div className="lead-import-rules"><AlertCircle size={18}/><p>Only unassigned suppliers and customers with a usable phone and facility location are eligible. Previously assigned records, competitors, unknown types and ambiguous matches remain in review. Preview does not write to the database.</p></div>
      {error&&<div className="sales-error" role="alert">{error}</div>}
      {busy&&!confirm&&<div className="lead-import-progress"><SalesLoader mode="panel"/><span role="status">{progress||'Reading CSV…'}</span></div>}
    </section>
    {!!results.length&&<>
      <div className="lead-import-stats">
        {[{k:'all',label:'Total records',n:results.length},{k:'ready',label:'Ready to import',n:ready.length},{k:'review',label:'Needs review / excluded',n:reviewed.length},{k:'imported',label:'Imported this session',n:imported.length}].map(x=><button key={x.k} type="button" className={'lead-stat lead-import-stat--'+x.k+(status===x.k?' is-active':'')} disabled={busy} onClick={()=>{setStatus(x.k);setPage(1);}}><span>{x.label}</span><strong>{x.n.toLocaleString()}</strong></button>)}
      </div>
      <section className="commercial-panel lead-import-toolbar">
        <label className="commercial-search"><Search size={17}/><input aria-label="Search preview" placeholder="Search company, location or reason…" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>
        <div className="commercial-actions"><button type="button" className="sales-button-secondary" disabled={busy||!reviewed.length} onClick={exportReview}><Download size={16}/>Review CSV</button><button type="button" className="sales-button-secondary" disabled={busy||!ready.length} onClick={()=>setSelected(ready.map(r=>r.row_number))}>Select all ready ({ready.length})</button><button type="button" className="commercial-text-button" disabled={busy||!selected.length} onClick={()=>setSelected([])}>Clear</button><button className="sales-button-primary" type="button" disabled={busy||!selected.length} onClick={()=>setConfirm(true)}>Import selected ({selected.length})</button></div>
      </section>
      {!list.length?<Empty title="No matching preview records"/>:<div className="lead-table-wrap"><table className="lead-table lead-import-table"><thead><tr>
        <th><input type="checkbox" aria-label="Select ready rows on this page" checked={allPage} disabled={busy||!eligible.length} onChange={selectPage}/></th><th>CSV record</th><th>Company / facility</th><th>Interest</th><th>Industry / priority</th><th>Status</th><th>Match / review reason</th>
      </tr></thead><tbody>{list.map(r=>{const c=map.get(r.row_number)?.cells||[];return <tr key={r.row_number} className={selectedIds.has(r.row_number)?'is-selected':''}>
        <td><input type="checkbox" aria-label={'Select CSV record '+r.row_number} disabled={busy||r.status!=='ready'} checked={selectedIds.has(r.row_number)} onChange={()=>setSelected(prev=>prev.includes(r.row_number)?prev.filter(id=>id!==r.row_number):prev.concat(r.row_number))}/></td>
        <td>{r.row_number}</td><td><strong>{c[3]}</strong><small>{[c[4],c[5],r.country].filter(Boolean).join(', ')}</small><small>{c[2]} · {c[6]}</small></td><td>{c[12]||'Unknown'}</td><td>{r.industry||'—'}<small>{r.priority||c[1]}</small></td><td><span className={'lead-import-badge lead-import-badge--'+r.status}>{r.status==='ready'?'Ready':r.status==='imported'?'Imported':'Review'}</span></td><td>{r.message}{r.lead_id&&<small><Link to={'/sales/leads/'+r.lead_id}>Open lead</Link></small>}</td>
      </tr>;})}</tbody></table></div>}
      <div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={16}/>Previous</button><span>Page {currentPage} of {totalPages} · {visible.length} records</span><button type="button" className="sales-button-secondary" disabled={currentPage>=totalPages} onClick={()=>setPage(currentPage+1)}>Next<ChevronRight size={16}/></button></div>
      {imported.length>0&&<div className="commercial-notice"><CheckCircle2 size={18}/>{imported.length} available leads created. No BDRs assigned.</div>}
    </>}
    {confirm&&<ActionEditor title="Import selected facility leads" close={()=>setConfirm(false)} label={'Import '+selected.length+' leads'} submit={apply}>
      <p>This creates available, unassigned leads only. Existing companies and facilities are reused when matched; existing lead records are not changed. Each row is checked again before creating records.</p>
      {busy&&<p role="status">{progress}</p>}
    </ActionEditor>}
  </div>;
}
