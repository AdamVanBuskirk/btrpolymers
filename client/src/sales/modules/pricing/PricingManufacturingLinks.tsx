import SalesLoader from '../../core/components/SalesLoader';
import React, {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {salesRequest} from '../../core/api/salesApi';
type Row=Record<string,string|number|boolean|null>;
type Catalog=Record<string,Row[]>;
const str=(v:unknown)=>String(v??'');
const status=(v:unknown)=>({potential:'Potential',qualified:'Qualified',proven:'Proven'}[str(v) as 'potential'|'qualified'|'proven']||'Unknown');
export default function PricingManufacturingLinks({profileId,gradeId}:{profileId:string;gradeId:string}){
 const [catalog,setCatalog]=useState<Catalog|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setError(false);setCatalog(null);salesRequest<Catalog>('/manufacturing/catalog').then(c=>{if(live)setCatalog(c);}).catch(()=>{if(live)setError(true);});return()=>{live=false;};},[retry]);
 const rows=(k:string)=>catalog?.[k]||[];
 const linked=new Set(rows('pricing-links').filter(r=>r.pricing_profile_id===profileId).map(r=>r.selling_stream_id));
 const direct=rows('selling-streams').filter(r=>linked.has(r.id));
 const related=rows('selling-streams').filter(r=>r.grade_id===gradeId&&!linked.has(r.id));
 const scraps=rows('scrap-streams').filter(s=>rows('scrap-grades').some(g=>g.grade_id===gradeId&&g.scrap_stream_id===s.id));
 const processes=rows('processes').filter(p=>rows('process-grades').some(g=>g.grade_id===gradeId&&g.process_id===p.id)||scraps.some(s=>s.process_id===p.id));
 const matrix=`/sales/selling-streams?grade=${encodeURIComponent(gradeId)}`;
 const pathway=(r:Row)=><li key={str(r.id)}><Link className="ml-link" to={`/sales/selling-streams/${r.id}`}>{str(r.name)} →</Link> <small>· {status(r.validation_status)}</small>{r.grade_id!==gradeId&&<small> · Different material grade — verify mapping</small>}</li>;
 return <section className="kl-relationships" aria-label="Manufacturing and selling relationships"><h3>Manufacturing &amp; selling pathways</h3>{error?<p role="alert">Unable to load relationships. <button type="button" onClick={()=>setRetry(n=>n+1)}>Try again</button></p>:!catalog?<SalesLoader mode="panel" />:!direct.length&&!processes.length&&!related.length?<p className="kl-note">No manufacturing or selling relationships mapped to this profile yet.</p>:<>
 {direct.length>0&&<><h4>Explicitly linked selling pathways ({direct.length})</h4><p>Recorded pricing associations do not guarantee material suitability, current prices or buyer acceptance.</p>{direct.length?<ul>{direct.map(pathway)}</ul>:<p>No selling pathways explicitly linked to this profile.</p>}</>}
 {processes.length>0&&<><h4>Grade-level manufacturing processes ({processes.length})</h4><p>Research only: grade mappings do not establish compatibility with this profile's specific attributes.</p>{processes.length?<ul>{processes.map(p=><li key={str(p.id)}><Link className="ml-link" to={`/sales/manufacturing/${p.id}`}>{str(p.name)} →</Link>{scraps.some(s=>s.process_id===p.id)&&<ul>{scraps.filter(s=>s.process_id===p.id).map(s=><li key={str(s.id)}>{str(s.name)}{rows('selling-streams').some(r=>r.grade_id===gradeId&&r.scrap_stream_id===s.id)&&<> — <Link className="ml-link" to={`${matrix}&scrap=${encodeURIComponent(str(s.id))}`}>Explore pathways →</Link></>}</li>)}</ul>}</li>)}</ul>:<p>No manufacturing processes mapped to this grade.</p>}</>}
 {related.length>0&&<><h4>Other grade-level selling pathways ({related.length})</h4><p>These pathways are not explicitly linked to this pricing profile. Do not assume its pricing applies.</p>{related.length?<ul>{related.map(pathway)}</ul>:<p>No additional selling pathways mapped to this grade.</p>}</>}{(related.length>0||direct.some(r=>r.grade_id===gradeId))&&<Link className="ml-link" to={matrix}>Explore all selling pathways for this grade →</Link>}
 </>}</section>;
}
