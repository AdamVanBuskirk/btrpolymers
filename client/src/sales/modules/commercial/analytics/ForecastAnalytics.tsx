import React,{useCallback,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight,ArrowUpRight} from 'lucide-react';
import {useSalesAuth} from '../../../core/auth/SalesAuthProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,LoadError,useRemote} from '../commercialShared';
import {analyticsApi,bucketLabel,categories,categoryDescriptions,categoryNames,dollars,integer,lbs,pct,shortDate} from './analyticsApi';
import type {Category,ForecastMetrics,ForecastRow,Period,Preset,Scope} from './analyticsApi';
import {LinkButton,Panel,Pager,PeriodBar,ResultsEmpty} from './AnalyticsShared';

interface Props {scope:Scope;canTeam:boolean;period:Period;preset:Preset;setScope:(s:Scope)=>void;setPeriod:(p:Period,preset:Preset)=>void}
function CategoryCard({category,metrics,selected,choose}:{category:Category;metrics?:ForecastMetrics;selected:boolean;choose:()=>void}){
 return <button type="button" aria-pressed={selected} className={'bi-forecast-card '+(selected?'selected':'')} onClick={choose}>
  <div className="bi-forecast-card-heading"><strong>{categoryNames[category]}</strong><ArrowUpRight size={17}/></div>
  <p>{categoryDescriptions[category]}</p>
  <div className="bi-forecast-main"><span>Weighted monthly GP</span><strong>{dollars(metrics?.weighted_gp??null)}</strong></div>
  <div className="bi-forecast-facts">
   <div><span>Est. monthly GP</span><strong>{dollars(metrics?.monthly_gp??null)}</strong></div><div><span>Weighted monthly revenue</span><strong>{dollars(metrics?.weighted_revenue??null)}</strong></div>
   <div><span>Est. monthly pounds</span><strong>{lbs(metrics?.monthly_lbs??null)}</strong></div><div><span>Weighted monthly pounds</span><strong>{lbs(metrics?.weighted_lbs??null)}</strong></div>
  </div>
  <div className="bi-forecast-foot"><span>{integer(metrics?.row_count??0)} {category==='matched'?'flows':'streams'}</span><Badge tone={metrics&&metrics.row_count>0&&metrics.weighted_gp_count<metrics.row_count?'amber':'gray'}>{integer(metrics?.weighted_gp_count??0)}/{integer(metrics?.row_count??0)} complete forecasts</Badge></div>
 </button>;
}
function ForecastParty({name,material,id,owner,mine,team}:{name:string|null;material:string|null;id:string|null;owner:string|null;mine:string;team:boolean}){
 if(!name)return null;
 return <div className="bi-forecast-party">{id&&(team||owner===mine)?<Link className="lead-company-link" to={'/sales/opportunities/'+id+'?scope='+(owner===mine?'mine':'team')}>{name} <ArrowUpRight size={12}/></Link>:<strong>{name}</strong>}<small>{material||'Unspecified material'}</small></div>;
}
function Row({r,mine,team}:{r:ForecastRow;mine:string;team:boolean}){
 return <tr>
  <td><div className="bi-flow-parties"><ForecastParty name={r.supplier_company} material={r.supplier_material} id={r.supplier_opportunity_id} owner={r.supplier_owner_id} mine={mine} team={team}/>
   {r.category==='matched'&&<ArrowRight size={16}/>}<ForecastParty name={r.customer_company} material={r.customer_material} id={r.customer_opportunity_id} owner={r.customer_owner_id} mine={mine} team={team}/></div>
   <div className="bi-badges"><Badge tone={r.reservation_status==='confirmed'?'green':r.reservation_status==='planned'?'blue':'gray'}>{r.reservation_status==='confirmed'?'Confirmed':r.reservation_status==='planned'?'Planned':'Unreserved'}</Badge>{r.spot_involved&&<Badge>Spot</Badge>}</div>
  </td>
  <td>{lbs(r.monthly_lbs)}</td><td>{dollars(r.monthly_revenue)}</td><td>{dollars(r.monthly_gp)}</td>
  <td>{pct(r.probability===null?null:100*r.probability)}</td><td>{dollars(r.weighted_revenue)}</td><td><strong>{dollars(r.weighted_gp)}</strong></td>
  <td>{shortDate(r.estimated_close_on)}{r.bucket==='overdue'&&<small className="target-overdue">Past estimate</small>}{r.bucket==='unscheduled'&&<small>No date</small>}</td>
 </tr>;
}
export default function ForecastAnalytics({scope,canTeam,period,preset,setScope,setPeriod}:Props){
 const {profile}=useSalesAuth(),[category,setCategory]=useState<Category>('matched'),[page,setPage]=useState(1);
 useEffect(()=>setPage(1),[scope]);
 const load=useCallback((signal:AbortSignal)=>analyticsApi.forecast(scope,'matched',1,signal),[scope]),base=useRemote(load);
 const isBase=category==='matched'&&page===1;
 const detailLoad=useCallback((signal:AbortSignal)=>isBase?Promise.resolve(null):analyticsApi.forecast(scope,category,page,signal),[scope,category,page,isBase]),detail=useRemote(detailLoad);
 const d=base.data,rows=isBase?base.data:detail.data,stats=d?.summary.find(x=>x.category===category);
 const choose=(c:Category)=>{setCategory(c);setPage(1);};
 return <>
  <PeriodBar forecast period={period} preset={preset} change={setPeriod} scope={scope} canTeam={canTeam} setScope={setScope} reload={()=>{base.reload();detail.reload();}}/>
  {base.error?<LoadError message={base.error} retry={base.reload}/>:!d?<SalesLoader/>:<>
   <div className="bi-section-title"><h2>Commercial forecast</h2><span>Open business potential · current estimates</span></div>
   <div className="bi-forecast-grid">{categories.map(c=><CategoryCard key={c} category={c} selected={category===c} choose={()=>choose(c)} metrics={d.summary.find(x=>x.category===c)}/>)}</div>
   <div className="bi-info"><strong>Do not add these categories together.</strong> Matched allocations appear once; remaining unreserved supply and demand are independent scenarios, not additional confirmed flows. Matched probability multiplies the two open close probabilities (independence assumption); a won or ongoing endpoint is treated as 100%. Missing estimates stay unknown, and all figures are monthly-equivalent planning values, not actual sales or an annualized revenue commitment.</div>
   {d.excluded_holds>0&&<div className="lead-alert">{integer(d.excluded_holds)} inactive-scope allocations with an open endpoint are excluded from the forecast. Reserved pounds remain held until released.</div>}
   <Panel title={categoryNames[category]+' · forecast by close timing'} caption="Timing shows the estimated close date, not the month of a recognized transaction.">
    {d.buckets.filter(x=>x.category===category).length===0?<ResultsEmpty message="No current forecast rows for this category."/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table">
     <thead><tr><th>Estimated close</th><th>Flows / streams</th><th>Est. monthly pounds</th><th>Weighted monthly pounds</th><th>Est. monthly revenue</th><th>Weighted monthly revenue</th><th>Est. monthly GP</th><th>Weighted monthly GP</th><th>Complete GP forecasts</th></tr></thead>
     <tbody>{d.buckets.filter(x=>x.category===category).map(x=><tr key={x.bucket}><td><strong>{bucketLabel(x.bucket)}</strong>{x.bucket==='overdue'&&<small>Review close date</small>}</td><td>{integer(x.row_count)}</td><td>{lbs(x.monthly_lbs)}</td><td>{lbs(x.weighted_lbs)}</td><td>{dollars(x.monthly_revenue)}</td><td>{dollars(x.weighted_revenue)}</td><td>{dollars(x.monthly_gp)}</td><td><strong>{dollars(x.weighted_gp)}</strong></td><td>{integer(x.weighted_gp_count)}/{integer(x.row_count)}</td></tr>)}</tbody>
     {stats&&<tfoot><tr><th>Category total</th><td>{integer(stats.row_count)}</td><td>{lbs(stats.monthly_lbs)}</td><td>{lbs(stats.weighted_lbs)}</td><td>{dollars(stats.monthly_revenue)}</td><td>{dollars(stats.weighted_revenue)}</td><td>{dollars(stats.monthly_gp)}</td><td>{dollars(stats.weighted_gp)}</td><td>{integer(stats.weighted_gp_count)}/{integer(stats.row_count)}</td></tr></tfoot>}
    </table></div>}
   </Panel>
   <div className="bi-section-title"><h2>Estimate coverage</h2><span>{categoryNames[category]}</span></div>
   <div className="bi-coverage-grid">{[{label:'Monthly pounds',n:stats?.quantity_count??0},{label:'Revenue estimate',n:stats?.revenue_count??0},{label:'GP estimate',n:stats?.gp_count??0},{label:'Close probability',n:stats?.probability_count??0},{label:'Close date',n:stats?.close_date_count??0}].map(x=><div key={x.label} className="bi-coverage"><span>{x.label}</span><strong>{integer(x.n)} / {integer(stats?.row_count??0)}</strong><div className="bi-hbar-track"><span className="bi-green" style={{width:((stats?.row_count??0)>0?100*x.n/stats!.row_count:0)+'%'}}/></div></div>)}</div>
   {stats&&stats.spot_count>0&&<p className="bi-caption">{integer(stats.spot_count)} forecast rows involve spot business. These are potential loads expressed using the recorded monthly quantity, not guaranteed recurring programs.</p>}
   <Panel title={categoryNames[category]+' · details'} caption="Ranked by known probability-weighted GP, then expected close; incomplete estimates remain visible." action={<LinkButton to={'/sales/opportunities/matching?scope='+scope}>Material matching</LinkButton>}>
    {detail.error&&!isBase?<LoadError message={detail.error} retry={detail.reload}/>:!rows?<SalesLoader mode="panel"/>:rows.rows.length===0?<ResultsEmpty message="Create qualified material streams or match supply and demand to populate this forecast."/>:<div className="lead-table-wrap bi-table-wrap"><table className="lead-table bi-table bi-forecast-table"><thead><tr><th>{category==='matched'?'Supplier → Customer':'Company / material'}</th><th>Est. lbs / mo</th><th>Est. revenue / mo</th><th>Est. GP / mo</th><th>Close prob.</th><th>Weighted revenue / mo</th><th>Weighted GP / mo</th><th>Est. close</th></tr></thead><tbody>{rows.rows.map(r=><Row key={r.category+':'+r.id} r={r} mine={profile?.id||''} team={canTeam}/>)}</tbody></table></div>}
    {rows&&<Pager page={rows.page} total={rows.total} size={rows.page_size} change={setPage}/>}
   </Panel>
   <p className="bi-caption">Only eligible open opportunity potential is included; established-to-established flows are excluded. A flow involving two different owners appears once in the team view and in each participating owner's individual view. Do not sum individual AE forecasts to obtain the team forecast.</p>
  </>}
 </>;
}
