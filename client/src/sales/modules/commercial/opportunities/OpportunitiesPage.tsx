import LegacyPipelineSnapshot from '../LegacyPipelineSnapshot';
import React,{useCallback,useEffect,useState} from 'react';
import {Link,Navigate,Route,Routes,useNavigate,useParams,useSearchParams} from 'react-router-dom';
import {ArrowLeft,ArrowUpRight,Calendar,CheckCircle2,Plus,RefreshCw,Search,History as HistoryIcon,Layers,Users,FileText,ClipboardList,Grid,PhoneCall} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {Badge,Empty,LoadError,Notice,useRemote} from '../commercialShared';
import {MoreActions,PrimaryContact,RecordContactList,RecordFacts,RecordFollowup,RecordTabs} from '../RecordWorkspace';
import type {RecordTab} from '../RecordWorkspace';
import {calendarDate} from '../leads/leadApi';
import {etToday,timeLabel} from '../prospects/prospectApi';
import {Economics} from '../targets/TargetEditors';
import {cents,estimate,money,pounds,spread,targetsApi,typeLabels} from '../targets/targetsApi';
import type {Options as TargetOptions,Scope,Qualification} from '../targets/targetsApi';
import {ActionEditor,OpportunityContactEditor,QualificationEditor,RequirementEditor} from './OpportunityEditors';
import {classificationLabels,effectiveDays,opportunityApi,statusLabels} from './opportunityApi';
import type {Action,Detail,Requirement,RequirementAction,WorkRecord} from './opportunityApi';
import '../commercial.scss';
import '../leads/leads.scss';
import '../prospects/prospects.scss';
import '../targets/targets.scss';
import './opportunities.scss';
import '../workspace-queues.scss';
import {aeQueueScope,queueParams,queueReturn,queueDetail,wantRowOpen} from '../workspaceNavigation';
import MatchingPage,{MatchingPanel} from '../matching/MatchingPage';

const root='/sales/opportunities';
function useScope():Scope{const [p]=useSearchParams(),{access}=useCommercialAccess();return aeQueueScope(access,p);}
const when=(d:string|null)=>d?calendarDate(d):'—';
const location=(o:WorkRecord)=>[o.facility_name||'Corporate',o.city,o.state_region].filter(Boolean).join(' · ');
function daysSince(d:string|null){if(!d)return null;const calendar=d.length===10?d:etToday(new Date(d));return Math.max(0,Math.floor((Date.parse(etToday())-Date.parse(calendar))/86400000));}
const dayLabel=(d:string|null)=>d===null?'Not yet':(daysSince(d)??0)+'d';
function pipelineDays(o:WorkRecord){const closed=o.won_at||o.lost_at;const start=etToday(new Date(o.created_at)),end=closed?etToday(new Date(closed)):etToday();return Math.max(0,Math.floor((Date.parse(end)-Date.parse(start))/86400000));}
function Status({value}:{value:string}){return <Badge tone={value==='won'||value==='ongoing'?'green':value==='open'?'blue':'gray'}>{statusLabels[value]||value}</Badge>;}
function Pager({page,total,size,onPage}:{page:number;total:number;size:number;onPage:(p:number)=>void}){const pages=Math.max(1,Math.ceil(total/size));return pages>1||page>1?<div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</button><span>Page {page} of {pages}</span><button type="button" className="sales-button-secondary" disabled={page>=pages} onClick={()=>onPage(page+1)}>Next</button></div>:null;}
function Queue(){
 const scope=useScope(),{access}=useCommercialAccess(),[params,setParams]=useSearchParams(),navigate=useNavigate();
 const request=queueParams('opportunity',scope,params),q=request.get('q')||'',status=request.get('status')||'open',due=request.get('due')||'all',need=request.get('need')||'all',page=Number(request.get('page'));
 const [search,setSearch]=useState(q);useEffect(()=>setSearch(q),[q]);
 const query=request.toString();
 const load=useCallback((signal:AbortSignal)=>opportunityApi.queue(query,signal),[query]),r=useRemote(load);
 const change=(v:Record<string,string>)=>{const next=new URLSearchParams(query);next.set('page','1');Object.keys(v).forEach(k=>next.set(k,v[k]));setParams(next);};
 const reset=()=>{setSearch('');setParams(new URLSearchParams({scope}));};
 return <div className="commercial-page target-page opportunity-page workspace-queue">
 <header className="commercial-heading"><div><h1>Opportunities</h1><p>Manage commercial progress, follow-ups and the qualified pipeline.</p></div><div className="commercial-actions"><Link className="sales-button-secondary" to={root+'/matching?scope='+scope}>Material matching <ArrowUpRight size={16}/></Link>{access?.roles.includes('ae')&&<Link className="sales-button-primary" to="/sales/targets/new?kind=opportunity"><Plus size={17}/>New opportunity</Link>}</div></header>
 <div className="handoff-tabs target-tabs" role="group" aria-label="Opportunity status">{['open','won','ongoing','lost','all'].map(s=><button key={s} type="button" aria-pressed={status===s} onClick={()=>change({status:s,due:'all',need:'all'})}>{statusLabels[s]||'All'}</button>)}</div>
 <section className="commercial-panel opp-filters">
  <form className="target-searchform" onSubmit={e=>{e.preventDefault();change({q:search.trim()});}}><label className="commercial-search"><Search size={17}/><input aria-label="Search opportunities" placeholder="Company, facility or city…" maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/></label><button className="sales-button-secondary" type="submit">Search</button></form>
  <div className="opp-filter-row">
   <label><span>Follow-up</span><select value={due} onChange={e=>change({due:e.target.value,...(e.target.value==='review_due'?{status:'lost'}:{})})}><option value="all">All follow-ups</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="upcoming">Upcoming</option><option value="review_due">Reassessment due</option><option value="none">Not scheduled</option></select></label>
   <label><span>Needs attention</span><select value={need} onChange={e=>change({need:e.target.value})}><option value="all">All opportunities</option><option value="counterparty">Missing counterparty</option><option value="requirements">Outstanding requirements</option><option value="overdue_requirements">Overdue requirements</option><option value="no_advance">No advances yet</option></select></label>
   {access?.can_manage_handoffs&&access.roles.includes('ae')&&<div className="prospect-segment"><button type="button" aria-pressed={scope==='mine'} onClick={()=>change({scope:'mine'})}>Mine</button><button type="button" aria-pressed={scope==='team'} onClick={()=>change({scope:'team'})}>Team</button></div>}
   <div className="workspace-queue-filters"><button type="button" className="commercial-text-button" onClick={reset}>Clear filters</button><button className="sales-button-secondary" type="button" onClick={r.reload}><RefreshCw size={16}/>Refresh</button></div>
  </div>
 </section>
 {r.error?<LoadError message={r.error} retry={r.reload}/>:!r.data?<SalesLoader/>:<><div className="lead-results-bar"><strong>{r.data.total.toLocaleString()} opportunities</strong><span>Financial estimates by relationship, not a combined pipeline total.</span></div>
 {r.data.items.length===0?<Empty title="No matching opportunities" message="Convert a target or create a qualified opportunity directly."/>:
 <div className="lead-table-wrap"><table className="lead-table opp-table"><thead><tr><th>Company / facility</th><th>AE</th><th>Next follow-up</th><th>Last advance / age</th><th>Est. monthly GP</th><th>Open work</th><th>Status</th><th></th></tr></thead><tbody>
 {r.data.items.map(o=>{const e=estimate(o.current_qualification),href=queueDetail('opportunity',o.id,scope,request);return <tr key={o.id} onClick={e=>{if(wantRowOpen(e.target,window.getSelection()?.toString()||''))navigate(href);}}><td><Link className="lead-company-link" to={href}>{o.company_name}</Link><small>{location(o)}</small><small>{typeLabels[o.opportunity_type]}</small></td><td>{o.owner_name||'—'}</td>
 <td><strong className={o.due_bucket==='overdue'?'target-overdue':''}>{when(o.next_followup_on)}</strong>{o.due_bucket==='overdue'&&<small className="target-overdue">Overdue</small>}{o.due_bucket==='today'&&<small>Due today</small>}{o.review_on&&<small className={o.due_bucket==='review_due'?'target-overdue':''}>Review {when(o.review_on)}</small>}</td>
 <td><strong>{dayLabel(o.last_advance_at)}</strong><small>{pipelineDays(o)}d in pipeline</small></td><td><strong>{money(e.profit.value)}</strong><small>{e.profit.count}/{e.total} streams · {o.probability===null?'No probability':o.probability+'%'}</small></td>
 <td><div className="opp-queue-badges">{o.missing_counterparties>0&&<Badge tone="amber">{o.missing_counterparties} counterparties</Badge>}{o.open_requirements>0&&<Badge tone={o.overdue_requirements>0?'amber':'blue'}>{o.open_requirements} requirements</Badge>}{!o.open_requirements&&!o.missing_counterparties&&<span className="commercial-muted">—</span>}</div></td>
 <td><Status value={o.status}/>{!o.scope_active&&<small>Archived scope</small>}</td><td><Link className="lead-explore" to={href} aria-label={'Open '+o.company_name}><ArrowUpRight size={17}/></Link></td></tr>;})}
 </tbody></table></div>}
 <Pager page={page} total={r.data.total} size={r.data.page_size} onPage={p=>change({page:String(p)})}/></>}
 </div>;
}
function Materials({q,threshold}:{q:Qualification;threshold:number}){
 return <section className="commercial-panel"><div className="commercial-section-heading"><h2>Material streams</h2><Badge>{q.materials.length}</Badge></div><div className="target-material-grid">{q.materials.map(m=>{const s=spread(m);return <article className="target-material-card" key={m.id}><div className="commercial-section-heading"><h3>{m.material||m.grade_name||'Unnamed material'}</h3><Badge tone={m.direction==='supplier'?'green':'blue'}>{m.direction==='supplier'?'Supplier':'Customer'}</Badge></div>{m.material&&m.grade_name&&<small>{m.grade_name}</small>}
 <div className="target-stream-stats"><div><span>Monthly</span><strong>{pounds(m.monthly_lbs)}</strong></div><div><span>Avg. load</span><strong>{pounds(m.average_load_lbs)}</strong></div><div><span>Buy</span><strong>{cents(m.buy_price)}</strong></div><div><span>Sell</span><strong>{cents(m.sell_price)}</strong></div><div><span>Freight</span><strong>{cents(m.freight_per_lb)}</strong></div><div><span>Warehouse</span><strong>{cents(m.warehouse_per_lb)}</strong></div></div>
 <div className="target-spread"><span>Spread / lb</span><strong>{cents(s)}</strong><Badge tone={s===null?'gray':s>=threshold?'green':'amber'}>{s===null?'Incomplete':s>=threshold?'At target':'Below target'}</Badge></div>
 {m.needs_counterparty&&<div className="target-counterparty">Counterparty flagged in estimate · see matching coverage</div>}
 <p className="commercial-muted">{[m.packaging,m.quality,m.load_frequency,m.through_warehouse?'Warehouse':'Direct ship'].filter(Boolean).join(' · ')}</p>{m.notes&&<p className="commercial-notes">{m.notes}</p>}</article>;})}</div></section>;
}
function RequirementList({d,scope,openEditor}:{d:Detail;scope:Scope;openEditor:(action:RequirementAction,r?:Requirement)=>void}){
 const o=d.record,[status,setStatus]=useState('open'),[page,setPage]=useState(1);
 const load=useCallback((signal:AbortSignal)=>opportunityApi.requirements(o.id,scope,page,status,signal),[o.id,scope,page,status]),r=useRemote(load);
 return <section className="commercial-panel opp-requirements"><div className="commercial-section-heading"><div><h2>Outstanding requirements</h2><p className="commercial-muted">{o.open_requirements} open{!!o.overdue_requirements?' · '+o.overdue_requirements+' overdue':''}</p></div>{d.can_edit&&<button type="button" className="sales-button-secondary" onClick={()=>openEditor('create')}><Plus size={16}/>Add requirement</button>}</div>
 <div className="opp-segment"><div className="prospect-segment">{['open','complete','waived','all'].map(s=><button type="button" aria-pressed={status===s} key={s} onClick={()=>{setStatus(s);setPage(1);}}>{s[0].toUpperCase()+s.slice(1)}</button>)}</div></div>
 {r.error?<LoadError message={r.error} retry={r.reload}/>:!r.data?<SalesLoader mode="panel"/>:<>{r.data.items.length===0?<p className="commercial-muted opp-empty">No {status==='all'?'':status+' '}requirements.</p>:<div className="opp-req-list">{r.data.items.map(x=>{const overdue=x.status==='open'&&!!x.due_on&&x.due_on<etToday();return <article key={x.id} className={'opp-req'+(overdue?' opp-req-overdue':'')}><div className="opp-req-heading"><div><h3>{x.title}</h3><small>{x.option_name}{x.material_label?' · '+x.material_label:''}</small></div><Badge tone={x.status==='complete'?'green':overdue?'amber':'gray'}>{overdue?'Overdue':x.status[0].toUpperCase()+x.status.slice(1)}</Badge></div>
 {x.notes&&<p className="commercial-notes">{x.notes}</p>}{x.resolution_note&&<p className="commercial-notes"><strong>Resolution: </strong>{x.resolution_note}</p>}
 <div className="opp-req-footer"><span><Calendar size={14}/>{x.due_on?'Due '+when(x.due_on):'No due date'}</span>{d.can_edit&&(x.status==='open'?<div><button type="button" className="commercial-text-button" onClick={()=>openEditor('update',x)}>Edit</button><button type="button" className="commercial-text-button" onClick={()=>openEditor('waive',x)}>Waive</button><button type="button" className="sales-button-secondary" onClick={()=>openEditor('complete',x)}><CheckCircle2 size={15}/>Complete</button></div>:<button type="button" className="commercial-text-button" onClick={()=>openEditor('reopen',x)}>Reopen</button>)}</div>
 </article>;})}</div>}<Pager page={page} total={r.data.total} size={r.data.page_size} onPage={setPage}/></>}
 </section>;
}
const eventNames:Record<string,string>={created:'Opportunity created',activity:'Activity logged',qualification:'Commercial estimates updated',followup:'Follow-up scheduled',cadence:'Cadence changed',reassigned:'Owner reassigned',requirement_created:'Requirement added',requirement_updated:'Requirement edited',requirement_completed:'Requirement completed',requirement_waived:'Requirement waived',requirement_reopened:'Requirement reopened',contact_added:'Contact added',won:'First load transacted',ongoing:'Ongoing relationship confirmed',lost:'Opportunity lost'};
function History({id,scope}:{id:string;scope:Scope}){
 const [page,setPage]=useState(1),[revPage,setRevPage]=useState(1),[show,setShow]=useState(false),[selected,setSelected]=useState<number|null>(null);
 const load=useCallback((signal:AbortSignal)=>opportunityApi.history(id,scope,page,signal),[id,scope,page]),r=useRemote(load);
 const loadRevs=useCallback((signal:AbortSignal)=>show?opportunityApi.revisions(id,scope,revPage,signal):Promise.resolve(null),[id,scope,show,revPage]),v=useRemote(loadRevs);
 return <section className="commercial-panel"><div className="commercial-section-heading"><h2>Activity & history{r.data?' ('+r.data.total+')':''}</h2><button type="button" className="commercial-text-button" onClick={()=>setShow(!show)}>{show?'Hide estimate revisions':'Estimate revisions'}</button></div>
 {r.error?<LoadError message={r.error} retry={r.reload}/>:!r.data?<SalesLoader mode="panel"/>:<><div className="opp-timeline">{!r.data.items.length&&<p className="commercial-muted">No activity recorded.</p>}{r.data.items.map(a=>{const detail=a.details?.after as {title?:string}|undefined;return <article key={a.id} className={'opp-event'+(a.classification==='advance'?' opp-event-advance':'')}><div className="opp-event-heading"><strong>{a.outcome_name||eventNames[a.event_type]||a.event_type}{detail?.title?' · '+detail.title:''}</strong>{a.classification&&<Badge tone={a.classification==='advance'?'green':'blue'}>{classificationLabels[a.classification]}</Badge>}</div>
 <small>{a.actor_name||'Sales team member'} · {timeLabel(a.occurred_at)} ET{a.channel?' · '+a.channel.replace(/_/g,' '):''}</small>{a.default_classification&&a.classification!==a.default_classification&&<small>Override from {classificationLabels[a.default_classification].toLowerCase()}</small>}
 {a.notes&&<p className="commercial-notes">{a.notes}</p>}{a.event_type==='activity'&&a.next_followup_on&&<small>Follow-up scheduled {when(a.next_followup_on)}</small>}</article>;})}</div><Pager page={page} total={r.data.total} size={r.data.page_size} onPage={setPage}/></>}
 {show&&<div className="target-revisions">{v.error?<LoadError message={v.error} retry={v.reload}/>:!v.data?<SalesLoader mode="panel"/>:<>{v.data.items.map(x=><div className="target-revision" key={x.version}><button type="button" className="commercial-text-button" onClick={()=>setSelected(selected===x.version?null:x.version)}>{x.version===1?'Original qualification':'Revision '+x.version} · {timeLabel(x.recorded_at)}{x.actor_name?' · '+x.actor_name:''}</button>{selected===x.version&&<><Economics q={x.data}/>{x.data.materials.map(m=><p key={m.id}>{m.material||m.grade_name||'Unnamed'} · {pounds(m.monthly_lbs)} · {cents(spread(m))}/lb</p>)}<p className="commercial-notes">{x.data.notes}</p>{x.exception&&<p className="commercial-notes">Exception: {x.exception}</p>}</>}</div>)}<Pager page={revPage} total={v.data.total} size={v.data.page_size} onPage={setRevPage}/></>}</div>}
 </section>;
}
type OpportunitySection='activity'|'requirements'|'matching'|'materials'|'contacts'|'source';
function DetailWork({id}:{id:string}){
 const [returnParams]=useSearchParams();
 const scope=useScope(),navigate=useNavigate(),back=queueReturn('opportunity',scope,returnParams);
 const load=useCallback((signal:AbortSignal)=>opportunityApi.detail(id,scope,signal),[id,scope]),r=useRemote(load);
 const loadConfig=useCallback((signal:AbortSignal)=>opportunityApi.options(signal),[]),config=useRemote(loadConfig);
 const loadTargets=useCallback((signal:AbortSignal)=>targetsApi.options(signal),[]),targetConfig=useRemote(loadTargets);
 const [modal,setModal]=useState<Action|'qualification'|'contact'|null>(null),[reqEditor,setReqEditor]=useState<{action:RequirementAction;record?:Requirement}|null>(null),[notice,setNotice]=useState(''),[section,setSection]=useState<OpportunitySection>('activity');
 const saved=()=>{if(modal==='reassign'&&scope==='mine'){navigate(root+'?scope=team');return;}
  if(reqEditor)setSection('requirements');else if(modal==='qualification')setSection('materials');else if(modal==='contact')setSection('contacts');else setSection('activity');
  setNotice(reqEditor?'Requirement updated.':modal==='activity'?'Activity logged and follow-up updated.':modal==='followup'?'Follow-up scheduled.':modal==='qualification'?'Estimates updated.':modal==='contact'?'Contact added.':modal==='won'?'First completed load recorded.':modal==='lost'?'Opportunity marked lost.':'Opportunity updated.');
  setModal(null);setReqEditor(null);r.reload();
 };
 if(r.error||config.error||targetConfig.error)return <div className="commercial-page"><Link className="sales-button-secondary" to={back}><ArrowLeft size={16}/>Back to queue</Link><LoadError message={r.error||config.error||targetConfig.error} retry={()=>{r.reload();config.reload();targetConfig.reload();}}/></div>;
 if(!r.data||!config.data||!targetConfig.data)return <SalesLoader/>;
 const d=r.data,o=d.record,q=o.current_qualification,opts=config.data,tOpts:TargetOptions=targetConfig.data,dm=d.contacts.find(c=>c.id===q.decision_maker_id),e=estimate(q),delay=effectiveDays(o,opts);
 const linkedTarget=!!o.target_id&&(scope==='team'||o.target_owner_user_id===o.owner_user_id),hasSource=!!(linkedTarget||d.legacy_snapshot);
 const sections:RecordTab<OpportunitySection>[]=[
  {id:'activity',label:'Activity',icon:<HistoryIcon size={16}/>},
  {id:'requirements',label:'Requirements',icon:<ClipboardList size={16}/>,count:o.open_requirements,attention:o.overdue_requirements>0},
  {id:'matching',label:'Matching',icon:<Grid size={16}/>,count:o.missing_counterparties,attention:o.missing_counterparties>0},
  {id:'materials',label:'Materials & estimates',icon:<Layers size={16}/>,count:q.materials.length},
  {id:'contacts',label:'Contacts',icon:<Users size={16}/>,count:d.contacts.length}
 ];
 if(hasSource)sections.push({id:'source',label:'Source record',icon:<FileText size={16}/>});
 const current:OpportunitySection=section==='source'&&!hasSource?'activity':section;
 return <div className="commercial-page target-page opportunity-page record-workspace"><SalesBreadcrumbs items={[{label:'Opportunities',to:back},{label:o.company_name}]}/>
 <header className="commercial-heading"><div><div className="commercial-title-line"><h1>{o.company_name}</h1><Status value={o.status}/></div><p>{location(o)} · {typeLabels[o.opportunity_type]} · {o.owner_name||'Unassigned AE'}</p></div><div className="commercial-actions">
  <Link className="sales-button-secondary" to={back}><ArrowLeft size={16}/>Back to queue</Link>
  <button className="sales-button-secondary" type="button" onClick={()=>{setNotice('');r.reload();config.reload();targetConfig.reload();}}><RefreshCw size={16}/>Refresh</button>
  {d.can_edit&&<button type="button" className="sales-button-primary" onClick={()=>setModal('activity')}><PhoneCall size={17}/>Log activity</button>}
 </div></header>
 {notice&&<Notice>{notice}</Notice>}{!o.scope_active&&<div className="lead-alert">This account scope is archived.</div>}
 {!d.can_edit&&o.scope_active&&o.status!=='lost'&&<div className="rw-readonly">Team review · only the assigned AE can update this relationship.</div>}
 {o.first_load_on&&<div className="opp-lifecycle"><CheckCircle2 size={19}/><div><strong>First completed load: {when(o.first_load_on)}</strong><p>{o.first_load_reference} · Manually recorded, not verified by cieTrade.</p></div></div>}
 {o.status==='lost'&&<div className="lead-alert"><strong>Lost · {o.loss_reason_name||'Reason unavailable'}</strong><p>{o.loss_note}</p>{o.review_on&&<p>Reassess {when(o.review_on)}</p>}</div>}
 <div className="rw-context">
  <RecordFollowup label={o.status==='lost'?'Reassessment':'Next follow-up'} value={o.status==='lost'&&o.review_on?when(o.review_on):o.next_followup_on?when(o.next_followup_on):'Not scheduled'} due={o.due_bucket} scheduled={o.status==='lost'?!!o.review_on:!!o.next_followup_on} onSchedule={d.can_edit?()=>setModal('followup'):undefined}/>
  <PrimaryContact contact={dm} mainPhone={o.main_phone} onContacts={()=>setSection('contacts')}/>
 </div>
 <RecordFacts facts={[
  {label:'Last advance',value:o.last_advance_at?dayLabel(o.last_advance_at)+' ago':'Not yet',detail:o.last_advance_at?timeLabel(o.last_advance_at)+' ET':'No advance recorded'},
  {label:'Last activity',value:o.last_activity_at?dayLabel(o.last_activity_at)+' ago':'Not yet',detail:o.last_activity_at?timeLabel(o.last_activity_at)+' ET':'No activity recorded'},
  {label:'Pipeline age',value:pipelineDays(o)+' days',detail:'Created '+timeLabel(o.created_at).split(',')[0]},
  {label:o.status==='open'?'Est. monthly gross profit':'Last estimated monthly GP',value:money(e.profit.value),detail:e.profit.count+'/'+e.total+' streams estimated · '+(o.probability==null?'No probability':o.probability+'% probability')}
 ]}/>
 <div className="rw-actionbar"><div className="rw-action-group">
  {d.can_edit&&o.status==='open'&&<button type="button" className="sales-button-secondary" onClick={()=>setModal('qualification')}><Layers size={16}/>Edit estimates</button>}
  {d.can_edit&&<button type="button" className="sales-button-secondary" onClick={()=>setReqEditor({action:'create'})}><Plus size={16}/>Add requirement</button>}
 </div><div className="rw-action-group">
  {d.can_edit&&o.status==='open'&&<button className="sales-button-secondary" type="button" onClick={()=>setModal('won')}><CheckCircle2 size={16}/>Mark won</button>}
  {d.can_edit&&o.status==='won'&&<button className="sales-button-secondary" type="button" onClick={()=>setModal('ongoing')}>Mark ongoing</button>}
  {(d.can_edit||d.can_reassign||d.can_close||linkedTarget)&&<MoreActions>
   {d.can_edit&&<><button type="button" onClick={()=>setModal('cadence')}>Follow-up cadence</button><button type="button" onClick={()=>setModal('contact')}>Add contact</button></>}
   {d.can_reassign&&<button type="button" onClick={()=>setModal('reassign')}>Reassign opportunity</button>}
   {linkedTarget&&<Link to={'/sales/targets/work/'+o.target_id+'?scope='+scope}>Original target</Link>}
   {d.can_close&&<button type="button" className="rw-destructive" onClick={()=>setModal('lost')}>Mark lost</button>}
  </MoreActions>}
 </div></div>
 <RecordTabs<OpportunitySection> tabs={sections} current={current} onChange={setSection}/>
 <div className="rw-content">
  {current==='activity'&&<History key={o.version+'history'} id={id} scope={scope}/>}
  {current==='requirements'&&<RequirementList key={o.version+'req'} d={d} scope={scope} openEditor={(action,record)=>setReqEditor({action,record})}/>}
  {current==='matching'&&<MatchingPanel key={o.version+'matching'} opportunityId={o.id} scope={scope} initialDirection={q.materials.some(m=>m.direction==='supplier')?'supplier':'customer'}/>}
  {current==='materials'&&<>
   <Economics q={q}/>{o.status!=='open'&&<p className="commercial-muted">Last recorded commercial estimates; not realized revenue or gross profit.</p>}
   <section className="commercial-panel"><div className="commercial-section-heading"><h2>Commercial terms</h2>{d.can_edit&&o.status==='open'&&<button className="sales-button-secondary" type="button" onClick={()=>setModal('qualification')}>Edit estimates</button>}</div>
    <div className="target-meta"><div><span>Opportunity type</span><strong>{typeLabels[o.opportunity_type]}</strong></div><div><span>Close probability</span><strong>{o.probability==null?'—':o.probability+'%'}</strong></div><div><span>Estimated close</span><strong>{when(o.estimated_close_on)}</strong></div><div><span>Base cadence</span><strong>{delay===null?'—':delay+' days'}{o.followup_days_override!==null?' (override)':''}</strong></div><div><span>Weighted monthly revenue</span><strong>{money(e.weightedRevenue)}</strong></div><div><span>AE owner</span><strong>{o.owner_name||'—'}</strong></div></div>
    {q.credit_terms&&<><h3>Credit / payment terms</h3><p className="commercial-notes">{q.credit_terms}</p></>}
    <h3>Commercial notes</h3><p className="commercial-notes">{q.notes||'No notes recorded.'}</p>{o.current_exception&&<><h3>Qualification exception</h3><p className="commercial-notes">{o.current_exception}</p></>}
   </section>
   <Materials q={q} threshold={tOpts.settings.target_spread}/>
  </>}
  {current==='contacts'&&<RecordContactList contacts={d.contacts} decisionId={q.decision_maker_id} add={d.can_edit?()=>setModal('contact'):undefined}/>}
  {current==='source'&&hasSource&&<>{linkedTarget&&<section className="commercial-panel"><div className="commercial-section-heading"><h2>Original target</h2><Link className="sales-button-secondary" to={'/sales/targets/work/'+o.target_id+'?scope='+scope}>Open target<ArrowUpRight size={16}/></Link></div></section>}{d.legacy_snapshot&&<LegacyPipelineSnapshot snapshot={d.legacy_snapshot}/>}</>}
 </div>
 {modal==='qualification'&&d.can_edit&&o.status==='open'&&<QualificationEditor d={d} options={tOpts} close={()=>setModal(null)} saved={saved}/>}
 {modal==='contact'&&d.can_edit&&<OpportunityContactEditor d={d} close={()=>setModal(null)} saved={saved}/>}
 {modal&&modal!=='qualification'&&modal!=='contact'&&(modal==='reassign'?d.can_reassign:modal==='lost'?d.can_close:d.can_edit)&&<ActionEditor d={d} config={opts} action={modal} close={()=>setModal(null)} saved={saved}/>}
 {reqEditor&&d.can_edit&&<RequirementEditor record={o} config={opts} action={reqEditor.action} initial={reqEditor.record} close={()=>setReqEditor(null)} saved={saved}/>}
 </div>;
}
function DetailRoute(){const {id}=useParams();return id?<DetailWork key={id} id={id}/>:<Navigate to={root} replace/>;}
export default function OpportunitiesPage(){const a=useCommercialAccess();if(a.loading)return <SalesLoader/>;if(a.error)return <LoadError message={a.error} retry={a.reload}/>;if(!a.access?.can_view_targets)return <Empty title="AE workspace access required" message="Contact leadership if you need access."/>;return <Routes><Route index element={<Queue/>}/><Route path="matching" element={<MatchingPage/>}/><Route path=":id" element={<DetailRoute/>}/><Route path="*" element={<Navigate to={root} replace/>}/></Routes>;}
