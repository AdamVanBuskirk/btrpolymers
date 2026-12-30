import React,{useCallback,useEffect,useState} from 'react';
import {Link,Navigate,Route,Routes,useParams,useSearchParams,useNavigate} from 'react-router-dom';
import {ArrowLeft,ArrowUpRight,CheckCircle2,ChevronLeft,ChevronRight,Clock,History,RefreshCw,Search,AlertCircle,Layers} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {Badge,Empty,LoadError,Notice,useRemote} from '../commercialShared';
import {MoreActions,PrimaryContact,RecordFacts,RecordTabs} from '../RecordWorkspace';
import type {RecordTab} from '../RecordWorkspace';
import {wantRowOpen} from '../workspaceNavigation';
import '../workspace-queues.scss';
import {channelLabels,timeLabel,userName} from '../prospects/prospectApi';
import {ProspectModal} from '../prospects/ProspectEditors';
import {handoffApi,routeLabels,statusLabels} from './handoffApi';
import type {Action,HandoffDetail,HandoffRow,HandoffScope,HandoffStatus} from './handoffApi';
import '../commercial.scss';
import '../leads/leads.scss';
import '../prospects/prospects.scss';
import './handoffs.scss';

type Mode='sent'|'targets';
const base=(mode:Mode)=>mode==='sent'?'/sales/prospects/handoffs':'/sales/targets/inbox';
const location=(r:HandoffRow)=>[r.facility_name||'Corporate',r.city,r.state_region].filter(Boolean).join(' · ');
function StatusBadge({status}:{status:HandoffStatus}){return <Badge tone={status==='target'?'green':status==='pending'?'amber':'gray'}>{statusLabels[status]}</Badge>;}
function Person({name}:{name:string|null}){return <>{name||'Sales team member'}</>;}
function resolveView(mode:Mode,p:URLSearchParams,access:NonNullable<ReturnType<typeof useCommercialAccess>['access']>):HandoffScope{
 if(mode==='sent')return access.can_view_prospect_team&&(!access.can_work_prospects||p.get('scope')==='team')?'team':'sent';
 return access.can_manage_handoffs&&(!access.roles.includes('ae')||p.get('scope')!=='inbox')?'team':'inbox';
}
function HandoffQueue({mode,scope}:{mode:Mode;scope:HandoffScope}){
 const [params,setParams]=useSearchParams(),{access}=useCommercialAccess(),navigate=useNavigate();
 const raw=params.get('status'),status=raw==='pending'||raw==='closed'||raw==='target'||raw==='all'?raw:mode==='targets'?'pending':'all';
 const q=(params.get('q')||'').slice(0,200);
 const [search,setSearch]=useState(q);useEffect(()=>setSearch(q),[q]);
 const page=Math.min(100000,Math.max(1,Math.floor(Number(params.get('page'))||1)));
 const query=new URLSearchParams({scope,status,q,page:String(page),page_size:'30'}).toString();
 const load=useCallback((signal:AbortSignal)=>handoffApi.queue(new URLSearchParams(query),signal),[query]);
 const result=useRemote(load),data=result.data;
 const change=(patch:Record<string,string>)=>{const next=new URLSearchParams(query);next.set('page','1');Object.keys(patch).forEach(k=>next.set(k,patch[k]));setParams(next);};
 const pages=Math.max(1,Math.ceil((data?.total||0)/30));
 return <div className="commercial-page prospect-page handoff-page workspace-queue">
  {mode==='sent'&&<SalesBreadcrumbs items={[{label:'Prospects',to:'/sales/prospects'},{label:'Handoff history'}]}/>}
  <header className="commercial-heading"><div><h1>{mode==='targets'?'Handoff inbox':'Handoff history'}</h1><p>{mode==='targets'?'Review incoming handoffs and create targets for further qualification.':'Review transferred prospects and their outcomes.'}</p></div>
   <div className="commercial-actions">{mode==='targets'&&<Link className="sales-button-secondary" to="/sales/targets"><ArrowLeft size={16}/>Targets</Link>}{mode==='sent'&&<Link className="sales-button-secondary" to="/sales/prospects"><ArrowLeft size={16}/>Prospects</Link>}
    {(mode==='targets'?access?.can_manage_handoffs&&access.roles.includes('ae'):access?.can_work_prospects&&access?.can_view_prospect_team)&&<div className="prospect-segment" role="group" aria-label="Workspace"><button type="button" aria-pressed={scope!=='team'} onClick={()=>change({scope:mode==='targets'?'inbox':'sent'})}>{mode==='targets'?'My inbox':'My handoffs'}</button><button type="button" aria-pressed={scope==='team'} onClick={()=>change({scope:'team'})}>Team</button></div>}
    <button type="button" className="sales-button-secondary" onClick={result.reload}><RefreshCw size={16}/>Refresh</button>
   </div></header>
  <div className="handoff-tabs" role="group" aria-label="Handoff status">
   {([['all','All'],['pending','Awaiting review'],['target','Targets created'],['closed','Closed']] as const).map(([k,label])=><button type="button" key={k} aria-pressed={status===k} onClick={()=>change({status:k})}>{label}</button>)}
  </div>
  <section className="commercial-panel handoff-filters"><form onSubmit={e=>{e.preventDefault();change({q:search.trim()});}}><label className="commercial-search"><Search size={18}/><input aria-label="Search handoffs" value={search} maxLength={200} placeholder="Company, facility, city or state…" onChange={e=>setSearch(e.target.value)}/></label><button className="sales-button-secondary" type="submit">Search</button><button type="button" className="commercial-text-button" onClick={()=>change({q:''})}>Clear</button></form></section>
  <div className="lead-results-bar"><strong>{data?data.total.toLocaleString():'—'} records</strong></div>
  {result.error?<LoadError message={result.error} retry={result.reload}/>:!data?<SalesLoader/>:!data.items.length?<Empty title="No handoffs match" message="New BDR transfers appear here automatically."/>:
   <div className="lead-table-wrap"><table className="lead-table handoff-table"><thead><tr><th>Company / facility</th><th>Quality / routing</th><th>Transferred</th><th>Owner</th><th>Status</th><th><span className="lead-sr-only">Open handoff</span></th></tr></thead><tbody>{data.items.map(r=><tr key={r.id} onClick={e=>{if(wantRowOpen(e.target,window.getSelection()?.toString()||''))navigate(base(mode)+'/'+r.id+'?'+query);}}>
    <td><Link to={base(mode)+'/'+r.id+'?'+query} className="lead-company-link">{r.company_name}</Link><small>{location(r)}</small>{r.project_name&&<small>{r.project_name}</small>}</td>
    <td><Badge tone="blue">{r.tier_name}</Badge><small>{routeLabels[r.route_reason]}</small>{!r.qualification_complete&&<small className="lead-warn">Qualification exception</small>}</td>
    <td>{timeLabel(r.created_at)}<small>BDR: <Person name={r.bdr_name}/></small></td>
    <td><Person name={r.owner_name}/>{!r.owner_eligible&&r.status==='pending'&&<small className="lead-warn">Requires reassignment</small>}</td>
    <td><StatusBadge status={r.status}/></td><td><Link className="lead-explore" aria-label={'Open '+r.company_name} to={base(mode)+'/'+r.id+'?'+query}><ArrowUpRight size={17}/></Link></td>
   </tr>)}</tbody></table></div>}
  {data&&(pages>1||page>1)&&<div className="commercial-pagination"><button className="sales-button-secondary" type="button" disabled={page<=1} onClick={()=>change({page:String(page-1)})}><ChevronLeft size={16}/>Previous</button><span>Page {page} of {pages}</span><button className="sales-button-secondary" type="button" disabled={page>=pages} onClick={()=>change({page:String(page+1)})}>Next<ChevronRight size={16}/></button></div>}
 </div>;
}
function ActivityHistory({id,scope}:{id:string;scope:HandoffScope}){
 const [page,setPage]=useState(1);
 const load=useCallback((signal:AbortSignal)=>handoffApi.activities(id,scope,page,signal),[id,scope,page]);
 const r=useRemote(load);if(r.error)return <LoadError message={r.error} retry={r.reload}/>;if(!r.data)return <SalesLoader mode="panel"/>;
 const pages=Math.max(1,Math.ceil(r.data.total/r.data.page_size));
 return <><div className="commercial-history">{r.data.items.length?r.data.items.map(a=><article key={a.id}><div><strong>{a.disposition_name}</strong><small>{timeLabel(a.occurred_at)} ET</small></div><p className="commercial-muted">{channelLabels[a.channel as keyof typeof channelLabels]||a.channel} · Revision {a.revision}</p>{a.notes&&<p className="commercial-notes">{a.notes}</p>}</article>):<p className="commercial-muted">No activity recorded.</p>}</div>{pages>1&&<div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={page<=1} onClick={()=>setPage(n=>n-1)}>Previous</button><span>{page} / {pages}</span><button type="button" className="sales-button-secondary" disabled={page>=pages} onClick={()=>setPage(n=>n+1)}>Next</button></div>}</>;
}
function ActionEditor({detail,action,close,saved}:{detail:HandoffDetail;action:Action;close:()=>void;saved:(msg:string)=>void}){
 const [note,setNote]=useState(''),[recipient,setRecipient]=useState('');
 const label=action==='create_target'?'Create target':action==='close'?'Close handoff':'Reassign handoff';
 return <ProspectModal title={label} description={detail.handoff.company_name} close={close} label={label} disabled={action==='reassign'&&!recipient||action!=='create_target'&&!note.trim()}
  save={async()=>{await handoffApi.action(detail.handoff.id,detail.handoff.version,action,note.trim(),action==='reassign'?recipient:null);saved(action==='create_target'?'Target created.':action==='close'?'Handoff closed.':'Handoff reassigned.');}}>
  {action==='reassign'&&<label className="commercial-form-field">New AE *<select required value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">Select AE…</option>{detail.aes.filter(u=>u.id!==detail.handoff.owner_user_id).map(u=><option key={u.id} value={u.id}>{userName(detail.aes,u.id)}</option>)}</select></label>}
  <label className="commercial-form-field">{action==='create_target'?'Initial target notes (optional)':'Reason *'}<textarea rows={4} maxLength={2000} required={action!=='create_target'} value={note} onChange={e=>setNote(e.target.value)}/></label>
  <p className="prospect-form-note">{action==='create_target'?'Create one target for this relationship, including all material streams. Full commercial qualification remains with the target owner.':action==='close'?'Close this intake without creating a target. The original BDR assignment remains closed and the audit history is retained.':'This changes the pending intake owner and retains the original routing attribution.'}</p>
 </ProspectModal>;
}
type HandoffSection='overview'|'activity'|'routing';
function HandoffDetailView({id,scope,mode}:{id:string;scope:HandoffScope;mode:Mode}){
 const [params]=useSearchParams();const back=base(mode)+'?'+params.toString();
 const load=useCallback((signal:AbortSignal)=>handoffApi.detail(id,scope,signal),[id,scope]);
 const r=useRemote(load);
 const [action,setAction]=useState<Action|null>(null),[notice,setNotice]=useState(''),[section,setSection]=useState<HandoffSection>('overview');
 if(r.error)return <div className="commercial-page"><Link className="sales-button-secondary" to={back}><ArrowLeft size={16}/>Back to queue</Link><LoadError message={r.error} retry={r.reload}/></div>;
 if(!r.data)return <SalesLoader/>;
 const d=r.data,h=d.handoff,c=h.decision_maker_snapshot,s=h.scope_snapshot,q=h.qualification_snapshot;
 const pounds=(n:number|null|undefined)=>n==null?'—':n.toLocaleString()+' lbs';
 const sections:RecordTab<HandoffSection>[]=[{id:'overview',label:'Handoff overview',icon:<Layers size={16}/>,count:q.materials.length},{id:'activity',label:'BDR activity',icon:<History size={16}/>},{id:'routing',label:'Routing history',icon:<Clock size={16}/>,count:d.events.length}];
 return <div className="commercial-page prospect-page handoff-page record-workspace">
  <SalesBreadcrumbs items={[{label:mode==='targets'?'Targets':'Prospects',to:mode==='targets'?'/sales/targets':'/sales/prospects'},{label:mode==='sent'?'Handoff history':'Handoff inbox',to:back},{label:h.company_name}]}/>
  <header className="commercial-heading"><div><div className="commercial-title-line"><h1>{h.company_name}</h1><StatusBadge status={h.status}/></div><p>{location(h)}{s.industry?' · '+s.industry:''}</p></div><div className="commercial-actions">
   <Link className="sales-button-secondary" to={back}><ArrowLeft size={16}/>Back to queue</Link>
   <button type="button" className="sales-button-secondary" onClick={()=>{setNotice('');r.reload();}}><RefreshCw size={16}/>Refresh</button>
   {mode==='targets'&&h.target_id&&<Link className="sales-button-primary" to={'/sales/targets/work/'+h.target_id+'?scope='+(scope==='team'?'team':'mine')}>Open target<ArrowUpRight size={16}/></Link>}
   {mode==='targets'&&d.can_resolve&&<button type="button" className="sales-button-primary" onClick={()=>setAction('create_target')}><CheckCircle2 size={17}/>Create target</button>}
   {mode==='targets'&&(d.can_reassign||d.can_resolve)&&<MoreActions>{d.can_reassign&&<button type="button" onClick={()=>setAction('reassign')}>Reassign handoff</button>}{d.can_resolve&&<button className="rw-destructive" type="button" onClick={()=>setAction('close')}>Close handoff</button>}</MoreActions>}
  </div></header>
  {notice&&<Notice>{notice}</Notice>}
  {!h.owner_eligible&&h.status==='pending'&&<div className="lead-alert">Current owner is unavailable. Leadership must reassign the pending handoff.</div>}
  <RecordFacts facts={[
   {label:'Quality tier',value:h.tier_name,detail:h.qualification_complete?'Standard pre-qualification complete':'Qualification exception',tone:h.qualification_complete?'green':'amber'},
   {label:'Assigned AE',value:<Person name={h.owner_name}/>,detail:routeLabels[h.route_reason]},
   {label:'Originating BDR',value:<Person name={h.bdr_name}/>,detail:timeLabel(h.created_at)+' ET'},
   {label:'Project',value:h.project_name||'Standard outreach',detail:[h.warm_transfer?'Warm transfer':'',h.appointment_set?'Appointment':'',!h.warm_transfer&&!h.appointment_set?'Exception handoff':''].filter(Boolean).join(' · ')}
  ]}/>
  <PrimaryContact contact={c} mainPhone={s.main_phone}/>
  <div className="commercial-badges">{s.supplier_interest&&<Badge tone="green">Supplier</Badge>}{s.customer_interest&&<Badge tone="blue">Customer</Badge>}</div>
  <RecordTabs<HandoffSection> tabs={sections} current={section} onChange={setSection}/>
  <div className="rw-content">
   {section==='overview'&&<>
    <section className="commercial-panel"><div className="commercial-section-heading"><h2>Handoff notes</h2><History size={18}/></div>
     <p className="commercial-notes">{h.notes||'No handoff notes.'}</p>
     {h.appointment_set&&<><h3>Appointment</h3><p className="commercial-notes">{h.appointment_details}</p></>}
     {h.exception_reason&&<div className="handoff-exception"><AlertCircle size={18}/><div><strong>Exception reason</strong><p className="commercial-notes">{h.exception_reason}</p></div></div>}
     {s.lead_notes&&<details className="prospect-research"><summary>Original lead research</summary><p className="commercial-notes">{s.lead_notes}</p></details>}
     {h.status==='target'&&<div className="handoff-success"><CheckCircle2 size={19}/><div><strong>Target created</strong><p>{timeLabel(h.target_created_at)} ET{h.resolution_note?' · '+h.resolution_note:''}</p></div></div>}
     {h.status==='closed'&&<p className="commercial-notes"><strong>Closed</strong>{h.resolution_note?' · '+h.resolution_note:''}</p>}
    </section>
    <section className="commercial-panel"><div className="commercial-section-heading"><h2>Material streams</h2><Badge>{q.materials.length}</Badge></div>{q.materials.map((m,i)=><article className="prospect-material" key={i}><div className="prospect-material-heading"><strong>{m.material||m.grade_name||'Material unspecified'}</strong><Badge tone={m.direction==='supplier'?'green':'blue'}>{m.direction==='supplier'?'Supplier':'Customer'}</Badge></div>{m.grade_name&&m.material&&<small>{m.grade_name}</small>}<div className="prospect-material-values"><div><span>Frequency</span><strong>{m.load_frequency||'—'}</strong></div><div><span>Avg load</span><strong>{pounds(m.average_load_lbs)}</strong></div><div><span>Monthly</span><strong>{pounds(m.monthly_lbs)}</strong></div></div>{m.notes&&<p className="commercial-notes">{m.notes}</p>}</article>)}
    {!q.materials.length&&<p className="commercial-muted">No materials recorded.</p>}
    {q.notes&&<p className="commercial-notes">{q.notes}</p>}
    </section>
   </>}
   {section==='activity'&&<>
    <section className="commercial-panel"><div className="commercial-section-heading"><h2>BDR activity history</h2><History size={18}/></div><ActivityHistory id={id} scope={scope}/></section>
   </>}
   {section==='routing'&&<>
    <section className="commercial-panel"><div className="commercial-section-heading"><h2>Routing history</h2><Clock size={18}/></div><div className="commercial-history">{d.events.map(e=><article key={e.version}><div><strong>{e.event_type==='routed'?'Transferred to owner':e.event_type==='reassigned'?'Reassigned':e.event_type==='target_created'?'Target created':'Closed'}</strong><small>{timeLabel(e.occurred_at)} ET</small></div>{e.note&&<p>{e.event_type==='routed'?routeLabels[h.route_reason]:e.note}</p>}</article>)}</div></section>
   </>}
  </div>
  {action&&mode==='targets'&&(action==='reassign'?d.can_reassign:d.can_resolve)&&<ActionEditor detail={d} action={action} close={()=>setAction(null)} saved={msg=>{setAction(null);setNotice(msg);setSection('overview');r.reload();}}/>}
 </div>;
}
function DetailRoute({scope,mode}:{scope:HandoffScope;mode:Mode}){const {id}=useParams();return id?<HandoffDetailView key={id+'|'+scope} id={id} scope={scope} mode={mode}/>:<Navigate to={base(mode)} replace/>;}
export default function HandoffsPage({mode}:{mode:Mode}){
 const {access,loading,error,reload}=useCommercialAccess(),[params]=useSearchParams();
 if(loading)return <SalesLoader/>;
 if(error)return <LoadError message={error} retry={reload}/>;
 if(!access||!(mode==='targets'?access.can_view_targets:access.can_work_prospects||access.can_view_prospect_team))return <Empty title="Handoff access required"/>;
 const scope=resolveView(mode,params,access);
 return <Routes><Route index element={<HandoffQueue mode={mode} scope={scope}/>}/><Route path=":id" element={<DetailRoute mode={mode} scope={scope}/>}/><Route path="*" element={<Navigate to={base(mode)} replace/>}/></Routes>;
}
