import React,{useCallback,useState} from 'react';
import {Plus,Pencil,RefreshCw} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {Empty,LoadError,Status,useRemote} from '../../commercial/commercialShared';
import {ProspectModal} from '../../commercial/prospects/ProspectEditors';
import {handoffApi} from '../../commercial/handoffs/handoffApi';
import type {Tier} from '../../commercial/handoffs/handoffApi';
import '../../commercial/commercial.scss';
import '../../commercial/prospects/prospects.scss';
import '../../commercial/handoffs/handoffs.scss';
function Editor({entry,close,saved}:{entry?:Tier;close:()=>void;saved:()=>void}){
 const [name,setName]=useState(entry?.name||''),[description,setDescription]=useState(entry?.description||''),[order,setOrder]=useState(String(entry?.sort_order??0)),[active,setActive]=useState(entry?.is_active??true);
 return <ProspectModal title={entry?'Edit quality tier':'Add quality tier'} close={close} disabled={!name.trim()||!/^\d+$/.test(order)||Number(order)>100000}
  save={async()=>{const data={name:name.trim(),description:description.trim(),sort_order:Number(order),is_active:active};if(entry)await handoffApi.updateTier(entry.id,data);else await handoffApi.createTier(data);saved();}}>
  <div className="commercial-form-grid"><label className="commercial-wide">Tier name *<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="commercial-wide">Qualification guidance<textarea rows={4} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
   <label>Sort order<input required type="number" min={0} max={100000} step={1} value={order} onChange={e=>setOrder(e.target.value)}/></label>
   <label className="commercial-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active tier</label></div>
  <p className="prospect-form-note">Each tier has its own rotation. Changes to tier names and guidance do not change historical handoffs.</p>
 </ProspectModal>;
}
function Workspace(){
 const load=useCallback((signal:AbortSignal)=>handoffApi.tiers(signal),[]),r=useRemote(load);
 const [archived,setArchived]=useState(false),[editor,setEditor]=useState<{entry?:Tier}|null>(null);
 if(r.error)return <LoadError message={r.error} retry={r.reload}/>;
 if(!r.data)return <SalesLoader/>;
 const items=r.data.filter(t=>archived||t.is_active);
 return <div className="commercial-page prospect-page handoff-page"><header className="commercial-heading"><div><h2>Handoff settings</h2><p>Configure prospect quality tiers and qualification guidance.</p></div><div className="commercial-actions"><button className="sales-button-secondary" type="button" onClick={r.reload}><RefreshCw size={16}/>Refresh</button><button className="sales-button-primary" type="button" onClick={()=>setEditor({})}><Plus size={17}/>Add tier</button></div></header>
  <section className="commercial-panel"><h3>Routing priority</h3><ol className="handoff-routing-order"><li>Existing account or corporate owner</li><li>Assigned project's requesting AE</li><li>Next active AE in the selected quality tier's rotation</li></ol></section>
  <label className="commercial-check"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/>Include archived tiers</label>
  {items.length?<section className="commercial-panel handoff-config-list">{items.map(t=><article key={t.id}><div><div className="commercial-title-line"><strong>{t.name}</strong><Status active={t.is_active}/></div><p className="commercial-muted">Sort order {t.sort_order}</p>{t.description&&<p className="commercial-notes">{t.description}</p>}</div><button className="sales-button-secondary" type="button" onClick={()=>setEditor({entry:t})}><Pencil size={16}/>Edit</button></article>)}</section>:<Empty title="No quality tiers available"/>}
  {editor&&<Editor entry={editor.entry} close={()=>setEditor(null)} saved={()=>{setEditor(null);r.reload();}}/>}
 </div>;
}
export default function HandoffSettings(){
 const {access,loading,error,reload}=useCommercialAccess();
 if(loading)return <SalesLoader/>;if(error)return <LoadError message={error} retry={reload}/>;
 return access?.can_manage_roles?<Workspace/>:<Empty title="Administrator access required"/>;
}
