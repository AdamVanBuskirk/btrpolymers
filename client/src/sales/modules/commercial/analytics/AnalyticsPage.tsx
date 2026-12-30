import React,{useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {BarChart3,Phone,TrendingUp,Target,History} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {Empty,LoadError} from '../commercialShared';
import {etToday} from '../prospects/prospectApi';
import {presetPeriod} from './analyticsApi';
import type {Area,Period,Preset,Scope} from './analyticsApi';
import ProspectingAnalytics from './ProspectingAnalytics';
import SalesAnalytics from './SalesAnalytics';
import ForecastAnalytics from './ForecastAnalytics';
import Scorecards from './Scorecards';
import PipelineHistory from './PipelineHistory';
import type {GoalRole} from './performanceApi';
import '../commercial.scss';
import '../leads/leads.scss';
import '../prospects/prospects.scss';
import '../targets/targets.scss';
import './analytics.scss';
import './performance.scss';

function Workspace(){
 const {access}=useCommercialAccess(),[params,setParams]=useSearchParams();
 const canProspecting=!!(access?.can_work_prospects||access?.can_view_prospect_team),canSales=!!access?.can_view_targets;
 const requested=params.get('tab'),tab:Area|'scorecards'|'history'=requested==='scorecards'?'scorecards':requested==='history'&&canSales?'history':requested==='prospecting'&&canProspecting?'prospecting':requested==='forecast'&&canSales?'forecast':requested==='sales'&&canSales?'sales':canSales?'sales':'prospecting';
 const scoreRole:GoalRole=params.get('role')==='bdr'&&canProspecting?'bdr':canSales?'ae':'bdr';
 const canTeam=tab==='prospecting'||tab==='scorecards'&&scoreRole==='bdr'?!!access?.can_view_prospect_team:!!access?.can_manage_handoffs;
 const scope:Scope=canTeam&&params.get('scope')!=='mine'?'team':'mine';
 const [preset,setPreset]=useState<Preset>('this_week'),[period,setPeriod]=useState<Period>(()=>presetPeriod('this_week',etToday()));
 const patch=(v:Record<string,string>)=>{const p=new URLSearchParams(params);Object.keys(v).forEach(k=>p.set(k,v[k]));setParams(p);};
 const change=(p:Period,mode:Preset)=>{setPeriod(p);setPreset(mode);};
 const props={scope,canTeam,period,preset,setScope:(s:Scope)=>patch({scope:s}),setPeriod:change};
 return <div className="commercial-page bi-page">
  <header className="commercial-heading bi-heading"><div><h1>Commercial Analytics</h1><p>Sales execution, pipeline accountability and commercial forecasts.</p></div></header>
  <nav className="bi-tabs" aria-label="Commercial analytics">
   {canProspecting&&<button type="button" aria-pressed={tab==='prospecting'} onClick={()=>patch({tab:'prospecting'})}><Phone size={17}/>Prospecting</button>}
   {canSales&&<><button type="button" aria-pressed={tab==='sales'} onClick={()=>patch({tab:'sales'})}><BarChart3 size={18}/>Sales L10</button><button type="button" aria-pressed={tab==='forecast'} onClick={()=>patch({tab:'forecast'})}><TrendingUp size={18}/>Forecast</button></>}
   <button type="button" aria-pressed={tab==='scorecards'} onClick={()=>patch({tab:'scorecards',role:tab==='prospecting'?'bdr':scoreRole})}><Target size={17}/>Scorecards</button>
   {canSales&&<button type="button" aria-pressed={tab==='history'} onClick={()=>patch({tab:'history'})}><History size={17}/>Pipeline History</button>}
  </nav>
  {tab==='prospecting'?<ProspectingAnalytics {...props}/>:tab==='sales'?<SalesAnalytics {...props} openForecast={()=>patch({tab:'forecast'})}/>:tab==='scorecards'?<Scorecards role={scoreRole} setRole={role=>patch({role})} canBdr={canProspecting} canAe={canSales} scope={scope} canTeam={canTeam} setScope={props.setScope}/>:tab==='history'?<PipelineHistory scope={scope} canTeam={canTeam} setScope={props.setScope}/>:<ForecastAnalytics {...props}/>}
 </div>;
}
export default function AnalyticsPage(){
 const {access,loading,error,reload}=useCommercialAccess();
 if(loading)return <SalesLoader/>;
 if(error)return <LoadError message={error} retry={reload}/>;
 if(!access?.can_view_targets&&!access?.can_work_prospects&&!access?.can_view_prospect_team)return <Empty title="Commercial analytics access required" message="Contact leadership for access to commercial reporting." />;
 return <Workspace/>;
}
