import React, { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, MapPin, Users, Plus, Pencil, History, Globe, Phone, Link2, X, UserCheck, Factory } from 'lucide-react';
import SalesLoader from '../../core/components/SalesLoader';
import SalesModal from '../../core/components/SalesModal';
import { SalesBreadcrumbs } from '../../core/layout/SalesBreadcrumbs';
import { formatMainPhone } from './commercialPhone';
import { commercialApi, CompanyDetail, Account, Direction, Relationship, RelationshipContact, CommercialOptions, Owner, ownerName } from './commercialApi';
import { Badge, Status, Empty, LoadError, RecordEditor, ActionEditor, SelectAction, CompanyEditor, facilityFields, contactFields, notesFields, dateLabel, useRemote } from './commercialShared';

type Tools = { open: (node: React.ReactNode) => void; close: ()=>void; saved: ()=>void };
const Btn = ({children,onClick,disabled=false}: {children:React.ReactNode;onClick:()=>void;disabled?:boolean}) =>
  <button type="button" className="sales-button-secondary commercial-small-button" onClick={onClick} disabled={disabled}>{children}</button>;
function scopeName(d:CompanyDetail,a:Account) { return a.facility_id ? d.facilities.find(f=>f.id===a.facility_id)?.name || 'Facility' : 'Corporate'; }
function nameForContact(d:CompanyDetail,id:string) {return d.contacts.find(c=>c.id===id)?.name || 'Contact';}
function safeWebsite(v:string) {
  try { const u=new URL(v); return ['http:','https:'].includes(u.protocol)?u.href:null; } catch {return null;}
}
function Website({value}:{value:string}) { const href=safeWebsite(value); return value ? <span><Globe size={16}/>{href?<a href={href} target="_blank" rel="noopener noreferrer">{value}</a>:value}</span>:null; }
function PhoneNumber({value}:{value:string}) {return value?<span><Phone size={16}/>{formatMainPhone(value)}</span>:null;}
function Notes({value}:{value:string}) {return value?<p className="commercial-notes">{value}</p>:null;}
function confirmAction(t:Tools,title:string,description:string,run:()=>Promise<unknown>,label='Confirm') {
  t.open(<ActionEditor title={title} description={description} close={t.close} label={label} submit={async()=>{await run();t.saved();}}/>);
}
function sectionTitle(title:string,action?:React.ReactNode) {return <div className="commercial-section-heading"><h2>{title}</h2>{action}</div>;}

function OwnerEditor({d,account,owners,t}:{d:CompanyDetail;account:Account;owners:Owner[];t:Tools}) {
  const current=d.current_ownership.find(o=>o.account_id===account.id);
  const [owner,setOwner]=useState(current && owners.some(o=>o.id===current.owner_user_id)?current.owner_user_id:current?'':'unassigned');
  const [reason,setReason]=useState('');
  return <ActionEditor title="Assign account owner" description="The owner is responsible for both supplier and customer relationships at this scope."
    close={t.close} disabled={!owner} submit={async()=>{await commercialApi.setOwner(account.id,owner==='unassigned'?null:owner,reason);t.saved();}}>
    <div className="commercial-form-grid"><label className="commercial-wide">Owner<select value={owner} onChange={e=>setOwner(e.target.value)} required>
      <option value="">Select owner…</option><option value="unassigned">Unassigned</option>
      {owners.map(o=><option key={o.id} value={o.id}>{ownerName(owners,o.id)}</option>)}</select></label>
      <label className="commercial-wide">Reason for change<textarea value={reason} maxLength={2000} rows={3} onChange={e=>setReason(e.target.value)}/></label></div>
  </ActionEditor>;
}
function OwnerHistory({account,owners,t}:{account:Account;owners:Owner[];t:Tools}) {
  const load=useCallback((signal:AbortSignal)=>commercialApi.ownership(account.id,signal),[account.id]);
  const {data,error,reload}=useRemote(load);
  return <SalesModal title="Ownership history" onClose={t.close} onSubmit={e=>e.preventDefault()} size="large"
    footer={<Btn onClick={t.close}>Close</Btn>}>
    {error?<LoadError message={error} retry={reload}/>:!data?<SalesLoader mode="panel"/>:data.history.length?<div className="commercial-history">
      {data.history.map(o=><article key={o.id}><div><strong>{ownerName(owners,o.owner_user_id)}</strong><Badge tone={o.ended_at?'gray':'green'}>{o.ended_at?'Previous':'Current'}</Badge></div>
        <p>{dateLabel(o.assigned_at)} – {o.ended_at?dateLabel(o.ended_at):'Present'}</p><Notes value={o.assignment_reason}/>{o.end_reason&&<p className="commercial-muted">End reason: {o.end_reason}</p>}</article>)}</div>:<Empty title="No ownership history"/>}
  </SalesModal>;
}
function ContactLinkEditor({d,r,t,existing}:{d:CompanyDetail;r:Relationship;t:Tools;existing?:RelationshipContact}) {
  const [id,setId]=useState(existing?.contact_id || '');
  const [primary,setPrimary]=useState(existing?.is_primary || false);
  const [decision,setDecision]=useState(existing?.is_decision_maker || false);
  const linked=d.relationship_contacts.filter(l=>l.relationship_id===r.id && l.is_active);
  const anotherPrimary=linked.some(l=>l.is_primary && l.contact_id!==id);
  const contacts=d.contacts.filter(c=>c.is_active && !linked.some(l=>l.contact_id===c.id));
  return <ActionEditor title={existing?'Edit contact role':'Add relationship contact'} close={t.close} disabled={!id || (primary&&anotherPrimary)} submit={async()=>{
      await commercialApi.linkContact(r.id,id,{is_active:true,is_primary:primary,is_decision_maker:decision});t.saved();
    }}>
    {existing?<p><strong>{nameForContact(d,id)}</strong></p>:<label className="commercial-form-field">Contact<select value={id} onChange={e=>setId(e.target.value)} required>
      <option value="">Select contact…</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name}{c.job_title?' — '+c.job_title:''}</option>)}
    </select></label>}
    <label className="commercial-check"><input type="checkbox" checked={primary} onChange={e=>setPrimary(e.target.checked)}/>Primary contact</label>
    <label className="commercial-check"><input type="checkbox" checked={decision} onChange={e=>setDecision(e.target.checked)}/>Decision-maker</label>
    {primary&&anotherPrimary&&<p className="commercial-muted">Remove the primary designation from the existing primary contact first.</p>}
  </ActionEditor>;
}
function RelationshipPanel({d,a,direction,options,t,enabled}:{d:CompanyDetail;a:Account;direction:Direction;options:CommercialOptions;t:Tools;enabled:boolean}) {
  const r=d.relationships.find(r=>r.account_id===a.id && r.direction===direction);
  const title=direction==='supplier'?'Supplier':'Customer';
  if(!r) return <section className="commercial-panel commercial-side">
    {sectionTitle(title,<Badge tone={direction==='supplier'?'green':'blue'}>{direction==='supplier'?'Buy':'Sell'}</Badge>)}
    <p className="commercial-muted">No {direction} relationship at this scope.</p>
    <Btn disabled={!enabled} onClick={()=>confirmAction(t,'Create '+direction+' relationship','Establish this commercial relationship for '+scopeName(d,a)+'.',()=>commercialApi.ensureRelationship(a.id,direction),'Create')}><Plus size={17}/>Create relationship</Btn>
  </section>;
  const links=d.relationship_contacts.filter(l=>l.relationship_id===r.id && l.is_active);
  const refs=d.library_supplier_links.filter(l=>l.relationship_id===r.id && l.is_active);
  const canLink=enabled&&r.is_active;
  return <section className="commercial-panel commercial-side">
    {sectionTitle(title,<Status active={r.is_active}/>)}
    <Notes value={r.notes}/>
    <div className="commercial-actions"><Btn onClick={()=>t.open(<RecordEditor title={'Edit '+direction+' relationship'} fields={notesFields} initial={r} save={v=>commercialApi.editRelationship(r.id,v)} close={t.close} saved={t.saved}/>)}><Pencil size={15}/>Edit relationship</Btn></div>
    <div className="commercial-subheading"><h3>Relationship contacts</h3><Btn disabled={!canLink} onClick={()=>t.open(<ContactLinkEditor d={d} r={r} t={t}/>)}><Plus size={16}/>Add</Btn></div>
    {!links.length&&<p className="commercial-muted">No contacts linked.</p>}
    {links.map(l=><div className="commercial-link-row" key={l.contact_id}><div><strong>{nameForContact(d,l.contact_id)}</strong><div className="commercial-badges">{l.is_primary&&<Badge tone="blue">Primary</Badge>}{l.is_decision_maker&&<Badge tone="green">Decision-maker</Badge>}</div></div>
      <div className="commercial-actions"><Btn disabled={!canLink || !d.contacts.find(c=>c.id===l.contact_id)?.is_active} onClick={()=>t.open(<ContactLinkEditor d={d} r={r} t={t} existing={l}/>)}><Pencil size={14}/>Edit</Btn>
      <Btn onClick={()=>confirmAction(t,'Unlink contact','The contact stays in the company directory.',()=>commercialApi.linkContact(r.id,l.contact_id,{is_active:false,is_primary:false,is_decision_maker:false}),'Unlink')}><X size={14}/>Unlink</Btn></div></div>)}
    {direction==='supplier'&&<><div className="commercial-subheading"><h3>Supplier library references</h3>
      <Btn disabled={!canLink} onClick={()=>t.open(<SelectAction title="Link supplier library record" fieldLabel="Supplier" choices={options.library_suppliers.filter(s=>s.is_active&&!refs.some(l=>l.supplier_id===s.id)).map(s=>({value:s.id,label:[s.name,s.city,s.state].filter(Boolean).join(' · ')}))} close={t.close} submit={async id=>{await commercialApi.linkLibrarySupplier(r.id,id,true);t.saved();}}/>)}><Plus size={16}/>Link</Btn></div>
      {!refs.length&&<p className="commercial-muted">No supplier library records linked.</p>}
      {refs.map(l=><div className="commercial-link-row" key={l.supplier_id}><strong>{options.library_suppliers.find(s=>s.id===l.supplier_id)?.name || 'Library supplier'}</strong><Btn onClick={()=>confirmAction(t,'Unlink supplier reference','The original supplier library record will be retained.',()=>commercialApi.linkLibrarySupplier(r.id,l.supplier_id,false),'Unlink')}><X size={14}/>Unlink</Btn></div>)}</>}
  </section>;
}
function ScopePanel({d,a,owners,options,t}:{d:CompanyDetail;a:Account;owners:Owner[];options:CommercialOptions;t:Tools}) {
  const owner=d.current_ownership.find(o=>o.account_id===a.id);
  const enabled=d.company.is_active&&a.is_active&&(!a.facility_id||!!d.facilities.find(f=>f.id===a.facility_id)?.is_active);
  const processes=d.account_processes.filter(p=>p.account_id===a.id&&p.is_active);
  return <>
    <section className="commercial-panel">
      {sectionTitle(scopeName(d,a)+' account',<Status active={a.is_active}/>)}
      <div className="commercial-account-owner"><div><span className="commercial-muted">Relationship owner</span><strong><UserCheck size={20}/>{ownerName(owners,owner?.owner_user_id)}</strong></div>
        <div className="commercial-actions"><Btn disabled={!enabled} onClick={()=>t.open(<OwnerEditor d={d} account={a} owners={owners} t={t}/>)}>Assign owner</Btn><Btn onClick={()=>t.open(<OwnerHistory account={a} owners={owners} t={t}/>)}><History size={16}/>History</Btn>
        <Btn onClick={()=>t.open(<RecordEditor title="Edit account" initial={a} fields={notesFields} save={v=>commercialApi.editAccount(a.id,v)} close={t.close} saved={t.saved}/>)}><Pencil size={16}/>Edit account</Btn></div></div>
      {!enabled&&<p className="commercial-muted">This scope or its parent is archived. Restore the records before adding new commercial activity.</p>}
      <Notes value={a.notes}/>
    </section>
    <div className="commercial-two-columns">{(['supplier','customer'] as Direction[]).map(direction=><RelationshipPanel key={direction} d={d} a={a} direction={direction} options={options} t={t} enabled={enabled}/>)}</div>
    <section className="commercial-panel">
      {sectionTitle('Manufacturing processes',<Btn disabled={!enabled} onClick={()=>t.open(<SelectAction title="Link manufacturing process" fieldLabel="Process" choices={options.processes.filter(p=>p.is_active&&!processes.some(l=>l.process_id===p.id)).map(p=>({value:p.id,label:p.name}))} close={t.close} submit={async id=>{await commercialApi.linkProcess(a.id,id,true);t.saved();}}/>)}><Plus size={16}/>Link process</Btn>)}
      {!processes.length&&<p className="commercial-muted">No manufacturing processes linked to this scope.</p>}
      {processes.map(l=><div className="commercial-link-row" key={l.process_id}><div><strong><Factory size={16}/> {options.processes.find(p=>p.id===l.process_id)?.name || 'Manufacturing process'}</strong><Notes value={l.notes}/></div>
        <Btn onClick={()=>confirmAction(t,'Unlink process','The manufacturing library record will be retained.',()=>commercialApi.linkProcess(a.id,l.process_id,false,l.notes),'Unlink')}><X size={14}/>Unlink</Btn></div>)}
    </section>
  </>;
}
function Facilities({d,t,selectScope}:{d:CompanyDetail;t:Tools;selectScope:(id:string)=>void}) {
  const add=()=>t.open(<RecordEditor title="Add facility" fields={facilityFields} duplicates save={v=>commercialApi.createFacility(d.company.id,v)} close={t.close} saved={t.saved}/>);
  return <section className="commercial-panel">
    {sectionTitle('Facilities',<Btn disabled={!d.company.is_active} onClick={add}><Plus size={17}/>Add facility</Btn>)}
    {!d.facilities.length?<Empty title="No facilities yet" message="Create a plant or other operating location."/>:<div className="commercial-record-grid">
      {d.facilities.map(f=>{
        const account=d.accounts.find(a=>a.facility_id===f.id);
        return <article className="commercial-record" key={f.id}><div className="commercial-record-heading"><h3><MapPin size={18}/>{f.name}</h3><Status active={f.is_active}/></div>
          <p className="commercial-address">{[f.address_line_1,f.address_line_2,[f.city,f.state_region,f.postal_code].filter(Boolean).join(' '),f.country_code].filter(Boolean).join(' · ')}</p>
          <div className="commercial-contact-details"><PhoneNumber value={f.main_phone}/><Website value={f.website}/></div><Notes value={f.notes}/>
          <div className="commercial-actions"><Btn onClick={()=>t.open(<RecordEditor title="Edit facility" fields={facilityFields} duplicates initial={f} save={v=>commercialApi.editFacility(f.id,v)} close={t.close} saved={t.saved}/>)}><Pencil size={15}/>Edit</Btn>
            {account?<Btn onClick={()=>selectScope(account.id)}>Open account</Btn>:<Btn disabled={!d.company.is_active||!f.is_active} onClick={()=>confirmAction(t,'Create facility account','Create a commercial account for '+f.name+'.',async()=>{const result=await commercialApi.ensureAccount(d.company.id,f.id);selectScope(result.id);},'Create')}>Create account</Btn>}</div></article>;
      })}
    </div>}
  </section>;
}
function Contacts({d,t}:{d:CompanyDetail;t:Tools}) {
  return <section className="commercial-panel">{sectionTitle('Contacts',<Btn disabled={!d.company.is_active} onClick={()=>t.open(<RecordEditor title="Add contact" fields={contactFields} save={v=>commercialApi.createContact(d.company.id,v)} close={t.close} saved={t.saved}/>)}><Plus size={17}/>Add contact</Btn>)}
    {!d.contacts.length?<Empty title="No contacts yet" message="Add decision-makers and other contacts."/>:<div className="commercial-record-grid">
      {d.contacts.map(c=>{
        const links=d.contact_facilities.filter(l=>l.contact_id===c.id&&l.is_active);
        return <article className="commercial-record" key={c.id}><div className="commercial-record-heading"><h3><Users size={18}/>{c.name}</h3><Status active={c.is_active}/></div>
          <p className="commercial-muted">{c.job_title || 'Title not specified'}</p>
          <div className="commercial-contact-details">{c.email&&<span>{c.email}</span>}<PhoneNumber value={[c.direct_phone,c.phone_extension?'ext '+c.phone_extension:''].filter(Boolean).join(' ')}/><PhoneNumber value={c.mobile_phone}/></div>
          <Notes value={c.notes}/><div className="commercial-subheading"><h3>Facilities</h3><Btn disabled={!d.company.is_active||!c.is_active} onClick={()=>t.open(<SelectAction title="Link contact to facility" fieldLabel="Facility" choices={d.facilities.filter(f=>f.is_active&&!links.some(l=>l.facility_id===f.id)).map(f=>({value:f.id,label:f.name}))} close={t.close} submit={async id=>{await commercialApi.linkFacility(c.id,id,true);t.saved();}}/>)}><Link2 size={15}/>Link</Btn></div>
          {!links.length&&<p className="commercial-muted">No facility associations.</p>}
          {links.map(l=><div className="commercial-link-row" key={l.facility_id}><span>{d.facilities.find(f=>f.id===l.facility_id)?.name || 'Facility'}</span><Btn onClick={()=>confirmAction(t,'Unlink facility','The contact and facility records will be retained.',()=>commercialApi.linkFacility(c.id,l.facility_id,false),'Unlink')}><X size={14}/>Unlink</Btn></div>)}
          <div className="commercial-actions"><Btn onClick={()=>t.open(<RecordEditor title="Edit contact" fields={contactFields} initial={c} save={v=>commercialApi.editContact(c.id,v)} close={t.close} saved={t.saved}/>)}><Pencil size={15}/>Edit contact</Btn></div>
        </article>;
      })}
    </div>}
  </section>;
}
export default function CompanyWorkspace({id}:{id:string}) {
  const [params,setParams]=useSearchParams();
  const tab=params.get('tab')==='facilities'?'facilities':params.get('tab')==='contacts'?'contacts':'commercial';
  const load=useCallback(async(signal:AbortSignal)=>{
    const [detail,owners,options]=await Promise.all([commercialApi.company(id,signal),commercialApi.owners(signal),commercialApi.options(signal)]);
    return {detail,owners,options};
  },[id]);
  const {data,error,reload}=useRemote(load);
  const [modal,setModal]=useState<React.ReactNode>(null);
  const close=()=>setModal(null);
  const t:Tools={open:setModal,close,saved:()=>{close();reload();}};
  if(error) return <LoadError message={error} retry={reload}/>;
  if(!data) return <SalesLoader/>;
  const {detail:d,owners,options}=data;
  const c=d.company;
  const selected=d.accounts.find(a=>a.id===params.get('scope')) || d.accounts.find(a=>a.facility_id===null) || d.accounts[0];
  const selectScope=(scope:string)=>setParams({tab:'commercial',scope});
  const setTab=(next:string)=>setParams({tab:next,...(selected?{scope:selected.id}:{})});
  const choices=[...(!d.accounts.some(a=>a.facility_id===null)?[{value:'corporate',label:'Corporate (company-wide)'}]:[]),
    ...d.facilities.filter(f=>f.is_active&&!d.accounts.some(a=>a.facility_id===f.id)).map(f=>({value:f.id,label:f.name}))];
  const addScope=()=>t.open(<SelectAction title="Create commercial account" description="Use separate corporate and facility accounts when commercial relationships need different ownership." fieldLabel="Account scope" choices={choices} close={close}
    submit={async value=>{const a=await commercialApi.ensureAccount(c.id,value==='corporate'?null:value);selectScope(a.id);t.saved();}} label="Create"/>);
  return <div className="commercial-page">
    <SalesBreadcrumbs items={[{label:'Accounts',to:'/sales/accounts'},{label:c.name}]}/>
    <header className="commercial-heading"><div><div className="commercial-title-line"><h1>{c.name}</h1><Status active={c.is_active}/></div><p>{c.industry || 'Industry not specified'}</p></div>
      <button className="sales-button-secondary" onClick={()=>t.open(<CompanyEditor title="Edit company" initial={c} save={v=>commercialApi.editCompany(c.id,v)} close={close} saved={t.saved}/>)}><Pencil size={16}/>Edit company</button></header>
    <section className="commercial-panel commercial-company-overview">
      <div className="commercial-contact-details"><Building2 size={20}/><Website value={c.website}/><PhoneNumber value={c.main_phone}/>{!c.website&&!c.main_phone&&<span className="commercial-muted">No company contact information yet.</span>}</div><Notes value={c.notes}/>
    </section>
    <nav className="commercial-tabs" aria-label="Company sections">{[{id:'commercial',label:'Commercial accounts',count:d.accounts.length},{id:'facilities',label:'Facilities',count:d.facilities.length},{id:'contacts',label:'Contacts',count:d.contacts.length}].map(x=><button key={x.id} type="button" aria-current={tab===x.id?'page':undefined} className={tab===x.id?'active':''} onClick={()=>setTab(x.id)}>{x.label}<span>{x.count}</span></button>)}</nav>
    {tab==='commercial'?<>
      <div className="commercial-toolbar commercial-scope-toolbar">
        <label className="commercial-scope-label">Account scope <select value={selected?.id || ''} onChange={e=>selectScope(e.target.value)} disabled={!d.accounts.length}>
          {!d.accounts.length&&<option value="">No accounts</option>}
          {d.accounts.map(a=><option key={a.id} value={a.id}>{scopeName(d,a)}{a.is_active?'':' (archived)'}</option>)}</select></label>
        <button className="sales-button-primary" disabled={!c.is_active||!choices.length} onClick={addScope}><Plus size={18}/>Create account</button>
      </div>
      {selected?<ScopePanel key={selected.id} d={d} a={selected} owners={owners} options={options} t={t}/>:<Empty title="No commercial accounts yet" message="Create a corporate or facility-level account to manage ownership, supplier and customer relationships."/>}
    </>:tab==='facilities'?<Facilities d={d} t={t} selectScope={selectScope}/>:<Contacts d={d} t={t}/>}
    {modal}
  </div>;
}
