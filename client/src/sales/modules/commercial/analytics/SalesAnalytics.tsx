import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,LoadError,useRemote} from '../commercialShared';
import {analyticsApi,attentionLabels,categories,categoryNames,days,dollars,integer,pct,ratio,shortDate} from './analyticsApi';
import type {Attention,Period,Preset,Scope,ReviewRow} from './analyticsApi';
import {HorizontalBars,LinkButton,Metric,Panel,Pager,PeriodBar,ResultsEmpty,Trend} from './AnalyticsShared';
interface Props {scope:Scope;canTeam:boolean;period:Period;preset:Preset;setScope:(s:Scope)=>void;setPeriod:(p:Period,preset:Preset)=>void;openForecast:()=>void}
const loc=(r:ReviewRow)=>[r.facility_name||'Corporate',r.city,r.state_region].filter(Boolean).join(' · ');
function ReviewBadges({r}:{r:ReviewRow}){
 return <div className="bi-badges">{r.leadership_needed&&<Badge tone="amber">Leadership</Badge>}{r.overdue&&<Badge tone="amber">Overdue</Badge>}{r.stale&&<Badge tone="amber">Stale</Badge>}{r.last_advance_at===null&&<Badge tone="gray">No advance</Badge>}{r.unscheduled&&<Badge tone="amber">Unscheduled</Badge>}{r.missing_counterparties>0&&<Badge tone="blue">Find counterparty</Badge>}{r.overdue_requirements>0?<Badge tone="amber">{r.overdue_requirements} overdue req.</Badge>:r.open_requirements>0?<Badge tone="gray">{r.open_requirements} open req.</Badge>:null}</div>;
}
export default function SalesAnalytics({scope,canTeam,period,preset,setScope,setPeriod,openForecast}:Props){
 const [stale,setStale]=useState(7),[attention,setAttention]=useState<Attention>('attention'),[page,setPage]=useState(1);
 const reviewRef=useRef<HTMLDivElement>(null);
 useEffect(()=>setPage(1),[scope,period.start,period.end]);
 const load=useCallback((signal:AbortSignal)=>analyticsApi.sales(scope,period,stale,'attention',1,signal),[scope,period,stale]),remote=useRemote(load);
 const isBase=attention==='attention'&&page===1;
 const reviewLoad=useCallback((signal:AbortSignal)=>isBase?Promise.resolve(null):analyticsApi.sales(scope,period,stale,attention,page,signal),[scope,period,stale,attention,page,isBase]),reviewRemote=useRemote(reviewLoad);
 const fLoad=useCallback((signal:AbortSignal)=>analyticsApi.forecast(scope,'matched',1,signal),[scope]),forecast=useRemote(fLoad);
 const review=(filter:Attention)=>{setAttention(filter);setPage(1);reviewRef.current?.scrollIntoView({behavior:'smooth',block:'start'});};
 const d=remote.data,t=d?.totals,reviewData=isBase?remote.data:reviewRemote.data,root='/sales/opportunities',targetRoot='/sales/targets',query='?scope='+scope;
 return <>
 <PeriodBar period={period} preset={preset} change={setPeriod} scope={scope} canTeam={canTeam} setScope={setScope} reload={()=>{remote.reload();reviewRemote.reload();forecast.reload();}}/>
 {remote.error?<LoadError message={remote.error} retry={remote.reload}/>:!d||!t?<SalesLoader/>:<>
  <div className="bi-section-title"><h2>Opportunity pipeline</h2><LinkButton to={'/sales/analytics?tab=scorecards&role=ae&scope='+scope}>Weekly goals</LinkButton></div>
  <div className="bi-metrics bi-five">
   <Metric label="Open opportunities" value={integer(t.open_opportunities)} detail="Active relationship scopes" onClick={()=>review('all')}/>
   <Metric label="New opportunities" value={integer(t.opportunities_created)} detail="Created during period" tone="good"/>
   <Metric label="Won" value={integer(t.won)} detail="Wins recorded during period" tone="good"/>
   <Metric label="Lost" value={integer(t.lost)} detail="Losses recorded during period"/>
   <Metric label="Average open age" value={days(t.avg_opportunity_age)} detail="Calendar days since creation"/>
  </div>
  <Panel title="Open commercial value" caption="Probability-weighted monthly gross profit estimates. These three categories are not additive." action={<button type="button" className="sales-button-secondary" onClick={openForecast}>Open forecast <ArrowUpRight size={15}/></button>}>
   {forecast.error?<LoadError message={forecast.error} retry={forecast.reload}/>:!forecast.data?<SalesLoader mode="panel"/>:<div className="bi-value-grid">{categories.map(c=>{const f=forecast.data!.summary.find(x=>x.category===c);return <article key={c} className={'bi-value-box '+(c==='matched'?'bi-value-primary':'')}><span>{categoryNames[c]}</span><strong>{dollars(f?.weighted_gp??null)}</strong><small>{f?integer(f.weighted_gp_count)+'/'+integer(f.row_count)+' with complete rates & probability':'No forecast rows'}</small></article>;})}</div>}
  </Panel>
  <div className="bi-metrics bi-four">
   <Metric label="Advances" value={integer(t.advances)} detail="Meaningful progress recorded" tone="good"/>
   <Metric label="Continuations" value={integer(t.continuations)} detail="Follow-up without an advance"/>
   <Metric label="Advance share" value={pct(ratio(t.advances,t.advances+t.continuations))} detail="Advances ÷ classified activities"/>
   <Metric label="Average since last advance" value={days(t.avg_days_since_advance)} detail="Open opportunities with an advance"/>
  </div>
  <div className="bi-grid bi-grid-equal">
   <Panel title="Advances vs. continuations" caption={d.granularity==='week'?'Week beginning Monday':'By day (ET)'}>
    <Trend rows={d.trend} granularity={d.granularity} series={[{label:'Advances',color:'green',get:r=>r.advances},{label:'Continuations',color:'blue',get:r=>r.continuations}]}/>
   </Panel>
   <Panel title="Pipeline activity" caption={d.granularity==='week'?'Week beginning Monday':'By day (ET)'}>
    <Trend rows={d.trend} granularity={d.granularity} series={[{label:'New',color:'blue',get:r=>r.opportunities_created},{label:'Won',color:'green',get:r=>r.won},{label:'Lost',color:'amber',get:r=>r.lost}]}/>
   </Panel>
  </div>
  <div className="bi-section-title"><h2>Opportunity meeting review</h2><span>Current open opportunities</span></div>
  <div className="bi-metrics bi-four">
   <Metric label="Overdue follow-ups" value={integer(t.opportunity_overdue)} tone={t.opportunity_overdue?'warn':'good'} detail="Scheduled before today" onClick={()=>review('overdue')}/>
   <Metric label="Stale progress" value={integer(t.stale)} tone={t.stale?'warn':'good'} detail={stale+'+ calendar days without advance'} onClick={()=>review('stale')}/>
   <Metric label="Missing counterparty" value={integer(t.needs_counterparty)} tone={t.needs_counterparty?'warn':'neutral'} onClick={()=>review('counterparty')}/>
   <Metric label="Leadership assistance" value={integer(t.leadership_needed)} tone={t.leadership_needed?'warn':'neutral'} onClick={()=>review('leadership')}/>
   <Metric label="No advances yet" value={integer(t.no_advance)} onClick={()=>review('no_advance')}/>
   <Metric label="Open requirements" value={integer(t.needs_requirements)} detail={integer(t.requirements_overdue)+' opportunities with overdue requirements'} onClick={()=>review('requirements')}/>
   <Metric label="No follow-up scheduled" value={integer(t.unscheduled)} tone={t.unscheduled?'warn':'neutral'} onClick={()=>review('unscheduled')}/>
   <Metric label="Follow-ups due today" value={integer(t.opportunity_today)}/>
  </div>
  {t.archived_open>0&&<div className="bi-info">{integer(t.archived_open)} open opportunities have archived account scopes and are excluded from active pipeline health and forecasts.</div>}
  <div ref={reviewRef} className="bi-review-anchor">
   <Panel title="Prioritized review list" caption="Leadership flags, overdue follow-ups, stale progress and outstanding work are surfaced first." action={<LinkButton to={root+query}>Open opportunities</LinkButton>}>
    <div className="bi-review-filters"><label>Review filter<select value={attention} onChange={e=>{setAttention(e.target.value as Attention);setPage(1);}}>{(Object.keys(attentionLabels) as Attention[]).map(k=><option key={k} value={k}>{attentionLabels[k]}</option>)}</select></label><label>Stale after<select value={stale} onChange={e=>{setStale(Number(e.target.value));setPage(1);}}>{[3,7,14,21,30,60,90].map(n=><option key={n} value={n}>{n} days</option>)}</select></label><span>{integer(reviewData?.review_total??null)} opportunities</span></div>
    {!isBase&&reviewRemote.error?<LoadError message={reviewRemote.error} retry={reviewRemote.reload}/>:!reviewData?<SalesLoader mode="panel"/>:reviewData.review.length===0?<ResultsEmpty message="No open opportunities meet the selected criteria."/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table bi-review-table">
     <thead><tr><th>Opportunity</th><th>AE</th><th>Age</th><th>Since advance</th><th>Next follow-up</th><th>Probability</th><th>Needs attention</th><th/></tr></thead>
     <tbody>{reviewData.review.map(r=><tr key={r.id}><td><Link className="lead-company-link" to={root+'/'+r.id+query}>{r.company_name}</Link><small>{loc(r)}</small></td><td>{r.owner_name||'—'}</td><td>{days(r.age_days)}</td><td>{r.days_since_advance===null?'Not yet':days(r.days_since_advance)}</td><td><strong className={r.overdue?'target-overdue':''}>{shortDate(r.next_followup_on)}</strong></td><td>{pct(r.probability)}</td><td><ReviewBadges r={r}/></td><td><Link className="lead-explore" to={root+'/'+r.id+query} aria-label={'Open '+r.company_name}><ArrowUpRight size={16}/></Link></td></tr>)}</tbody>
    </table></div>}
    {reviewData&&<Pager page={reviewData.review_page} total={reviewData.review_total} size={reviewData.review_page_size} change={setPage}/>}
   </Panel>
  </div>
  <Panel title="AE performance" caption="Period activity is attributed to the employee who performed it; wins and losses are counted when recorded.">
   {d.reps.length===0?<ResultsEmpty/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table"><thead><tr><th>AE</th><th>Handoffs received</th><th>Targets created</th><th>Targets qualified</th><th>New opportunities</th><th>Advances</th><th>Continuations</th><th>Advance share</th><th>Won</th><th>Lost</th></tr></thead>
    <tbody>{d.reps.map(x=><tr key={x.user_id}><td><strong>{x.name||'Unnamed employee'}</strong>{!x.is_active&&<small>Inactive user</small>}</td><td>{integer(x.handoffs_received)}</td><td>{integer(x.targets_created)}</td><td>{integer(x.targets_qualified)}</td><td>{integer(x.opportunities_created)}</td><td>{integer(x.advances)}</td><td>{integer(x.continuations)}</td><td>{pct(ratio(x.advances,x.advances+x.continuations))}</td><td>{integer(x.won)}</td><td>{integer(x.lost)}</td></tr>)}</tbody>
    <tfoot><tr><th>Total</th><td>{integer(t.handoffs_received)}</td><td>{integer(t.targets_created)}</td><td>{integer(t.targets_qualified)}</td><td>{integer(t.opportunities_created)}</td><td>{integer(t.advances)}</td><td>{integer(t.continuations)}</td><td>{pct(ratio(t.advances,t.advances+t.continuations))}</td><td>{integer(t.won)}</td><td>{integer(t.lost)}</td></tr></tfoot>
   </table></div>}
  </Panel>
  <div className="bi-section-title"><h2>AE qualification and workload</h2><span>Current ownership</span></div>
  <div className="bi-metrics bi-four">
   <Metric label="Pending handoffs" value={integer(t.pending_handoffs)} detail="AE intake pending"/>
   <Metric label="Open targets" value={integer(t.open_targets)} detail="Further qualification needed"/>
   <Metric label="Overdue target follow-ups" value={integer(t.target_overdue)} tone={t.target_overdue?'warn':'good'}/>
   <Metric label="Average open target age" value={days(t.avg_target_age)}/>
  </div>
  <Panel title="Current workload by AE" action={<LinkButton to={targetRoot+query}>Review targets</LinkButton>}>
   {d.reps.length===0?<ResultsEmpty/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table"><thead><tr><th>AE</th><th>Pending handoffs</th><th>Open targets</th><th>Overdue targets</th><th>Open opps.</th><th>Overdue opps.</th><th>Stale opps.</th><th>Avg. opp. age</th><th>Won / ongoing</th></tr></thead><tbody>{d.reps.map(x=><tr key={x.user_id}><td><strong>{x.name||'Unnamed employee'}</strong></td><td>{integer(x.pending_handoffs)}</td><td>{integer(x.open_targets)}</td><td>{x.target_overdue>0?<Badge tone="amber">{integer(x.target_overdue)}</Badge>:0}</td><td>{integer(x.open_opportunities)}</td><td>{x.opportunity_overdue>0?<Badge tone="amber">{integer(x.opportunity_overdue)}</Badge>:0}</td><td>{integer(x.stale)}</td><td>{days(x.avg_opportunity_age)}</td><td>{integer(x.won_current+x.ongoing_current)}</td></tr>)}</tbody></table></div>}
  </Panel>
  <div className="bi-grid bi-grid-equal">
   <Panel title="Qualification activity" caption="Selected reporting period"><HorizontalBars values={[{label:'Targets created',value:t.targets_created,color:'blue'},{label:'Target activities',value:t.target_activities,color:'slate'},{label:'Targets qualified',value:t.targets_qualified,color:'green'},{label:'Targets closed',value:t.targets_closed,color:'amber'}]}/></Panel>
   <Panel title="Loss reasons" caption="Opportunity losses recorded in this period"><HorizontalBars values={d.loss_reasons.map(r=>({label:r.reason,value:r.count,color:'amber'}))} empty="No opportunities marked lost in this period."/></Panel>
  </div>
 </>}
 </>;
}
