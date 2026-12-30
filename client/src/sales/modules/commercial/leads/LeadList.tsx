import React,{useCallback,useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Plus,Search,ChevronLeft,ChevronRight,Filter,ArrowUpRight,RefreshCw,Users,Upload} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import SalesModal from '../../../core/components/SalesModal';
import {ActionEditor,Empty,LoadError,useRemote} from '../commercialShared';
import {formatMainPhone} from '../commercialPhone';
import {leadsApi,calendarDate,locationLabel,scopeLabel,statuses,userName} from './leadApi';
import type {LeadOptions,LeadRow,BulkResult,LeadStats} from './leadApi';
import {LeadBadge,PriorityBadge,DirectionBadges,BDRSelect} from './leadShared';

function BulkEditor({rows,options,close,changed}:{rows:LeadRow[];options:LeadOptions;close:()=>void;changed:()=>void}) {
  const [bdr,setBDR]=useState('');
  const [note,setNote]=useState('');
  const [result,setResult]=useState<BulkResult|null>(null);
  if(result)return <SalesModal title="Assignment results" onClose={close} onSubmit={e=>e.preventDefault()} size="large" footer={<button type="button" className="sales-button-primary" onClick={close}>Done</button>}>
    <div className="lead-batch-summary"><strong>{result.assigned} assigned</strong><span>{result.failed} not assigned</span></div>
    {result.failed>0&&<div className="commercial-history">{result.results.filter(r=>!r.ok).map(r=><article key={r.id}><strong>{scopeLabel(rows.find(x=>x.id===r.id)||{company_name:'Lead',facility_name:null})}</strong><p>{r.message||'Unable to assign lead.'}</p></article>)}</div>}
    <p className="commercial-muted">The lead list has been refreshed. Review any unsuccessful records before assigning them again.</p>
  </SalesModal>;
  return <ActionEditor title={'Assign '+rows.length+' '+(rows.length===1?'lead':'leads')} description="Assign selected available leads to one BDR." close={close} disabled={!bdr} label="Assign leads"
    submit={async()=>{const r=await leadsApi.assign(rows.map(l=>({id:l.id,version:l.version})),bdr,note);setResult(r);changed();}}>
    <BDRSelect options={options} value={bdr} onChange={setBDR}/>
    <label className="commercial-form-field">Assignment note (optional)<textarea className="lead-textarea" rows={3} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <div className="lead-selection-summary">{rows.slice(0,5).map(r=><span key={r.id}>{scopeLabel(r)}</span>)}{rows.length>5&&<span>+ {rows.length-5} more</span>}</div>
  </ActionEditor>;
}
function StatCards({stats,status,due,scope,change}:{stats:LeadStats;status:string;due:string;scope:string;change:(values:Record<string,string>)=>void}) {
  const cards=[
    {key:'available',label:'Available',count:stats.available,tone:'available'},
    {key:'assigned',label:'Assigned',count:stats.assigned,tone:'assigned'},
    {key:'on_hold',label:'On hold',count:stats.on_hold,tone:'on_hold'},
    {key:'disqualified',label:'Disqualified',count:stats.disqualified,tone:'disqualified'},
    {key:'handed_off',label:'Handed off',count:stats.handed_off||0,tone:'handed_off'},
    {key:'ae_owned',label:'AE owned',count:stats.ae_owned||0,tone:'handed_off'},
  ];
  return <div className="lead-stats">
    <button type="button" className={'lead-stat '+(status==='all'&&scope==='active'&&!due?'is-active':'')} onClick={()=>change({status:'all',review_due:'',scope:'active'})}><span>Total active leads</span><strong>{stats.total.toLocaleString()}</strong></button>
    {cards.map(c=><button type="button" key={c.key} className={'lead-stat lead-stat--'+c.tone+' '+(status===c.key&&scope==='active'&&!due?'is-active':'')}
      onClick={()=>change({status:c.key,review_due:'',scope:'active'})}><span>{c.label}</span><strong>{c.count.toLocaleString()}</strong></button>)}
    <button type="button" className={'lead-stat lead-stat--review '+(due==='true'?'is-active':'')} onClick={()=>change({status:'on_hold',review_due:'true',scope:'active'})}><span>Due for review</span><strong>{stats.due_for_review.toLocaleString()}</strong></button>
  </div>;
}
export default function LeadList({options}:{options:LeadOptions}) {
  const [params,setParams]=useSearchParams();
  const query=params.toString();
  const q=params.get('q')||'';
  const status=params.get('status')||'all';
  const scope=params.get('scope')||'active';
  const due=params.get('review_due')||'';
  const page=Math.min(100000,Math.max(1,Math.floor(Number(params.get('page'))||1)));
  const size=[25,50,100].includes(Number(params.get('page_size')))?Number(params.get('page_size')):50;
  const [search,setSearch]=useState(q);
  const regionParam=params.get('state_region')||'';
  const [region,setRegion]=useState(regionParam);
  const [advanced,setAdvanced]=useState(false);
  const [selected,setSelected]=useState<LeadRow[]>([]);
  const [bulk,setBulk]=useState<LeadRow[]|null>(null);
  useEffect(()=>{setSearch(q);},[q]);
  useEffect(()=>{setRegion(regionParam);},[regionParam]);
  useEffect(()=>{setSelected([]);},[query]);
  const request=useCallback((signal:AbortSignal)=>{
    const next=new URLSearchParams(query);
    next.set('page',String(page));next.set('page_size',String(size));
    return leadsApi.list(next,signal);
  },[query,page,size]);
  const {data,error,reload}=useRemote(request);
  const loadStats=useCallback((signal:AbortSignal)=>leadsApi.stats(signal),[]);
  const stats=useRemote(loadStats);
  const refresh=()=>{setSelected([]);reload();stats.reload();};
  const change=(values:Record<string,string>,resetPage=true)=>{
    const updated=new URLSearchParams(params);
    Object.keys(values).forEach(key=>{if(values[key])updated.set(key,values[key]);else updated.delete(key);});
    if(resetPage)updated.set('page','1');
    setSelected([]);setParams(updated);
  };
  const clear=()=>{setSearch('');setRegion('');setSelected([]);setParams({});};
  const eligible=(data?.items||[]).filter(r=>r.status==='available'&&r.scope_active);
  const selectedIds=new Set(selected.map(r=>r.id));
  const allSelected=eligible.length>0&&eligible.every(r=>selectedIds.has(r.id));
  const toggle=(row:LeadRow)=>setSelected(previous=>previous.some(x=>x.id===row.id)?previous.filter(x=>x.id!==row.id):previous.concat(row));
  const totalPages=Math.max(1,Math.ceil((data?.total||0)/size));
  const activeFilters=['industry','state_region','source_id','process_id','assigned_bdr_id','priority','review_due'].filter(k=>!!params.get(k)&&params.get(k)!=='all').length;
  return <div className="commercial-page lead-page">
    <header className="commercial-heading"><div><h1>Leads</h1><p>Manage the lead database and distribute prospects to BDRs.</p></div>
      <div className="commercial-actions"><button className="sales-button-secondary" type="button" onClick={refresh}><RefreshCw size={16}/>Refresh</button><Link className="sales-button-secondary" to="/sales/leads/projects">Projects</Link><Link className="sales-button-secondary" to="/sales/leads/import"><Upload size={16}/>Import leads</Link><Link className="sales-button-primary" to="/sales/leads/new"><Plus size={18}/>Add lead</Link></div></header>
    {stats.data&&<StatCards stats={stats.data} status={status} due={due} scope={scope} change={change}/>}
    {stats.error&&<div className="lead-alert" role="alert">Unable to load lead totals. <button className="commercial-text-button" onClick={stats.reload}>Try again</button></div>}
    {stats.data&&(stats.data.needs_reassignment>0||stats.data.archived_scope>0)&&<div className="lead-attention">
      {stats.data.needs_reassignment>0&&<button type="button" onClick={()=>change({status:'assigned',scope:'active',review_due:''})}>{stats.data.needs_reassignment} assigned lead(s) need reassignment</button>}
      {stats.data.archived_scope>0&&<button type="button" onClick={()=>change({scope:'archived',status:'all',review_due:''})}>{stats.data.archived_scope} lead(s) have archived scopes</button>}
    </div>}
    <section className="commercial-panel lead-filter-panel">
      <form className="lead-filter-top" onSubmit={e=>{e.preventDefault();change({q:search.trim(),state_region:region.trim()});}}>
        <label className="commercial-search"><Search size={18}/><input aria-label="Search leads" placeholder="Search company, facility, city or phone…" maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <button type="submit" className="sales-button-secondary">Search</button>
        <label className="lead-filter-inline"><span>Status</span><select value={status} onChange={e=>change({status:e.target.value,review_due:''})}><option value="all">All statuses</option>{Object.keys(statuses).map(k=><option value={k} key={k}>{statuses[k as keyof typeof statuses]}</option>)}</select></label>
        <label className="lead-filter-inline"><span>Interest</span><select value={params.get('direction')||'all'} onChange={e=>change({direction:e.target.value})}><option value="all">All interests</option><option value="supplier">Supplier</option><option value="customer">Customer</option><option value="both">Both</option></select></label>
        <button type="button" className={'sales-button-secondary '+(advanced?'lead-filter-active':'')} aria-expanded={advanced} onClick={()=>setAdvanced(a=>!a)}><Filter size={16}/>Filters{activeFilters>0?' ('+activeFilters+')':''}</button>
        <button type="button" className="commercial-text-button" onClick={clear}>Reset</button>
      </form>
      {advanced&&<div className="lead-filter-grid">
        <label>Industry<select value={params.get('industry')||''} onChange={e=>change({industry:e.target.value})}><option value="">All industries</option>{options.industries.map(i=><option key={i.id} value={i.name}>{i.name}{!i.is_active?' (archived)':''}</option>)}</select></label>
        <label>State / region<div className="lead-region-filter"><input placeholder="e.g. OH" maxLength={100} value={region} onChange={e=>setRegion(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();change({state_region:region.trim()});}}}/><button type="button" className="sales-button-secondary commercial-small-button" onClick={()=>change({state_region:region.trim()})}>Apply</button></div></label>
        <label>Source<select value={params.get('source_id')||''} onChange={e=>change({source_id:e.target.value})}><option value="">All sources</option>{options.sources.map(s=><option key={s.id} value={s.id}>{s.name}{!s.is_active?' (archived)':''}</option>)}</select></label>
        <label>Manufacturing process<select value={params.get('process_id')||''} onChange={e=>change({process_id:e.target.value})}><option value="">All processes</option>{options.processes.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>BDR<select value={params.get('assigned_bdr_id')||''} onChange={e=>change({assigned_bdr_id:e.target.value})}><option value="">All BDRs</option><option value="unassigned">Unassigned</option>{options.bdrs.map(b=><option key={b.id} value={b.id}>{userName(options.bdrs,b.id)}</option>)}</select></label>
        <label>Priority<select value={params.get('priority')||'all'} onChange={e=>change({priority:e.target.value})}><option value="all">All priorities</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></label>
        <label>Scope<select value={scope} onChange={e=>change({scope:e.target.value})}><option value="active">Active scopes</option><option value="archived">Archived scopes</option><option value="all">All scopes</option></select></label>
        <label>Review due<select value={due} onChange={e=>change({review_due:e.target.value,status:e.target.value==='true'?'on_hold':status})}><option value="">All dates</option><option value="true">Due for review</option><option value="false">Not due</option></select></label>
      </div>}
    </section>
    <div className="lead-results-bar">
      <div><strong>{data?data.total.toLocaleString():'—'}</strong> leads{selected.length>0&&<span className="lead-selected-count">{selected.length} selected</span>}</div>
      <div className="commercial-actions">
        <button type="button" className="sales-button-primary" disabled={!selected.length} onClick={()=>setBulk(selected.slice())}><Users size={16}/>Assign selected</button>
        {selected.length>0&&<button type="button" className="commercial-text-button" onClick={()=>setSelected([])}>Clear selection</button>}
        <label className="lead-filter-inline"><span>Sort</span><select value={params.get('sort')||'priority'} onChange={e=>change({sort:e.target.value})}><option value="priority">Priority</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="company">Company</option><option value="review">Review date</option></select></label>
        <label className="lead-filter-inline"><span>Per page</span><select value={size} onChange={e=>change({page_size:e.target.value})}>{[25,50,100].map(n=><option value={n} key={n}>{n}</option>)}</select></label>
      </div>
    </div>
    {error?<LoadError message={error} retry={reload}/>:!data?<SalesLoader/>:data.items.length===0?<Empty title="No leads found" message="Add a lead or adjust your filters."/>:
      <div className="lead-table-wrap"><table className="lead-table"><thead><tr>
        <th className="lead-checkbox-col"><input type="checkbox" aria-label="Select all available leads on this page" disabled={!eligible.length} checked={allSelected} onChange={()=>setSelected(allSelected?[]:eligible)}/></th>
        <th>Company / facility</th><th>Interest</th><th>Status</th><th>BDR</th><th>Priority</th><th>Source</th><th>Review</th><th><span className="lead-sr-only">Open lead</span></th>
      </tr></thead><tbody>{data.items.map(r=><tr key={r.id} className={selectedIds.has(r.id)?'is-selected':''}>
        <td><input type="checkbox" aria-label={'Select '+scopeLabel(r)} disabled={r.status!=='available'||!r.scope_active} checked={selectedIds.has(r.id)} onChange={()=>toggle(r)}/></td>
        <td><Link className="lead-company-link" to={'/sales/leads/'+r.id}>{r.company_name}</Link><small>{[r.facility_name||'Corporate',locationLabel(r)].filter(Boolean).join(' · ')}</small><small>{[r.industry,formatMainPhone(r.main_phone||'')].filter(Boolean).join(' · ')}</small>{!r.scope_active&&<span className="lead-muted-tag">Archived scope</span>}</td>
        <td><DirectionBadges lead={r}/></td><td><LeadBadge status={r.status}/></td>
        <td>{r.assigned_bdr_name||'—'}{r.status==='assigned'&&!r.assigned_bdr_eligible&&<small className="lead-warn">Needs reassignment</small>}</td>
        <td><PriorityBadge priority={r.priority}/></td><td>{(r.source_ids||[]).map(id=>options.sources.find(s=>s.id===id)?.name||'Unknown source').join(', ')||'—'}</td>
        <td><span className={r.review_due?'lead-warn':''}>{calendarDate(r.review_on)}</span>{r.review_due&&<small className="lead-warn">Due</small>}</td>
        <td><Link className="lead-explore" aria-label={'Open '+scopeLabel(r)} to={'/sales/leads/'+r.id}><ArrowUpRight size={17}/></Link></td>
      </tr>)}</tbody></table></div>}
    {data&&(totalPages>1||page>1)&&<div className="commercial-pagination"><button className="sales-button-secondary" disabled={page<=1} onClick={()=>change({page:String(page-1)},false)}><ChevronLeft size={16}/>Previous</button><span>Page {page} of {totalPages}</span><button className="sales-button-secondary" disabled={page>=totalPages} onClick={()=>change({page:String(page+1)},false)}>Next<ChevronRight size={16}/></button></div>}
    {bulk&&<BulkEditor rows={bulk} options={options} close={()=>setBulk(null)} changed={refresh}/>}
  </div>;
}
