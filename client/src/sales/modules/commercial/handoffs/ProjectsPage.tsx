import React,{useCallback,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowLeft,Plus,Pencil,RefreshCw} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {Empty,LoadError,Status,useRemote} from '../commercialShared';
import {ProspectModal} from '../prospects/ProspectEditors';
import {userName} from '../prospects/prospectApi';
import {handoffApi,projectRouteLabels} from './handoffApi';
import type {Project,Projects,RouteMode} from './handoffApi';
import '../prospects/prospects.scss';
import './handoffs.scss';
function Editor({entry,data,close,saved}:{entry?:Project;data:Projects;close:()=>void;saved:()=>void}){
 const [name,setName]=useState(entry?.name||''),[description,setDescription]=useState(entry?.description||'');
 const [mode,setMode]=useState<RouteMode>(entry?.route_mode||'round_robin'),[ae,setAE]=useState(entry?.requesting_ae_id||'');
 const [active,setActive]=useState(entry?.is_active??true);
 const unavailable=!!ae&&!data.aes.some(u=>u.id===ae);
 return <ProspectModal title={entry?'Edit prospecting project':'Create prospecting project'} close={close}
  disabled={!name.trim()||mode==='requesting_ae'&&(!ae||active&&unavailable)}
  save={async()=>{const v={name:name.trim(),description:description.trim(),route_mode:mode,requesting_ae_id:mode==='requesting_ae'?ae:null,is_active:active};
   if(entry)await handoffApi.updateProject(entry.id,v);else await handoffApi.createProject(v);saved();}}>
  <div className="commercial-form-grid">
   <label className="commercial-wide">Project name *<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="commercial-wide">Objective / hitlist description<textarea rows={4} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Material, region or customer/supplier requirements"/></label>
   <label className="commercial-wide">Routing<select value={mode} onChange={e=>setMode(e.target.value as RouteMode)}><option value="round_robin">Tiered round robin (leadership project)</option><option value="requesting_ae">Return to requesting AE</option></select></label>
   {mode==='requesting_ae'&&<label className="commercial-wide">Requesting AE *<select required value={ae} onChange={e=>setAE(e.target.value)}><option value="">Select AE…</option>{unavailable&&<option value={ae}>Previously selected (unavailable)</option>}{data.aes.map(u=><option key={u.id} value={u.id}>{userName(data.aes,u.id)}</option>)}</select></label>}
   <label className="commercial-wide commercial-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active project</label>
  </div>
  <p className="prospect-form-note">Assign leads to this project from their lead detail page. Archiving prevents new routing through this project; prior handoffs remain unchanged.</p>
 </ProspectModal>;
}
export default function ProjectsPage(){
 const load=useCallback((signal:AbortSignal)=>handoffApi.projects(signal),[]),r=useRemote(load);
 const [editor,setEditor]=useState<{entry?:Project}|null>(null),[archived,setArchived]=useState(false);
 if(r.error)return <LoadError message={r.error} retry={r.reload}/>;
 if(!r.data)return <SalesLoader/>;
 const data=r.data,items=data.projects.filter(p=>archived||p.is_active);
 return <div className="commercial-page prospect-page handoff-page">
  <SalesBreadcrumbs items={[{label:'Leads',to:'/sales/leads'},{label:'Projects'}]}/>
  <header className="commercial-heading"><div><h1>Prospecting projects</h1><p>Manage focused hitlists and where their handoffs go.</p></div><div className="commercial-actions"><Link className="sales-button-secondary" to="/sales/leads"><ArrowLeft size={16}/>Leads</Link><button className="sales-button-secondary" type="button" onClick={r.reload}><RefreshCw size={16}/>Refresh</button><button className="sales-button-primary" type="button" onClick={()=>setEditor({})}><Plus size={17}/>Add project</button></div></header>
  <label className="commercial-check"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>Include archived</label>
  {!items.length?<Empty title="No prospecting projects" message="Add a project when leadership or an AE requests focused sourcing."/>:
   <section className="commercial-panel handoff-config-list">{items.map(p=><article key={p.id}><div><div className="commercial-title-line"><strong>{p.name}</strong><Status active={p.is_active}/></div><p className="commercial-muted">{projectRouteLabels[p.route_mode]}{p.requesting_ae_id?' · '+userName(data.aes,p.requesting_ae_id):''}</p>{p.description&&<p className="commercial-notes">{p.description}</p>}</div><button type="button" className="sales-button-secondary" onClick={()=>setEditor({entry:p})}><Pencil size={16}/>Edit</button></article>)}</section>}
  {editor&&<Editor data={data} entry={editor.entry} close={()=>setEditor(null)} saved={()=>{setEditor(null);r.reload();}}/>}
 </div>;
}
