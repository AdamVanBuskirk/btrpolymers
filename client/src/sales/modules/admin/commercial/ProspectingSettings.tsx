import React,{useCallback,useState} from 'react';
import {Calendar,Plus,Pencil,Settings,Filter} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {Badge,Empty,LoadError,Status,useRemote} from '../../commercial/commercialShared';
import {ProspectModal} from '../../commercial/prospects/ProspectEditors';
import {channelLabels,modeLabels,prospectsApi,rankLabels,sortLabels} from '../../commercial/prospects/prospectApi';
import type {Cadence,Channel,Config,Disposition,FollowupMode,SortMode} from '../../commercial/prospects/prospectApi';
import '../../commercial/commercial.scss';
import '../../commercial/leads/leads.scss';
import '../../commercial/prospects/prospects.scss';

const slug=(v:string)=>v.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,60);
const intValid=(s:string,min:number,max:number)=>/^\d+$/.test(s)&&Number(s)>=min&&Number(s)<=max;
function DispositionEditor({entry,config,close,saved}:{entry?:Disposition;config:Config;close:()=>void;saved:()=>void}){
  const [name,setName]=useState(entry?.name||''),[code,setCode]=useState(entry?.code||'');
  const [description,setDescription]=useState(entry?.description||'');
  const [rank,setRank]=useState(entry?.milestone_rank||0),[connected,setConnected]=useState(entry?.connected||false);
  const [channels,setChannels]=useState<Channel[]>(entry?.channels.slice()||['outbound_call']);
  const [mode,setMode]=useState<FollowupMode>(entry?.followup_mode||'standard');
  const [days,setDays]=useState(String(entry?.followup_days??1)),[order,setOrder]=useState(String(entry?.sort_order??0));
  const [active,setActive]=useState(entry?.is_active??true);
  const resolvedCode=entry?.code||code||slug(name);
  const invalid=!name.trim()||!/^[a-z][a-z0-9_]{0,59}$/.test(resolvedCode)||!channels.length||!intValid(days,0,365)||!intValid(order,0,100000)||
    mode==='unanswered'&&(rank!==0||connected||channels.length!==1||channels[0]!=='outbound_call');
  const changeMode=(v:FollowupMode)=>{setMode(v);if(v==='unanswered'){setRank(0);setConnected(false);setChannels(['outbound_call']);}};
  return <ProspectModal title={entry?'Edit disposition':'Add disposition'} large close={close} disabled={invalid}
    save={async()=>{const values={name:name.trim(),description:description.trim(),milestone_rank:rank,connected,channels,followup_mode:mode,followup_days:Number(days),sort_order:Number(order),is_active:active};
      if(entry)await prospectsApi.editDisposition(entry.id,values);else await prospectsApi.createDisposition({...values,code:resolvedCode});saved();}}>
    <div className="commercial-form-grid">
      <label className="commercial-wide">Name<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="commercial-wide">Code<input readOnly={!!entry} maxLength={60} placeholder={slug(name)||'new_outcome'} value={code} onChange={e=>setCode(e.target.value.toLowerCase())}/><span className="commercial-muted">Stable identifier; cannot be edited after creation.</span></label>
      <label className="commercial-wide">Description<textarea rows={2} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
      <label>Follow-up mode<select value={mode} onChange={e=>changeMode(e.target.value as FollowupMode)}>{config.followup_modes.map(v=><option key={v} value={v}>{modeLabels[v]}</option>)}</select></label>
      <label>{mode==='unanswered'?'Fallback interval (days)':'Default interval (days)'}<input type="number" min={0} max={365} step={1} required value={days} onChange={e=>setDays(e.target.value)}/></label>
      <label>Milestone<select value={rank} disabled={mode==='unanswered'} onChange={e=>setRank(Number(e.target.value))}>{rankLabels.map((label,n)=><option value={n} key={n}>{label}</option>)}</select></label>
      <label>Display order<input type="number" min={0} max={100000} step={1} required value={order} onChange={e=>setOrder(e.target.value)}/></label>
    </div>
    <div className="prospect-config-channels"><strong>Allowed activity types</strong>{config.channels.map(c=><label className="commercial-check" key={c}><input type="checkbox" disabled={mode==='unanswered'} checked={channels.indexOf(c)!==-1} onChange={e=>setChannels(prev=>e.target.checked?prev.concat(c):prev.filter(x=>x!==c))}/>{channelLabels[c]}</label>)}</div>
    <label className="commercial-check"><input type="checkbox" disabled={mode==='unanswered'} checked={connected} onChange={e=>setConnected(e.target.checked)}/>Reached a person / connected interaction</label>
    <label className="commercial-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active and selectable</label>
    <p className="prospect-form-note">Classification changes affect new outcomes. Historical activity classifications remain unchanged.</p>
  </ProspectModal>;
}
function CadenceEditor({entry,close,saved}:{entry?:Cadence;close:()=>void;saved:()=>void}){
  const [attempt,setAttempt]=useState(String(entry?.attempt_from??1)),[days,setDays]=useState(String(entry?.delay_days??1));
  const [review,setReview]=useState(entry?.needs_review??false),[active,setActive]=useState(entry?.is_active??true);
  return <ProspectModal title={entry?'Edit cadence step':'Add cadence step'} close={close} disabled={!intValid(attempt,1,1000)||!intValid(days,0,365)}
    save={async()=>{const values={delay_days:Number(days),needs_review:review,is_active:active};if(entry)await prospectsApi.editCadence(entry.attempt_from,values);else await prospectsApi.createCadence({attempt_from:Number(attempt),...values});saved();}}>
    <div className="commercial-form-grid">
      <label>Starting unanswered attempt<input type="number" min={1} max={1000} step={1} required readOnly={!!entry} value={attempt} onChange={e=>setAttempt(e.target.value)}/></label>
      <label>Calendar days until next call<input type="number" min={0} max={365} step={1} required value={days} onChange={e=>setDays(e.target.value)}/></label>
    </div><label className="commercial-check"><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)}/>Flag for manager review</label>
    <label className="commercial-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active step</label>
    <p className="prospect-form-note">The highest active threshold at or below the current unanswered attempt count determines the next interval.</p>
  </ProspectModal>;
}
function SortEditor({config,close,saved}:{config:Config;close:()=>void;saved:()=>void}){
  const [mode,setMode]=useState<SortMode>(config.settings.sort_mode);
  return <ProspectModal title="Default queue order" close={close} disabled={mode===config.settings.sort_mode} save={async()=>{await prospectsApi.editSort(mode);saved();}}>
    <label className="commercial-form-field">Order within overdue, today and upcoming groups<select value={mode} onChange={e=>setMode(e.target.value as SortMode)}>{config.sort_modes.map(v=><option key={v} value={v}>{sortLabels[v]}</option>)}</select></label>
  </ProspectModal>;
}
type Tab='dispositions'|'cadence';
type Editor={kind:'dispositions';entry?:Disposition}|{kind:'cadence';entry?:Cadence}|{kind:'sort'};
function SettingsWorkspace(){
  const load=useCallback((signal:AbortSignal)=>prospectsApi.config(signal),[]);
  const result=useRemote(load);
  const [tab,setTab]=useState<Tab>('dispositions'),[editor,setEditor]=useState<Editor|null>(null),[showArchived,setShowArchived]=useState(false);
  const saved=()=>{setEditor(null);result.reload();};
  if(result.error)return <LoadError message={result.error} retry={result.reload}/>;
  if(!result.data)return <SalesLoader/>;
  const config=result.data;
  const dispositions=config.dispositions.filter(d=>showArchived||d.is_active),steps=config.cadence.filter(c=>showArchived||c.is_active);
  return <div className="commercial-page prospect-page prospect-settings">
    <header className="commercial-heading"><div><h2>Prospecting Settings</h2><p>Configure call outcomes, next-call cadence and daily queue priorities.</p></div></header>
    <section className="commercial-panel prospect-setting-sort"><div><Settings size={22}/><div><span>Default queue order</span><strong>{sortLabels[config.settings.sort_mode]}</strong></div></div><button type="button" className="sales-button-secondary" onClick={()=>setEditor({kind:'sort'})}><Pencil size={16}/>Change</button></section>
    <section className="commercial-panel"><div className="commercial-section-heading"><div className="commercial-tabs prospect-config-tabs" role="group" aria-label="Prospecting settings category"><button type="button" aria-pressed={tab==='dispositions'} className={tab==='dispositions'?'active':''} onClick={()=>setTab('dispositions')}><Filter size={17}/>Dispositions</button><button type="button" aria-pressed={tab==='cadence'} className={tab==='cadence'?'active':''} onClick={()=>setTab('cadence')}><Calendar size={17}/>Call cadence</button></div>
      <button className="sales-button-primary" type="button" onClick={()=>setEditor(tab==='dispositions'?{kind:'dispositions'}:{kind:'cadence'})}><Plus size={16}/>{tab==='dispositions'?'Add disposition':'Add step'}</button></div>
      <label className="commercial-check"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/>Include archived</label>
      {tab==='dispositions'?<>
        {!dispositions.length?<Empty title="No configured dispositions"/>:<div className="lead-table-wrap prospect-config-table"><table className="lead-table"><thead><tr><th>Disposition</th><th>Milestone</th><th>Activity types</th><th>Follow-up</th><th>Status</th><th><span className="lead-sr-only">Edit</span></th></tr></thead><tbody>{dispositions.map(d=><tr key={d.id}>
          <td><strong>{d.name}</strong><small>{d.code}</small>{d.description&&<small>{d.description}</small>}</td><td>{rankLabels[d.milestone_rank]}{d.connected&&<small>Connected</small>}</td><td>{d.channels.map(c=>channelLabels[c]).join(', ')}</td><td>{modeLabels[d.followup_mode]}<small>{d.followup_mode==='manual'?'BDR chooses date':d.followup_mode==='unanswered'?'Cadence rules':d.followup_days+' calendar day(s)'}</small></td><td><Status active={d.is_active}/></td><td><button type="button" className="lead-explore" aria-label={'Edit '+d.name} onClick={()=>setEditor({kind:'dispositions',entry:d})}><Pencil size={16}/></button></td>
        </tr>)}</tbody></table></div>}
      </>:<>
        <p className="commercial-muted">Intervals apply after consecutive no-answer / voicemail outbound calls. These are calendar days. Review flags do not automatically release or disqualify a lead.</p>
        {!steps.length?<Empty title="No active cadence steps" message="Unanswered dispositions use their fallback interval if no step applies."/>:<div className="lead-table-wrap prospect-config-table"><table className="lead-table"><thead><tr><th>Attempt threshold</th><th>Next call</th><th>Review</th><th>Status</th><th><span className="lead-sr-only">Edit</span></th></tr></thead><tbody>{steps.map(c=><tr key={c.attempt_from}><td><strong>{c.attempt_from}+</strong></td><td>{c.delay_days===0?'Same day':c.delay_days+' calendar day(s) later'}</td><td>{c.needs_review?<Badge tone="amber">Manager review</Badge>:'—'}</td><td><Status active={c.is_active}/></td><td><button type="button" className="lead-explore" aria-label={'Edit attempt '+c.attempt_from} onClick={()=>setEditor({kind:'cadence',entry:c})}><Pencil size={16}/></button></td></tr>)}</tbody></table></div>}
      </>}
    </section>
    {editor?.kind==='dispositions'&&<DispositionEditor entry={editor.entry} config={config} close={()=>setEditor(null)} saved={saved}/>}
    {editor?.kind==='cadence'&&<CadenceEditor entry={editor.entry} close={()=>setEditor(null)} saved={saved}/>}
    {editor?.kind==='sort'&&<SortEditor config={config} close={()=>setEditor(null)} saved={saved}/>}
  </div>;
}
export default function ProspectingSettings(){
  const {access,loading,error,reload}=useCommercialAccess();
  if(loading)return <SalesLoader/>;
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!access?.can_configure_prospecting)return <Empty title="Administrator access required"/>;
  return <SettingsWorkspace/>;
}
