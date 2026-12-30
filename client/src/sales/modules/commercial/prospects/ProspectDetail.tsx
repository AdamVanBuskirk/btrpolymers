import LegacyProspectSnapshot from '../LegacyProspectSnapshot';
import React,{useCallback,useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {AlertCircle,ArrowLeft,Calendar,ChevronLeft,ChevronRight,Clock,ExternalLink,History,Mail,MapPin,Phone,PhoneCall,Plus,Pencil,RefreshCw,Building2,Layers,FileText} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import SalesModal from '../../../core/components/SalesModal';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {Badge,Empty,LoadError,Notice,useRemote} from '../commercialShared';
import {calendarDate,locationLabel} from '../leads/leadApi';
import {DirectionBadges,PriorityBadge} from '../leads/leadShared';
import {formatMainPhone} from '../commercialPhone';
import {channelLabels,gradeName,milestoneLabels,prospectsApi,rankLabels,resolveScope,timeLabel,userName} from './prospectApi';
import type {Activity,Contact,Detail,HistoryPage,Material,Options,Page,ProspectUser,Qualification,ViewScope} from './prospectApi';
import {PrimaryContact,RecordContactList,RecordFacts,RecordFollowup,RecordTabs} from '../RecordWorkspace';
import type {RecordTab} from '../RecordWorkspace';
import {ActivityEditor,ContactEditor,QualificationEditor,ScheduleEditor} from './ProspectEditors';
import HandoffEditor from '../handoffs/HandoffEditor';

function phoneUri(value:string){return /^\+?[0-9().\s-]+$/.test(value)?'tel:'+value.replace(/[^0-9+]/g,''):null;}
function PhoneValue({value,extension}:{value:string;extension?:string}){
  if(!value)return null;const href=phoneUri(value),label=formatMainPhone(value)+(extension?' ext. '+extension:'');
  return <span><Phone size={14}/>{href?<a href={href}>{label}</a>:label}</span>;
}
function safeWebsite(value:string){try{const u=new URL(value);return u.protocol==='http:'||u.protocol==='https:'?u.href:null;}catch{return null;}}
const pounds=(n:number|null|undefined)=>n==null?'—':n.toLocaleString('en-US',{maximumFractionDigits:2})+' lbs';
function MaterialCard({m,options}:{m:Material;options:Options}){
  return <article className="prospect-material"><div className="prospect-material-heading"><strong>{m.material||gradeName(options,m.grade_id)||'Material not specified'}</strong><Badge tone={m.direction==='supplier'?'green':'blue'}>{m.direction==='supplier'?'Supplier':'Customer'}</Badge></div>
    {!!m.grade_id&&!!m.material&&<small>{gradeName(options,m.grade_id)}</small>}
    <div className="prospect-material-values"><div><span>Load frequency</span><strong>{m.load_frequency||'—'}</strong></div><div><span>Avg. load</span><strong>{pounds(m.average_load_lbs)}</strong></div><div><span>Monthly volume</span><strong>{pounds(m.monthly_lbs)}</strong></div></div>
    {m.notes&&<p className="commercial-notes">{m.notes}</p>}</article>;
}
function QualificationSummary({q,options,contacts}:{q:Qualification;options:Options;contacts:Contact[]}){
  return <div className="prospect-qualification-summary">
    <div className="prospect-field-line"><span>Decision-maker</span><strong>{q.decision_maker_id?contacts.find(c=>c.id===q.decision_maker_id)?.name||'Previously selected contact (unavailable)':'Not identified'}</strong></div>
    {q.materials.map((m,i)=><MaterialCard key={i} m={m} options={options}/>)}
    {!q.materials.length&&<p className="commercial-muted">No material streams recorded.</p>}
    {q.notes&&<p className="commercial-notes">{q.notes}</p>}
  </div>;
}
function Pager({data,change}:{data:Page<unknown>;change:(n:number)=>void}){
  const last=Math.max(1,Math.ceil(data.total/data.page_size));
  return last<=1?null:<div className="commercial-pagination"><button type="button" className="sales-button-secondary commercial-small-button" disabled={data.page<=1} onClick={()=>change(data.page-1)}><ChevronLeft size={15}/>Previous</button><span>Page {data.page} of {last}</span><button type="button" className="sales-button-secondary commercial-small-button" disabled={data.page>=last} onClick={()=>change(data.page+1)}>Next<ChevronRight size={15}/></button></div>;
}
function ActivityCard({item,users,detail,correct,audit}:{item:Activity;users:ProspectUser[];detail:Detail;correct:(a:Activity)=>void;audit:(a:Activity)=>void}){
  const contact=detail.contacts.find(c=>c.id===item.contact_id);
  const mayCorrect=detail.can_edit&&item.assignment_id===detail.prospect.assignment_id&&item.bdr_user_id===detail.prospect.assigned_bdr_id;
  return <article className="prospect-activity"><div className="prospect-activity-symbol">{item.channel==='email'?<Mail size={18}/>:item.channel==='other'?<History size={18}/>:<PhoneCall size={18}/>}</div>
    <div className="prospect-activity-content"><header><div><strong>{item.disposition_name}</strong><small>{channelLabels[item.channel]} · {userName(users,item.bdr_user_id)} · {timeLabel(item.occurred_at)} ET</small></div><div className="commercial-badges">{item.revision>1&&<Badge tone="blue">Corrected</Badge>}{item.needs_review&&<Badge tone="amber">Review</Badge>}</div></header>
      {item.contact_id&&<p className="commercial-muted">Contact: {contact?.name||'Unavailable contact'}</p>}
      {item.notes&&<p className="prospect-activity-notes">{item.notes}</p>}
      <div className="prospect-activity-footer"><span><Calendar size={14}/>Next call: {calendarDate(item.next_call_on)}{item.schedule_mode==='override'?' (override)':''}</span>
        <div className="commercial-actions"><button type="button" className="commercial-text-button" onClick={()=>audit(item)}><History size={14}/>History ({item.revision})</button>
          {mayCorrect&&<button type="button" className="commercial-text-button" onClick={()=>correct(item)}><Pencil size={14}/>Correct</button>}</div></div>
    </div></article>;
}
function Activities({detail,view,correct,audit}:{detail:Detail;view:ViewScope;correct:(a:Activity)=>void;audit:(a:Activity)=>void}){
  const [page,setPage]=useState(1);const id=detail.prospect.id,scope=view.scope,bdr=view.bdr_id;
  const load=useCallback((signal:AbortSignal):Promise<HistoryPage<Activity>>=>page===1?Promise.resolve({...detail.activities,users:detail.users}):prospectsApi.activities(id,{scope,bdr_id:bdr},page,signal),[id,scope,bdr,page,detail.activities,detail.users]);
  const result=useRemote(load);
  if(result.error)return <LoadError message={result.error} retry={result.reload}/>;
  if(!result.data)return <SalesLoader mode="panel"/>;
  return <div className="prospect-timeline">{result.data.items.length?result.data.items.map(item=><ActivityCard key={item.id} item={item} users={result.data!.users} detail={detail} correct={correct} audit={audit}/>):
    <Empty title="No interactions yet" message="The first logged call or other interaction will appear here."/>}<Pager data={result.data} change={setPage}/></div>;
}
function ScheduleHistory({detail,view}:{detail:Detail;view:ViewScope}){
  const [page,setPage]=useState(1);const id=detail.prospect.id,scope=view.scope,bdr=view.bdr_id;
  const load=useCallback((signal:AbortSignal)=>page===1?Promise.resolve({...detail.followups,users:detail.users}):prospectsApi.followups(id,{scope,bdr_id:bdr},page,signal),[id,scope,bdr,page,detail.followups,detail.users]);
  const result=useRemote(load);
  if(result.error)return <LoadError message={result.error} retry={result.reload}/>;
  if(!result.data)return <SalesLoader mode="panel"/>;
  return <div className="prospect-timeline">{result.data.items.length?result.data.items.map(f=><article key={f.id} className="prospect-activity"><div className="prospect-activity-symbol"><Calendar size={18}/></div><div className="prospect-activity-content"><header><div><strong>Callback scheduled for {calendarDate(f.next_call_on)}</strong><small>{userName(result.data!.users,f.actor_user_id)} · {timeLabel(f.created_at)} ET</small></div></header><p className="prospect-activity-notes">{f.reason}</p></div></article>):<Empty title="No separate scheduling changes" message="Callbacks scheduled from activities appear in Activity history."/>}<Pager data={result.data} change={setPage}/></div>;
}
function QualificationHistory({detail,view,options}:{detail:Detail;view:ViewScope;options:Options}){
  const [page,setPage]=useState(1);const id=detail.prospect.id,scope=view.scope,bdr=view.bdr_id;
  const load=useCallback((signal:AbortSignal)=>prospectsApi.qualifications(id,{scope,bdr_id:bdr},page,signal),[id,scope,bdr,page]);
  const result=useRemote(load);
  if(result.error)return <LoadError message={result.error} retry={result.reload}/>;
  if(!result.data)return <SalesLoader mode="panel"/>;
  return <div className="prospect-timeline">{result.data.items.length?result.data.items.map(q=><details key={q.revision} className="prospect-history-revision"><summary><strong>Revision {q.revision}{q.revision===detail.qualification?.revision?' · Current':''}</strong><small>{userName(result.data!.users,q.actor_user_id)} · {timeLabel(q.recorded_at)} ET · {q.materials.length} material(s)</small></summary><QualificationSummary q={q} options={options} contacts={detail.contacts}/></details>):<Empty title="No qualification history"/>}<Pager data={result.data} change={setPage}/></div>;
}
function ActivityAudit({detail,item,view,close}:{detail:Detail;item:Activity;view:ViewScope;close:()=>void}){
  const [page,setPage]=useState(1);const id=detail.prospect.id,scope=view.scope,bdr=view.bdr_id,activityId=item.id;
  const load=useCallback((signal:AbortSignal)=>prospectsApi.revisions(id,activityId,{scope,bdr_id:bdr},page,signal),[id,activityId,scope,bdr,page]);
  const result=useRemote(load);
  return <SalesModal title="Activity revision history" description={channelLabels[item.channel]+' · '+timeLabel(item.occurred_at)+' ET'} size="large" onClose={close} onSubmit={e=>e.preventDefault()} footer={<button type="button" className="sales-button-secondary" onClick={close}>Close</button>}>
    {result.error?<LoadError message={result.error} retry={result.reload}/>:!result.data?<SalesLoader mode="panel"/>:<div className="prospect-timeline">
      {result.data.items.map(r=><article className="commercial-record" key={r.revision}><div className="commercial-section-heading"><h3>Revision {r.revision} · {r.disposition_name}</h3>{r.revision===item.revision&&<Badge tone="green">Current</Badge>}</div>
      <p className="commercial-muted">{userName(result.data!.users,r.actor_user_id)} · {timeLabel(r.recorded_at)} ET</p>
      <p>{rankLabels[r.milestone_rank]} · Next call {calendarDate(r.next_call_on)}</p>{r.notes&&<p className="commercial-notes">{r.notes}</p>}
      {r.change_reason&&<p className="commercial-muted">Correction: {r.change_reason}</p>}</article>)}<Pager data={result.data} change={setPage}/></div>}
  </SalesModal>;
}
type Editor={kind:'activity';activity?:Activity}|{kind:'schedule'}|{kind:'contact'}|{kind:'qualification'}|{kind:'audit';activity:Activity}|{kind:'handoff'};
type Tab='activity'|'schedule'|'qualification';
type Section='activity'|'qualification'|'contacts'|'source';
function DetailWorkspace({id,options,view,back,reloadOptions}:{id:string;options:Options;view:ViewScope;back:string;reloadOptions:()=>void}){
  const scope=view.scope,bdr=view.bdr_id;
  const load=useCallback((signal:AbortSignal)=>prospectsApi.detail(id,{scope,bdr_id:bdr},signal),[id,scope,bdr]);
  const result=useRemote(load);
  const [editor,setEditor]=useState<Editor|null>(null),[notice,setNotice]=useState(''),[tab,setTab]=useState<Tab>('activity'),[section,setSection]=useState<Section>('activity');
  const saved=(label:string,nextTab?:Tab)=>{setEditor(null);setNotice(label);if(nextTab){setTab(nextTab);setSection('activity');}else if(editor?.kind==='contact')setSection('contacts');else if(editor?.kind==='qualification')setSection('qualification');result.reload();};
  if(result.error)return <div className="commercial-page"><Link className="sales-button-secondary prospect-back" to={back}><ArrowLeft size={16}/>Back to prospects</Link><LoadError message={result.error} retry={result.reload}/></div>;
  if(!result.data)return <SalesLoader/>;
  const detail=result.data,row=detail.prospect,q=detail.qualification;
  const mainPhone=row.main_phone||'',website=safeWebsite(row.company_website||'');
  const loc=locationLabel(row);
  const decision=q?.decision_maker_id||null,dm=detail.contacts.find(c=>c.id===decision);
  const sections:RecordTab<Section>[]=[{id:'activity',label:'Activity',icon:<History size={16}/>,count:detail.activities.total},{id:'qualification',label:'Pre-qualification',icon:<Layers size={16}/>,count:q?.materials.length||0},{id:'contacts',label:'Company & contacts',icon:<Building2 size={16}/>,count:detail.contacts.length}];
  if(detail.legacy_snapshot)sections.push({id:'source',label:'Imported record',icon:<FileText size={16}/>});
  const current:Section=section==='source'&&!detail.legacy_snapshot?'activity':section;
  return <div className="commercial-page prospect-page prospect-detail-page record-workspace">
    <SalesBreadcrumbs items={[{label:'Prospects',to:back},{label:row.company_name}]}/>
    <header className="commercial-heading"><div><div className="commercial-title-line"><h1>{row.company_name}</h1><PriorityBadge priority={row.priority}/>{row.needs_review&&<Badge tone="amber">Needs review</Badge>}</div><p>{[row.facility_name||'Corporate',loc,row.industry].filter(Boolean).join(' · ')}</p></div>
      <div className="commercial-actions"><Link className="sales-button-secondary" to={back}><ArrowLeft size={16}/>Back to queue</Link>
        <button type="button" className="sales-button-secondary" onClick={()=>{setNotice('');reloadOptions();}}><RefreshCw size={16}/>Refresh</button>
        
        {detail.can_edit&&<button type="button" className="sales-button-primary" onClick={()=>setEditor({kind:'activity'})}><PhoneCall size={18}/>Log activity</button>}
      </div></header>
    {notice&&<Notice>{notice}</Notice>}
    {!detail.can_edit&&<div className="prospect-readonly"><AlertCircle size={17}/>Team review · read-only. Only the current assigned BDR can make changes.</div>}
    <div className="rw-context">
      <RecordFollowup label="Next call" value={calendarDate(row.next_call_on)} due={row.due_bucket} scheduled={!!row.next_call_on} onSchedule={detail.can_edit?()=>setEditor({kind:'schedule'}):undefined}/>
      <PrimaryContact contact={dm} mainPhone={row.main_phone} onContacts={()=>setSection('contacts')}/>
    </div>
    <RecordFacts facts={[
      {label:'Highest milestone',value:milestoneLabels[row.milestone],detail:<span className="prospect-progress-track" aria-label={'Milestone '+row.highest_milestone+' of 3'}>{[1,2,3].map(n=><i key={n} className={n<=row.highest_milestone?'complete':''}/>)}</span>,tone:row.highest_milestone>=3?'green':'neutral'},
      {label:'Last interaction',value:row.last_disposition||'Not yet contacted',detail:row.last_activity_at?timeLabel(row.last_activity_at)+' ET':undefined},
      {label:'Assigned BDR',value:row.assigned_bdr_name||userName(detail.users,row.assigned_bdr_id)},
      {label:'Unanswered streak',value:row.unanswered_streak,detail:row.needs_review?'Manager review required':'Consecutive unanswered',tone:row.needs_review?'amber':'neutral'}
    ]}/>
    {detail.can_edit&&<div className="rw-actionbar"><div className="rw-action-group"><button type="button" className="sales-button-secondary" onClick={()=>setEditor({kind:'qualification'})}><Pencil size={16}/> {q?'Edit qualification':'Start qualification'}</button><button type="button" className="sales-button-secondary" onClick={()=>setEditor({kind:'contact'})}><Plus size={16}/>Add contact</button></div><div className="rw-action-group"><button type="button" className="sales-button-secondary" onClick={()=>setEditor({kind:'handoff'})}>Transfer to AE</button></div></div>}
    <RecordTabs<Section> tabs={sections} current={current} onChange={setSection}/>
    <div className="rw-content">
      {current==='activity'&&<>
      <section className="commercial-panel prospect-history-panel">
        <div className="commercial-section-heading"><h2>Prospect history</h2></div>
        <div className="commercial-tabs prospect-history-tabs" role="group" aria-label="History view">
          <button type="button" className={tab==='activity'?'active':''} aria-pressed={tab==='activity'} onClick={()=>setTab('activity')}><PhoneCall size={16}/>Activity <span>{detail.activities.total}</span></button>
          <button type="button" className={tab==='schedule'?'active':''} aria-pressed={tab==='schedule'} onClick={()=>setTab('schedule')}><Clock size={16}/>Callbacks <span>{detail.followups.total}</span></button>
          <button type="button" className={tab==='qualification'?'active':''} aria-pressed={tab==='qualification'} onClick={()=>setTab('qualification')}><History size={16}/>Qualification revisions</button>
        </div>
        {tab==='activity'&&<Activities detail={detail} view={view} correct={activity=>setEditor({kind:'activity',activity})} audit={activity=>setEditor({kind:'audit',activity})}/>}
        {tab==='schedule'&&<ScheduleHistory detail={detail} view={view}/>}
        {tab==='qualification'&&<QualificationHistory detail={detail} view={view} options={options}/>}
      </section>
      </>}
      {current==='qualification'&&<>
        <section className="commercial-panel"><div className="commercial-section-heading"><h2>Pre-qualification</h2>{detail.can_edit&&<button type="button" className="sales-button-secondary commercial-small-button" onClick={()=>setEditor({kind:'qualification'})}><Pencil size={15}/>{q?'Edit':'Start'}</button>}</div>
          {q?<><QualificationSummary q={q} options={options} contacts={detail.contacts}/><small className="commercial-muted">Revision {q.revision} · {timeLabel(q.recorded_at)} ET</small></>:<p className="commercial-muted">Capture the decision-maker, material, load frequency and average load pounds as information becomes available.</p>}
        </section>
      </>}
      {current==='contacts'&&<>
        <section className="commercial-panel"><div className="commercial-section-heading"><h2>Company & facility</h2><DirectionBadges lead={row}/></div>
          <div className="prospect-field-line"><span>Scope</span><strong>{row.facility_name||'Corporate'}</strong></div>
          {(row.address_line_1||loc)&&<div className="commercial-contact-details"><span><MapPin size={15}/>{[row.address_line_1,row.address_line_2,loc,row.postal_code].filter(Boolean).join(', ')}</span></div>}
          <div className="commercial-contact-details"><PhoneValue value={mainPhone}/>{website&&<span><ExternalLink size={14}/><a href={website} target="_blank" rel="noopener noreferrer">Company website</a></span>}</div>
          {row.project_name&&<div className="handoff-project-panel"><h3>Prospecting project</h3><strong>{row.project_name}</strong>{row.project_description&&<p className="commercial-notes">{row.project_description}</p>}</div>}
          {row.notes&&<details className="prospect-research"><summary>Lead research / source notes</summary><p className="commercial-notes">{row.notes}</p></details>}
        </section>
        <RecordContactList contacts={detail.contacts} decisionId={decision} add={detail.can_edit?()=>setEditor({kind:'contact'}):undefined}/>
      </>}
      {current==='source'&&detail.legacy_snapshot&&<LegacyProspectSnapshot snapshot={detail.legacy_snapshot}/>}
    </div>
    {editor?.kind==='activity'&&detail.can_edit&&<ActivityEditor detail={detail} options={options} activity={editor.activity} close={()=>setEditor(null)} saved={()=>saved(editor.activity?'Activity correction saved.':'Activity logged and next call updated.','activity')}/>}
    {editor?.kind==='schedule'&&detail.can_edit&&<ScheduleEditor detail={detail} close={()=>setEditor(null)} saved={()=>saved('Callback scheduled.','schedule')}/>}
    {editor?.kind==='contact'&&detail.can_edit&&<ContactEditor detail={detail} close={()=>setEditor(null)} saved={()=>saved('Contact added. Select them in qualification if they are the decision-maker.')}/>}
    {editor?.kind==='qualification'&&detail.can_edit&&<QualificationEditor detail={detail} options={options} close={()=>setEditor(null)} saved={()=>saved('Qualification saved.')}/>}
    {editor?.kind==='handoff'&&detail.can_edit&&<HandoffEditor detail={detail} close={()=>setEditor(null)}/>}
    {editor?.kind==='audit'&&<ActivityAudit detail={detail} item={editor.activity} view={view} close={()=>setEditor(null)}/>}
  </div>;
}
export default function ProspectDetail({options,reloadOptions}:{options:Options;reloadOptions:()=>void}){
  const {leadId}=useParams();const [params]=useSearchParams();
  const view=resolveScope(params,options);
  const back='/sales/prospects'+(params.toString()?'?'+params.toString():'');
  if(!leadId)return <Empty title="Prospect not found"/>;
  return <DetailWorkspace key={leadId+'|'+view.scope+'|'+(view.bdr_id||'')} id={leadId} options={options} view={view} back={back} reloadOptions={reloadOptions}/>;
}
