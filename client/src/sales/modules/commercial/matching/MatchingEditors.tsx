import React,{useCallback,useState} from 'react';
import {ArrowRight,Search,CheckCircle2} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,LoadError,useRemote} from '../commercialShared';
import {ProspectModal} from '../prospects/ProspectEditors';
import {Field,NumberField} from '../targets/TargetEditors';
import {newRequestId} from '../prospects/prospectApi';
import {cents,money} from '../targets/targetsApi';
import {allocationLabels,allocationSpread,compatible,matchingApi,maxAllocation,streamLocation,streamName,validDecimal} from './matchingApi';
import type {Allocation,AllocationInput,MatchingSettings,Stream} from './matchingApi';

export const qty=(n:number|null)=>n===null?'Unknown':n.toLocaleString('en-US',{maximumFractionDigits:3})+' lbs';
export function MatchPair({supplier,customer}:{supplier:Stream;customer:Stream}){
 return <div className="match-pair"><div><span className="match-side-label">SUPPLIER</span><strong>{supplier.company_name}</strong><small>{streamName(supplier)} · {streamLocation(supplier)}</small></div><ArrowRight size={20}/><div><span className="match-side-label">CUSTOMER</span><strong>{customer.company_name}</strong><small>{streamName(customer)} · {streamLocation(customer)}</small></div></div>;
}
function CandidatePicker({anchor,mine,select}:{anchor:Stream;mine:boolean;select:(r:Stream)=>void}){
 const [draft,setDraft]=useState(''),[search,setSearch]=useState(''),[sameGrade,setSameGrade]=useState(!!anchor.grade_id),[page,setPage]=useState(1);
 const query=new URLSearchParams({direction:anchor.direction==='supplier'?'customer':'supplier',scope:mine?'mine':'all',availability:'available',exclude_opportunity:anchor.opportunity_id,q:search,page:String(page),page_size:'10'});
 if(sameGrade&&anchor.grade_id)query.set('grade_id',anchor.grade_id);
 const key=query.toString(),load=useCallback((signal:AbortSignal)=>matchingApi.streams(key,signal),[key]),remote=useRemote(load);
 return <div className="match-candidates">
  <div className="match-search-row"><label className="commercial-search"><Search size={17}/><input aria-label="Search counterparties" placeholder="Company, city, resin or grade" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();setSearch(draft.trim());setPage(1);}}} maxLength={200}/></label><button type="button" className="sales-button-secondary" onClick={()=>{setSearch(draft.trim());setPage(1);}}>Search</button></div>
  {anchor.grade_id&&<label className="match-checkbox"><input type="checkbox" checked={sameGrade} onChange={e=>{setSameGrade(e.target.checked);setPage(1);}}/> Same catalog grade only</label>}
  {mine&&<p className="commercial-muted">Showing your materials because this starting stream belongs to another AE.</p>}
  {remote.error?<LoadError message={remote.error} retry={remote.reload}/>:!remote.data?<SalesLoader mode="panel"/>:<>
   {remote.data.items.length===0?<p className="match-empty">No available counterparties. Try another search or remove the grade filter.</p>:<div className="match-candidate-list">{remote.data.items.map(c=><button type="button" className="match-candidate" key={c.id} onClick={()=>select(c)}>
    <div><strong>{c.company_name}</strong><small>{streamName(c)} · {streamLocation(c)}</small><small>AE: {c.owner_name||'—'}{c.packaging?' · '+c.packaging:''}</small></div><div><strong>{qty(c.available_lbs)}</strong><small>{cents(c.side_price)}/lb · {compatible(anchor,c)?'Grade/text match':'Review compatibility'}</small><span className="match-select">Select <ArrowRight size={14}/></span></div>
   </button>)}</div>}
   {remote.data.total>10&&<div className="commercial-pagination"><button type="button" className="sales-button-secondary" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>{page} / {Math.ceil(remote.data.total/10)}</span><button type="button" className="sales-button-secondary" disabled={page*10>=remote.data.total} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
  </>}
 </div>;
}
export function AllocationEditor({anchor,initial,settings,ownId,manager,close,saved}:{anchor:Stream;initial?:Allocation;settings:MatchingSettings;ownId:string;manager:boolean;close:()=>void;saved:()=>void}){
 const [id]=useState(()=>initial?.id||newRequestId());
 const [other,setOther]=useState<Stream|null>(initial?(anchor.direction==='supplier'?initial.customer:initial.supplier):null);
 const supplier=anchor.direction==='supplier'?anchor:other,customer=anchor.direction==='customer'?anchor:other;
 const [lbs,setLbs]=useState<number|null>(initial?.monthly_lbs??null),[status,setStatus]=useState<'planned'|'confirmed'>(initial?.status==='confirmed'?'confirmed':'planned');
 const [buy,setBuy]=useState<number|null>(initial?initial.buy_price:supplier?.side_price??null),[sell,setSell]=useState<number|null>(initial?initial.sell_price:customer?.side_price??null),[freight,setFreight]=useState<number|null>(initial?.freight_per_lb??null);
 const [through,setThrough]=useState(initial?.through_warehouse??false),[warehouse,setWarehouse]=useState<number|null>(initial?.warehouse_per_lb??0);
 const [compatibility,setCompatibility]=useState(initial?.compatibility_note||''),[notes,setNotes]=useState(initial?.notes||''),[changeNote,setChangeNote]=useState('');
 const capacity=supplier&&customer?maxAllocation(supplier,customer,initial?.monthly_lbs||0):null;
 const mismatch=supplier&&customer&&!compatible(supplier,customer),spread=through&&warehouse===null?null:allocationSpread(buy,sell,freight,through?(warehouse??0):0);
 const valid=!!supplier&&!!customer&&capacity!==null&&validDecimal(lbs,.001,capacity,3)&&
  (buy===null||validDecimal(buy,-100,100,6))&&(sell===null||validDecimal(sell,-100,100,6))&&(freight===null||validDecimal(freight,0,100,6))&&
  (!through||validDecimal(warehouse,0,100,6))&&(status!=='confirmed'||buy!==null&&sell!==null&&freight!==null)&&
  (!mismatch||!!compatibility.trim())&&!!changeNote.trim();
 const select=(c:Stream)=>{setOther(c);const s=anchor.direction==='supplier'?anchor:c,b=anchor.direction==='customer'?anchor:c;
  setLbs(maxAllocation(s,b));setBuy(s.side_price);setSell(b.side_price);setFreight(null);setCompatibility('');};
 const save=async()=>{if(!supplier||!customer||!valid)return;
  const input:AllocationInput={id,action:initial?'update':'create',version:initial?.version??0,supplier_material_id:supplier.id,customer_material_id:customer.id,
   supplier_version:supplier.opportunity_version,customer_version:customer.opportunity_version,monthly_lbs:lbs,status,buy_price:buy,sell_price:sell,freight_per_lb:freight,
   through_warehouse:through,warehouse_per_lb:through?(warehouse??0):0,compatibility_note:compatibility,notes,change_note:changeNote};
  await matchingApi.save(input);saved();
 };
 return <ProspectModal title={initial?'Edit material allocation':'Match material'} description={anchor.company_name+' · '+streamName(anchor)} large close={close} save={save} disabled={!valid} label={initial?'Save allocation':'Create allocation'}>
  {!other?<><div className="match-anchor"><span>Available to match</span><strong>{qty(anchor.available_lbs)}</strong><small>{anchor.owner_name||'Unassigned AE'}</small></div><CandidatePicker anchor={anchor} mine={!manager&&anchor.owner_user_id!==ownId} select={select}/></>:supplier&&customer&&<>
   <MatchPair supplier={supplier} customer={customer}/>
   {!initial&&<button type="button" className="commercial-text-button" onClick={()=>{setOther(null);setCompatibility('');}}>Choose a different counterparty</button>}
   <div className="match-editor-capacity"><div><span>Supplier capacity for this flow</span><strong>{qty(supplier.available_lbs===null?null:supplier.available_lbs+(initial?.monthly_lbs||0))}</strong></div><div><span>Customer capacity for this flow</span><strong>{qty(customer.available_lbs===null?null:customer.available_lbs+(initial?.monthly_lbs||0))}</strong></div></div>
   {mismatch&&<div className="lead-alert">The catalog grades or material labels differ. Verify the material specifications, quality and any processing required. Explain compatibility below.</div>}
   <div className="target-form-grid match-editor-grid">
    <NumberField label="Allocated monthly pounds *" value={lbs} onChange={setLbs} min={.001} max={capacity??0} step=".001" required/>
    <Field label="Allocation status"><select value={status} onChange={e=>setStatus(e.target.value as 'planned'|'confirmed')}><option value="planned">Planned</option><option value="confirmed">Confirmed</option></select></Field>
    <NumberField label="Buy price ($/lb)" value={buy} onChange={setBuy} min={-100} max={100} step=".000001" required={status==='confirmed'}/>
    <NumberField label="Sell price ($/lb)" value={sell} onChange={setSell} min={-100} max={100} step=".000001" required={status==='confirmed'}/>
    <NumberField label="Total freight ($/lb)" value={freight} onChange={setFreight} min={0} max={100} step=".000001" required={status==='confirmed'}/>
    <Field label="Route"><select value={through?'warehouse':'direct'} onChange={e=>{const w=e.target.value==='warehouse';setThrough(w);setWarehouse(w?settings.warehouse_rate:0);}}><option value="direct">Direct ship</option><option value="warehouse">Through warehouse</option></select></Field>
    {through&&<NumberField label="Warehouse cost ($/lb) *" value={warehouse} onChange={setWarehouse} min={0} max={100} step=".000001" required/>}
   </div>
   <div className="match-economics"><div><span>Revenue / mo</span><strong>{money(lbs!==null&&sell!==null?lbs*sell:null)}</strong></div><div><span>Spread / lb</span><strong>{cents(spread)}</strong></div><div><span>Gross profit / mo</span><strong>{money(lbs!==null&&spread!==null?lbs*spread:null)}</strong></div><Badge tone={spread===null?'gray':spread>=settings.target_spread?'green':'amber'}>{spread===null?'Incomplete rates':spread>=settings.target_spread?'At target':'Below target ('+cents(settings.target_spread)+')'}</Badge></div>
   <p className="commercial-muted">Both statuses reserve pounds. Confirmed means the planned commercial flow is agreed, not a completed load. Rates are saved with this allocation and do not change when opportunity estimates change.</p>
   <Field label={'Compatibility notes'+(mismatch?' *':' (optional)')}><textarea rows={2} value={compatibility} maxLength={2000} required={!!mismatch} onChange={e=>setCompatibility(e.target.value)}/></Field>
   <Field label="Flow notes (optional)"><textarea rows={2} value={notes} maxLength={2000} onChange={e=>setNotes(e.target.value)}/></Field>
   <Field label={initial?'Reason for change *':'Matching rationale *'}><textarea rows={2} value={changeNote} required maxLength={2000} onChange={e=>setChangeNote(e.target.value)}/></Field>
   {status==='confirmed'&&<p className="match-confirm"><CheckCircle2 size={16}/> Confirm only after both parties’ commercial requirements and planned volume have been verified.</p>}
  </>}
 </ProspectModal>;
}
export function ReleaseEditor({a,close,saved}:{a:Allocation;close:()=>void;saved:()=>void}){
 const [note,setNote]=useState('');
 return <ProspectModal title="Release allocation" description={qty(a.monthly_lbs)+' per month'} close={close} disabled={!note.trim()} label="Release pounds" save={async()=>{
  await matchingApi.save({id:a.id,action:'release',version:a.version,supplier_material_id:a.supplier_material_id,customer_material_id:a.customer_material_id,
   supplier_version:a.supplier.opportunity_version,customer_version:a.customer.opportunity_version,monthly_lbs:null,status:'released',buy_price:null,sell_price:null,freight_per_lb:null,
   through_warehouse:false,warehouse_per_lb:0,compatibility_note:'',notes:'',change_note:note});saved();
 }}>
  <MatchPair supplier={a.supplier} customer={a.customer}/>
  <p>This returns the reserved pounds to both sides. The allocation and its previous economics remain in history.</p>
  <Field label="Reason for release *"><textarea required rows={3} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
 </ProspectModal>;
}
export function AllocationStatusBadge({a}:{a:Allocation}){return <Badge tone={a.status==='released'?'gray':!a.eligible?'amber':a.status==='confirmed'?'green':'blue'}>{a.status==='released'?'Released':!a.eligible?'Scope inactive':allocationLabels[a.status]}</Badge>;}
