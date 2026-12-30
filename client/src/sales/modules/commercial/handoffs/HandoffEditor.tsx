import React,{useCallback,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {AlertCircle,ArrowRight,CheckCircle2} from 'lucide-react';
import {ProspectModal} from '../prospects/ProspectEditors';
import {newRequestId} from '../prospects/prospectApi';
import type {Detail} from '../prospects/prospectApi';
import SalesLoader from '../../../core/components/SalesLoader';
import {LoadError,useRemote} from '../commercialShared';
import {handoffApi,projectRouteLabels} from './handoffApi';
import './handoffs.scss';
export default function HandoffEditor({detail,close}:{detail:Detail;close:()=>void}){
 const navigate=useNavigate(),row=detail.prospect,q=detail.qualification;
 const load=useCallback((signal:AbortSignal)=>handoffApi.intake(row.id,signal),[row.id]);
 const result=useRemote(load);
 const [requestId]=useState(newRequestId);
 const [tier,setTier]=useState(''),[warm,setWarm]=useState(false),[appointment,setAppointment]=useState(false);
 const [appointmentDetails,setAppointmentDetails]=useState(''),[notes,setNotes]=useState(''),[exception,setException]=useState('');
 const hasDecisionMaker=!!q?.decision_maker_id&&detail.contacts.some(c=>c.id===q?.decision_maker_id);
 const hasMaterial=!!q?.materials.length&&q.materials.every(m=>!!(m.material?.trim()||m.grade_id)&&!!m.load_frequency?.trim()&&Number(m.average_load_lbs)>0);
 const complete=hasDecisionMaker&&hasMaterial,needsException=!complete||!warm&&!appointment;
 const selected=result.data?.tiers.find(t=>t.id===tier);
 const disabled=!selected||appointment&&!appointmentDetails.trim()||needsException&&!exception.trim();
 return <ProspectModal title="Transfer to AE" description={row.company_name+' · '+(row.facility_name||'Corporate')} close={close} large label="Transfer ownership" disabled={disabled}
  save={async()=>{const receipt=await handoffApi.submit(row.id,{request_id:requestId,assignment_id:row.assignment_id,lead_version:row.version,
   qualification_revision:q?.revision||0,tier_id:tier,warm_transfer:warm,appointment_set:appointment,
   appointment_details:appointment?appointmentDetails.trim():'',notes:notes.trim(),exception_reason:exception.trim()});
   navigate('/sales/prospects/handoffs/'+receipt.id+'?scope=sent',{replace:true});}}>
  {result.error?<LoadError message={result.error} retry={result.reload}/>:!result.data?<SalesLoader mode="panel"/>:<>
   <div className="handoff-checks"><div className={hasDecisionMaker?'complete':'incomplete'}>{hasDecisionMaker?<CheckCircle2 size={19}/>:<AlertCircle size={19}/>}Decision-maker identified</div><div className={hasMaterial?'complete':'incomplete'}>{hasMaterial?<CheckCircle2 size={19}/>:<AlertCircle size={19}/>}Material, load frequency and average weight</div></div>
   <label className="commercial-form-field">Prospect quality *<select required value={tier} onChange={e=>setTier(e.target.value)}><option value="">Select quality tier…</option>{result.data.tiers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   {selected?.description&&<p className="commercial-muted">{selected.description}</p>}
   {!result.data.tiers.length&&<p className="prospect-form-note">No active quality tiers are configured. Contact an administrator.</p>}
   <div className="handoff-route-note"><ArrowRight size={18}/><div><strong>{result.data.project?result.data.project.name:'Standard routing'}</strong><p>{result.data.project?projectRouteLabels[result.data.project.route_mode]:'Tiered round robin'} · Existing account ownership takes priority.</p>{result.data.project&&!result.data.project.is_active&&<p>Project archived; leadership must review the route unless an existing owner applies.</p>}</div></div>
   <div className="commercial-form-grid">
    <label className="commercial-check commercial-wide"><input type="checkbox" checked={warm} onChange={e=>setWarm(e.target.checked)}/>Warm transferred to AE</label>
    <label className="commercial-check commercial-wide"><input type="checkbox" checked={appointment} onChange={e=>setAppointment(e.target.checked)}/>Appointment set with AE</label>
    {appointment&&<label className="commercial-wide">Appointment date / time / details *<input required value={appointmentDetails} maxLength={1000} onChange={e=>setAppointmentDetails(e.target.value)} placeholder="e.g. Jan 6, 10:30 AM ET, phone"/></label>}
    <label className="commercial-wide">Handoff notes<textarea rows={4} maxLength={10000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="What should the receiving AE know?"/></label>
    {needsException&&<label className="commercial-wide">Exception reason *<textarea rows={3} required maxLength={2000} value={exception} onChange={e=>setException(e.target.value)} placeholder="Explain why the handoff should occur before standard qualification or transfer milestones are complete."/></label>}
   </div>
   <p className="prospect-form-note">Once transferred, this prospect leaves your call queue immediately. The receiving owner decides whether to create a target. Your activity and qualification history is retained.</p>
  </>}
 </ProspectModal>;
}
