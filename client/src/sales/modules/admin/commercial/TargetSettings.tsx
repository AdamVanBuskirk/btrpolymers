import React,{useCallback,useState} from 'react';
import {Plus,Settings} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import {Badge,Empty,LoadError,Notice,useRemote} from '../../commercial/commercialShared';
import {ProspectModal} from '../../commercial/prospects/ProspectEditors';
import {Field,NumberField} from '../../commercial/targets/TargetEditors';
import {cents,targetsApi} from '../../commercial/targets/targetsApi';
import type {Outcome,Settings as Values} from '../../commercial/targets/targetsApi';
import '../../commercial/targets/targets.scss';

function Rules({initial,close,saved}:{initial:Values;close:()=>void;saved:()=>void}){
 const [v,setV]=useState<Values>({initial_days:initial.initial_days,target_spread:initial.target_spread,warehouse_rate:initial.warehouse_rate});
 return <ProspectModal title="Default target rules" close={close} save={async()=>{await targetsApi.saveSettings(v);saved();}}><div className="target-form-grid"><NumberField label="First follow-up (calendar days)" value={v.initial_days} max={365} step="1" required onChange={n=>setV({...v,initial_days:n??0})}/><NumberField label="Minimum spread ($/lb)" value={v.target_spread} max={100} required onChange={n=>setV({...v,target_spread:n??0})}/><NumberField label="Default warehouse charge ($/lb)" value={v.warehouse_rate} max={100} required onChange={n=>setV({...v,warehouse_rate:n??0})}/></div><p className="commercial-muted">Changes apply to future schedules and new warehouse-rate selections. Existing estimates and logged follow-ups are preserved.</p></ProspectModal>;
}
function OutcomeEditor({initial,kind,close,saved}:{initial?:Outcome;kind:Outcome['kind'];close:()=>void;saved:()=>void}){
 const [v,setV]=useState<Omit<Outcome,'id'>>(initial?{kind:initial.kind,name:initial.name,delay_days:initial.delay_days,sort_order:initial.sort_order,is_active:initial.is_active}:{kind,name:'',delay_days:kind==='activity'?3:0,sort_order:100,is_active:true});
 return <ProspectModal title={initial?'Edit outcome':'New '+(kind==='activity'?'activity outcome':'closure reason')} close={close} disabled={!v.name.trim()} save={async()=>{await targetsApi.saveOutcome(v,initial?.id);saved();}}><Field label="Name"><input required maxLength={150} value={v.name} onChange={e=>setV({...v,name:e.target.value})}/></Field>{kind==='activity'&&<NumberField label="Follow-up delay (calendar days)" value={v.delay_days} max={365} step="1" required onChange={n=>setV({...v,delay_days:n??0})}/>}<NumberField label="Sort order" value={v.sort_order} max={100000} required step="1" onChange={n=>setV({...v,sort_order:n??0})}/><label className="target-check"><input type="checkbox" checked={v.is_active} onChange={e=>setV({...v,is_active:e.target.checked})}/> Active</label><p className="commercial-muted">Archive rather than delete to preserve historical records.</p></ProspectModal>;
}
export default function TargetSettings(){
 const access=useCommercialAccess(),load=useCallback((s:AbortSignal)=>targetsApi.config(s),[]),r=useRemote(load);
 const [rules,setRules]=useState(false),[editor,setEditor]=useState<{kind:Outcome['kind'];initial?:Outcome}|null>(null),[notice,setNotice]=useState(false);
 const saved=()=>{setRules(false);setEditor(null);setNotice(true);r.reload();};
 if(access.loading)return <SalesLoader/>;if(!access.access?.can_manage_roles)return <Empty title="Administration access required"/>;
 if(r.error)return <LoadError message={r.error} retry={r.reload}/>;if(!r.data)return <SalesLoader/>;
 const {settings,outcomes}=r.data;
 return <div className="commercial-page target-page"><header className="commercial-heading"><div><h1>Target Settings</h1><p>Configure AE qualification and follow-up defaults.</p></div><button className="sales-button-secondary" onClick={()=>setRules(true)}><Settings size={17}/>Edit defaults</button></header>{notice&&<Notice>Settings saved.</Notice>}
 <div className="target-metrics"><div><span>Initial follow-up</span><strong>{settings.initial_days} days</strong></div><div><span>Minimum spread / lb</span><strong>{cents(settings.target_spread)}</strong></div><div><span>Warehouse default / lb</span><strong>{cents(settings.warehouse_rate)}</strong></div></div>
 {(['activity','close'] as const).map(kind=><section className="commercial-panel" key={kind}><div className="commercial-section-heading"><h2>{kind==='activity'?'Activity outcomes':'Disqualification reasons'}</h2><button className="sales-button-secondary" onClick={()=>setEditor({kind})}><Plus size={16}/>Add</button></div><div className="lead-table-wrap"><table className="lead-table"><thead><tr><th>Name</th>{kind==='activity'&&<th>Follow-up delay</th>}<th>Active</th><th>Sort order</th><th></th></tr></thead><tbody>{outcomes.filter(o=>o.kind===kind).map(o=><tr key={o.id}><td>{o.name}</td>{kind==='activity'&&<td>{o.delay_days} days</td>}<td><Badge tone={o.is_active?'green':'gray'}>{o.is_active?'Active':'Archived'}</Badge></td><td>{o.sort_order}</td><td><button className="commercial-text-button" onClick={()=>setEditor({kind,initial:o})}>Edit</button></td></tr>)}</tbody></table></div></section>)}
 {rules&&<Rules initial={settings} close={()=>setRules(false)} saved={saved}/>}
 {editor&&<OutcomeEditor initial={editor.initial} kind={editor.kind} close={()=>setEditor(null)} saved={saved}/>}</div>;
}
