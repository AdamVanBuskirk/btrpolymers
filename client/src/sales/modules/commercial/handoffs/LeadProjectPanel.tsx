import React,{useCallback,useState} from 'react';
import {Link} from 'react-router-dom';
import {Pencil} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {LoadError,useRemote} from '../commercialShared';
import {ProspectModal} from '../prospects/ProspectEditors';
import type {LeadRow} from '../leads/leadApi';
import {handoffApi,projectRouteLabels} from './handoffApi';
import type {LeadProject} from './handoffApi';
import './handoffs.scss';
function Editor({lead,data,close,saved}:{lead:LeadRow;data:LeadProject;close:()=>void;saved:()=>void}){
 const initial=data.project?.id||'';
 const [project,setProject]=useState(initial);
 return <ProspectModal title="Assign prospecting project" description={lead.company_name} close={close} disabled={project===initial}
  save={async()=>{await handoffApi.setProject(lead.id,lead.version,project||null);saved();}}>
  <label className="commercial-form-field">Project<select value={project} onChange={e=>setProject(e.target.value)}>
   <option value="">Standard outreach (no project)</option>
   {data.project&&!data.projects.some(p=>p.id===data.project?.id)&&<option value={data.project.id}>{data.project.name} (archived)</option>}
   {data.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
  </select></label>
  <p className="prospect-form-note">The project's routing rule applies when the assigned BDR transfers this lead. Existing account ownership takes priority.</p>
 </ProspectModal>;
}
export default function LeadProjectPanel({lead,onChanged}:{lead:LeadRow;onChanged:()=>void}){
 const load=useCallback((signal:AbortSignal)=>handoffApi.leadProject(lead.id,signal),[lead.id,lead.version]);
 const r=useRemote(load);
 const [editing,setEditing]=useState(false);
 const open=lead.status==='available'||lead.status==='assigned'||lead.status==='on_hold';
 return <div className="handoff-project-panel">
  <div className="commercial-section-heading"><h3>Prospecting project</h3>{open&&r.data&&<button type="button" className="sales-button-secondary commercial-small-button" onClick={()=>setEditing(true)}><Pencil size={14}/>Change</button>}</div>
  {r.error?<LoadError message={r.error} retry={r.reload}/>:!r.data?<SalesLoader mode="panel"/>:r.data.project?<><strong>{r.data.project.name}{!r.data.project.is_active?' (archived)':''}</strong><p className="commercial-muted">{projectRouteLabels[r.data.project.route_mode]}</p></>:<p className="commercial-muted">Standard outreach</p>}
  {open&&<Link className="commercial-text-button" to="/sales/leads/projects">Manage projects</Link>}
  {editing&&r.data&&<Editor lead={lead} data={r.data} close={()=>setEditing(false)} saved={()=>{setEditing(false);onChanged();r.reload();}}/>}
 </div>;
}
