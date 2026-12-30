import React,{useState} from 'react';
import {ArrowUpRight,Calendar,RefreshCw} from 'lucide-react';
import {Link} from 'react-router-dom';
import {Empty} from '../commercialShared';
import {etToday} from '../prospects/prospectApi';
import {integer,presetPeriod,shortDate,validPeriod} from './analyticsApi';
import type {Period,Preset,Scope} from './analyticsApi';

export function Metric({label,value,detail,tone='neutral',onClick}:{label:string;value:string;detail?:string;tone?:'neutral'|'good'|'warn';onClick?:()=>void}){
 const contents=<><span className="bi-metric-label">{label}</span><strong>{value}</strong>{detail&&<small>{detail}</small>}{onClick&&<ArrowUpRight className="bi-metric-arrow" size={15}/>}</>;
 return onClick?<button type="button" className={'bi-metric bi-'+tone+' bi-metric-button'} onClick={onClick}>{contents}</button>:<article className={'bi-metric bi-'+tone}>{contents}</article>;
}
export function Panel({title,caption,action,children}:{title:string;caption?:string;action?:React.ReactNode;children:React.ReactNode}){
 return <section className="commercial-panel bi-panel"><div className="bi-panel-heading"><div><h2>{title}</h2>{caption&&<p>{caption}</p>}</div>{action&&<div className="bi-panel-action">{action}</div>}</div>{children}</section>;
}
export function LinkButton({to,children}:{to:string;children:React.ReactNode}){
 return <Link className="sales-button-secondary bi-link" to={to}>{children}<ArrowUpRight size={14}/></Link>;
}
export function PeriodBar({period,preset,change,scope,canTeam,setScope,reload,forecast=false}:{period:Period;preset:Preset;change:(period:Period,preset:Preset)=>void;scope:Scope;canTeam:boolean;setScope:(scope:Scope)=>void;reload:()=>void;forecast?:boolean}){
 const [draft,setDraft]=useState(period),[custom,setCustom]=useState(false),today=etToday();
 const select=(p:Preset)=>{if(p==='custom'){setDraft(period);setCustom(true);}else{setCustom(false);change(presetPeriod(p,today),p);}};
 return <section className="bi-toolbar">
  <div className="bi-toolbar-main">
   <div className="bi-date-label"><Calendar size={18}/><div><span>{forecast?'Current snapshot':'Reporting period'}</span><strong>{forecast?'As of '+shortDate(today):shortDate(period.start)+' – '+shortDate(period.end)+', '+period.end.slice(0,4)}</strong></div></div>
   {!forecast&&<div className="bi-presets" role="group" aria-label="Reporting period">{([{id:'this_week',text:'This week'},{id:'last_week',text:'Last week'},{id:'last_30',text:'Last 30 days'},{id:'custom',text:'Custom'}] as {id:Preset;text:string}[]).map(p=><button type="button" key={p.id} aria-pressed={custom?p.id==='custom':p.id===preset} onClick={()=>select(p.id)}>{p.text}</button>)}</div>}
   {canTeam&&<div className="prospect-segment" role="group" aria-label="Report scope"><button type="button" aria-pressed={scope==='mine'} onClick={()=>setScope('mine')}>Mine</button><button type="button" aria-pressed={scope==='team'} onClick={()=>setScope('team')}>Team</button></div>}
   <button type="button" className="sales-button-secondary bi-refresh" onClick={reload}><RefreshCw size={16}/>Refresh</button>
  </div>
  {!forecast&&custom&&<form className="bi-custom-period" onSubmit={e=>{e.preventDefault();if(validPeriod(draft,today)){change(draft,'custom');setCustom(false);}}}>
   <label>From<input type="date" aria-label="Reporting start" required value={draft.start} max={today} onChange={e=>setDraft({...draft,start:e.target.value})}/></label>
   <label>Through<input type="date" aria-label="Reporting end" required value={draft.end} min={draft.start} max={today} onChange={e=>setDraft({...draft,end:e.target.value})}/></label>
   <button type="submit" className="sales-button-primary" disabled={!validPeriod(draft,today)}>Apply</button>
   {!validPeriod(draft,today)&&<small role="alert">Choose up to 366 days, ending no later than today.</small>}
  </form>}
 </section>;
}
export type Series={label:string;color:'green'|'blue'|'amber'|'slate';get:(row:any)=>number};
// Compact accessible grouped-bar trends without a new chart dependency.
// Each chart has its own labeled scale; partial week ranges preserve zeros.
export function Trend({rows,series,granularity}:{rows:{day:string}[];series:Series[];granularity:'day'|'week'}){
 const max=Math.max(1,...rows.map(row=>Math.max(0,...series.map(s=>s.get(row))))),has=rows.some(r=>series.some(s=>s.get(r)>0));
 return <div className="bi-chart">
  <div className="bi-chart-legend">{series.map(s=><span key={s.label}><i className={'bi-dot bi-'+s.color}/>{s.label}</span>)}<span className="bi-chart-scale">0–{integer(max)} / {granularity}</span></div>
  {!has?<div className="bi-chart-empty">No recorded activity in this period.</div>:<div className="bi-chart-scroll"><div className="bi-chart-grid" style={{minWidth:Math.max(240,rows.length*(series.length>1?42:29))+'px'}}>
   {rows.map(row=><div className="bi-chart-group" key={row.day}><div className="bi-chart-columns">{series.map(s=>{const val=s.get(row);return <div className="bi-chart-column" key={s.label}><span title={shortDate(row.day)+' · '+s.label+': '+integer(val)} aria-label={shortDate(row.day)+' '+s.label+' '+integer(val)} className={'bi-column bi-'+s.color} style={{height:(val>0?Math.max(2,val/max*100):0)+'%'}}/>{rows.length<=12&&val>0&&<small style={{bottom:(val/max*100)+'%'}}>{integer(val)}</small>}</div>;})}</div><span className="bi-chart-day">{shortDate(row.day)}</span></div>)}
  </div></div>}
 </div>;
}
export function HorizontalBars({values,empty='No recorded results.'}:{values:{label:string;value:number;color?:'green'|'blue'|'amber'|'slate'}[];empty?:string}){
 const maximum=Math.max(1,...values.map(v=>v.value));
 return values.length===0?<p className="bi-empty-text">{empty}</p>:<div className="bi-horizontal-bars">{values.map(v=><div className="bi-hbar" key={v.label}><div><span>{v.label}</span><strong>{integer(v.value)}</strong></div><div className="bi-hbar-track"><span className={'bi-'+(v.color||'green')} style={{width:(v.value/maximum*100)+'%'}}/></div></div>)}</div>;
}
export function Pager({page,total,size,change}:{page:number;total:number;size:number;change:(page:number)=>void}){
 const pages=Math.max(1,Math.ceil(total/size));return pages>1||page>1?<div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={page<=1} onClick={()=>change(page-1)}>Previous</button><span>Page {page} of {pages}</span><button type="button" className="sales-button-secondary" disabled={page>=pages} onClick={()=>change(page+1)}>Next</button></div>:null;
}
export function ResultsEmpty({message='No records match this report.'}:{message?:string}){return <Empty title="No results yet" message={message}/>;}
