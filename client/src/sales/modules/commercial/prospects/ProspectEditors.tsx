import React,{useRef,useState} from 'react';
import {Plus,Trash2} from 'lucide-react';
import SalesModal from '../../../core/components/SalesModal';
import SalesLoader from '../../../core/components/SalesLoader';
import {errorMessage} from '../commercialShared';
import {ActivityHint} from '../RecordWorkspace';
import {calendarDate} from '../leads/leadApi';
import {channelLabels,etToday,gradeName,modeLabels,newRequestId,prospectsApi} from './prospectApi';
import type {Activity,ActivityInput,Channel,Contact,Detail,Disposition,Material,Options} from './prospectApi';

export function ProspectModal({title,description,children,close,save,disabled=false,label='Save',large=false}:{
  title:string;description?:string;children:React.ReactNode;close:()=>void;save:()=>Promise<unknown>;disabled?:boolean;label?:string;large?:boolean;
}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false);
  return <SalesModal title={title} description={description} size={large?'large':'medium'} busy={busy} onClose={close}
    onSubmit={async e=>{e.preventDefault();if(lock.current||disabled)return;lock.current=true;setBusy(true);setError('');
      try{await save();}catch(err){setError(errorMessage(err));}finally{lock.current=false;setBusy(false);} }}
    footer={<><button type="button" className="sales-button-secondary" disabled={busy} onClick={close}>Cancel</button>
      <button type="submit" className="sales-button-primary" disabled={busy||disabled}>{label}</button></>}>
    {busy&&<SalesLoader mode="panel"/>}{error&&<div className="sales-error" role="alert">{error} <small>Refresh the record if its assignment or revision has changed.</small></div>}
    <div className="rw-editor">{children}</div>
  </SalesModal>;
}
function ContactSelect({contacts,value,change,label}:{contacts:Contact[];value:string;change:(id:string)=>void;label:string}){
  const unavailable=!!value&&!contacts.some(x=>x.id===value);
  return <label className="commercial-form-field">{label}<select value={value} onChange={e=>change(e.target.value)}>
    <option value="">Not selected</option>
    {unavailable&&<option value={value}>Previously selected contact (unavailable)</option>}
    {contacts.map(c=><option key={c.id} value={c.id}>{c.name}{c.job_title?' — '+c.job_title:''}</option>)}
  </select>{unavailable&&<span className="commercial-muted">Choose an available contact or clear this selection before saving.</span>}</label>;
}
export function ActivityEditor({detail,options,activity,close,saved}:{detail:Detail;options:Options;activity?:Activity;close:()=>void;saved:()=>void}){
  const row=detail.prospect;
  const [requestId]=useState(newRequestId);
  const [channel,setChannel]=useState<Channel>(activity?.channel||'outbound_call');
  const [disposition,setDisposition]=useState(activity?.disposition_id||'');
  const [contact,setContact]=useState(activity?.contact_id??(activity?'':detail.qualification?.decision_maker_id||''));
  const [notes,setNotes]=useState(activity?.notes||'');
  // A blank date on a same-disposition correction preserves the
  // original schedule; blank on a new interaction uses the cadence.
  const [date,setDate]=useState('');
  const [reason,setReason]=useState('');
  const choices=options.dispositions.filter(d=>d.is_active&&d.channels.indexOf(channel)!==-1);
  const same=!!activity&&disposition===activity.disposition_id;
  // Keep the snapshot selectable for historical corrections even if
  // an administrator archives/reclassifies the original outcome.
  let selected:Disposition|undefined=choices.find(d=>d.id===disposition);
  if(same&&activity)selected={
    id:activity.disposition_id,code:activity.disposition_code,name:activity.disposition_name,
    description:'Original recorded outcome',milestone_rank:activity.milestone_rank,connected:activity.connected,
    channels:[activity.channel],followup_mode:activity.followup_mode,followup_days:0,sort_order:0,is_active:true,
  };
  const needsDate=selected?.followup_mode==='manual'&&!same;
  const unavailable=!!contact&&!detail.contacts.some(c=>c.id===contact);
  const invalid=!selected||unavailable||(needsDate&&!date)||(!!activity&&!reason.trim());
  const changeChannel=(v:Channel)=>{setChannel(v);setDisposition('');setDate('');};
  const save=async()=>{
    const data:ActivityInput={assignment_id:row.assignment_id,expected_revision:activity?.revision||0,channel,
      disposition_id:disposition,contact_id:contact||null,notes:notes.trim(),next_call_on:date||null};
    if(activity)await prospectsApi.correct(row.id,activity.id,{...data,change_reason:reason.trim()});
    else await prospectsApi.log(row.id,{...data,activity_id:requestId});
    saved();
  };
  return <ProspectModal title={activity?'Correct activity':'Log activity'} description={activity?'An audit revision is created; the original record is retained.':row.company_name}
    close={close} save={save} disabled={invalid} label={activity?'Save correction':'Log activity'}>
    <div className="commercial-form-grid rw-form-row">
      <label>Activity type<select value={channel} disabled={!!activity} onChange={e=>changeChannel(e.target.value as Channel)}>{options.channels.map(c=><option key={c} value={c}>{channelLabels[c]}</option>)}</select></label>
      <label>Disposition<select required value={disposition} onChange={e=>{setDisposition(e.target.value);setDate('');}}>
        <option value="">Select outcome…</option>
        {activity&&!choices.some(x=>x.id===activity.disposition_id)&&<option value={activity.disposition_id}>{activity.disposition_name} (original)</option>}
        {choices.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select></label>
    </div>
    <ContactSelect contacts={detail.contacts} value={contact} change={setContact} label="Contact"/>
    <div className="commercial-form-grid">
      <label className="commercial-wide">Call / interaction notes<textarea rows={5} maxLength={10000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="What happened? What did you learn?"/></label>
    </div>
    <div className="rw-followup-fields"><h3>Next call</h3>
      <label className="commercial-form-field">{needsDate?'Callback date *':'Override next call (optional)'}<input type="date" required={needsDate} min={activity?etToday(new Date(activity.occurred_at)):etToday()} value={date} onChange={e=>setDate(e.target.value)}/></label>
      <ActivityHint title={date?'Manual callback date':same&&activity?'Keep recorded schedule':selected?modeLabels[selected.followup_mode]:'Follow-up rule'} tone={selected?.followup_mode==='review'||!!date?'amber':'blue'}>
       {date?'The next call will be explicitly scheduled for the selected date.':same&&activity?'Leave blank to keep '+calendarDate(activity.next_call_on)+'.':selected?selected.followup_mode==='standard'?selected.followup_days+' calendar day(s), per the configured disposition.':selected.followup_mode==='manual'?'Select a callback date to continue.':'The server applies the configured call cadence.':'Select an outcome to apply its follow-up rule.'}
      </ActivityHint>
    </div>
    {activity&&<label className="commercial-form-field">Reason for correction<textarea rows={2} required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
    {selected?.followup_mode==='review'&&<ActivityHint title="Management review" tone="amber">This outcome flags the prospect for review. It does not release the lead.</ActivityHint>}
    {!activity&&!choices.length&&<p className="prospect-form-note">No active dispositions are configured for this activity type.</p>}
  </ProspectModal>;
}
export function ScheduleEditor({detail,close,saved}:{detail:Detail;close:()=>void;saved:()=>void}){
  const [requestId]=useState(newRequestId);
  const [date,setDate]=useState(detail.prospect.next_call_on>=etToday()?detail.prospect.next_call_on:etToday());
  const [reason,setReason]=useState('');
  return <ProspectModal title="Schedule next call" description="Set a callback without logging a call or changing the prospect's progress." close={close} label="Schedule" disabled={!date||!reason.trim()}
    save={async()=>{await prospectsApi.schedule(detail.prospect.id,{assignment_id:detail.prospect.assignment_id,request_id:requestId,next_call_on:date,reason:reason.trim()});saved();}}>
    <div className="commercial-form-grid"><label className="commercial-wide">Next call date<input type="date" required min={etToday()} value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="commercial-wide">Reason<textarea required rows={3} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Requested a callback next week…"/></label></div>
  </ProspectModal>;
}
export function ContactEditor({detail,close,saved}:{detail:Detail;close:()=>void;saved:()=>void}){
  const [v,setV]=useState({name:'',job_title:'',email:'',direct_phone:'',phone_extension:'',mobile_phone:''});
  const fields:[keyof typeof v,string,number,string][]=[['name','Contact name',200,'text'],['job_title','Job title',200,'text'],['email','Email',320,'email'],['direct_phone','Direct phone',80,'tel'],['phone_extension','Extension',30,'text'],['mobile_phone','Mobile phone',80,'tel']];
  return <ProspectModal title="Add contact" description={detail.prospect.company_name+' · '+(detail.prospect.facility_name||'Corporate')} close={close} disabled={!v.name.trim()}
    save={async()=>{await prospectsApi.contact(detail.prospect.id,{assignment_id:detail.prospect.assignment_id,...v});saved();}}>
    <div className="commercial-form-grid">{fields.map(([k,label,max,type])=><label key={k} className={k==='name'||k==='job_title'||k==='email'?'commercial-wide':''}>{label}{k==='name'?' *':''}
      <input type={type} required={k==='name'} maxLength={max} value={v[k]} onChange={e=>setV(prev=>({...prev,[k]:e.target.value}))}/></label>)}</div>
    <p className="prospect-form-note">Once saved, select this person as the decision-maker in qualification.</p>
  </ProspectModal>;
}
type DraftMaterial={key:string;direction:Material['direction'];material:string;grade_id:string;load_frequency:string;average_load_lbs:string;monthly_lbs:string;notes:string};
const draft=(material?:Material,fallback:Material['direction']='supplier'):DraftMaterial=>({
  key:newRequestId(),direction:material?.direction||fallback,material:material?.material||'',
  grade_id:material?.grade_id||'',load_frequency:material?.load_frequency||'',
  average_load_lbs:material?.average_load_lbs==null?'':String(material.average_load_lbs),
  monthly_lbs:material?.monthly_lbs==null?'':String(material.monthly_lbs),notes:material?.notes||'',
});
function weight(s:string){return s===''?null:Number(s);}
function validWeight(s:string){const n=weight(s);return n===null||Number.isFinite(n)&&n>=0&&n<=1000000000;}
export function QualificationEditor({detail,options,close,saved}:{detail:Detail;options:Options;close:()=>void;saved:()=>void}){
  const initial=detail.qualification,row=detail.prospect;
  const [contact,setContact]=useState(initial?.decision_maker_id||'');
  const [notes,setNotes]=useState(initial?.notes||'');
  const [materials,setMaterials]=useState<DraftMaterial[]>(()=>initial?.materials.map(m=>draft(m))||[]);
  const change=(key:string,patch:Partial<DraftMaterial>)=>setMaterials(prev=>prev.map(m=>m.key===key?{...m,...patch}:m));
  const unavailable=!!contact&&!detail.contacts.some(c=>c.id===contact);
  const invalid=unavailable||materials.some(m=>!validWeight(m.average_load_lbs)||!validWeight(m.monthly_lbs)||!!m.grade_id&&!options.grades.some(g=>g.id===m.grade_id));
  return <ProspectModal title="Edit qualification" description="Capture what is known so far. Incomplete drafts are allowed." large close={close} disabled={invalid} label="Save qualification"
    save={async()=>{await prospectsApi.qualify(row.id,{assignment_id:row.assignment_id,expected_revision:initial?.revision||0,decision_maker_id:contact||null,notes:notes.trim(),
      materials:materials.map(m=>({direction:m.direction,material:m.material.trim(),grade_id:m.grade_id||null,load_frequency:m.load_frequency.trim(),average_load_lbs:weight(m.average_load_lbs),monthly_lbs:weight(m.monthly_lbs),notes:m.notes.trim()}))});saved();}}>
    <ContactSelect contacts={detail.contacts} value={contact} change={setContact} label="Primary decision-maker"/>
    <div className="prospect-material-editor-heading"><h3>Material streams ({materials.length})</h3><button type="button" className="sales-button-secondary commercial-small-button" disabled={materials.length>=50} onClick={()=>setMaterials(prev=>prev.concat(draft(undefined,row.supplier_interest?'supplier':'customer')))}><Plus size={15}/>Add material</button></div>
    {!materials.length&&<p className="prospect-form-note">Add each material separately. A supplier or customer can have multiple streams, including both sides of a relationship.</p>}
    {materials.map((m,i)=><section className="prospect-material-editor" key={m.key}>
      <div className="prospect-material-editor-heading"><strong>Material {i+1}</strong><button type="button" className="prospect-icon-button danger" aria-label={'Remove material '+(i+1)} onClick={()=>setMaterials(prev=>prev.filter(x=>x.key!==m.key))}><Trash2 size={17}/></button></div>
      <div className="commercial-form-grid">
        <label>Direction<select value={m.direction} onChange={e=>change(m.key,{direction:e.target.value as Material['direction']})}><option value="supplier">Supplier (we buy)</option><option value="customer">Customer (we sell)</option></select></label>
        <label>Material / description<input maxLength={2000} value={m.material} onChange={e=>change(m.key,{material:e.target.value})} placeholder="e.g. natural HDPE regrind"/></label>
        <label className="commercial-wide">Catalog grade (optional)<select value={m.grade_id} onChange={e=>change(m.key,{grade_id:e.target.value})}>
          <option value="">Unclassified / not yet known</option>{m.grade_id&&!options.grades.some(g=>g.id===m.grade_id)&&<option value={m.grade_id}>{gradeName(options,m.grade_id)} — choose another or clear</option>}
          {options.grades.map(g=><option key={g.id} value={g.id}>{gradeName(options,g.id)}</option>)}</select></label>
        <label>Load frequency<input maxLength={2000} placeholder="e.g. weekly, 2 / month" value={m.load_frequency} onChange={e=>change(m.key,{load_frequency:e.target.value})}/></label>
        <label>Average load (lbs)<input type="number" min={0} max={1000000000} step="any" value={m.average_load_lbs} onChange={e=>change(m.key,{average_load_lbs:e.target.value})}/></label>
        <label>Monthly pounds<input type="number" min={0} max={1000000000} step="any" value={m.monthly_lbs} onChange={e=>change(m.key,{monthly_lbs:e.target.value})}/></label>
        <label className="commercial-wide">Material notes<textarea rows={2} maxLength={2000} value={m.notes} onChange={e=>change(m.key,{notes:e.target.value})}/></label>
      </div>
    </section>)}
    <div className="commercial-form-grid"><label className="commercial-wide">Qualification notes<textarea maxLength={10000} rows={4} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Volume, process, timing, barriers, other key information…"/></label></div>
  </ProspectModal>;
}
