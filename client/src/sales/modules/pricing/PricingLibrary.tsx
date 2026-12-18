import SalesLoader from '../../core/components/SalesLoader';
import React, {useEffect, useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {salesRequest} from '../../core/api/salesApi';
import {libraryApi} from '../materials/libraryApi';
import type {Home} from '../materials/libraryTypes';
import '../materials/library.scss';
import './pricing-library.scss';
import PricingManufacturingLinks from './PricingManufacturingLinks';
import ProfitabilityCalculator, {CalculatorSeed} from './ProfitabilityCalculator';
interface Guidance {buy_low:number|null;buy_high:number|null;sell_low:number|null;sell_high:number|null;effective_date:string;price_basis:string;notes:string}
interface Profile {id:string;grade_id:string;name:string;description:string;attribute_value_ids:string[];example_ids:string[];current_guidance:Guidance|null}
const range=(low:number|null|undefined,high:number|null|undefined)=>low==null||high==null?'Not available':`${low} – ${high} $/lb`;
const pretty=(s:string)=>s.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
export default function PricingLibrary(){
 const [params,setParams]=useSearchParams();
 const requestedProfile=params.get("profile");
 const requestedCalculator=params.get("calculator")==="1";
 const [calculator,setCalculator]=useState<{seed:CalculatorSeed|null;version:number}>({seed:null,version:0});
 const applyProfileToCalculator=(p:Profile)=>{const g=p.current_guidance;const midpoint=(a:number|null|undefined,b:number|null|undefined)=>a==null||b==null?'':String(Number(((Number(a)+Number(b))/2).toFixed(4)));setCalculator(old=>({version:old.version+1,seed:{name:p.name,buy:midpoint(g?.buy_low,g?.buy_high),sell:midpoint(g?.sell_low,g?.sell_high),basis:g?.price_basis||'unspecified'}}));document.getElementById('profitability-calculator')?.scrollIntoView({behavior:'smooth',block:'start'});};
 const [data,setData]=useState<{profiles:Profile[];library:Home}|null>(null);
 const [error,setError]=useState(''),[retry,setRetry]=useState(0),[query,setQuery]=useState(''),[family,setFamily]=useState(''),[grade,setGrade]=useState(''),[attrs,setAttrs]=useState<Record<string,string>>({}),[selected,setSelected]=useState('');
 useEffect(()=>{let alive=true;setError('');setData(null);Promise.all([salesRequest<Profile[]>('/pricing/profiles'),libraryApi.home()]).then(([profiles,library])=>{if(alive)setData({profiles,library});}).catch(e=>{if(alive)setError(e instanceof Error?e.message:'Unable to load pricing.');});return()=>{alive=false;};},[retry]);
 useEffect(()=>{
  if(!data||!requestedProfile)return;
  const profile=data.profiles.find(p=>p.id===requestedProfile);
  if(!profile)return;
  setSelected(profile.id);
  if(requestedCalculator){
   const g=profile.current_guidance;
   const midpoint=(a:number|null|undefined,b:number|null|undefined)=>a==null||b==null?'':String(Number(((Number(a)+Number(b))/2).toFixed(4)));
   setCalculator(old=>({version:old.version+1,seed:{name:profile.name,buy:midpoint(g?.buy_low,g?.buy_high),sell:midpoint(g?.sell_low,g?.sell_high),basis:g?.price_basis||'unspecified'}}));
   document.getElementById('profitability-calculator')?.scrollIntoView({behavior:'smooth',block:'start'});
  }else{document.getElementById(`pricing-profile-${profile.id}`)?.scrollIntoView({behavior:'smooth',block:'start'});}
  setParams({}, {replace:true});
 },[data,requestedProfile,requestedCalculator,setParams]);
 const clear=()=>{setQuery('');setFamily('');setGrade('');setAttrs({});setSelected('');};
 const d=data?.library;
 const labels=(p:Profile)=>(d?.attribute_groups||[]).flatMap(g=>g.values.filter(v=>p.attribute_value_ids.includes(v.id)).map(v=>v.name));
 const gradeLabel=(p:Profile)=>{const g=d?.grades.find(x=>x.id===p.grade_id);const f=d?.families.find(x=>x.id===g?.family_id);return [f?.code,g?.code].filter(Boolean).join(' / ')||'Material grade';};
 const rows=(data?.profiles||[]).filter(p=>{const g=d?.grades.find(x=>x.id===p.grade_id);return (!family||g?.family_id===family)&&(!grade||p.grade_id===grade)&&Object.values(attrs).every(v=>!v||p.attribute_value_ids.includes(v))&&[p.name,p.description,gradeLabel(p),g?.name,...labels(p),...(d?.examples||[]).filter(e=>p.example_ids.includes(e.id)).map(e=>e.title)].join(' ').toLowerCase().includes(query.trim().toLowerCase());});
 return <main className="material-library pricing-library"><header className="ml-hero"><h1>Pricing Calculator</h1><p>Find material pricing guidance by grade and characteristics.</p></header>
 {data&&requestedProfile&&!data.profiles.some(p=>p.id===requestedProfile)&&<p role="status">This pricing profile is no longer available.</p>}
 <ProfitabilityCalculator key={calculator.version} seed={calculator.seed}/>
 {error?<section className="ml-panel" role="alert"><p>{error}</p><button onClick={()=>setRetry(x=>x+1)}>Try again</button></section>:!d?<SalesLoader />:<>
 <div className="pl-filter-stack"><div className="ml-filters"><label>Search<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search profiles, grades or attributes…"/></label><label>Resin family<select value={family} onChange={e=>{setFamily(e.target.value);setGrade('');}}><option value="">All families</option>{d.families.map(f=><option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select></label><label>Grade<select value={grade} onChange={e=>setGrade(e.target.value)}><option value="">All grades</option>{d.grades.filter(g=>!family||g.family_id===family).map(g=><option key={g.id} value={g.id}>{g.code} — {g.name}</option>)}</select></label><button onClick={clear}>Clear filters</button></div>
 <details className="ml-panel pl-attributes"><summary>Filter by material attributes</summary><div className="ml-filters">{(d.attribute_groups||[]).map(g=><label key={g.id}>{g.name}<select value={attrs[g.id]||''} onChange={e=>setAttrs({...attrs,[g.id]:e.target.value})}><option value="">All</option>{g.values.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>)}</div></details></div>
 <h2>Pricing Profiles ({rows.length})</h2><p className="pl-note">Indicative guidance in dollars per pound, not a firm quote. Confirm quality, volume and freight before committing to a price.</p>
 {!rows.length?<p className="ml-empty">No matching pricing profiles.</p>:<div className="pl-grid">{rows.map(p=>{const g=p.current_guidance;const open=selected===p.id;return <section id={`pricing-profile-${p.id}`} key={p.id} className="ml-panel pl-card"><small className="ml-code">{gradeLabel(p)}</small><h3>{p.name}</h3>{p.description&&<p>{p.description}</p>}<div className="ml-attribute-tags">{labels(p).map((v,i)=><span key={i}>{v}</span>)}</div><div className="pl-ranges"><div><small>Buy guidance</small><strong>{range(g?.buy_low,g?.buy_high)}</strong></div><div><small>Sell guidance</small><strong>{range(g?.sell_low,g?.sell_high)}</strong></div></div><p className="pl-note">{g?`${pretty(g.price_basis)} · Effective ${g.effective_date}`:'No current guidance'}</p><button type="button" onClick={()=>applyProfileToCalculator(p)}>Use in calculator</button><button type="button" aria-expanded={open} onClick={()=>setSelected(open?'':p.id)}>{open?'Hide details':'View details'}</button>{open&&<div className="pl-details">{g?.notes&&<p>{g.notes}</p>}<Link className="ml-link" style={{textDecoration:"none"}} to={`/sales/materials/grades/${p.grade_id}`}>Explore material grade <span aria-hidden="true">→</span></Link><h3>Material examples</h3>{d.examples.filter(e=>p.example_ids.includes(e.id)).map(e=><Link className="pl-example ml-link" style={{textDecoration:"none"}} key={e.id} to={`/sales/materials/examples/${e.id}`}>{e.thumbnail_url&&<img src={e.thumbnail_url} alt="" loading="lazy"/>}<span>{e.title} <span aria-hidden="true">→</span></span></Link>)}{!d.examples.some(e=>p.example_ids.includes(e.id))&&<p>No linked published examples.</p>}<PricingManufacturingLinks profileId={p.id} gradeId={p.grade_id}/></div>}</section>;})}</div>}
 </>}</main>;
}
