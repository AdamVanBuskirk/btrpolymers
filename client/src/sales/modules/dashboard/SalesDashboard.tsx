import React,{useCallback,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {Activity,AlertCircle,ArrowRight,ArrowUpRight,BarChart3,BookOpen,Brain,Building2,Calculator,Calendar,ClipboardList,Clock,Factory,FileText,Grid,Headphones,Images,Inbox,Layers,Phone,Plus,RefreshCw,Search,Target,Users,Video} from 'lucide-react';
import {useSalesAuth} from '../../core/auth/SalesAuthProvider';
import {useCommercialAccess} from '../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../core/components/SalesLoader';
import {useRemote} from '../commercial/commercialShared';
import {calendarDate,locationLabel} from '../commercial/leads/leadApi';
import {formatMainPhone} from '../commercial/commercialPhone';
import {milestoneLabels} from '../commercial/prospects/prospectApi';
import {loadProspecting,loadHandoffs,loadTargets,loadOpportunities} from './workspaceData';
import {chooseWorkspace,chooseWorkspaceScope,workspaceViews,workspaceScopes,queueLink,queueDetail} from '../commercial/workspaceNavigation';
import type {WorkspaceView,WorkScope} from '../commercial/workspaceNavigation';
import './dashboard-workspace.scss';

const viewLabels:Record<WorkspaceView,string>={prospecting:'Prospecting',pipeline:'AE pipeline',knowledge:'Knowledge & tools'};
const pQuery=(scope:WorkScope,extra:Record<string,string>={})=>new URLSearchParams({scope,...extra});
const pLink=(scope:WorkScope,extra:Record<string,string>={})=>'/sales/prospects?'+pQuery(scope,extra).toString();
const hScope=(scope:WorkScope)=>scope==='team'?'team':'inbox';
const hLink=(scope:WorkScope,id?:string)=>'/sales/targets/inbox'+(id?'/'+encodeURIComponent(id):'')+'?scope='+hScope(scope)+'&status=pending';
const when=(d:string|null|undefined)=>d?calendarDate(d):'Not scheduled';
const facility=(r:{facility_name:string|null;city:string|null;state_region:string|null})=>[r.facility_name||'Corporate',r.city,r.state_region].filter(Boolean).join(' · ');
const eastDate=()=>new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'America/New_York'});
const DueTag=({due}:{due:string})=><span className={'btr-ws-tag '+(due==='overdue'?'btr-ws-red':'btr-ws-amber')}>{due==='overdue'?'Overdue':'Due today'}</span>;
function PanelHeader({title,children,link,linkLabel}:{title:string;children?:React.ReactNode;link?:string;linkLabel?:string}){
 return <div className="btr-ws-panel-header"><div><h2>{title}</h2>{children&&<p>{children}</p>}</div>{link&&<Link className="btr-ws-text-link" to={link}>{linkLabel||'View all'}<ArrowRight size={15}/></Link>}</div>;
}
function Pending({error,retry}:{error:string;retry:()=>void}){
 return error?<div className="btr-ws-inline-error" role="alert"><AlertCircle size={19}/><span>{error}</span><button type="button" onClick={retry}>Retry</button></div>:<div className="btr-ws-loader"><SalesLoader mode="panel"/></div>;
}
function Metric({label,value,to,tone='neutral',icon}:{label:string;value:number;to:string;tone?:'neutral'|'red'|'amber'|'green'|'blue';icon:React.ReactNode}){
 return <Link to={to} className={'btr-ws-metric btr-ws-metric--'+tone}><div className="btr-ws-metric-top"><span className="btr-ws-metric-icon">{icon}</span><ArrowUpRight className="btr-ws-open" size={17}/></div><strong>{value.toLocaleString()}</strong><span>{label}</span></Link>;
}
function Row({to,name,sub,detail,tag}:{to:string;name:string;sub:string;detail?:React.ReactNode;tag?:React.ReactNode}){
 return <Link className="btr-ws-row" to={to}><div className="btr-ws-row-main"><strong>{name}</strong><small>{sub}</small>{detail&&<div className="btr-ws-row-detail">{detail}</div>}</div><div className="btr-ws-row-end">{tag}<ArrowUpRight size={17}/></div></Link>;
}
function Empty({title,description}:{title:string;description:string}){
 return <div className="btr-ws-empty"><Calendar size={22}/><div><strong>{title}</strong><p>{description}</p></div></div>;
}
function ProspectingWorkspace({scope}:{scope:WorkScope}){
 const load=useCallback((signal:AbortSignal)=>loadProspecting(scope,signal),[scope]);
 const result=useRemote(load),d=result.data;
 if(!d)return <section className="btr-ws-card"><PanelHeader title="Prospecting" link={pLink(scope)}/><Pending error={result.error} retry={result.reload}/></section>;
 const s=d.stats;
 return <div className="btr-ws-section">
  <div className="btr-ws-metrics btr-ws-metrics-five">
   <Metric label="Assigned prospects" value={s.total} to={pLink(scope)} icon={<Users size={18}/>}/>
   <Metric label="Overdue calls" value={s.overdue} to={pLink(scope,{due:'overdue'})} tone={s.overdue?'red':'neutral'} icon={<AlertCircle size={18}/>}/>
   <Metric label="Due today" value={s.today} to={pLink(scope,{due:'today'})} tone={s.today?'amber':'neutral'} icon={<Calendar size={18}/>}/>
   <Metric label="Upcoming" value={s.upcoming} to={pLink(scope,{due:'upcoming'})} tone="blue" icon={<Clock size={18}/>}/>
   <Metric label="Needs review" value={s.needs_review} to={pLink(scope,{review:'true'})} tone={s.needs_review?'amber':'neutral'} icon={<ClipboardList size={18}/>}/>
  </div>
  <section className="btr-ws-card">
   <PanelHeader title="Calls to work" link={pLink(scope,{due:'due'})} linkLabel="Open due queue">{d.total>0?d.total.toLocaleString()+' due · Showing ' +d.items.length+' in queue order':null}</PanelHeader>
   {d.items.length?<div className="btr-ws-rows">{d.items.map(r=><Row key={r.id} to={'/sales/prospects/'+encodeURIComponent(r.id)+'?'+pQuery(scope,{due:'due'}).toString()} name={r.company_name}
    sub={[r.facility_name||'Corporate',locationLabel(r),scope==='team'?r.assigned_bdr_name||'':null].filter(Boolean).join(' · ')}
    detail={<>{milestoneLabels[r.milestone]}{r.main_phone&&<span className="btr-ws-phone"><Phone size={12}/>{formatMainPhone(r.main_phone)}</span>}{r.project_name&&<span>{r.project_name}</span>}</>}
    tag={<><DueTag due={r.due_bucket}/><small>{when(r.next_call_on)}</small>{r.needs_review&&<span className="btr-ws-tag btr-ws-amber">Review</span>}</>}/>)}</div>:
    <Empty title="No calls due" description={s.total?'Remaining assigned calls are scheduled for later.':'No assigned prospects in this workspace.'}/>}
  </section>
 </div>;
}
function HandoffWorkspace({scope}:{scope:WorkScope}){
 const load=useCallback((signal:AbortSignal)=>loadHandoffs(scope,signal),[scope]);
 const r=useRemote(load),d=r.data;
 return <section className="btr-ws-card btr-ws-handoff">
  <PanelHeader title="Incoming handoffs" link={hLink(scope)} linkLabel="Open inbox"/>
  {!d?<Pending error={r.error} retry={r.reload}/>:<>
   <div className="btr-ws-handoff-count"><Inbox size={20}/><strong>{d.total.toLocaleString()}</strong><span>Awaiting AE review</span></div>
   {d.items.length?<div className="btr-ws-rows">{d.items.map(x=><Row key={x.id} to={hLink(scope,x.id)} name={x.company_name} sub={[facility(x),scope==='team'?x.owner_name:null].filter(Boolean).join(' · ')} detail={<>{x.tier_name}{x.bdr_name?' · '+x.bdr_name:null}{!x.owner_eligible&&<span className="btr-ws-tag btr-ws-amber">Owner review</span>}</>} tag={<span className="btr-ws-tag btr-ws-blue">{x.appointment_set?'Appointment':x.warm_transfer?'Warm transfer':'New handoff'}</span>}/>)}</div>:<Empty title="Inbox cleared" description="New BDR handoffs will appear here."/>}
  </>}
 </section>;
}
function TargetWorkspace({scope}:{scope:WorkScope}){
 const load=useCallback((signal:AbortSignal)=>loadTargets(scope,signal),[scope]);const r=useRemote(load),d=r.data;
 return <section className="btr-ws-card">
  <PanelHeader title="Target qualification" link={queueLink('target',scope)} linkLabel="Open targets"/>
  {!d?<Pending error={r.error} retry={r.reload}/>:<>
   <div className="btr-ws-metrics btr-ws-metrics-three">
    <Metric label="Open targets" value={d.all} to={queueLink('target',scope)} icon={<Target size={17}/>}/>
    <Metric label="Overdue" value={d.overdue} to={queueLink('target',scope,{due:'overdue'})} tone={d.overdue?'red':'neutral'} icon={<AlertCircle size={17}/>}/>
    <Metric label="Due today" value={d.today} to={queueLink('target',scope,{due:'today'})} tone={d.today?'amber':'neutral'} icon={<Calendar size={17}/>}/>
   </div>
   {d.rows.length?<div className="btr-ws-rows">{d.rows.map(x=><Row key={x.id} to={queueDetail('target',x.id,scope,new URLSearchParams({status:'open',due:x.due_bucket}))} name={x.company_name} sub={[facility(x),scope==='team'?x.owner_name:null].filter(Boolean).join(' · ')}
    detail={<>{x.material_count} material{x.material_count===1?'':'s'}{x.tier_name&&<span>{x.tier_name}</span>}{!x.scope_active&&<span>Archived scope</span>}</>} tag={<><DueTag due={x.due_bucket}/><small>{when(x.next_followup_on)}</small></>}/>)}</div>:<Empty title="No target follow-ups due" description="Open targets can be reviewed and scheduled in the target list."/>}
   <div className="btr-ws-panel-footer"><Link to={queueLink('target',scope,{due:'none'})}>Unscheduled targets <ArrowRight size={14}/></Link><Link to={queueLink('target',scope,{status:'closed',due:'review_due'})}>Reassessment due <ArrowRight size={14}/></Link></div>
  </>}
 </section>;
}
function OpportunityWorkspace({scope}:{scope:WorkScope}){
 const load=useCallback((signal:AbortSignal)=>loadOpportunities(scope,signal),[scope]);const r=useRemote(load),d=r.data;
 return <section className="btr-ws-card">
  <PanelHeader title="Opportunity follow-up" link={queueLink('opportunity',scope)} linkLabel="Open opportunities">Due counts include open, won and ongoing relationships.</PanelHeader>
  {!d?<Pending error={r.error} retry={r.reload}/>:<>
   <div className="btr-ws-metrics btr-ws-metrics-four">
    <Metric label="Open opportunities" value={d.open} to={queueLink('opportunity',scope)} icon={<Activity size={17}/>}/>
    <Metric label="Overdue follow-ups" value={d.overdue} to={queueLink('opportunity',scope,{status:'all',due:'overdue'})} tone={d.overdue?'red':'neutral'} icon={<AlertCircle size={17}/>}/>
    <Metric label="Due today" value={d.today} to={queueLink('opportunity',scope,{status:'all',due:'today'})} tone={d.today?'amber':'neutral'} icon={<Calendar size={17}/>}/>
    <Metric label="Need counterparty" value={d.missing} to={queueLink('opportunity',scope,{need:'counterparty'})} tone={d.missing?'amber':'neutral'} icon={<Grid size={17}/>}/>
   </div>
   {d.rows.length?<div className="btr-ws-rows">{d.rows.map(x=><Row key={x.id} to={queueDetail('opportunity',x.id,scope,new URLSearchParams({status:'all',due:x.due_bucket}))} name={x.company_name}
    sub={[facility(x),scope==='team'?x.owner_name:null].filter(Boolean).join(' · ')} detail={<><span className="btr-ws-capitalize">{x.status}</span>{x.missing_counterparties>0&&<span>{x.missing_counterparties} missing counterpart{x.missing_counterparties===1?'y':'ies'}</span>}{x.overdue_requirements>0&&<span>{x.overdue_requirements} overdue requirements</span>}{!x.scope_active&&<span>Archived scope</span>}</>}
    tag={<><DueTag due={x.due_bucket}/><small>{when(x.next_followup_on)}</small></>}/>)}</div>:<Empty title="No opportunity follow-ups due" description="Review open opportunities and outstanding requirements in the pipeline."/>}
   <div className="btr-ws-panel-footer"><Link to={queueLink('opportunity',scope,{need:'overdue_requirements'})}>Overdue requirements <ArrowRight size={14}/></Link><Link to={queueLink('opportunity',scope,{due:'none'})}>Unscheduled open opportunities <ArrowRight size={14}/></Link><Link to={queueLink('opportunity',scope,{status:'lost',due:'review_due'})}>Reassessment due <ArrowRight size={14}/></Link></div>
  </>}
 </section>;
}
const knowledge=[
 {title:'Material library',text:'Identify resins, grades and scrap forms',to:'/sales/materials',icon:Layers},
 {title:'Manufacturing',text:'Processes, products and scrap generation',to:'/sales/manufacturing',icon:Factory},
 {title:'Pricing calculator',text:'Evaluate costs, spread and gross margin',to:'/sales/pricing',icon:Calculator},
 {title:'Selling pathways',text:'Find commercially viable material pathways',to:'/sales/selling-streams',icon:Grid}
];
const training=[
 {title:'Training catalog',to:'/sales/training',icon:BookOpen},{title:'Videos',to:'/sales/videos',icon:Video},{title:'Images',to:'/sales/images',icon:Images},
 {title:'Text resources',to:'/sales/resources',icon:FileText},{title:'Interactive practice',to:'/sales/practice',icon:Brain},{title:'Mock calls',to:'/sales/mock-calls',icon:Headphones}
];
function KnowledgeWorkspace(){
 const navigate=useNavigate(),[search,setSearch]=useState('');
 return <div className="btr-ws-section">
  <form className="btr-ws-search" onSubmit={e=>{e.preventDefault();navigate('/sales/materials'+(search.trim()?'?q='+encodeURIComponent(search.trim()):''));}}>
   <Search size={20}/><input type="search" aria-label="Search material library" placeholder="Search materials, resin types, grades or scrap forms…" value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" className="sales-button-primary">Search materials</button>
  </form>
  <div className="btr-ws-knowledge-grid">{knowledge.map(({title,text,to,icon:Icon})=><Link key={to} to={to} className="btr-ws-knowledge-card"><div className="btr-ws-knowledge-top"><span className="btr-ws-icon"><Icon size={25}/></span><ArrowUpRight size={19}/></div><strong>{title}</strong><p>{text}</p></Link>)}</div>
  <section className="btr-ws-card"><PanelHeader title="Learning resources"/><div className="btr-ws-learning-grid">{training.map(({title,to,icon:Icon})=><Link key={to} to={to}><Icon size={19}/><span>{title}</span><ArrowRight size={15}/></Link>)}</div></section>
 </div>;
}
export default function SalesDashboard(){
 const {profile}=useSalesAuth(),{access,loading,error,reload}=useCommercialAccess();
 const [params,setParams]=useSearchParams(),[revision,setRevision]=useState(0);
 const views=workspaceViews(access),view=chooseWorkspace(access,params.get('view'));
 const workView=view==='prospecting'||view==='pipeline'?view:null;
 const scope=workView&&access?chooseWorkspaceScope(access,workView,params.get('scope')):'mine';
 const allowed=workView&&access?workspaceScopes(access,workView):{mine:false,team:false};
 const select=(next:WorkspaceView)=>{setParams(new URLSearchParams({view:next}));};
 const changeScope=(next:WorkScope)=>setParams(new URLSearchParams({view,scope:next}));
 const showHandoffs=!!access&&(scope==='mine'?access.roles.includes('ae'):access.can_view_prospect_team);
 return <div className="sales-dashboard btr-workspace">
  <header className="btr-ws-heading"><div><h1>{profile?.first_name?'Welcome, '+profile.first_name:'Sales workspace'}</h1><p>{eastDate()} · Eastern Time</p></div><div className="btr-ws-heading-actions">
   {!!access&&(access.can_view_targets||access.can_view_prospect_team||access.can_work_prospects)&&<Link className="sales-button-secondary" to="/sales/analytics"><BarChart3 size={17}/>Analytics</Link>}
   {workView&&<button className="sales-button-secondary" type="button" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={17}/>Refresh workspace</button>}
  </div></header>
  {loading?<div className="btr-ws-loader"><SalesLoader mode="panel"/></div>:<>
   {error&&<div className="btr-ws-inline-error" role="alert"><AlertCircle size={18}/><span>Unable to verify commercial access. Knowledge and tools are still available.</span><button type="button" onClick={reload}>Retry</button></div>}
   <div className="btr-ws-nav"><div className="btr-ws-tabs" role="group" aria-label="Sales workspace">{views.map(v=><button key={v} type="button" aria-pressed={v===view} onClick={()=>select(v)}>{viewLabels[v]}</button>)}</div>
    {workView&&allowed.mine&&allowed.team?<div className="btr-ws-scope" role="group" aria-label="Workspace scope"><button type="button" aria-pressed={scope==='mine'} onClick={()=>changeScope('mine')}>My work</button><button type="button" aria-pressed={scope==='team'} onClick={()=>changeScope('team')}>Team work</button></div>:workView?<span className="btr-ws-scope-label">{scope==='team'?'Team workspace':'My workspace'}</span>:null}
   </div>
   {view==='prospecting'&&access&&<><div className="btr-ws-quick-actions"><Link className="sales-button-primary" to={pLink(scope,{due:'due'})}><Phone size={17}/>Start due calls</Link><Link className="sales-button-secondary" to={'/sales/prospects/handoffs?scope='+(scope==='team'?'team':'sent')}><Inbox size={17}/>Handoff history</Link>{access.can_manage_leads&&<Link className="sales-button-secondary" to="/sales/leads"><ClipboardList size={17}/>Lead pool</Link>}{access.can_manage_accounts&&<Link className="sales-button-secondary" to="/sales/accounts"><Building2 size={17}/>Accounts</Link>}</div><ProspectingWorkspace key={scope+':'+revision} scope={scope}/></>}
   {view==='pipeline'&&access&&<><div className="btr-ws-quick-actions">{access.roles.includes('ae')&&<><Link className="sales-button-primary" to="/sales/targets/new"><Plus size={17}/>New target</Link><Link className="sales-button-secondary" to="/sales/targets/new?kind=opportunity"><Plus size={17}/>New opportunity</Link></>}<Link className="sales-button-secondary" to={'/sales/opportunities/matching?scope='+scope}><Grid size={17}/>Material matching</Link>{access.can_manage_accounts&&<Link className="sales-button-secondary" to="/sales/accounts"><Building2 size={17}/>Accounts</Link>}</div>
    <div key={scope+':'+revision} className="btr-ws-section">{showHandoffs&&<HandoffWorkspace scope={scope}/>}<div className="btr-ws-pipeline-grid"><TargetWorkspace scope={scope}/><OpportunityWorkspace scope={scope}/></div></div></>}
   {view==='knowledge'&&<KnowledgeWorkspace/>}
  </>}
 </div>;
}
