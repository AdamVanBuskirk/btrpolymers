import React,{useCallback,useEffect,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {AlertCircle,ArrowUpRight,Calendar,Clock,ChevronLeft,ChevronRight,Filter,Phone,RefreshCw,Search,Users} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import '../workspace-queues.scss';
import {wantRowOpen} from '../workspaceNavigation';
import {Empty,LoadError,useRemote} from '../commercialShared';
import {DirectionBadges,PriorityBadge} from '../leads/leadShared';
import {calendarDate,locationLabel} from '../leads/leadApi';
import {formatMainPhone} from '../commercialPhone';
import {dueLabels,milestoneLabels,prospectsApi,resolveScope,sortLabels,timeLabel,userName} from './prospectApi';
import type {Options,Prospect,Queue} from './prospectApi';

export function DueBadge({row}:{row:Prospect}){
  return <span className={'prospect-due prospect-due--'+row.due_bucket}><Clock size={13}/>{dueLabels[row.due_bucket]}</span>;
}
function Stats({data,due,review,change}:{data:Queue;due:string;review:string;change:(v:Record<string,string>)=>void}){
  const items=[{key:'all',label:'Assigned',n:data.stats.total,Icon:Users,tone:'neutral'},
    {key:'overdue',label:'Overdue',n:data.stats.overdue,Icon:AlertCircle,tone:'overdue'},
    {key:'today',label:'Due today',n:data.stats.today,Icon:Calendar,tone:'today'},
    {key:'upcoming',label:'Upcoming',n:data.stats.upcoming,Icon:Clock,tone:'upcoming'},
    {key:'review',label:'Needs review',n:data.stats.needs_review,Icon:Filter,tone:'review'}];
  return <div className="prospect-stats">{items.map(({key,label,n,Icon,tone})=>{
    const active=key==='review'?review==='true':review!=='true'&&due===key;
    return <button key={key} type="button" className={'prospect-stat prospect-stat--'+tone+(active?' is-active':'')} aria-pressed={active}
      onClick={()=>change(key==='review'?{review:review==='true'?'all':'true',due:'all'}:{due:key,review:'all'})}>
      <span className="prospect-stat-icon"><Icon size={19}/></span><div><span>{label}</span><strong>{n.toLocaleString()}</strong></div></button>;
  })}</div>;
}
const value=(p:URLSearchParams,k:string,valid:string[],fallback:string)=>{const v=p.get(k)||'';return valid.indexOf(v)!==-1?v:fallback;};
function integer(v:string|null,fallback:number,max:number){const n=Number(v);return v&&Number.isInteger(n)&&n>0&&n<=max?n:fallback;}
export default function ProspectQueue({options}:{options:Options}){
  const [params,setParams]=useSearchParams();const navigate=useNavigate();
  const view=resolveScope(params,options),scope=view.scope,bdr=view.bdr_id||'';
  const due=value(params,'due',['all','due','overdue','today','upcoming'],'all');
  const review=value(params,'review',['all','true','false'],'all');
  const priority=value(params,'priority',['all','low','normal','high'],'all');
  const direction=value(params,'direction',['all','supplier','customer','both'],'all');
  const milestone=value(params,'milestone',['all',...Object.keys(milestoneLabels)],'all');
  const sort=value(params,'sort',Object.keys(sortLabels),options.settings.sort_mode);
  const q=(params.get('q')||'').slice(0,200);
  const project=(options.projects||[]).some(p=>p.id===params.get('project_id'))?params.get('project_id')||'':'';
  const [search,setSearch]=useState(q);
  const [advanced,setAdvanced]=useState(priority!=='all'||milestone!=='all'||review!=='all'||!!project);
  useEffect(()=>setSearch(q),[q]);
  const page=integer(params.get('page'),1,100000),size=integer(params.get('page_size'),50,100);
  const request=new URLSearchParams({scope,due,review,priority,direction,milestone,sort,q,page:String(page),page_size:String(size)});
  if(bdr)request.set('bdr_id',bdr);
  if(project)request.set('project_id',project);
  const query=request.toString();
  const load=useCallback((signal:AbortSignal)=>prospectsApi.queue(new URLSearchParams(query),signal),[query]);
  const {data,error,reload}=useRemote(load);
  const change=(v:Record<string,string>,resetPage=true)=>{
    const next=new URLSearchParams(request);
    Object.keys(v).forEach(k=>v[k]?next.set(k,v[k]):next.delete(k));
    if(resetPage)next.set('page','1');
    if(next.get('scope')!=='team')next.delete('bdr_id');
    setParams(next);
  };
  const reset=()=>{setSearch('');const next=new URLSearchParams({scope});if(bdr)next.set('bdr_id',bdr);setParams(next);};
  const detailsUrl=(row:Prospect)=>'/sales/prospects/'+row.id+'?'+query;
  const pages=Math.max(1,Math.ceil((data?.total||0)/size));
  const active=[priority,milestone,review].filter(v=>v!=='all').length+(project?1:0);
  return <div className="commercial-page prospect-page workspace-queue">
    <header className="commercial-heading"><div><h1>{scope==='mine'?'My prospects':'Team prospects'}</h1><p>{scope==='mine'?'Work your call queue and keep qualification moving.':'Review assigned prospects, next calls and activity progress.'}</p></div>
      <div className="commercial-actions">
        {options.access.can_work&&options.access.can_view_team&&<div className="prospect-segment" role="group" aria-label="Prospect view"><button type="button" aria-pressed={scope==='mine'} onClick={()=>change({scope:'mine',bdr_id:''})}>My queue</button><button type="button" aria-pressed={scope==='team'} onClick={()=>change({scope:'team'})}>Team queue</button></div>}
        <Link to="/sales/prospects/handoffs" className="sales-button-secondary"><ArrowUpRight size={16}/>Handoff history</Link>
        <button className="sales-button-secondary" type="button" onClick={reload}><RefreshCw size={16}/>Refresh</button>
      </div>
    </header>
    {data&&<Stats data={data} due={due} review={review} change={change}/>}
    <section className="commercial-panel prospect-filters">
      <form onSubmit={e=>{e.preventDefault();change({q:search.trim()});}}>
        <label className="commercial-search"><Search size={18}/><input aria-label="Search prospects" placeholder="Company, facility, city or phone…" value={search} maxLength={200} onChange={e=>setSearch(e.target.value)}/></label>
        <button type="submit" className="sales-button-secondary">Search</button>
        <label className="prospect-filter"><span>Next call</span><select value={due} onChange={e=>change({due:e.target.value})}><option value="all">All dates</option><option value="due">Due now</option><option value="overdue">Overdue</option><option value="today">Today</option><option value="upcoming">Upcoming</option></select></label>
        <label className="prospect-filter"><span>Interest</span><select value={direction} onChange={e=>change({direction:e.target.value})}><option value="all">All interests</option><option value="supplier">Supplier</option><option value="customer">Customer</option><option value="both">Both</option></select></label>
        {scope==='team'&&<label className="prospect-filter"><span>BDR</span><select value={bdr} onChange={e=>change({bdr_id:e.target.value})}><option value="">All BDRs</option>{options.bdrs.map(u=><option key={u.id} value={u.id}>{userName(options.bdrs,u.id)}</option>)}</select></label>}
        <button type="button" className="sales-button-secondary" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}><Filter size={16}/>Filters{active?' ('+active+')':''}</button>
        <button type="button" className="commercial-text-button" onClick={reset}>Reset</button>
      </form>
      {advanced&&<div className="prospect-advanced">
        <label>Project<select value={project} onChange={e=>change({project_id:e.target.value})}><option value="">All projects</option>{(options.projects||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Priority<select value={priority} onChange={e=>change({priority:e.target.value})}><option value="all">All priorities</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></label>
        <label>Highest milestone<select value={milestone} onChange={e=>change({milestone:e.target.value})}><option value="all">All milestones</option>{Object.keys(milestoneLabels).map(k=><option key={k} value={k}>{milestoneLabels[k as keyof typeof milestoneLabels]}</option>)}</select></label>
        <label>Review<select value={review} onChange={e=>change({review:e.target.value})}><option value="all">All prospects</option><option value="true">Needs review</option><option value="false">No review needed</option></select></label>
      </div>}
    </section>
    <div className="lead-results-bar"><div><strong>{data?data.total.toLocaleString():'—'}</strong> prospects</div><div className="commercial-actions">
      <label className="prospect-filter"><span>Sort</span><select value={sort} onChange={e=>change({sort:e.target.value})}>{Object.keys(sortLabels).map(k=><option key={k} value={k}>{sortLabels[k as keyof typeof sortLabels]}</option>)}</select></label>
      <label className="prospect-filter"><span>Per page</span><select value={size} onChange={e=>change({page_size:e.target.value})}>{[25,50,100].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    </div></div>
    {error?<LoadError message={error} retry={reload}/>:!data?<SalesLoader/>:!data.items.length?
      <Empty title={page>1?'No prospects on this page':'No prospects match'} message="Change your filters or return to the assigned queue." action={page>1?'First page':'Reset filters'} onAction={page>1?()=>change({page:'1'},false):reset}/>:
      <div className="lead-table-wrap prospect-table-wrap"><table className="lead-table prospect-table"><thead><tr><th>Company / facility</th><th>Next call</th><th>Progress</th><th>Last activity</th><th>Interest / priority</th>{scope==='team'&&<th>BDR</th>}<th><span className="lead-sr-only">Open prospect</span></th></tr></thead>
      <tbody>{data.items.map(row=><tr key={row.id} onClick={e=>{if(wantRowOpen(e.target,window.getSelection()?.toString()||''))navigate(detailsUrl(row));}}>
        <td><Link className="lead-company-link" to={detailsUrl(row)} onClick={e=>e.stopPropagation()}>{row.company_name}</Link>
          <small>{[row.facility_name||'Corporate',locationLabel(row)].filter(Boolean).join(' · ')}</small>
          <small>{row.industry||'Industry not specified'}</small>{row.project_name&&<small className="prospect-project-chip">{row.project_name}</small>}
          {row.main_phone&&<small className="prospect-phone"><Phone size={12}/>{formatMainPhone(row.main_phone)}</small>}</td>
        <td><DueBadge row={row}/><small>{calendarDate(row.next_call_on)}</small>{row.needs_review&&<span className="prospect-review"><AlertCircle size={12}/>Review needed</span>}</td>
        <td><span className={'prospect-progress prospect-progress--'+row.highest_milestone}>{milestoneLabels[row.milestone]}</span><div className="prospect-progress-track" aria-label={'Milestone '+row.highest_milestone+' of 3'}>{[1,2,3].map(n=><i key={n} className={n<=row.highest_milestone?'complete':''}/>)}</div></td>
        <td><span>{row.last_disposition||'Not yet contacted'}</span><small>{timeLabel(row.last_activity_at)}</small>{row.unanswered_streak>0&&<small>{row.unanswered_streak} unanswered</small>}</td>
        <td><DirectionBadges lead={row}/><div className="prospect-priority"><PriorityBadge priority={row.priority}/></div></td>
        {scope==='team'&&<td>{row.assigned_bdr_name||userName(options.bdrs,row.assigned_bdr_id)}</td>}
        <td><Link className="lead-explore" aria-label={'Open '+row.company_name} to={detailsUrl(row)} onClick={e=>e.stopPropagation()}><ArrowUpRight size={17}/></Link></td>
      </tr>)}</tbody></table></div>}
    {data&&(pages>1||page>1)&&<div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={page<=1} onClick={()=>change({page:String(page-1)},false)}><ChevronLeft size={16}/>Previous</button><span>Page {page} of {pages}</span><button type="button" className="sales-button-secondary" disabled={page>=pages} onClick={()=>change({page:String(page+1)},false)}>Next<ChevronRight size={16}/></button></div>}
  </div>;
}
