import React,{useCallback,useState} from 'react';
import {ChevronLeft,ChevronRight,RefreshCw} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,LoadError,useRemote} from '../commercialShared';
import {etToday} from '../prospects/prospectApi';
import {deltaDate,integer,pct,shortDate} from './analyticsApi';
import type {Scope} from './analyticsApi';
import {currentMonday,goalMetrics,goalState,goalStateLabels,metricValue,performanceApi,progressPercent,roleLabels,weekChoices,weekLabel} from './performanceApi';
import type {GoalCell,GoalMetric,GoalRole,ScoreReport,ScoreRow} from './performanceApi';
import {LinkButton,Metric,Panel,ResultsEmpty} from './AnalyticsShared';

function Cell({cell,metric,partial}:{cell:GoalCell|undefined;metric:GoalMetric;partial:boolean}){
 const state=goalState(cell,partial),progress=progressPercent(cell);
 return <div className={'pf-cell pf-state-'+state}>
  <div className="pf-cell-numbers"><strong>{metricValue(metric,cell?.actual??null)}</strong><span>/ {metricValue(metric,cell?.goal??null)}</span></div>
  {progress!==null&&<div className="pf-meter" aria-label={pct(progress)+' of minimum goal'}><span style={{width:progress+'%'}}/></div>}
  <small>{goalStateLabels[state]}{cell?.source==='personal'?' · Override':cell?.source==='disabled'?' · Disabled':''}</small>
 </div>;
}
function WeeklyTrend({report,role,person,metric}:{report:ScoreReport;role:GoalRole;person:ScoreRow|undefined;metric:GoalMetric}){
 const rows=report.weeks.map(week=>({week,cell:report.rows.find(row=>row.week===week&&row.user_id===person?.user_id)?.metrics[metric.key]}));
 const max=Math.max(1,...rows.map(r=>Math.max(0,r.cell?.actual??0,r.cell?.goal??0)));
 if(!person)return <ResultsEmpty message="Select an employee with recorded activity or an active role."/>;
 return <div className="pf-goal-trend">
  <div className="bi-chart-legend"><span><i className="bi-dot bi-green"/>Actual</span><span><i className="bi-dot bi-slate"/>Goal</span><span className="bi-chart-scale">0 – {metricValue(metric,max)}</span></div>
  <div className="pf-trend-scroll"><div className="pf-trend-grid">{rows.map(({week,cell})=><div className="pf-trend-col" key={week}>
   <div className="pf-trend-pair">
    <div className="pf-trend-slot">{cell?.actual!=null&&<span className="pf-trend-actual" title={metricValue(metric,cell.actual)} style={{height:Math.max(0,100*cell.actual/max)+'%'}}/>}</div>
    <div className="pf-trend-slot">{cell?.goal!=null&&<span className="pf-trend-target" title={metricValue(metric,cell.goal)} style={{height:Math.max(0,100*cell.goal/max)+'%'}}/>}</div>
   </div>
   <strong>{shortDate(week)}</strong><span>{metricValue(metric,cell?.actual??null)} / {metricValue(metric,cell?.goal??null)}</span>
   {week===report.current_week&&<small>To date</small>}
  </div>)}</div></div>
  <p className="bi-caption">{roleLabels[role]} · {person.name}. Each week's goal is resolved as of that Monday; blank markers mean no recorded value or no applicable goal.</p>
 </div>;
}
interface Props{role:GoalRole;setRole:(role:GoalRole)=>void;canBdr:boolean;canAe:boolean;scope:Scope;canTeam:boolean;setScope:(scope:Scope)=>void}
export default function Scorecards({role,setRole,canBdr,canAe,scope,canTeam,setScope}:Props){
 const {access}=useCommercialAccess(),today=etToday(),monday=currentMonday(today),choices=weekChoices(today),[chosen,setWeek]=useState(monday);
 const week=choices.indexOf(chosen)>=0?chosen:monday;
 const [personId,setPerson]=useState(''),[metricKey,setMetric]=useState('');
 const metrics=goalMetrics[role],metric=metrics.find(m=>m.key===metricKey)||metrics[0];
 const load=useCallback((signal:AbortSignal)=>performanceApi.scorecard(role,scope,week,signal),[role,scope,week]),remote=useRemote(load),r=remote.data;
 const rows=r?.rows.filter(x=>x.week===r.week)||[],partial=week===monday;
 const employees=r?Array.from(new Map<string,ScoreRow>(r.rows.map(row=>[row.user_id,row] as [string,ScoreRow])).values()).sort((a,b)=>a.name.localeCompare(b.name)):[];
 const person=employees.find(x=>x.user_id===personId)||rows[0]||employees[0];
 const cells=rows.reduce<GoalCell[]>((out,x)=>out.concat(metrics.map(m=>x.metrics[m.key]).filter(Boolean)),[]);
 
 
 const configured = cells.filter(c => c.goal !== null);

const met = configured.filter(
  c => c.actual !== null && c.goal !== null && c.actual >= c.goal
).length;

const measurable = configured.filter(c => c.actual !== null).length;

const complete = rows.filter(row => {
  const set = metrics.map(m => row.metrics[m.key])
    .filter(c => c && c.goal !== null);

  return set.length > 0 && set.every(
    c => c.actual !== null && c.goal !== null && c.actual >= c.goal
  );
}).length;
 
 const changeRole=(next:GoalRole)=>{setPerson('');setMetric('');setRole(next);};
 return <>
  <section className="bi-toolbar pf-toolbar"><div className="bi-toolbar-main">
   {canBdr&&canAe&&<div className="prospect-segment" role="group" aria-label="Commercial role"><button type="button" aria-pressed={role==='bdr'} onClick={()=>changeRole('bdr')}>BDR</button><button type="button" aria-pressed={role==='ae'} onClick={()=>changeRole('ae')}>AE</button></div>}
   <div className="pf-week-picker"><button type="button" className="sales-button-secondary pf-icon-button" aria-label="Previous week" disabled={week===choices[choices.length-1]} onClick={()=>setWeek(deltaDate(week,-7))}><ChevronLeft size={17}/></button>
    <label><span>Reporting week (ET)</span><select value={week} onChange={e=>setWeek(e.target.value)}>{choices.map(w=><option key={w} value={w}>{weekLabel(w)}{w===monday?' · Current':''}</option>)}</select></label>
    <button type="button" className="sales-button-secondary pf-icon-button" aria-label="Next week" disabled={week===monday} onClick={()=>setWeek(deltaDate(week,7))}><ChevronRight size={17}/></button>
   </div>
   {canTeam&&<div className="prospect-segment" role="group" aria-label="Report scope"><button type="button" aria-pressed={scope==='mine'} onClick={()=>setScope('mine')}>Mine</button><button type="button" aria-pressed={scope==='team'} onClick={()=>setScope('team')}>Team</button></div>}
   <button type="button" className="sales-button-secondary bi-refresh" onClick={remote.reload}><RefreshCw size={16}/>Refresh</button>
  </div></section>
  {remote.error?<LoadError message={remote.error} retry={remote.reload}/>:!r?<SalesLoader/>:<>
   <div className="bi-section-title"><h2>{roleLabels[role]} weekly scorecard</h2><span>{partial?'Week in progress · actuals through '+shortDate(r.through):'Completed week · full-week goals'}</span></div>
   <div className="bi-metrics bi-four">
    <Metric label="Goals met" value={integer(met)+' / '+integer(configured.length)} detail={partial?'Progress toward full-week targets':'Configured goal cells'} tone="good"/>
    <Metric label="Goal attainment" value={pct(configured.length?100*met/configured.length:null)} detail="Goals met ÷ configured goals"/>
    <Metric label="Employees at all goals" value={integer(complete)+' / '+integer(rows.filter(row=>metrics.some(m=>row.metrics[m.key]?.goal!=null)).length)} detail="Employees with goals configured"/>
    <Metric label="Goals awaiting measurement" value={integer(configured.length-measurable)} detail="Configured rates without a denominator" tone={configured.length>measurable?'warn':'neutral'}/>
   </div>
   <Panel title="Actual vs. goal" caption="Full-week minimum goals; current week is not prorated. Select an employee to view eight weeks of trends." action={access?.can_manage_roles?<LinkButton to="/sales/admin/kpi-goals">Configure KPI goals</LinkButton>:undefined}>
    {rows.length===0?<ResultsEmpty message="No employees or recorded activity in this reporting week."/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table pf-score-table">
     <thead><tr><th>Employee</th>{metrics.map(m=><th key={m.key} title={m.description}>{m.label}</th>)}</tr></thead>
     <tbody>{rows.map(row=><tr key={row.user_id}><td><button type="button" className="commercial-text-button pf-person" aria-pressed={person?.user_id===row.user_id} onClick={()=>setPerson(row.user_id)}>{row.name}</button>{!row.active_role&&<small>Historical / other contributor</small>}{!row.is_active&&<Badge>Inactive</Badge>}</td>{metrics.map(m=><td key={m.key}><Cell metric={m} cell={row.metrics[m.key]} partial={partial}/></td>)}</tr>)}</tbody>
    </table></div>}
    {configured.length===0&&rows.length>0&&<p className="bi-caption">No applicable goals have been configured for this role and week.</p>}
   </Panel>
   <Panel title="Eight-week performance trend" caption="Select a person and metric to compare actual performance against the goal in effect each week.">
    <div className="pf-chart-controls">
     <label>Employee<select value={person?.user_id||''} onChange={e=>setPerson(e.target.value)}>{!person&&<option value="">No employee</option>}{employees.map(p=><option value={p.user_id} key={p.user_id}>{p.name}</option>)}</select></label>
     <label>KPI<select value={metric.key} onChange={e=>setMetric(e.target.value)}>{metrics.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
    </div>
    <WeeklyTrend report={r} role={role} person={person} metric={metric}/>
   </Panel>
   <div className="bi-info">The whole-week goal applies without prorating for start dates, leave or holidays. Reports show employees with current role assignments from their recorded assignment week, plus recorded contributors. Earlier activity may be restated by corrections. {role==='bdr'?'Calls and callback rate use logged platform activity; Quo has not been integrated.':'Wins count explicitly recorded win events, not cieTrade transactions.'}</div>
  </>}
 </>;
}
