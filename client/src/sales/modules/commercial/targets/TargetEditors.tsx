import React from 'react';
import {Plus,Trash2} from 'lucide-react';
import {Badge} from '../commercialShared';
import {formatMainPhoneInput} from '../commercialPhone';
import {blankMaterial,cents,estimate,gaps,money,pounds,ready,spread,typeLabels} from './targetsApi';
import type {Contact,ContactDraft,Material,Options,Qualification,Settings} from './targetsApi';
export function Field({label,children,wide=false}:{label:string;children:React.ReactNode;wide?:boolean}){return <label className={'commercial-form-field'+(wide?' target-wide':'')}>{label}{children}</label>;}
export function NumberField({label,value,onChange,min=0,max=1e9,step='any',required=false}:{label:string;value:number|null;onChange:(v:number|null)=>void;min?:number;max?:number;step?:string;required?:boolean}){return <Field label={label}><input type="number" value={value??''} min={min} max={max} step={step} required={required} placeholder="Unknown" onChange={e=>onChange(e.target.value===''?null:Number(e.target.value))}/></Field>;}
export function ContactFields({value,change}:{value:ContactDraft;change:(v:ContactDraft)=>void}){return <div className="target-form-grid">
 <Field label="Contact name"><input value={value.name} maxLength={200} onChange={e=>change({...value,name:e.target.value})}/></Field>
 <Field label="Job title"><input value={value.job_title} maxLength={200} onChange={e=>change({...value,job_title:e.target.value})}/></Field>
 <Field label="Email"><input type="email" value={value.email} maxLength={320} onChange={e=>change({...value,email:e.target.value})}/></Field>
 <Field label="Phone"><input type="tel" value={value.direct_phone} maxLength={80} onChange={e=>change({...value,direct_phone:formatMainPhoneInput(e.target.value)})}/></Field>
 </div>;}
export function Economics({q}:{q:Qualification}){
 const e=estimate(q),coverage=(n:number)=>n<e.total?n+' of '+e.total+' streams estimated':'All streams estimated';
 return <div className="target-metrics">
 <div><span>Est. monthly volume</span><strong>{pounds(e.volume.value)}</strong><small>{coverage(e.volume.count)}</small></div>
 <div><span>Est. monthly revenue</span><strong>{money(e.revenue.value)}</strong><small>{coverage(e.revenue.count)}</small></div>
 <div><span>Est. monthly gross profit</span><strong>{money(e.profit.value)}</strong><small>{coverage(e.profit.count)}</small></div>
 <div><span>Weighted monthly GP</span><strong>{money(e.weighted)}</strong><small>{q.probability==null?'Probability not set':q.probability+'% close probability'}</small></div>
 </div>;
}
function MaterialEditor({m,options,change,remove,idx}:{m:Material;options:Options;change:(v:Material)=>void;remove:()=>void;idx:number}){
 const set=<K extends keyof Material>(k:K,v:Material[K])=>change({...m,[k]:v});
 const s=spread(m);
 return <section className="target-material-edit">
 <header className="commercial-section-heading"><h3>Material {idx+1}</h3><button type="button" className="commercial-text-button" aria-label={'Remove material '+(idx+1)} onClick={remove}><Trash2 size={17}/>Remove</button></header>
 <div className="target-form-grid">
 <Field label="Relationship"><select value={m.direction} onChange={e=>set('direction',e.target.value as Material['direction'])}><option value="supplier">Supplier — we buy</option><option value="customer">Customer — we sell</option></select></Field>
 <Field label="Material description"><input maxLength={2000} value={m.material} onChange={e=>set('material',e.target.value)} placeholder="e.g. natural HDPE regrind"/></Field>
 <Field label="Material grade" wide><select value={m.grade_id||''} onChange={e=>change({...m,grade_id:e.target.value||null,grade_name:options.grades.find(g=>g.id===e.target.value)?.label})}><option value="">Not selected</option>{options.grades.filter(g=>g.is_active||g.id===m.grade_id).map(g=><option key={g.id} value={g.id}>{g.label}{g.is_active?'':' (archived)'}</option>)}{m.grade_id&&!options.grades.some(g=>g.id===m.grade_id)&&<option value={m.grade_id}>{m.grade_name||'Previous grade'}</option>}</select></Field>
 <Field label="Packaging"><input value={m.packaging} maxLength={2000} onChange={e=>set('packaging',e.target.value)} placeholder="Bales, Gaylords, rolls…"/></Field>
 <Field label="Quality / requirements"><input value={m.quality} maxLength={2000} onChange={e=>set('quality',e.target.value)}/></Field>
 <Field label="Load frequency"><input value={m.load_frequency} maxLength={2000} onChange={e=>set('load_frequency',e.target.value)}/></Field>
 <NumberField label="Average load (lbs)" value={m.average_load_lbs} onChange={v=>set('average_load_lbs',v)}/>
 <NumberField label="Monthly volume (lbs)" value={m.monthly_lbs} onChange={v=>set('monthly_lbs',v)}/>
 <NumberField label="Buy price ($/lb)" value={m.buy_price} min={-100} max={100} onChange={v=>set('buy_price',v)}/>
 <NumberField label="Sell price ($/lb)" value={m.sell_price} min={-100} max={100} onChange={v=>set('sell_price',v)}/>
 <NumberField label="Freight ($/lb)" value={m.freight_per_lb} max={100} onChange={v=>set('freight_per_lb',v)}/>
 <label className="target-check"><input type="checkbox" checked={m.through_warehouse} onChange={e=>change({...m,through_warehouse:e.target.checked,warehouse_per_lb:e.target.checked?options.settings.warehouse_rate:0})}/> Through our warehouse</label>
 {m.through_warehouse&&<NumberField label="Warehouse charge ($/lb)" value={m.warehouse_per_lb} max={100} required onChange={v=>set('warehouse_per_lb',v??0)}/>}
 <label className="target-check"><input type="checkbox" checked={m.needs_counterparty} onChange={e=>set('needs_counterparty',e.target.checked)}/> Need to find {m.direction==='supplier'?'customer':'supplier'}</label>
 <Field label="Material notes" wide><textarea value={m.notes} maxLength={2000} rows={2} onChange={e=>set('notes',e.target.value)}/></Field>
 </div><div className="target-spread"><span>Estimated spread</span><strong>{cents(s)} / lb</strong><Badge tone={s===null?'gray':s>=options.settings.target_spread?'green':'amber'}>{s===null?'Incomplete economics':s>=options.settings.target_spread?'Meets spread target':'Below target'}</Badge></div>
 </section>;
}
export function QualificationFields({value,change,options,contacts,hideContact=false}:{value:Qualification;change:(v:Qualification)=>void;options:Options;contacts:Contact[];hideContact?:boolean}){
 const set=<K extends keyof Qualification>(k:K,v:Qualification[K])=>change({...value,[k]:v});
 return <div className="target-qualification"><div className="target-form-grid">
 {!hideContact&&<Field label="Decision-maker"><select value={value.decision_maker_id||''} onChange={e=>set('decision_maker_id',e.target.value||null)}><option value="">Not selected</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name} — {c.job_title}</option>)}{value.decision_maker_id&&!contacts.some(c=>c.id===value.decision_maker_id)&&<option value={value.decision_maker_id}>Previously selected contact (unavailable)</option>}</select></Field>}
 <Field label="Opportunity type"><select value={value.opportunity_type||''} onChange={e=>set('opportunity_type',(e.target.value||null) as Qualification['opportunity_type'])}><option value="">Not selected</option>{Object.keys(typeLabels).map(t=><option key={t} value={t}>{typeLabels[t as keyof typeof typeLabels]}</option>)}</select></Field>
 <NumberField label="Close probability (%)" value={value.probability} max={100} onChange={v=>set('probability',v)}/>
 <Field label="Estimated close date"><input type="date" value={value.estimated_close_on||''} onChange={e=>set('estimated_close_on',e.target.value||null)}/></Field>
 <Field label="Credit / payment terms" wide><textarea rows={2} value={value.credit_terms} maxLength={2000} onChange={e=>set('credit_terms',e.target.value)}/></Field>
 <Field label="Qualification notes" wide><textarea rows={3} value={value.notes} maxLength={10000} onChange={e=>set('notes',e.target.value)}/></Field>
 </div><div className="commercial-section-heading"><h2>Material streams</h2><button type="button" className="sales-button-secondary" disabled={value.materials.length>=50} onClick={()=>set('materials',[...value.materials,blankMaterial()])}><Plus size={17}/>Add material</button></div>
 {value.materials.map((m,i)=><MaterialEditor key={m.id} idx={i} m={m} options={options} change={v=>set('materials',value.materials.map(x=>x.id===m.id?v:x))} remove={()=>set('materials',value.materials.filter(x=>x.id!==m.id))}/>)}
 {!value.materials.length&&<p className="commercial-muted">Add each material stream to this relationship. Unknown values can be left blank.</p>}
 <Economics q={value}/></div>;
}
export function ConversionFields({q,settings,hasNewContact=false,exception,setException}:{q:Qualification;settings:Settings;hasNewContact?:boolean;exception:string;setException:(s:string)=>void}){
 const missing=gaps(q,settings.target_spread,hasNewContact);
 return <><p className="commercial-muted">An identified material and opportunity type are required. A missing buyer or supplier does not block conversion.</p>{!ready(q)&&<div className="lead-alert">Add an identified material and select an opportunity type.</div>}{missing.length>0&&<div className="lead-alert"><strong>Qualification exceptions</strong><ul>{missing.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}<Field label={missing.length?'Exception justification *':'Exception / context (optional)'}><textarea rows={3} maxLength={2000} required={!!missing.length} value={exception} onChange={e=>setException(e.target.value)}/></Field></>;
}
