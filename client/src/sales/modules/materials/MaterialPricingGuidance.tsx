import SalesLoader from '../../core/components/SalesLoader';
import React from 'react';
import {Link} from 'react-router-dom';
import {salesRequest} from '../../core/api/salesApi';
import '../pricing/pricing-library.scss';
interface Guidance {buy_low:number|null;buy_high:number|null;sell_low:number|null;sell_high:number|null;effective_date:string;price_basis:string;notes:string|null}
interface Profile {id:string;name:string;example_ids:string[];current_guidance:Guidance|null}
const price=(n:number)=>`$${Number(n).toFixed(3)}`;
const range=(a:number|null,b:number|null)=>a==null||b==null?'Not available':`${price(a)} – ${price(b)}/lb`;
export default function MaterialPricingGuidance({exampleId}:{exampleId:string}){
 const [profiles,setProfiles]=React.useState<Profile[]|null>(null);
 const [error,setError]=React.useState(false);
 const [retry,setRetry]=React.useState(0);
 React.useEffect(()=>{let alive=true;setProfiles(null);setError(false);salesRequest<Profile[]>('/pricing/profiles').then(rows=>{if(alive)setProfiles(rows.filter(p=>p.example_ids.includes(exampleId)));}).catch(()=>{if(alive)setError(true);});return()=>{alive=false;};},[exampleId,retry]);
 return <><h2>Pricing Guidance</h2><section className="ml-panel">
 {error?<div role="alert">Unable to load pricing guidance. <button type="button" onClick={()=>setRetry(n=>n+1)}>Try again</button></div>:profiles===null?<SalesLoader mode="panel" />:!profiles.length?<p>No pricing profile is assigned to this material example.</p>:profiles.map(p=>{const g=p.current_guidance;return <div key={p.id}><h3>{p.name}</h3>{g?<><div className="pl-ranges"><div><small>Buy guidance</small><strong>{range(g.buy_low,g.buy_high)}</strong></div><div><small>Sell guidance</small><strong>{range(g.sell_low,g.sell_high)}</strong></div></div><p className="pl-note">{g.price_basis.replace(/_/g,' ')} · Effective {g.effective_date}</p>{g.notes&&<p>{g.notes}</p>}</>:<p>No current pricing guidance available.</p>}<p className="pl-note">Indicative pricing only. Confirm actual terms before quoting.</p><p><Link className="ml-link" style={{textDecoration:"none"}} to={`/sales/pricing?profile=${encodeURIComponent(p.id)}&calculator=1`}>Open profitability calculator →</Link></p><p><Link className="ml-link" style={{textDecoration:"none"}} to={`/sales/pricing?profile=${encodeURIComponent(p.id)}`}>View pricing profile →</Link></p></div>;})}
 </section></>;
}
