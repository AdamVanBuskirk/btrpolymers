import React,{useCallback,useState} from 'react';
import {Camera,Calendar} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,LoadError,errorMessage,useRemote} from '../commercialShared';
import {etToday} from '../prospects/prospectApi';
import {categories,categoryNames,deltaDate,days,dollars,integer,lbs,presetPeriod,shortDate} from './analyticsApi';
import type {Category,Period,Preset,Scope} from './analyticsApi';
import {captureTime,performanceApi} from './performanceApi';
import type {SnapshotRow} from './performanceApi';
import {Metric,Panel,PeriodBar,ResultsEmpty} from './AnalyticsShared';

type HistoryMetric='open_opportunities'|'open_targets'|'overdue'|'stale'|'needs_counterparty'|'leadership_needed'|'avg_opportunity_age'|'avg_days_since_advance'|'weighted_gp'|'weighted_lbs'|'weighted_revenue';
const metricLabels:Record<HistoryMetric,string>={open_opportunities:'Open opportunities',open_targets:'Open targets',overdue:'Overdue opportunities',stale:'Stale opportunities',needs_counterparty:'Missing counterparties',leadership_needed:'Leadership attention',avg_opportunity_age:'Average opportunity age',avg_days_since_advance:'Average days since advance',weighted_gp:'Weighted monthly GP',weighted_lbs:'Weighted monthly pounds',weighted_revenue:'Weighted monthly revenue'};
const metricKeys=Object.keys(metricLabels) as HistoryMetric[];
const monetary=(m:HistoryMetric)=>m==='weighted_gp'||m==='weighted_revenue';
const isForecast=(m:HistoryMetric)=>m==='weighted_gp'||m==='weighted_lbs'||m==='weighted_revenue';
function value(row:SnapshotRow|undefined,m:HistoryMetric,category:Category):number|null{
 if(!row)return null;if(isForecast(m))return row.forecast.find(x=>x.category===category)?.[m as 'weighted_gp'|'weighted_lbs'|'weighted_revenue']??null;
 return row.metrics[m as keyof SnapshotRow['metrics']];
}
function format(m:HistoryMetric,n:number|null){
 return monetary(m)?dollars(n):m==='weighted_lbs'?lbs(n):m==='avg_opportunity_age'||m==='avg_days_since_advance'?days(n):integer(n);
}
function change(m:HistoryMetric,latest:number|null,earliest:number|null){
 if(latest===null||earliest===null)return '—';const diff=latest-earliest;
 return (diff>0?'+':diff<0?'−':'')+format(m,Math.abs(diff));
}
function Plot({rows,period,metric,category}:{rows:SnapshotRow[];period:Period;metric:HistoryMetric;category:Category}){
 const points=rows.map(r=>({day:r.snapshot_on,value:value(r,metric,category)})).filter((p):p is {day:string;value:number}=>p.value!==null);
 if(!points.length)return <ResultsEmpty message="No known observations for this metric in the selected period."/>;
 const W=760,H=220,left=92,right=24,top=18,bottom=34,lower=Math.min(0,...points.map(p=>p.value)),upper=Math.max(0,...points.map(p=>p.value)),max=upper===lower?lower+1:upper;
 const span=Math.max(1,Date.parse(period.end)-Date.parse(period.start)),x=(d:string)=>left+(W-left-right)*(Date.parse(d)-Date.parse(period.start))/span,y=(n:number)=>top+(H-top-bottom)*(max-n)/(max-lower);
 const wholeCount=!isForecast(metric)&&metric!=='avg_opportunity_age'&&metric!=='avg_days_since_advance';
 const ticks=wholeCount&&max-lower<=4?Array.from({length:Math.floor(max-lower)+1},(_,i)=>max-i):Array.from({length:5},(_,i)=>max-(max-lower)*i/4);
 const lines=points.slice(1).map((p,i)=>({p:points[i],q:p})).filter(({p,q})=>deltaDate(p.day,1)===q.day);
 return <div className="pf-plot">
  <svg viewBox={'0 0 '+W+' '+H} role="img" aria-label={metricLabels[metric]+' across actual recorded snapshot dates'}>
   {ticks.map((n,i)=><g key={i}><line x1={left} y1={y(n)} x2={W-right} y2={y(n)} stroke="#e0e8e2" strokeDasharray={n===0?'0':'4 4'}/><text x={left-10} y={y(n)+4} textAnchor="end" className="pf-axis-label">{format(metric,n)}</text></g>)}
   {lines.map(({p,q})=><line key={p.day} x1={x(p.day)} y1={y(p.value)} x2={x(q.day)} y2={y(q.value)} stroke="#21804c" strokeWidth={2.5} strokeLinecap="round"/>)}
   {points.map(p=><circle key={p.day} cx={x(p.day)} cy={y(p.value)} r={points.length>90?2.4:4} fill="#21804c"><title>{p.day}: {format(metric,p.value)}</title></circle>)}
   <text x={left} y={H-8} textAnchor="start" className="pf-axis-label">{shortDate(period.start)}</text>
   {period.start!==period.end&&<text x={W-right} y={H-8} textAnchor="end" className="pf-axis-label">{shortDate(period.end)}</text>}
  </svg>
  <p className="bi-caption">Only recorded observations are plotted. Missing days are gaps, not zero balances; lines connect consecutive recorded dates only.</p>
 </div>;
}
const sourceName:Record<SnapshotRow['source'],string>={initial:'Initial',manual:'Manual',scheduled:'Scheduled'};
interface Props{scope:Scope;canTeam:boolean;setScope:(scope:Scope)=>void}
export default function PipelineHistory({scope,canTeam,setScope}:Props){
 const today=etToday(),[period,setPeriod]=useState<Period>(()=>presetPeriod('last_30',today)),[preset,setPreset]=useState<Preset>('last_30');
 const [metric,setMetric]=useState<HistoryMetric>('open_opportunities'),[category,setCategory]=useState<Category>('matched'),[busy,setBusy]=useState(false),[captureError,setError]=useState(''),[notice,setNotice]=useState('');
 const load=useCallback((signal:AbortSignal)=>performanceApi.history(scope,period,signal),[scope,period]),remote=useRemote(load),r=remote.data;
 const rows=r?.rows||[],latest=rows[rows.length-1],first=rows[0],span=Math.round((Date.parse(period.end)-Date.parse(period.start))/86400000)+1;
 const selectedLatest=value(latest,metric,category),selectedFirst=value(first,metric,category);
 const capture=async()=>{
  setBusy(true);setError('');setNotice('');
  try{const data=await performanceApi.capture();setNotice('Captured '+shortDate(data.snapshot_on)+' at '+captureTime(data.captured_at)+'.');if(period.end!==today){setPeriod(presetPeriod('last_30',today));setPreset('last_30');}else remote.reload();}
  catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 };
 return <>
  <PeriodBar period={period} preset={preset} change={(next,mode)=>{setPeriod(next);setPreset(mode);}} scope={scope} canTeam={canTeam} setScope={setScope} reload={remote.reload}/>
  <section className="bi-toolbar pf-history-toolbar"><div><Calendar size={20}/><div><strong>Daily pipeline snapshots</strong><small>{canTeam?'Capture again to refresh today’s team and individual snapshots.':'Recorded history for your own pipeline.'}</small></div></div>
   {canTeam&&<button type="button" className="sales-button-primary" disabled={busy} onClick={capture}><Camera size={16}/>{busy?'Capturing…':'Capture today'}</button>}
  </section>
  {notice&&<div className="commercial-notice" role="status">{notice}</div>}{captureError&&<div className="lead-alert" role="alert">{captureError}</div>}
  {remote.error?<LoadError message={remote.error} retry={remote.reload}/>:!r?<SalesLoader/>:<>
   <div className="bi-metrics bi-four">
    <Metric label="Days captured" value={integer(rows.length)+' / '+integer(span)} detail="Within selected date range"/>
    <Metric label="Open opportunities" value={integer(latest?.metrics.open_opportunities??null)} detail={latest?'As of '+shortDate(latest.snapshot_on):'No captured date'}/>
    <Metric label="Overdue opportunities" value={integer(latest?.metrics.overdue??null)} detail="At latest captured observation" tone={latest?.metrics.overdue?'warn':'neutral'}/>
    <Metric label="Average opportunity age" value={days(latest?.metrics.avg_opportunity_age??null)} detail="Active open opportunities"/>
   </div>
   <Panel title="Pipeline trend" caption={latest?'Latest observation '+shortDate(latest.snapshot_on)+' at '+captureTime(latest.captured_at):'No snapshots captured in this period.'}>
    <div className="pf-chart-controls"><label>Metric<select value={metric} onChange={e=>setMetric(e.target.value as HistoryMetric)}>{metricKeys.map(m=><option key={m} value={m}>{metricLabels[m]}</option>)}</select></label>
     {isForecast(metric)&&<label>Forecast category<select value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c} value={c}>{categoryNames[c]}</option>)}</select></label>}
     <div className="pf-trend-summary"><span>Latest recorded</span><strong>{format(metric,selectedLatest)}</strong></div>
     <div className="pf-trend-summary"><span>Change from first recorded</span><strong>{change(metric,selectedLatest,selectedFirst)}</strong></div>
    </div>
    <Plot rows={rows} period={period} metric={metric} category={category}/>
   </Panel>
   <Panel title="Forecast history" caption="Latest observation in this period. Each category is independent; never add the three together.">
    {!latest?<ResultsEmpty message="Capture a snapshot to begin forecasting history."/>:<div className="bi-value-grid">{categories.map(c=>{const f=latest.forecast.find(x=>x.category===c);return <article className="bi-value-box" key={c}><span>{categoryNames[c]}</span><strong>{dollars(f?.weighted_gp??null)}</strong><small>Weighted monthly GP · {integer(f?.weighted_gp_count??0)}/{integer(f?.row_count??0)} complete forecasts</small><small>{lbs(f?.weighted_lbs??null)} weighted monthly</small></article>;})}</div>}
   </Panel>
   <Panel title="Recorded snapshots" caption={r.first_snapshot?'History for this scope began '+shortDate(r.first_snapshot)+', '+r.first_snapshot.slice(0,4)+'.':'No history recorded for this scope.'}>
    {!rows.length?<ResultsEmpty message="No recorded snapshots in this period. History begins when snapshots are captured."/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table pf-history-table"><thead><tr><th>Capture date</th><th>Pending handoffs</th><th>Open targets</th><th>Open opps</th><th>Overdue</th><th>Stale (7d)</th><th>Leadership</th><th>Avg age</th><th>Matched weighted GP/mo</th><th>GP coverage</th></tr></thead>
     <tbody>{rows.slice().reverse().map(row=>{const f=row.forecast.find(x=>x.category==='matched'),m=row.metrics;return <tr key={row.snapshot_on}><td><strong>{row.snapshot_on}</strong><small>{captureTime(row.captured_at)} · {sourceName[row.source]}</small><Badge tone={row.source==='scheduled'?'green':'gray'}>{row.source==='scheduled'?'Scheduled':'Point in time'}</Badge></td><td>{integer(m.pending_handoffs)}</td><td>{integer(m.open_targets)}</td><td>{integer(m.open_opportunities)}</td><td>{integer(m.overdue)}</td><td>{integer(m.stale)}</td><td>{integer(m.leadership_needed)}</td><td>{days(m.avg_opportunity_age)}</td><td>{dollars(f?.weighted_gp??null)}</td><td>{integer(f?.weighted_gp_count??0)}/{integer(f?.row_count??0)}</td></tr>;})}</tbody>
    </table></div>}
   </Panel>
   <div className="bi-info">Snapshots count current active account scopes and record estimates at capture time. Only today's capture can be refreshed; previous dates do not change when opportunities or rates change. Staleness is fixed at seven days for historical comparability. Scheduled daily captures require the optional Supabase Cron setup. This is not recognized revenue, completed load volume, or warehouse inventory.</div>
  </>}
 </>;
}
