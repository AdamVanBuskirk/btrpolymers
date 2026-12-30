import LegacyProspectSnapshot from '../LegacyProspectSnapshot';
import React,{useCallback,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {Pencil,Plus,History,Phone,MapPin,ArrowRight,Building2} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import {ActionEditor,Empty,LoadError,dateLabel,useRemote} from '../commercialShared';
import {formatMainPhone} from '../commercialPhone';
import {leadsApi,statuses,calendarDate,scopeLabel,locationLabel,userName} from './leadApi';
import type {LeadOptions,LeadRow,LeadMeta,LeadStatus,Transition} from './leadApi';
import {MetaFields,LeadBadge,PriorityBadge,DirectionBadges,BDRSelect} from './leadShared';
import LeadProjectPanel from '../handoffs/LeadProjectPanel';

type EditProps={lead:LeadRow;options:LeadOptions;close:()=>void;saved:()=>void};
function EditLead({lead,close,saved}:EditProps) {
  const [meta,setMeta]=useState<LeadMeta>({supplier_interest:lead.supplier_interest,customer_interest:lead.customer_interest,priority:lead.priority,notes:lead.notes});
  return <ActionEditor title="Edit lead" close={close} disabled={!meta.supplier_interest&&!meta.customer_interest} submit={async()=>{await leadsApi.edit(lead.id,lead.version,meta);saved();}}>
    <MetaFields value={meta} onChange={setMeta}/>
  </ActionEditor>;
}
function StatusEditor({lead,options,close,saved}:EditProps) {
  const allowed=(Object.keys(statuses) as LeadStatus[]).filter(s=>(
    s!=='handed_off'&&s!=='ae_owned'&&
    (lead.status!=='disqualified'||s==='available'||s==='disqualified')&&
    (lead.scope_active||s==='on_hold'||s==='disqualified')
  ));
  const [status,setStatus]=useState<LeadStatus>(allowed.includes(lead.status)?lead.status:allowed[0]);
  const [bdr,setBDR]=useState(lead.assigned_bdr_id&&options.bdrs.some(b=>b.id===lead.assigned_bdr_id)?lead.assigned_bdr_id:'');
  const [reason,setReason]=useState(lead.reason_id||'');
  const [note,setNote]=useState(lead.status==='on_hold'||lead.status==='disqualified'?lead.status_note:'');
  const [reviewMode,setReviewMode]=useState<'default'|'none'|'custom'>(lead.status==='on_hold'?(lead.review_on?'custom':'none'):'default');
  const [date,setDate]=useState(lead.review_on||'');
  const reasons=options.reasons.filter(r=>r.disposition===status&&(r.is_active||r.id===lead.reason_id));
  const needsReason=status==='on_hold'||status==='disqualified';
  const chosenReason=reasons.find(r=>r.id===reason);
  const disabled=(status==='assigned'&&!bdr)||(needsReason&&!chosenReason)||(status==='on_hold'&&reviewMode==='custom'&&!date)||(lead.status==='disqualified'&&status==='available'&&!note.trim());
  return <ActionEditor title="Manage lead status" description={scopeLabel(lead)} close={close} label="Save status" disabled={disabled}
    submit={async()=>{
      const update:Transition={version:lead.version,status,assigned_bdr_id:status==='assigned'?bdr:null,reason_id:needsReason?reason:null,note};
      if(status==='on_hold'&&reviewMode!=='default')update.review_on=reviewMode==='custom'?date:null;
      await leadsApi.transition(lead.id,update);saved();
    }}>
    <label className="commercial-form-field">Status<select value={status} onChange={e=>{setStatus(e.target.value as LeadStatus);setReason('');setNote('');setReviewMode('default');setDate('');}}>{allowed.map(s=><option value={s} key={s}>{statuses[s]}</option>)}</select></label>
    {status==='assigned'&&<BDRSelect options={options} value={bdr} onChange={setBDR}/>}
    {needsReason&&<label className="commercial-form-field">Reason<select required value={reason} onChange={e=>setReason(e.target.value)}><option value="">Select reason…</option>{reasons.map(r=><option key={r.id} value={r.id}>{r.name}{!r.is_active?' (archived)':''}</option>)}</select></label>}
    {status==='on_hold'&&<div className="commercial-form-grid"><label className="commercial-wide">Review schedule<select value={reviewMode} onChange={e=>setReviewMode(e.target.value as 'default'|'none'|'custom')}><option value="default">Use reason default{chosenReason?.default_review_days?' ('+chosenReason.default_review_days+' days)':' (no date)'}</option><option value="none">No scheduled date</option><option value="custom">Choose date</option></select></label>
      {reviewMode==='custom'&&<label className="commercial-wide">Review on<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>}</div>}
    <label className="commercial-form-field">{lead.status==='disqualified'&&status==='available'?'Reason for reopening (required)':'Note (optional)'}<textarea className="lead-textarea" maxLength={2000} rows={4} value={note} onChange={e=>setNote(e.target.value)}/></label>
    {status==='available'&&lead.status==='assigned'&&<p className="commercial-muted">This releases the lead from its current BDR back into the available pool.</p>}
    {status==='disqualified'&&<p className="commercial-muted">Disqualification closes active prospecting. Reopening requires a reason.</p>}
  </ActionEditor>;
}
function OriginEditor({lead,options,close,saved}:EditProps) {
  const [source,setSource]=useState('');
  const [reference,setReference]=useState('');
  return <ActionEditor title="Add source" close={close} disabled={!source} submit={async()=>{await leadsApi.addOrigin(lead.id,source,reference);saved();}}>
    <label className="commercial-form-field">Source<select required value={source} onChange={e=>setSource(e.target.value)}><option value="">Select source…</option>{options.sources.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="commercial-form-field">Reference (optional)<textarea className="lead-textarea" rows={3} maxLength={2000} value={reference} onChange={e=>setReference(e.target.value)}/></label>
  </ActionEditor>;
}
function LeadRecord({id,options}:{id:string;options:LeadOptions}) {
  const {access}=useCommercialAccess();
  const load=useCallback((signal:AbortSignal)=>leadsApi.detail(id,signal),[id]);
  const {data,error,reload}=useRemote(load);
  const [modal,setModal]=useState<'edit'|'status'|'origin'|null>(null);
  const close=()=>setModal(null);
  const saved=()=>{close();reload();};
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!data)return <SalesLoader/>;
  const {lead,origins,assignments,events,users}=data;
  const reasonName=(id:string|null)=>id?options.reasons.find(r=>r.id===id)?.name||'Historical reason':'—';
  const props={lead,options,close,saved};
  return <div className="commercial-page lead-page">
    <SalesBreadcrumbs items={[{label:'Leads',to:'/sales/leads'},{label:lead.company_name}]}/>
    <header className="commercial-heading"><div><div className="commercial-title-line"><h1>{lead.company_name}</h1><LeadBadge status={lead.status}/></div><p>{[lead.facility_name||'Corporate',locationLabel(lead),lead.industry].filter(Boolean).join(' · ')}</p></div><div className="commercial-actions">
      {access?.can_manage_accounts&&<Link className="sales-button-secondary" to={'/sales/accounts/'+lead.company_id}><Building2 size={16}/>Company profile</Link>}
      <button type="button" className="sales-button-secondary" onClick={()=>setModal('edit')}><Pencil size={16}/>Edit lead</button>
      {lead.status!=='handed_off'&&lead.status!=='ae_owned'&&<button type="button" className="sales-button-primary" onClick={()=>setModal('status')}>Manage status</button>}
    </div></header>
    {lead.status==='ae_owned'&&<div className="lead-alert">Claimed through direct AE intake. This lead is no longer in the BDR pool.</div>}{lead.status==='handed_off'&&<div className="lead-alert">Transferred to AE. This lead cannot be reassigned through the prospecting pool.</div>}
    {!lead.scope_active&&<div className="lead-alert">The company, facility or account is archived. Reactivate its scope before assigning it for prospecting.</div>}
    {lead.status==='assigned'&&!lead.assigned_bdr_eligible&&<div className="lead-alert">The assigned BDR is no longer eligible. Reassign this lead or place it on hold.</div>}
    <div className="lead-detail-metrics"><div><small>BDR</small><strong>{lead.assigned_bdr_name||'Unassigned'}</strong></div><div><small>Priority</small><PriorityBadge priority={lead.priority}/></div><div><small>Review on</small><strong className={lead.review_due?'lead-warn':''}>{calendarDate(lead.review_on)}</strong></div><div><small>Created</small><strong>{dateLabel(lead.created_at)}</strong></div></div>
    {data.legacy_snapshot&&<LegacyProspectSnapshot snapshot={data.legacy_snapshot}/>}
    <div className="commercial-two-columns">
      <section className="commercial-panel"><div className="commercial-section-heading"><h2>Commercial details</h2><DirectionBadges lead={lead}/></div>
        <div className="commercial-contact-details">{lead.main_phone&&<span><Phone size={16}/>{formatMainPhone(lead.main_phone)}</span>}{lead.address_line_1&&<span><MapPin size={16}/>{[lead.address_line_1,lead.address_line_2,locationLabel(lead),lead.postal_code].filter(Boolean).join(' · ')}</span>}</div>
        {lead.company_website&&<p className="commercial-muted">{lead.company_website}</p>}
        {lead.process_ids.length>0&&<p><strong>Manufacturing:</strong> {lead.process_ids.map(id=>options.processes.find(p=>p.id===id)?.name||'Unknown process').join(', ')}</p>}
        <LeadProjectPanel lead={lead} onChanged={reload}/>
        <h3 className="lead-small-heading">Notes</h3><p className="commercial-notes">{lead.notes||'No notes entered.'}</p>
        {lead.reason_id&&<><h3 className="lead-small-heading">Disposition</h3><p><strong>{reasonName(lead.reason_id)}</strong></p>{lead.status_note&&<p className="commercial-notes">{lead.status_note}</p>}</>}
      </section>
      <section className="commercial-panel"><div className="commercial-section-heading"><h2>Lead sources</h2><button className="sales-button-secondary commercial-small-button" type="button" onClick={()=>setModal('origin')}><Plus size={16}/>Add source</button></div>
        {!origins.length?<p className="commercial-muted">No source recorded.</p>:<div className="commercial-history">{origins.map(o=><article key={o.id}><div><strong>{options.sources.find(s=>s.id===o.source_id)?.name||'Historical source'}</strong><small className="commercial-muted">{dateLabel(o.created_at)}</small></div>{o.source_reference&&<p>{o.source_reference}</p>}{o.external_key&&<p className="commercial-muted">Source key: {o.external_key}</p>}<p className="commercial-muted">Added by {userName(users,o.created_by)}</p></article>)}</div>}
      </section>
    </div>
    <div className="commercial-two-columns">
      <section className="commercial-panel"><div className="commercial-section-heading"><h2>BDR assignment history</h2><History size={18}/></div>
        {assignments.length===0?<Empty title="No previous assignments"/>:<div className="commercial-history">{assignments.map(a=><article key={a.id}><div><strong>{userName(users,a.bdr_user_id)}</strong><span className="commercial-muted">{a.ended_at?'Released':'Current'}</span></div>
          <p>{dateLabel(a.assigned_at)} – {a.ended_at?dateLabel(a.ended_at):'Present'}</p><p className="commercial-muted">Assigned by {userName(users,a.assigned_by)}</p>{a.assignment_note&&<p>{a.assignment_note}</p>}
          {a.ended_at&&<p className="commercial-muted">Ended by {userName(users,a.ended_by)}{a.end_note?' · '+a.end_note:''}</p>}</article>)}</div>}
      </section>
      <section className="commercial-panel"><div className="commercial-section-heading"><h2>Status history</h2><History size={18}/></div>
        {events.length===0?<Empty title="No status history"/>:<div className="commercial-history">{events.map(e=><article key={e.id}><div><div className="commercial-badges">{e.previous_status&&<><LeadBadge status={e.previous_status}/><ArrowRight size={15}/></>}<LeadBadge status={e.new_status}/></div><small className="commercial-muted">{dateLabel(e.occurred_at)}</small></div>
          <p className="commercial-muted">{e.event_type==='created'?'Created':'Updated'} by {userName(users,e.actor_user_id)}</p>{e.new_reason_id&&<p>{reasonName(e.new_reason_id)}</p>}
          {e.new_review_on&&<p>Review: {calendarDate(e.new_review_on)}</p>}{e.note&&<p>{e.note}</p>}</article>)}</div>}
      </section>
    </div>
    {modal==='edit'&&<EditLead {...props}/>}
    {modal==='status'&&<StatusEditor {...props}/>}
    {modal==='origin'&&<OriginEditor {...props}/>}
  </div>;
}
export default function LeadDetail({options}:{options:LeadOptions}) {
  const {leadId}=useParams();
  return leadId?<LeadRecord key={leadId} id={leadId} options={options}/>:<Empty title="Lead not found"/>;
}
