import React,{useCallback,useState} from 'react';
import {Plus,Pencil,Archive,RotateCcw} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {ActionEditor,Empty,LoadError,Status,useRemote} from '../../commercial/commercialShared';
import {leadsApi} from '../../commercial/leads/leadApi';
import type {LeadSource,LeadReason} from '../../commercial/leads/leadApi';
import '../../commercial/commercial.scss';
import '../../commercial/leads/leads.scss';

type Kind='sources'|'reasons';
type Entry=LeadSource|LeadReason;
const slug=(name:string)=>name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,60);
function SourceEditor({entry,close,saved}:{entry?:LeadSource;close:()=>void;saved:()=>void}){
  const [name,setName]=useState(entry?.name||'');
  const [code,setCode]=useState(entry?.code||'');
  const [description,setDescription]=useState(entry?.description||'');
  const [active,setActive]=useState(entry?entry.is_active:true);
  return <ActionEditor title={entry?'Edit lead source':'Add lead source'} close={close} disabled={!name.trim()||(!entry&&!/^[a-z][a-z0-9_]{0,59}$/.test(code||slug(name)))} submit={async()=>{
    const data={name:name.trim(),description:description.trim(),is_active:active};
    if(entry)await leadsApi.editSource(entry.id,data);else await leadsApi.createSource({...data,code:code||slug(name)});
    saved();
  }}>
    <div className="commercial-form-grid"><label className="commercial-wide">Name<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="commercial-wide">Code<input readOnly={!!entry} maxLength={60} placeholder={slug(name)||'trade_show'} value={entry?entry.code:code} onChange={e=>setCode(e.target.value.toLowerCase())}/><span className="commercial-muted">Stable identifier; lowercase letters, numbers and underscores.</span></label>
    <label className="commercial-wide">Description<textarea rows={3} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></label></div>
    <label className="commercial-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active</label>
  </ActionEditor>;
}
function ReasonEditor({entry,close,saved}:{entry?:LeadReason;close:()=>void;saved:()=>void}){
  const [name,setName]=useState(entry?.name||'');
  const [code,setCode]=useState(entry?.code||'');
  const [disposition,setDisposition]=useState<'on_hold'|'disqualified'>(entry?.disposition||'on_hold');
  const [days,setDays]=useState(entry?.default_review_days==null?'':String(entry.default_review_days));
  const [active,setActive]=useState(entry?entry.is_active:true);
  const validDays=disposition==='disqualified'||days===''||(/^\d+$/.test(days)&&Number(days)>=1&&Number(days)<=3650);
  return <ActionEditor title={entry?'Edit disposition reason':'Add disposition reason'} close={close} disabled={!name.trim()||!validDays||(!entry&&!/^[a-z][a-z0-9_]{0,59}$/.test(code||slug(name)))} submit={async()=>{
    const data={name:name.trim(),is_active:active,default_review_days:disposition==='on_hold'&&days!==''?Number(days):null};
    if(entry)await leadsApi.editReason(entry.id,data);else await leadsApi.createReason({...data,code:code||slug(name),disposition});
    saved();
  }}>
    <div className="commercial-form-grid"><label className="commercial-wide">Name<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="commercial-wide">Code<input readOnly={!!entry} maxLength={60} placeholder={slug(name)||'unable_to_reach'} value={entry?entry.code:code} onChange={e=>setCode(e.target.value.toLowerCase())}/><span className="commercial-muted">Stable identifier; lowercase letters, numbers and underscores.</span></label>
    <label>Disposition<select disabled={!!entry} value={disposition} onChange={e=>setDisposition(e.target.value as 'on_hold'|'disqualified')}><option value="on_hold">On hold</option><option value="disqualified">Disqualified</option></select></label>
    {disposition==='on_hold'&&<label>Default review days<input type="number" min={1} max={3650} step={1} value={days} onChange={e=>setDays(e.target.value)} placeholder="No automatic review"/></label>}</div>
    <label className="commercial-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active</label>
  </ActionEditor>;
}
export default function LeadSettings(){
  const [kind,setKind]=useState<Kind>('sources');
  const [editor,setEditor]=useState<{kind:Kind;entry?:Entry}|null>(null);
  const [toggle,setToggle]=useState<Entry|null>(null);
  const load=useCallback((signal:AbortSignal)=>leadsApi.options(signal),[]);
  const {data,error,reload}=useRemote(load);
  const saved=()=>{setEditor(null);setToggle(null);reload();};
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!data)return <SalesLoader/>;
  const items:Entry[]=kind==='sources'?data.sources:data.reasons;
  return <div className="commercial-page lead-settings">
    <header className="commercial-heading"><div><h2>Lead Settings</h2><p>Configure lead sources and disposition reasons, including default review intervals.</p></div><button className="sales-button-primary" type="button" onClick={()=>setEditor({kind})}><Plus size={16}/>{kind==='sources'?'Add source':'Add reason'}</button></header>
    <div className="lead-settings-tabs" role="group" aria-label="Lead settings category"><button type="button" aria-pressed={kind==='sources'} onClick={()=>setKind('sources')}>Lead sources ({data.sources.length})</button><button type="button" aria-pressed={kind==='reasons'} onClick={()=>setKind('reasons')}>Disposition reasons ({data.reasons.length})</button></div>
    <section className="commercial-panel">
      {!items.length?<Empty title={kind==='sources'?'No lead sources':'No disposition reasons'}/>:<div className="lead-settings-list">{items.map(entry=><article key={entry.id} className="lead-setting-row">
        <div><strong>{entry.name}</strong><small>{entry.code}</small>{'description' in entry&&entry.description&&<p>{entry.description}</p>}</div>
        {'disposition' in entry&&<div className="lead-setting-review"><span>{entry.disposition==='on_hold'?'On hold':'Disqualified'}</span><small>{entry.default_review_days==null?'No scheduled review':entry.default_review_days+' days to review'}</small></div>}
        <Status active={entry.is_active}/>
        <div className="commercial-actions"><button type="button" className="sales-button-secondary commercial-small-button" onClick={()=>setEditor({kind,entry})}><Pencil size={14}/>Edit</button><button type="button" className="sales-button-secondary commercial-small-button" onClick={()=>setToggle(entry)}>{entry.is_active?<><Archive size={14}/>Archive</>:<><RotateCcw size={14}/>Restore</>}</button></div>
      </article>)}</div>}
    </section>
    {editor?.kind==='sources'&&<SourceEditor entry={editor.entry as LeadSource|undefined} saved={saved} close={()=>setEditor(null)}/>}
    {editor?.kind==='reasons'&&<ReasonEditor entry={editor.entry as LeadReason|undefined} saved={saved} close={()=>setEditor(null)}/>}
    {toggle&&<ActionEditor title={(toggle.is_active?'Archive ':'Restore ')+toggle.name} close={()=>setToggle(null)} label={toggle.is_active?'Archive':'Restore'} submit={async()=>{const data={is_active:!toggle.is_active};if('disposition' in toggle)await leadsApi.editReason(toggle.id,data);else await leadsApi.editSource(toggle.id,data);saved();}}>
      <p>{toggle.is_active?'Existing history is retained. This value will no longer be offered for new selections.':'This value will become available for new selections again.'}</p>
    </ActionEditor>}
  </div>;
}
