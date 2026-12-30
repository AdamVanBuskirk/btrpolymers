import React,{useCallback} from 'react';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,LoadError,useRemote} from '../commercialShared';
import {analyticsApi,integer,pct,ratio} from './analyticsApi';
import type {Period,Scope} from './analyticsApi';
import {HorizontalBars,LinkButton,Metric,Panel,PeriodBar,ResultsEmpty,Trend} from './AnalyticsShared';
import type {Preset} from './analyticsApi';
interface Props {scope:Scope;canTeam:boolean;period:Period;preset:Preset;setScope:(s:Scope)=>void;setPeriod:(p:Period,preset:Preset)=>void}
export default function ProspectingAnalytics({scope,canTeam,period,preset,setScope,setPeriod}:Props){
 const load=useCallback((signal:AbortSignal)=>analyticsApi.prospecting(scope,period,signal),[scope,period]),r=useRemote(load);
 const d=r.data,t=d?.totals,queue='/sales/prospects?scope='+(scope==='team'?'team':'mine');
 const handoffs='/sales/prospects/handoffs?scope='+(scope==='team'?'team':'sent');
 return <>
  <PeriodBar period={period} preset={preset} change={setPeriod} scope={scope} canTeam={canTeam} setScope={setScope} reload={r.reload}/>
  {r.error?<LoadError message={r.error} retry={r.reload}/>:!d||!t?<SalesLoader/>:<>
  <div className="bi-section-title"><h2>Prospecting scorecard</h2><LinkButton to={'/sales/analytics?tab=scorecards&role=bdr&scope='+scope}>Weekly goals</LinkButton></div>
  <div className="bi-metrics bi-five">
   <Metric label="Outbound prospecting calls" value={integer(t.outbound_calls)} detail="Logged outbound calls"/>
   <Metric label="Decision-makers confirmed" value={integer(t.decision_makers_confirmed)} detail="First recorded decision-maker reached"/>
   <Metric label="Targets identified" value={integer(t.targets_identified)} detail="Transferred to an AE" tone="good"/>
   <Metric label="Targets / outbound calls" value={pct(ratio(t.targets_identified,t.outbound_calls))} detail="Period productivity rate"/>
   <Metric label="Logged callback rate" value={pct(ratio(t.inbound_calls,t.inbound_calls+t.outbound_calls))} detail="Inbound ÷ all logged calls"/>
  </div>
  <div className="bi-info">Call figures come from logged platform activity. Quo is not connected; its official callback rate and complete call totals are not yet available. A decision-maker confirmation counts once per lead at the first rank-2-or-higher activity.</div>
  <div className="bi-grid bi-grid-equal">
   <Panel title="Outbound call activity" caption={d.granularity==='week'?'Week beginning Monday':'By day (ET)'}>
    <Trend rows={d.trend} granularity={d.granularity} series={[{label:'Outbound calls',color:'blue',get:x=>x.outbound_calls}]}/>
    <div className="bi-inline-stats"><span>Connected outbound calls <strong>{integer(t.connected_calls)}</strong></span><span>Connection rate <strong>{pct(ratio(t.connected_calls,t.outbound_calls))}</strong></span></div>
   </Panel>
   <Panel title="Decision-maker & handoff activity" caption={d.granularity==='week'?'Week beginning Monday':'By day (ET)'}>
    <Trend rows={d.trend} granularity={d.granularity} series={[{label:'Decision-makers',color:'blue',get:x=>x.decision_makers_confirmed},{label:'Handoffs',color:'green',get:x=>x.targets_identified}]}/>
    <div className="bi-inline-stats"><span>First contacts identified <strong>{integer(t.contacts_identified)}</strong></span><span>First pre-qualified <strong>{integer(t.prequalified)}</strong></span></div>
   </Panel>
  </div>
  <Panel title="BDR performance" caption="Activity is attributed to the employee who recorded it, even when leads are reassigned.">
   {d.reps.length===0?<ResultsEmpty/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table">
    <thead><tr><th>BDR</th><th>Outbound calls</th><th>DMs confirmed</th><th>Targets identified</th><th>Targets / calls</th><th>Logged callback rate</th><th>Connected / outbound</th></tr></thead>
    <tbody>{d.reps.map(x=><tr key={x.user_id}><td><strong>{x.name||'Unnamed employee'}</strong>{!x.is_active&&<small>Inactive user</small>}</td><td>{integer(x.outbound_calls)}</td><td>{integer(x.decision_makers_confirmed)}</td><td><strong>{integer(x.targets_identified)}</strong></td><td>{pct(ratio(x.targets_identified,x.outbound_calls))}</td><td>{pct(ratio(x.inbound_calls,x.inbound_calls+x.outbound_calls))}</td><td>{pct(ratio(x.connected_calls,x.outbound_calls))}</td></tr>)}</tbody>
    <tfoot><tr><th>Total</th><td>{integer(t.outbound_calls)}</td><td>{integer(t.decision_makers_confirmed)}</td><td>{integer(t.targets_identified)}</td><td>{pct(ratio(t.targets_identified,t.outbound_calls))}</td><td>{pct(ratio(t.inbound_calls,t.inbound_calls+t.outbound_calls))}</td><td>{pct(ratio(t.connected_calls,t.outbound_calls))}</td></tr></tfoot>
   </table></div>}
   <p className="bi-caption">Handoffs during the period can originate from calls made earlier. This ratio is not a same-call conversion probability. Repeated calls to an already confirmed lead do not create another decision-maker confirmation.</p>
  </Panel>
  <div className="bi-section-title"><h2>Work queue health</h2><span>Current snapshot</span></div>
  <div className="bi-metrics bi-five">
   <Metric label="Assigned prospects" value={integer(t.assigned)} detail="Active BDR queue"/>
   <Metric label="Overdue follow-ups" value={integer(t.overdue)} tone={t.overdue?'warn':'good'} detail="Next call before today"/>
   <Metric label="Due today" value={integer(t.due_today)}/>
   <Metric label="Flagged for review" value={integer(t.review)} tone={t.review?'warn':'neutral'} detail="Cadence / disposition flag"/>
   {d.available_leads!==null?<Metric label="Available lead pool" value={integer(d.available_leads)} detail="Unassigned active leads"/>:<Metric label="No milestone yet" value={integer(t.not_progressed)} detail="Assigned, no achieved milestone"/>}
  </div>
  <Panel title="Queue by BDR" action={<LinkButton to={queue}>Open prospecting</LinkButton>}>
   {d.reps.length===0?<ResultsEmpty/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table"><thead><tr><th>BDR</th><th>Assigned</th><th>Overdue</th><th>Due today</th><th>Flagged for review</th><th>No milestone yet</th></tr></thead><tbody>{d.reps.map(x=><tr key={x.user_id}><td><strong>{x.name||'Unnamed employee'}</strong></td><td>{integer(x.assigned)}</td><td>{x.overdue>0?<Badge tone="amber">{integer(x.overdue)}</Badge>:0}</td><td>{integer(x.due_today)}</td><td>{integer(x.review)}</td><td>{integer(x.not_progressed)}</td></tr>)}</tbody></table></div>}
  </Panel>
  <div className="bi-grid bi-grid-equal">
   <Panel title="Handoff quality and downstream progress" caption="Cohort: BDR handoffs made in this period; downstream status as of today." action={<LinkButton to={handoffs}>Handoffs</LinkButton>}>
    <HorizontalBars values={[{label:'Handoffs to AEs',value:t.targets_identified,color:'slate'},{label:'AE targets created',value:t.cohort_targets,color:'blue'},{label:'Qualified opportunities',value:t.cohort_opportunities,color:'blue'},{label:'Won / ongoing relationships',value:t.cohort_won,color:'green'}]}/>
    <div className="bi-inline-stats"><span>Handoff → opportunity <strong>{pct(ratio(t.cohort_opportunities,t.targets_identified))}</strong></span><span>Handoff → won <strong>{pct(ratio(t.cohort_won,t.targets_identified))}</strong></span></div>
   </Panel>
   <Panel title="Handoff mix" caption="Quality tiers are the original tier snapshots recorded at handoff.">
    <HorizontalBars values={d.tiers.map(x=>({label:x.tier_name||'Unspecified',value:x.handoffs,color:'blue'}))} empty="No handoffs in this period."/>
    <div className="bi-inline-stats"><span>Warm transfers <strong>{integer(t.warm_transfers)}</strong></span><span>Appointments set <strong>{integer(t.appointments)}</strong></span></div>
    <p className="bi-caption">A single handoff may include both an appointment and a warm transfer.</p>
   </Panel>
  </div>
  </>}
 </>;
}
