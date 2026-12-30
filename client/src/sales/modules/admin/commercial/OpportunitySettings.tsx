import React,{useCallback,useState} from 'react';
import {Plus} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import {Badge,Empty,LoadError,Notice,useRemote} from '../../commercial/commercialShared';
import {ProspectModal} from '../../commercial/prospects/ProspectEditors';
import {Field,NumberField} from '../../commercial/targets/TargetEditors';
import {typeLabels} from '../../commercial/targets/targetsApi';
import {classificationLabels,labels,opportunityApi} from '../../commercial/opportunities/opportunityApi';
import type {Cadence,Classification,Option,OptionKind} from '../../commercial/opportunities/opportunityApi';
import '../../commercial/targets/targets.scss';
import '../../commercial/opportunities/opportunities.scss';
function CadenceEditor({initial,close,saved}:{initial:Cadence;close:()=>void;saved:()=>void}){
 const [days,setDays]=useState<number|null>(initial.delay_days);
 return <ProspectModal title={typeLabels[initial.opportunity_type]+' cadence'} close={close} disabled={days===null||!Number.isInteger(days)||days<0||days>365} save={async()=>{await opportunityApi.saveCadence(initial.opportunity_type,days!);saved();}}><NumberField label="Default follow-up delay (calendar days)" required value={days} onChange={setDays} max={365} step="1"/><p className="commercial-muted">Used when no activity-specific delay or opportunity override applies. Existing scheduled dates are not changed.</p></ProspectModal>;
}
function OptionEditor({kind,initial,close,saved}:{kind:OptionKind;initial?:Option;close:()=>void;saved:()=>void}){
 const [v,setV]=useState<Omit<Option,'id'>>(initial?{kind:initial.kind,name:initial.name,classification:initial.classification,delay_days:initial.delay_days,sort_order:initial.sort_order,is_active:initial.is_active,leadership_attention:!!initial.leadership_attention}:{kind,name:'',classification:kind==='activity'?'continuation':null,delay_days:null,sort_order:100,is_active:true,leadership_attention:false});
 return <ProspectModal title={initial?'Edit '+initial.name:'Add '+(kind==='activity'?'activity outcome':kind==='requirement'?'requirement type':'loss reason')} close={close} disabled={!v.name.trim()||!Number.isInteger(v.sort_order)||v.sort_order<0||v.sort_order>100000||v.delay_days!==null&&(!Number.isInteger(v.delay_days)||v.delay_days<0||v.delay_days>365)} save={async()=>{await opportunityApi.saveOption(v,initial?.id);saved();}}>
 <Field label="Name *"><input required maxLength={150} value={v.name} onChange={e=>setV({...v,name:e.target.value})}/></Field>
 {kind==='activity'&&<Field label="Default classification"><select value={v.classification||'continuation'} onChange={e=>setV({...v,classification:e.target.value as Classification})}><option value="advance">Advance</option><option value="continuation">Continuation</option></select></Field>}
 {kind!=='loss'&&<NumberField label={kind==='activity'?'Follow-up delay (blank uses type cadence)':'Default requirement due in days (blank = no due date)'} value={v.delay_days} max={365} step="1" onChange={n=>setV({...v,delay_days:n})}/>}
 <NumberField label="Sort order" required value={v.sort_order} max={100000} step="1" onChange={n=>setV({...v,sort_order:n??0})}/>
 {kind==='requirement'&&<label className="target-check"><input type="checkbox" checked={!!v.leadership_attention} onChange={e=>setV({...v,leadership_attention:e.target.checked})}/>Flag open opportunities for leadership review</label>}
 <label className="target-check"><input type="checkbox" checked={v.is_active} onChange={e=>setV({...v,is_active:e.target.checked})}/>Active</label><p className="commercial-muted">Archived options no longer appear for new work; past classifications and catalog labels remain in history.</p>
 </ProspectModal>;
}
export default function OpportunitySettings(){
 const access=useCommercialAccess(),load=useCallback((signal:AbortSignal)=>opportunityApi.config(signal),[]),r=useRemote(load);
 const [cadence,setCadence]=useState<Cadence|null>(null),[editor,setEditor]=useState<{kind:OptionKind;initial?:Option}|null>(null),[notice,setNotice]=useState(false);
 const saved=()=>{setCadence(null);setEditor(null);setNotice(true);r.reload();};
 if(access.loading)return <SalesLoader/>;if(!access.access?.can_manage_roles)return <Empty title="Administration access required"/>;
 if(r.error)return <LoadError message={r.error} retry={r.reload}/>;if(!r.data)return <SalesLoader/>;
 const {cadences,options}=r.data;
 return <div className="commercial-page target-page opportunity-page"><header className="commercial-heading"><div><h1>Opportunity Settings</h1><p>Manage follow-up defaults, activity classifications, independent requirements and loss reasons.</p></div></header>{notice&&<Notice>Settings saved.</Notice>}
 <section className="commercial-panel"><h2>Default cadence by opportunity type</h2><div className="target-material-grid">{cadences.map(c=><article key={c.opportunity_type} className="target-material-card"><div className="commercial-section-heading"><h3>{typeLabels[c.opportunity_type]}</h3><button type="button" className="commercial-text-button" onClick={()=>setCadence(c)}>Edit</button></div><p><strong>{c.delay_days} calendar days</strong></p></article>)}</div><p className="commercial-muted">An explicit callback date takes priority, then an opportunity override, then the outcome's delay, then the type default.</p></section>
 {(['activity','requirement','loss'] as const).map(kind=><section className="commercial-panel" key={kind}><div className="commercial-section-heading"><h2>{labels[kind]}</h2><button type="button" className="sales-button-secondary" onClick={()=>setEditor({kind})}><Plus size={16}/>Add</button></div>
 <div className="lead-table-wrap"><table className="lead-table"><thead><tr><th>Name</th>{kind==='activity'&&<th>Classification</th>}{kind!=='loss'&&<th>{kind==='activity'?'Follow-up delay':'Due in'}</th>}<th>Status</th><th>Sort order</th><th></th></tr></thead><tbody>{options.filter(x=>x.kind===kind).map(x=><tr key={x.id}><td>{x.name}{kind==='requirement'&&x.leadership_attention&&<small><Badge tone="amber">Leadership review</Badge></small>}</td>{kind==='activity'&&<td><Badge tone={x.classification==='advance'?'green':'blue'}>{x.classification?classificationLabels[x.classification]:'—'}</Badge></td>}{kind!=='loss'&&<td>{x.delay_days===null?kind==='activity'?'Type default':'Not scheduled':x.delay_days+' days'}</td>}<td><Badge tone={x.is_active?'green':'gray'}>{x.is_active?'Active':'Archived'}</Badge></td><td>{x.sort_order}</td><td><button type="button" className="commercial-text-button" onClick={()=>setEditor({kind,initial:x})}>Edit</button></td></tr>)}</tbody></table></div></section>)}
 {cadence&&<CadenceEditor initial={cadence} close={()=>setCadence(null)} saved={saved}/>}
 {editor&&<OptionEditor kind={editor.kind} initial={editor.initial} close={()=>setEditor(null)} saved={saved}/>}
 </div>;
}
