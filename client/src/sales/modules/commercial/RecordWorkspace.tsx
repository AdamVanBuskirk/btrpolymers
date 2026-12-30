import React,{useRef} from 'react';
import {Calendar,ChevronDown,Mail,Phone,User} from 'lucide-react';
import {formatMainPhone} from './commercialPhone';
import {activeRecordTab,contactEmailUri,contactPhoneUri,followupLabel,followupTone} from './recordWorkspaceUtils';
import type {RecordTone} from './recordWorkspaceUtils';
import './record-workspace.scss';

export interface RecordTab<T extends string>{id:T;label:string;icon?:React.ReactNode;count?:number;attention?:boolean}
export function RecordTabs<T extends string>({tabs,current,onChange}:{tabs:RecordTab<T>[];current:T;onChange:(v:T)=>void}){
 const active=activeRecordTab(current,tabs,tabs[0].id);
 return <nav className="rw-tabs" aria-label="Record sections"><div role="group" aria-label="Record section">{tabs.map(t=><button type="button" key={t.id} aria-pressed={active===t.id} onClick={()=>onChange(t.id)}>
  {t.icon}<span>{t.label}</span>{t.count!==undefined&&<span className={'rw-tab-count'+(t.attention?' rw-tab-attention':'')}>{t.count.toLocaleString()}</span>}
 </button>)}</div></nav>;
}
export interface RecordFact{label:string;value:React.ReactNode;detail?:React.ReactNode;tone?:RecordTone}
export function RecordFacts({facts}:{facts:RecordFact[]}){
 return <div className="rw-facts">{facts.map(f=><article key={f.label} className={'rw-fact rw-tone-'+(f.tone||'neutral')}><span>{f.label}</span><strong>{f.value}</strong>{f.detail&&<small>{f.detail}</small>}</article>)}</div>;
}
export function RecordFollowup({value,due,scheduled,onSchedule,label='Next follow-up'}:{value:string;due:string;scheduled:boolean;onSchedule?:()=>void;label?:string}){
 return <div className={'rw-followup rw-tone-'+followupTone(due)}><Calendar size={21}/><div><span>{label}</span><strong>{value}</strong><small>{followupLabel(due,scheduled)}</small></div>{onSchedule&&<button type="button" className="sales-button-secondary" onClick={onSchedule}>Schedule</button>}</div>;
}
type ContactLike={name:string;job_title?:string|null;email?:string|null;direct_phone?:string|null;phone_extension?:string|null;mobile_phone?:string|null};
export function ContactMethods({contact,mainPhone}:{contact?:ContactLike|null;mainPhone?:string|null}){
 const phones:{label:string;value:string;extension?:string|null}[]=[];
 if(contact?.direct_phone)phones.push({label:'Direct',value:contact.direct_phone,extension:contact.phone_extension});
 if(contact?.mobile_phone&&contact.mobile_phone!==contact.direct_phone)phones.push({label:'Mobile',value:contact.mobile_phone});
 if(mainPhone&&!phones.some(p=>p.value===mainPhone))phones.push({label:'Main',value:mainPhone});
 const email=contact?.email||'',mail=contactEmailUri(email);
 if(!phones.length&&!email)return <span className="rw-contact-empty">No phone or email recorded</span>;
 return <div className="rw-contact-methods">{phones.map(p=>{const href=contactPhoneUri(p.value),label=formatMainPhone(p.value)+(p.extension?' ext. '+p.extension:'');return <span key={p.label} className="rw-contact-method"><Phone size={14}/><small>{p.label}</small>{href?<a href={href}>{label}</a>:<span>{label}</span>}</span>;})}
 {email&&<span className="rw-contact-method"><Mail size={14}/>{mail?<a href={mail}>{email}</a>:<span>{email}</span>}</span>}</div>;
}
export function PrimaryContact({contact,mainPhone,onContacts}:{contact?:ContactLike|null;mainPhone?:string|null;onContacts?:()=>void}){
 return <div className="rw-primary-contact"><div className="rw-person"><span className="rw-avatar"><User size={20}/></span><div><span>Decision-maker</span><strong>{contact?.name||'Not identified / unavailable'}</strong>{contact?.job_title&&<small>{contact.job_title}</small>}</div></div><ContactMethods contact={contact} mainPhone={mainPhone}/>{onContacts&&<button className="sales-button-secondary" type="button" onClick={onContacts}>Contacts</button>}</div>;
}
export function RecordContactList({contacts,decisionId,add}:{contacts:(ContactLike&{id:string})[];decisionId?:string|null;add?:()=>void}){
 return <section className="commercial-panel rw-contact-panel"><div className="commercial-section-heading"><h2>Contacts ({contacts.length})</h2>{add&&<button type="button" className="sales-button-secondary" onClick={add}>Add contact</button>}</div>
 {contacts.length?<div className="rw-contacts-grid">{contacts.map(c=>{const decision=c.id===decisionId;return <article key={c.id} className={'rw-contact-card'+(decision?' is-decision':'')}><div className="rw-person"><span className="rw-avatar"><User size={18}/></span><div><strong>{c.name}</strong>{c.job_title&&<small>{c.job_title}</small>}</div>{decision&&<span className="rw-decision-pill">Decision-maker</span>}</div><ContactMethods contact={c}/></article>;})}</div>:<p className="commercial-muted">No contacts recorded.</p>}
 </section>;
}
export function MoreActions({children,label='More actions'}:{children:React.ReactNode;label?:string}){
 const ref=useRef<HTMLDetailsElement>(null);
 return <details className="rw-more" ref={ref}><summary>{label}<ChevronDown size={15}/></summary><div className="rw-more-items" onClick={e=>{if(typeof (e.target as Element).closest==='function'&&(e.target as Element).closest('button,a')&&ref.current){const summary=ref.current.querySelector('summary');ref.current.open=false;summary?.focus();}}}>{children}</div></details>;
}
export function ActivityHint({title,children,tone='blue'}:{title:string;children?:React.ReactNode;tone?:RecordTone}){
 return <div className={'rw-activity-hint rw-tone-'+tone}><strong>{title}</strong>{children&&<div>{children}</div>}</div>;
}
