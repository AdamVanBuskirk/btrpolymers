import React,{useCallback,useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {ArrowLeft,ArrowRight,ArrowUpRight,Layers,RefreshCw,Search,Truck} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import {useSalesAuth} from '../../../core/auth/SalesAuthProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {Badge,Empty,LoadError,Notice,useRemote} from '../commercialShared';
import {cents,money,pounds} from '../targets/targetsApi';
import {timeLabel} from '../prospects/prospectApi';
import {AllocationEditor,AllocationStatusBadge,MatchPair,ReleaseEditor,qty} from './MatchingEditors';
import {allocationLabels,matchingApi,streamName,streamLocation} from './matchingApi';
import type {Allocation,Direction,MatchingSettings,Stream} from './matchingApi';
import './matching.scss';

const root='/sales/opportunities';
const board=root+'/matching';
function Pager({page,total,size,onPage}:{page:number;total:number;size:number;onPage:(v:number)=>void}){
 const pages=Math.max(1,Math.ceil(total/size));
 return pages>1||page>1?<div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</button><span>Page {page} of {pages}</span><button type="button" className="sales-button-secondary" disabled={page>=pages} onClick={()=>onPage(page+1)}>Next</button></div>:null;
}
function Capacity({s}:{s:Stream}){
 const total=s.monthly_lbs;
 const reservedPct=total&&total>0?Math.min(100,100*s.reserved_lbs/total):0,confirmedPct=total&&total>0?Math.min(reservedPct,100*s.confirmed_lbs/total):0;
 return <div className="match-capacity">
  <div className="match-capacity-label"><span>Unreserved / mo</span><strong>{qty(s.available_lbs)}</strong></div>
  <div className="match-progress" aria-label={total===null?'Monthly volume unknown':qty(s.reserved_lbs)+' reserved of '+qty(total)}><div className="match-progress-reserved" style={{width:reservedPct+'%'}}/><div className="match-progress-confirmed" style={{width:confirmedPct+'%'}}/></div>
  <div className="match-capacity-foot"><span>{qty(s.reserved_lbs)} reserved</span><span>{qty(total)} total</span></div>
 </div>;
}
function StreamCard({s,ownId,manager,match}:{s:Stream;ownId:string;manager:boolean;match:(s:Stream)=>void}){
 const link=manager||s.owner_user_id===ownId,scope=s.owner_user_id===ownId?'mine':'team',available=(s.available_lbs??0)>0;
 return <article className="match-stream-card">
  <div className="match-card-top"><div><h3>{s.company_name}</h3><p>{streamLocation(s)}</p></div>{link&&<Link to={root+'/'+s.opportunity_id+'?scope='+scope} className="lead-explore" aria-label={'Open opportunity for '+s.company_name}><ArrowUpRight size={17}/></Link>}</div>
  <div className="match-material"><div><strong>{streamName(s)}</strong>{s.material&&s.grade_name&&s.material!==s.grade_name&&<small>{s.grade_name}</small>}<small>{[s.packaging,s.quality].filter(Boolean).join(' · ')}</small></div><Badge tone={s.direction==='supplier'?'green':'blue'}>{s.direction==='supplier'?'Supply':'Demand'}</Badge></div>
  <Capacity s={s}/>
  <div className="match-stream-facts"><div><span>{s.direction==='supplier'?'Estimated buy':'Estimated sell'}</span><strong>{cents(s.side_price)}{s.side_price!==null?'/lb':''}</strong></div><div><span>Confirmed reservation</span><strong>{pounds(s.confirmed_lbs)}</strong></div></div>
  <div className="match-card-footer"><div><small>Owner</small><strong>{s.owner_user_id===ownId?'You':s.owner_name||'—'}</strong><small>{s.opportunity_status==='ongoing'?'Ongoing':s.opportunity_status==='won'?'Won':'Open'} opportunity</small></div>
    <button type="button" className="sales-button-secondary" disabled={!available} onClick={()=>match(s)}>{s.direction==='supplier'?'Find customer':'Find supplier'}<ArrowRight size={15}/></button>
  </div>
  {!available&&<p className="match-inline-note">{s.monthly_lbs===null?'Enter estimated monthly pounds before matching.':'No unreserved volume.'}</p>}
 </article>;
}
function AllocationHistory({a,scope}:{a:Allocation;scope:string}){
 const [page,setPage]=useState(1),load=useCallback((signal:AbortSignal)=>matchingApi.history(a.id,scope,page,signal),[a.id,scope,page]),r=useRemote(load);
 return <div className="match-history">
  <h4>Allocation history</h4>
  {r.error?<LoadError message={r.error} retry={r.reload}/>:!r.data?<SalesLoader mode="panel"/>:<>{r.data.items.map(e=><div className="match-history-row" key={e.id}>
   <div><strong>{e.action==='create'?'Created':e.action==='release'?'Released':'Updated'} · v{e.version}</strong><small>{timeLabel(e.occurred_at)} ET{e.actor_name?' · '+e.actor_name:''}</small></div>
   <p>{e.change_note}</p><small>{e.before_data?allocationLabels[e.before_data.status]+' / '+qty(e.before_data.monthly_lbs)+' → ':''}{allocationLabels[e.after_data.status]} / {qty(e.after_data.monthly_lbs)} · Buy {cents(e.after_data.buy_price)} · Sell {cents(e.after_data.sell_price)} · Freight {cents(e.after_data.freight_per_lb)} · Warehouse {cents(e.after_data.warehouse_per_lb)}</small>
  </div>)}<Pager page={page} total={r.data.total} size={r.data.page_size} onPage={setPage}/></>}
 </div>;
}
function AllocationCard({a,scope,settings,ownId,manager,edit,release}:{a:Allocation;scope:string;settings:MatchingSettings;ownId:string;manager:boolean;edit:(a:Allocation)=>void;release:(a:Allocation)=>void}){
 const [history,setHistory]=useState(false),allowed=manager||a.supplier_owner_id===ownId||a.customer_owner_id===ownId;
 const link=(s:Stream)=>manager||s.owner_user_id===ownId?root+'/'+s.opportunity_id+'?scope='+(s.owner_user_id===ownId?'mine':'team'):null;
 const supplierLink=link(a.supplier),customerLink=link(a.customer);
 return <article className="match-allocation-card">
  <div className="commercial-section-heading"><div className="match-flow-title"><Truck size={19}/><strong>{pounds(a.monthly_lbs)} / mo</strong><Badge>{a.through_warehouse?'Warehouse':'Direct ship'}</Badge></div><AllocationStatusBadge a={a}/></div>
  <MatchPair supplier={a.supplier} customer={a.customer}/>
  <div className="match-allocation-links"><div>{supplierLink&&<Link className="commercial-text-button" to={supplierLink}>Supplier opportunity <ArrowUpRight size={13}/></Link>}<small>AE: {a.supplier.owner_name||'—'}</small></div><div>{customerLink&&<Link className="commercial-text-button" to={customerLink}>Customer opportunity <ArrowUpRight size={13}/></Link>}<small>AE: {a.customer.owner_name||'—'}</small></div></div>
  <div className="match-economics"><div><span>Revenue / mo</span><strong>{money(a.monthly_revenue)}</strong></div><div><span>Spread / lb</span><strong>{cents(a.spread_per_lb)}</strong></div><div><span>Gross profit / mo</span><strong>{money(a.monthly_gp)}</strong></div><Badge tone={a.spread_per_lb===null?'gray':a.spread_per_lb>=settings.target_spread?'green':'amber'}>{a.spread_per_lb===null?'Incomplete':a.spread_per_lb>=settings.target_spread?'At target':'Below target'}</Badge></div>
  <p className="match-rate-line">Buy {cents(a.buy_price)} · Sell {cents(a.sell_price)} · Freight {cents(a.freight_per_lb)} · Warehouse {cents(a.warehouse_per_lb)} / lb</p>
  {a.compatibility_note&&<p className="commercial-notes"><strong>Compatibility: </strong>{a.compatibility_note}</p>}{a.notes&&<p className="commercial-notes">{a.notes}</p>}
  {a.status==='released'&&<p className="commercial-notes"><strong>Release reason: </strong>{a.release_reason}</p>}
  {!a.eligible&&a.status!=='released'&&<div className="lead-alert">An endpoint is archived. This allocation holds pounds but is not eligible for forecasts. Release it or reactivate the scope.</div>}
  <div className="match-card-footer"><button type="button" className="commercial-text-button" onClick={()=>setHistory(!history)}>{history?'Hide history':'View history'}</button><div className="match-actions">
   {allowed&&a.status!=='released'&&<><button type="button" className="commercial-text-button" onClick={()=>release(a)}>Release</button>{a.eligible&&<button type="button" className="sales-button-secondary" onClick={()=>edit(a)}>Edit allocation</button>}</>}
  </div></div>{history&&<AllocationHistory key={a.version} a={a} scope={scope}/>}
 </article>;
}
function MatchingWorkspace(){
 const [params,setParams]=useSearchParams(),{access}=useCommercialAccess(),{profile}=useSalesAuth(),ownId=profile?.id||'',manager=!!access?.can_manage_handoffs;
 const tab=params.get('tab')==='allocations'?'allocations':params.get('tab')==='customer'?'customer':'supplier',focus=params.get('opportunity_id'),q=params.get('q')||'',
  streamScope=params.get('owner')==='mine'?'mine':'all',allocationScope=manager&&params.get('scope')==='team'?'team':'mine',
  availability=params.get('availability')||(focus?'all':'available'),status=params.get('status')||'active',page=Math.max(1,Math.min(100000,Math.floor(Number(params.get('page'))||1)));
 const [draft,setDraft]=useState(q),[notice,setNotice]=useState(''),[editor,setEditor]=useState<{anchor:Stream;initial?:Allocation}|null>(null),[release,setRelease]=useState<Allocation|null>(null);
 useEffect(()=>setDraft(q),[q]);
 const patch=(v:Record<string,string>)=>{const p=new URLSearchParams(params);p.set('page','1');Object.keys(v).forEach(k=>{if(v[k])p.set(k,v[k]);else p.delete(k);});setParams(p);};
 const qStreams=new URLSearchParams({direction:tab==='customer'?'customer':'supplier',scope:streamScope,availability,q,page:String(page),page_size:'24'});
 const qAlloc=new URLSearchParams({scope:allocationScope,status,q,page:String(page),page_size:'20'});
 if(focus){qStreams.set('opportunity_id',focus);qAlloc.set('opportunity_id',focus);}
 const streamKey=qStreams.toString(),allocKey=qAlloc.toString();
 const loadStreams=useCallback((signal:AbortSignal)=>tab==='allocations'?Promise.resolve(null):matchingApi.streams(streamKey,signal),[tab,streamKey]),streams=useRemote(loadStreams);
 const loadAlloc=useCallback((signal:AbortSignal)=>tab==='allocations'?matchingApi.allocations(allocKey,signal):Promise.resolve(null),[tab,allocKey]),allocations=useRemote(loadAlloc);
 const loadSettings=useCallback((signal:AbortSignal)=>matchingApi.settings(signal),[]),settings=useRemote(loadSettings);
 const loadSummary=useCallback((signal:AbortSignal)=>tab==='allocations'&&!focus?matchingApi.summary(allocationScope,signal):Promise.resolve(null),[tab,focus,allocationScope]),summary=useRemote(loadSummary);
 const saved=()=>{setEditor(null);setRelease(null);setNotice('Allocation updated. Reserved and available volume recalculated.');streams.reload();allocations.reload();summary.reload();};
 const switchTab=(t:string)=>{setNotice('');patch({tab:t,q:'',availability:focus?'all':'available',status:'active'});};
 return <div className="commercial-page target-page opportunity-page match-page">
  <SalesBreadcrumbs items={[{label:'Opportunities',to:root},{label:'Material Matching'}]}/>
  <header className="commercial-heading"><div><h1>Material Matching</h1><p>Connect supply and demand, reserve monthly volume, and model the economics of each flow.</p></div><div className="commercial-actions"><Link className="sales-button-secondary" to={root}><ArrowLeft size={16}/>Opportunities</Link></div></header>
  {notice&&<Notice>{notice}</Notice>}
  <div className="match-tabs" role="group" aria-label="Matching workspace">{[{t:'supplier',label:'Supply'},{t:'customer',label:'Demand'},{t:'allocations',label:'Allocations'}].map(x=><button type="button" key={x.t} aria-pressed={tab===x.t} onClick={()=>switchTab(x.t)}>{x.label}</button>)}</div>
  <section className="commercial-panel match-filters">
   {focus&&<div className="match-focus"><span>Showing materials / allocations for one opportunity</span><button type="button" className="commercial-text-button" onClick={()=>patch({opportunity_id:''})}>Show all</button></div>}
   <form className="match-search-row" onSubmit={e=>{e.preventDefault();patch({q:draft.trim()});}}><label className="commercial-search"><Search size={17}/><input aria-label="Search matching board" placeholder="Company, city, resin or grade…" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={200}/></label><button className="sales-button-secondary" type="submit">Search</button></form>
   <div className="opp-filter-row">{tab==='allocations'?<>
    <label><span>Status</span><select value={status} onChange={e=>patch({status:e.target.value})}><option value="active">Active reservations</option><option value="planned">Planned</option><option value="confirmed">Confirmed</option><option value="released">Released</option><option value="all">All allocations</option></select></label>
    {manager&&<div className="prospect-segment"><button type="button" aria-pressed={allocationScope==='mine'} onClick={()=>patch({scope:'mine'})}>Mine</button><button type="button" aria-pressed={allocationScope==='team'} onClick={()=>patch({scope:'team'})}>Team</button></div>}
   </>:<>
    <label><span>Volume</span><select value={availability} onChange={e=>patch({availability:e.target.value})}><option value="all">All active streams</option><option value="available">Unreserved volume</option><option value="reserved">Has reservations</option><option value="unknown">Missing monthly estimate</option></select></label>
    <div className="prospect-segment"><button type="button" aria-pressed={streamScope==='all'} onClick={()=>patch({owner:'all'})}>All AEs</button><button type="button" aria-pressed={streamScope==='mine'} onClick={()=>patch({owner:'mine'})}>Mine</button></div>
   </>}<button type="button" className="sales-button-secondary" onClick={()=>{streams.reload();allocations.reload();settings.reload();summary.reload();}}><RefreshCw size={16}/>Refresh</button></div>
  </section>
  {tab==='allocations'&&!focus&&(summary.error?<LoadError message={summary.error} retry={summary.reload}/>:summary.data&&<section className="match-summary">
   <div className="match-summary-title"><strong>{allocationScope==='team'?'Team':'My'} active allocation estimates</strong><small>All active flows, independent of search filters · each flow counted once{summary.data.held_count?' · '+summary.data.held_count+' inactive scope reservations excluded':''}</small></div>
   <div className="match-summary-grid"><div><span>Active flows</span><strong>{summary.data.active_count.toLocaleString()}</strong></div><div><span>Planned pounds / mo</span><strong>{pounds(summary.data.planned_lbs)}</strong></div><div><span>Confirmed pounds / mo</span><strong>{pounds(summary.data.confirmed_lbs)}</strong></div><div><span>Estimated GP / mo</span><strong>{money(summary.data.monthly_gp)}</strong><small>{summary.data.priced_count}/{summary.data.active_count} with complete rates</small></div></div>
  </section>)}
  {settings.error?<LoadError message={settings.error} retry={settings.reload}/>:!settings.data?<SalesLoader/>:tab==='allocations'?
   allocations.error?<LoadError message={allocations.error} retry={allocations.reload}/>:!allocations.data?<SalesLoader/>:<><div className="lead-results-bar"><strong>{allocations.data.total.toLocaleString()} allocations</strong><span>Each flow is shown once. Estimates, not completed transactions.</span></div>{allocations.data.items.length?<div className="match-allocation-grid">{allocations.data.items.map(a=><AllocationCard key={a.id} a={a} scope={allocationScope} settings={settings.data!} ownId={ownId} manager={manager} edit={a=>setEditor({anchor:a.supplier,initial:a})} release={setRelease}/>)}</div>:<Empty title="No matching allocations" message="Find a customer or supplier on the Supply and Demand tabs."/>}<Pager page={page} total={allocations.data.total} size={allocations.data.page_size} onPage={v=>patch({page:String(v)})}/></>:
   streams.error?<LoadError message={streams.error} retry={streams.reload}/>:!streams.data?<SalesLoader/>:<><div className="lead-results-bar"><strong>{streams.data.total.toLocaleString()} material streams</strong><span><i className="match-legend confirmed"/> Confirmed <i className="match-legend planned"/> Planned <i className="match-legend free"/> Unreserved</span></div>{streams.data.items.length?<div className="match-stream-grid">{streams.data.items.map(s=><StreamCard key={s.id} s={s} ownId={ownId} manager={manager} match={s=>setEditor({anchor:s})}/>)}</div>:<Empty title="No matching material streams" message="Change your filters or add material estimates to a qualified opportunity."/>}<Pager page={page} total={streams.data.total} size={streams.data.page_size} onPage={v=>patch({page:String(v)})}/></>}
  {editor&&settings.data&&<AllocationEditor anchor={editor.anchor} initial={editor.initial} settings={settings.data} ownId={ownId} manager={manager} close={()=>setEditor(null)} saved={saved}/>}
  {release&&<ReleaseEditor a={release} close={()=>setRelease(null)} saved={saved}/>}
 </div>;
}
export default function MatchingPage(){return <MatchingWorkspace/>;}

// Opportunity detail access remains the existing owner/leadership gate.
// All stream links lead to the focused board, rather than opening someone
// else's complete sales relationship details.
export function MatchingPanel({opportunityId,scope,initialDirection}:{opportunityId:string;scope:'mine'|'team';initialDirection:Direction}){
 const [direction,setDirection]=useState<Direction>(initialDirection);
 const load=useCallback(async(signal:AbortSignal)=>{
  const query=(direction:Direction)=>new URLSearchParams({direction,opportunity_id:opportunityId,page_size:'100'}).toString();
  const [s,c]=await Promise.all([matchingApi.streams(query('supplier'),signal),matchingApi.streams(query('customer'),signal)]);return {supplier:s.items,customer:c.items};
 },[opportunityId]),r=useRemote(load);
 const href=(tab:string)=>board+'?'+new URLSearchParams({tab,opportunity_id:opportunityId,scope}).toString();
 return <section className="commercial-panel match-detail-panel">
  <div className="commercial-section-heading"><div><h2><Layers size={19}/> Material matching</h2><p className="commercial-muted">Reservations are shared with the matching counterparty.</p></div><Link className="sales-button-secondary" to={href('allocations')}>View allocations <ArrowUpRight size={15}/></Link></div>
  {r.error?<LoadError message={r.error} retry={r.reload}/>:!r.data?<SalesLoader mode="panel"/>:!r.data.supplier.length&&!r.data.customer.length?<p className="commercial-muted">No active materials available for matching. Released flows remain in allocation history.</p>:<>
   <div className="match-panel-tabs"><div className="prospect-segment"><button type="button" aria-pressed={direction==='supplier'} onClick={()=>setDirection('supplier')}>Supply ({r.data.supplier.length})</button><button type="button" aria-pressed={direction==='customer'} onClick={()=>setDirection('customer')}>Demand ({r.data.customer.length})</button></div><Link className="commercial-text-button" to={href(direction)}>Open matching board <ArrowUpRight size={14}/></Link></div>
   <div className="match-detail-streams">{r.data[direction].length?r.data[direction].map(s=><div className="match-detail-stream" key={s.id}><div><strong>{streamName(s)}</strong><small>{qty(s.confirmed_lbs)} confirmed reservation</small></div><Capacity s={s}/></div>):<p className="commercial-muted">No {direction==='supplier'?'supply':'demand'} streams on this opportunity.</p>}</div>
  </>}
 </section>;
}
