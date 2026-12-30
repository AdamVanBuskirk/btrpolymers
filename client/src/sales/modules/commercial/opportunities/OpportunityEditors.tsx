import React,{useState} from 'react';
import {ProspectModal} from '../prospects/ProspectEditors';
import {ActivityHint} from '../RecordWorkspace';
import {etToday,newRequestId,userName} from '../prospects/prospectApi';
import {ContactFields,ConversionFields,Field,NumberField,QualificationFields} from '../targets/TargetEditors';
import {blankContact,gaps,ready} from '../targets/targetsApi';
import type {Options as TargetOptions} from '../targets/targetsApi';
import {classificationLabels,effectiveDays,opportunityApi} from './opportunityApi';
import type {Action,Classification,Detail,Options,Requirement,RequirementAction,WorkRecord} from './opportunityApi';
const actionTitles:Record<Action,string>={activity:'Log activity',followup:'Schedule follow-up',cadence:'Follow-up cadence',reassign:'Reassign opportunity',won:'Mark won',ongoing:'Mark ongoing',lost:'Mark lost'};
const channelNames:Record<string,string>={outbound_call:'Outbound call',inbound_call:'Inbound call',email:'Email',meeting:'Meeting',other:'Other'};
export function ActionEditor({d,config,action,close,saved}:{d:Detail;config:Options;action:Action;close:()=>void;saved:()=>void}){
 const o=d.record,[option,setOption]=useState(''),[classification,setClass]=useState<Classification|null>(null),[channel,setChannel]=useState('outbound_call'),
 [note,setNote]=useState(''),[date,setDate]=useState(''),[days,setDays]=useState<number|null>(o.followup_days_override),[recipient,setRecipient]=useState(''),[reference,setReference]=useState('');
 const selected=config.options.find(x=>x.id===option);
 const title=actionTitles[action],classificationValue=classification??selected?.classification??null;
 const wait=effectiveDays(o,config,selected);
 const disabled=!note.trim()||(action==='activity'||action==='lost')&&!option||action==='activity'&&!classificationValue||action==='followup'&&!date||action==='reassign'&&!recipient||action==='won'&&(!date||!reference.trim())||action==='cadence'&&days!==null&&(!Number.isInteger(days)||days<0||days>365);
 return <ProspectModal title={title} description={o.company_name} label={title} close={close} disabled={disabled} save={async()=>{await opportunityApi.action(o.id,{version:o.version,action,option_id:option||null,classification:action==='activity'?classificationValue:null,channel:action==='activity'?channel:null,note,date:date||null,days:action==='cadence'?days:null,recipient_id:recipient||null,reference});saved();}}>
 {action==='activity'&&<>
  <div className="rw-form-row">
   <Field label="Activity outcome *"><select required value={option} onChange={e=>{setOption(e.target.value);setClass(null);}}><option value="">Select outcome…</option>{config.options.filter(x=>x.kind==='activity').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
   <Field label="Channel"><select value={channel} onChange={e=>setChannel(e.target.value)}>{Object.keys(channelNames).map(c=><option key={c} value={c}>{channelNames[c]}</option>)}</select></Field>
  </div>
  <Field label="Classification *"><select required value={classificationValue||''} onChange={e=>setClass(e.target.value as Classification)}><option value="">Choose an outcome first</option><option value="advance">Advance</option><option value="continuation">Continuation</option></select></Field>
  {classificationValue&&<ActivityHint title={classificationLabels[classificationValue]} tone={classificationValue==='advance'?'green':'blue'}>
   {classificationValue==='advance'?'A meaningful step toward the commercial objective.':'An interaction that keeps the opportunity moving without a new advance.'}
   {selected?.classification&&<div>{classificationValue!==selected.classification?'Override of the configured '+classificationLabels[selected.classification].toLowerCase()+' will be recorded in history.':'Matches the configured outcome classification.'}</div>}
  </ActivityHint>}
  <div className="rw-followup-fields"><h3>Next follow-up</h3>
   <Field label="Override next follow-up (optional)"><input type="date" value={date} min={etToday()} onChange={e=>setDate(e.target.value)}/></Field>
   <ActivityHint title={date?'Follow-up date override':selected&&wait!==null?'Next follow-up in '+wait+' calendar days':'Follow-up cadence'} tone={date?'amber':'blue'}>{date?'The selected date overrides the default.':selected?wait===null?'Default cadence unavailable.':'Uses the effective opportunity cadence.':'Choose an outcome to see the follow-up cadence.'}</ActivityHint>
  </div>
 </>}
 {action==='followup'&&<Field label="Next follow-up *"><input type="date" required min={etToday()} value={date} onChange={e=>setDate(e.target.value)}/></Field>}
 {action==='cadence'&&<><NumberField label="Override (calendar days; blank uses outcome/type default)" min={0} max={365} step="1" value={days} onChange={setDays}/><p className="commercial-muted">Applies to future logged activities. Use Schedule follow-up to change the already scheduled date.</p></>}
 {action==='reassign'&&<Field label="New AE *"><select required value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">Select AE…</option>{config.aes.filter(u=>u.id!==o.owner_user_id).map(u=><option key={u.id} value={u.id}>{userName(config.aes,u.id)}</option>)}</select></Field>}
 {action==='won'&&<><p className="commercial-muted">Mark won only after a first load has actually transacted, not when it is scheduled. This is a manual attestation until cieTrade is connected.</p><Field label="First completed load date *"><input type="date" required max={etToday()} value={date} onChange={e=>setDate(e.target.value)}/></Field><Field label="Transaction or load reference *"><input value={reference} required maxLength={250} onChange={e=>setReference(e.target.value)} placeholder="cieTrade worksheet / transaction identifier"/></Field></>}
 {action==='ongoing'&&<p className="commercial-muted">Confirm this won relationship has become recurring business. The original first-load date and AE ownership are retained.</p>}
 {action==='lost'&&<><Field label="Loss reason *"><select required value={option} onChange={e=>setOption(e.target.value)}><option value="">Select reason…</option>{config.options.filter(x=>x.kind==='loss').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></Field><Field label="Reassess on (optional)"><input type="date" min={etToday()} value={date} onChange={e=>setDate(e.target.value)}/></Field><p className="commercial-muted">The record and its outstanding requirements are preserved. Future reassessment is flagged for review, not automatically reopened.</p></>}
 <Field label="Notes *"><textarea rows={4} required maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
 </ProspectModal>;
}
export function RequirementEditor({record:r,config,initial,action,close,saved}:{record:WorkRecord;config:Options;initial?:Requirement;action:RequirementAction;close:()=>void;saved:()=>void}){
 const editing=action==='create'||action==='update';
 const [id]=useState(()=>initial?.id||newRequestId()),[type,setType]=useState(initial?.option_id||''),[material,setMaterial]=useState(initial?.material_id||''),
 [title,setTitle]=useState(initial?.title||''),[note,setNote]=useState(editing?initial?.notes||'':''),[date,setDate]=useState(editing?initial?.due_on||'':'');
 const activeTypes=config.options.filter(x=>x.kind==='requirement'),selected=activeTypes.find(x=>x.id===type);
 const label=action==='create'?'Add requirement':action==='update'?'Edit requirement':action==='complete'?'Complete requirement':action==='waive'?'Waive requirement':'Reopen requirement';
 return <ProspectModal title={label} description={editing?r.company_name:initial?.title} close={close} label={label} disabled={editing?!type||!title.trim():!note.trim()} save={async()=>{await opportunityApi.requirement(r.id,{version:r.version,action,requirement_id:id,type_id:type||null,material_id:material||null,title,note,date:date||null});saved();}}>
 {editing&&<><Field label="Requirement type *"><select required value={type} onChange={e=>{setType(e.target.value);if(!title.trim())setTitle(activeTypes.find(t=>t.id===e.target.value)?.name||'');}}><option value="">Select type…</option>{activeTypes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}{initial&&!activeTypes.some(x=>x.id===initial.option_id)&&<option value={initial.option_id}>{initial.option_name} (archived)</option>}</select></Field>
 <Field label="Title *"><input required value={title} maxLength={250} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Obtain signed vendor setup"/></Field>
 <Field label="Material stream (optional)"><select value={material} onChange={e=>setMaterial(e.target.value)}><option value="">Entire opportunity</option>{r.current_qualification.materials.map(m=><option key={m.id} value={m.id}>{m.material||m.grade_name||'Unspecified'} — {m.direction}</option>)}</select></Field></>}
 {(editing||action==='reopen')&&<Field label="Due date (optional)"><input type="date" value={date} min={initial?.due_on&&initial.due_on<etToday()&&action==='update'?initial.due_on:etToday()} onChange={e=>setDate(e.target.value)}/></Field>}
 {editing&&action==='create'&&selected?.delay_days!=null&&!date&&<p className="commercial-muted">Default due in {selected.delay_days} calendar days.</p>}
 <Field label={editing?'Notes':'Resolution note *'}><textarea rows={4} maxLength={2000} required={!editing} value={note} onChange={e=>setNote(e.target.value)}/></Field>
 {!editing&&<p className="commercial-muted">Requirement status changes are audited separately from advances and continuations. Log the associated interaction if applicable.</p>}
 </ProspectModal>;
}
export function QualificationEditor({d,options,close,saved}:{d:Detail;options:TargetOptions;close:()=>void;saved:()=>void}){
 const [q,setQ]=useState(d.record.current_qualification),[exception,setException]=useState(d.record.current_exception),[note,setNote]=useState('');
 return <ProspectModal title="Update commercial estimates" description="The original qualification and each revision are retained." large close={close} disabled={!note.trim()||!ready(q)||gaps(q,options.settings.target_spread).length>0&&!exception.trim()} save={async()=>{await opportunityApi.save(d.record.id,d.record.version,q,exception,note);saved();}}>
 <QualificationFields value={q} change={setQ} options={options} contacts={d.contacts}/>
 <ConversionFields q={q} settings={options.settings} exception={exception} setException={setException}/>
 <Field label="Reason for changes *"><textarea value={note} required maxLength={2000} rows={3} onChange={e=>setNote(e.target.value)}/></Field>
 </ProspectModal>;
}
export function OpportunityContactEditor({d,close,saved}:{d:Detail;close:()=>void;saved:()=>void}){const [c,setC]=useState(blankContact);return <ProspectModal title="Add contact" close={close} disabled={!c.name.trim()} save={async()=>{await opportunityApi.addContact(d.record.id,d.record.version,c);saved();}}><ContactFields value={c} change={setC}/></ProspectModal>;}
