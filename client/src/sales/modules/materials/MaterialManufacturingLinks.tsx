import SalesLoader from '../../core/components/SalesLoader';
import React from 'react';
import {Link} from 'react-router-dom';
import {salesRequest} from '../../core/api/salesApi';
type Row=Record<string,string|number|boolean|null>;
type Catalog=Record<string,Row[]>;
const text=(v:unknown)=>String(v??'');
export default function MaterialManufacturingLinks({gradeId,example=false}:{gradeId:string;example?:boolean}){
 const [state,setState]=React.useState<{grade:string;catalog?:Catalog;error?:boolean}>({grade:gradeId});
 const [retry,setRetry]=React.useState(0);
 React.useEffect(()=>{let live=true;setState({grade:gradeId});salesRequest<Catalog>('/manufacturing/catalog').then(c=>{if(live)setState({grade:gradeId,catalog:c});}).catch(()=>{if(live)setState({grade:gradeId,error:true});});return()=>{live=false;};},[gradeId,retry]);
 const c=state.grade===gradeId?state.catalog:undefined;
 const rows=(k:string)=>c?.[k]||[];
 const scraps=rows('scrap-streams').filter(s=>rows('scrap-grades').some(g=>g.grade_id===gradeId&&g.scrap_stream_id===s.id));
 const processes=rows('processes').filter(p=>rows('process-grades').some(g=>g.grade_id===gradeId&&g.process_id===p.id)||scraps.some(s=>s.process_id===p.id));
 const pathways=rows('selling-streams').filter(s=>s.grade_id===gradeId);
 const matrix=`/sales/selling-streams?grade=${encodeURIComponent(gradeId)}`;
 return <><h2>Manufacturing &amp; Selling Pathways</h2><section className="ml-panel kl-relationships">
 <p>{example?'These relationships are based on the material grade, not the specific example. ':'These relationships are based on recorded grade mappings. '}Confirm actual material properties and buyer acceptance before committing to a load.</p>
 {state.grade===gradeId&&state.error?<div role="alert">Unable to load manufacturing relationships. <button type="button" onClick={()=>setRetry(n=>n+1)}>Try again</button></div>:!c?<SalesLoader mode="panel" />:<>
 <h3>Manufacturing processes ({processes.length})</h3>{processes.length?processes.map(p=><div key={text(p.id)}><p><Link className="ml-link" to={`/sales/manufacturing/${p.id}`}>{text(p.name)} →</Link></p>{scraps.filter(s=>s.process_id===p.id).length>0&&<ul>{scraps.filter(s=>s.process_id===p.id).map(s=><li key={text(s.id)}>{text(s.name)}{pathways.some(r=>r.scrap_stream_id===s.id)&&<> — <Link className="ml-link" to={`${matrix}&scrap=${encodeURIComponent(text(s.id))}`}>Selling pathways →</Link></>}</li>)}</ul>}</div>):<p>No manufacturing processes mapped to this grade.</p>}
 {scraps.length>0&&<p className="kl-note">{scraps.length} mapped scrap streams, listed under their source processes above.</p>}
 <h3>Downstream selling pathways ({pathways.length})</h3>{pathways.length?<><p>{['potential','qualified','proven'].map(s=>`${pathways.filter(p=>p.validation_status===s).length} ${s}`).join(' · ')}</p><p><Link className="ml-link" to={matrix}>Explore all selling pathways for this grade →</Link></p></>:<p>No selling pathways mapped to this grade.</p>}
 </>}
 </section></>;
}
