import React,{useCallback,useState} from 'react';
import {Save,RefreshCw} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,Empty,LoadError,Notice,errorMessage,useRemote} from '../../commercial/commercialShared';
import {etToday} from '../../commercial/prospects/prospectApi';
import {currentMonday,goalMetrics,metricValue,owns,performanceApi,roleLabels,validGoal,weekChoices,weekLabel} from '../../commercial/analytics/performanceApi';
import type {GoalConfig,GoalRole,GoalValues} from '../../commercial/analytics/performanceApi';
import {LinkButton,Panel} from '../../commercial/analytics/AnalyticsShared';
import '../../commercial/commercial.scss';
import '../../commercial/leads/leads.scss';
import '../../commercial/prospects/prospects.scss';
import '../../commercial/analytics/analytics.scss';
import '../../commercial/analytics/performance.scss';

type Mode='inherit'|'custom'|'off';
type Draft=Record<string,{mode:Mode;text:string}>;
function initialDraft(config:GoalConfig):Draft{
 const saved:GoalValues=config.effective?.goals||{},out:Draft={};
 for(const m of goalMetrics[config.role]){
  out[m.key]=owns(saved,m.key)?{mode:saved[m.key]===null?'off':'custom',text:saved[m.key]===null?'':String(saved[m.key])}:{mode:config.user_id?'inherit':'custom',text:''};
 }return out;
}
function GoalEditor({data,onSaved}:{data:GoalConfig;onSaved:()=>void}){
 const [draft,setDraft]=useState<Draft>(()=>initialDraft(data)),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const personal=!!data.user_id,readOnly=data.week<data.current_week,metrics=goalMetrics[data.role];
 const invalid=metrics.some(m=>{const v=draft[m.key];return v.mode==='custom'&&(personal||!!v.text.trim())&&!validGoal(v.text,m.rate);});
 const result=():GoalValues=>{
  const obj:GoalValues={};
  metrics.forEach(m=>{const v=draft[m.key];if(personal&&v.mode==='off')obj[m.key]=null;else if(v.mode==='custom'&&v.text.trim())obj[m.key]=Number(v.text);});
  return obj;
 };
 const saved:GoalValues=data.effective?.goals||{},candidate=result();
 const changed=Object.keys(saved).length!==Object.keys(candidate).length||Object.keys(candidate).some(k=>!owns(saved,k)||saved[k]!==candidate[k]);
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();if(readOnly||invalid||busy)return;
  setBusy(true);setError('');
  try{await performanceApi.save({role:data.role,user_id:data.user_id,week:data.week,goals:result(),expected:data.effective?.id??null});onSaved();}
  catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 };
 const name=personal?data.employees.find(p=>p.id===data.user_id)?.name||'Employee':roleLabels[data.role]+' role defaults';
 const set=(k:string,v:{mode:Mode;text:string})=>setDraft(prev=>({...prev,[k]:v}));
 return <Panel title={name} caption={data.effective?'Currently using revision effective '+data.effective.effective_week+'.':'No saved revision effective for this week.'}>
  <form onSubmit={save} className="pf-goal-editor">
   {readOnly&&<div className="bi-info">Completed weeks are read-only. Select this week or a future Monday to make changes.</div>}
   <div className={'pf-goal-form-head '+(personal?'personal':'default')}><span>KPI</span>{personal&&<span>Goal source</span>}<span>{personal?'Override / inherited goal':'Minimum weekly goal'}</span></div>
   {metrics.map(m=>{const v=draft[m.key],fallback=data.defaults[m.key]??null;return <div key={m.key} className={'pf-goal-form-row '+(personal?'personal':'default')}>
    <div><strong>{m.label}</strong><small>{m.description}</small></div>
    {personal&&<label className="pf-input-label"><span className="pf-visually-hidden">{m.label} goal source</span><select disabled={busy||readOnly} value={v.mode} onChange={e=>set(m.key,{mode:e.target.value as Mode,text:v.text})}><option value="inherit">Inherit role default</option><option value="custom">Custom goal</option><option value="off">No goal</option></select></label>}
    <div className="pf-goal-input">{v.mode==='inherit'?<div className="pf-inherited">{fallback===null?'No default set':metricValue(m,fallback)}<Badge>Inherited</Badge></div>:v.mode==='off'?<div className="pf-inherited">Disabled for employee</div>:<label><span className="pf-visually-hidden">{m.label} minimum goal</span><input aria-label={m.label+' minimum goal'} type="number" min={m.rate ? 0.01 : 1} max={m.rate?100:1000000} step={m.rate ? 0.01 : 1} value={v.text} placeholder={personal?'Enter goal':'No goal'} disabled={busy||readOnly} onChange={e=>set(m.key,{...v,text:e.target.value})}/>{m.rate&&<span>%</span>}</label>}</div>
   </div>;})}
   {error&&<div className="lead-alert" role="alert">{error}</div>}
   <div className="pf-form-actions"><p className="bi-caption">{personal?'Inherited goals follow the role default in effect each week. Explicitly disabled KPIs remain off until changed.':'Blank fields have no role goal.'} Changes apply from the selected Monday forward (until a later revision).</p>
    <button type="submit" className="sales-button-primary" disabled={busy||readOnly||invalid||(!changed&&data.effective?.effective_week===data.week)}><Save size={16}/>{busy?'Saving…':'Save goals'}</button>
   </div>
  </form>
 </Panel>;
}

export default function KpiGoals(){
 const {access,loading,error:accessError,reload}=useCommercialAccess(),today=etToday(),monday=currentMonday(today),choices=weekChoices(today,52,52);
 const [role,setRole]=useState<GoalRole>('bdr'),[user,setUser]=useState<string|null>(null),[selected,setWeek]=useState(monday),[notice,setNotice]=useState(false);
 const week=choices.indexOf(selected)>=0?selected:monday;
 const load=useCallback((signal:AbortSignal)=>performanceApi.config(role,null,week,signal),[role,week]),base=useRemote(load);
 const detailLoad=useCallback((signal:AbortSignal)=>user?performanceApi.config(role,user,week,signal):Promise.resolve(null),[role,user,week]),detail=useRemote(detailLoad);
 const r=user?detail:base,d=r.data;
 if(loading)return <SalesLoader/>;
 if(accessError)return <LoadError message={accessError} retry={reload}/>;
 if(!access?.can_manage_roles)return <Empty title="Administrator access required" message="KPI goals are managed in Administration."/>;
 return <div className="commercial-page bi-page pf-admin-page">
  <header className="commercial-heading bi-heading"><div><h1>KPI Goals</h1><p>Set weekly role defaults and individual employee targets.</p></div><LinkButton to="/sales/analytics?tab=scorecards">Open scorecards</LinkButton></header>
  <section className="bi-toolbar"><div className="bi-toolbar-main pf-admin-toolbar">
   <div className="prospect-segment" role="group" aria-label="Goal role"><button type="button" aria-pressed={role==='bdr'} onClick={()=>{setRole('bdr');setUser(null);setNotice(false);}}>BDR</button><button type="button" aria-pressed={role==='ae'} onClick={()=>{setRole('ae');setUser(null);setNotice(false);}}>AE</button></div>
   <label>Effective week<select value={week} onChange={e=>{setWeek(e.target.value);setNotice(false);}}>{choices.map(w=><option key={w} value={w}>{weekLabel(w)}{w===monday?' · Current':w>monday?' · Future':' · Closed'}</option>)}</select></label>
   <label>Apply to<select value={user||''} onChange={e=>{setUser(e.target.value||null);setNotice(false);}} disabled={!base.data}><option value="">Role defaults</option>{user&&!base.data&&<option value={user}>Selected employee</option>}{base.data?.employees.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
   <button type="button" className="sales-button-secondary bi-refresh" onClick={()=>{base.reload();detail.reload();setNotice(false);}}><RefreshCw size={16}/>Refresh</button>
  </div></section>
  {notice&&<Notice>Goal revision saved.</Notice>}
  {base.error?<LoadError message={base.error} retry={base.reload}/>:r.error?<LoadError message={r.error} retry={r.reload}/>:!d?<SalesLoader/>:<>
   <GoalEditor key={[role,user||'default',week,d.effective?.id||'none'].join(':')} data={d} onSaved={()=>{setNotice(true);base.reload();detail.reload();}}/>
   <Panel title="Goal revision history" caption="Most recent 20 revisions for this role or employee, including future scheduled changes.">
    {!d.history.length?<p className="bi-caption">No goal revisions saved yet.</p>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table pf-goal-history"><thead><tr><th>Effective week</th><th>Saved by</th>{goalMetrics[role].map(m=><th key={m.key}>{m.label}</th>)}</tr></thead><tbody>{d.history.map(h=><tr key={h.id}><td><strong>{h.effective_week}</strong><small>{h.effective_week>d.current_week?'Scheduled':h.effective_week<d.current_week?'Past':'Current week'}</small></td><td>{h.author||'—'}<small>{new Date(h.created_at).toLocaleString('en-US',{timeZone:'America/New_York'})}</small></td>{goalMetrics[role].map(m=><td key={m.key}>{owns(h.goals,m.key)?h.goals[m.key]===null?'Off':metricValue(m,h.goals[m.key]):user?'Inherit':'—'}</td>)}</tr>)}</tbody></table></div>}
   </Panel>
  </>}
  <div className="bi-info">Goals are positive minimum weekly counts or percentages. No goals are seeded. Changes to the current week are reflected in that week's scorecard; earlier completed weeks are not editable. Set future goals in advance. Role defaults apply unless an employee override exists. Historic actuals may still change if a logged activity is corrected.</div>
 </div>;
}
