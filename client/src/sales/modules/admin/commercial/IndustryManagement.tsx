import React, { useCallback, useState } from 'react';
import { Plus, Pencil, Archive, RotateCcw, Search } from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import { commercialApi } from '../../commercial/commercialApi';
import type { Industry } from '../../commercial/commercialApi';
import { ActionEditor, Empty, LoadError, RecordEditor, Status, useRemote } from '../../commercial/commercialShared';
import type { Field } from '../../commercial/commercialShared';
import '../../commercial/commercial.scss';

const fields:Field[]=[{key:'name',label:'Industry name',max:150,required:true,wide:true}];

export default function IndustryManagement() {
  const load=useCallback((signal:AbortSignal)=>commercialApi.industries(signal),[]);
  const {data,error,reload}=useRemote(load);
  const [search,setSearch]=useState('');
  const [editing,setEditing]=useState<Industry|null>(null);
  const [adding,setAdding]=useState(false);
  const [changing,setChanging]=useState<Industry|null>(null);
  const close=()=>{setEditing(null);setAdding(false);setChanging(null);};
  const saved=()=>{close();reload();};

  const visible=(data||[]).filter(i=>i.name.toLowerCase().includes(search.toLowerCase().trim()));
  return <div className="commercial-page">
    <header className="commercial-heading">
      <div><h2>Industries</h2><p>Manage the industry choices used in company profiles.</p></div>
      <button className="sales-button-primary" onClick={()=>setAdding(true)}><Plus size={18}/>Add industry</button>
    </header>
    <div className="commercial-toolbar"><label className="commercial-search"><Search size={18}/><input aria-label="Search industries" placeholder="Search industries…" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
    {error?<LoadError message={error} retry={reload}/>:!data?<SalesLoader/>:visible.length?
      <div className="commercial-panel commercial-role-table">
        {visible.map(i=><div className="commercial-role-row" key={i.id}>
          <strong>{i.name}</strong><div><Status active={i.is_active}/></div>
          <div className="commercial-actions"><button type="button" className="sales-button-secondary" onClick={()=>setEditing(i)}><Pencil size={16}/>Edit</button>
            <button type="button" className="sales-button-secondary" onClick={()=>setChanging(i)}>{i.is_active?<><Archive size={16}/>Archive</>:<><RotateCcw size={16}/>Restore</>}</button></div>
        </div>)}
      </div>:<Empty title="No matching industries"/>}
    {adding&&<RecordEditor title="Add industry" fields={fields} save={commercialApi.createIndustry} close={close} saved={saved}/>}
    {editing&&<RecordEditor title="Edit industry" fields={fields} initial={editing} save={v=>commercialApi.editIndustry(editing.id,v)} close={close} saved={saved}/>}
    {changing&&<ActionEditor title={changing.is_active?'Archive industry':'Restore industry'} label={changing.is_active?'Archive':'Restore'}
      description={changing.name} close={close} submit={async()=>{await commercialApi.editIndustry(changing.id,{is_active:!changing.is_active});saved();}}>
      <p>{changing.is_active?'This industry will no longer be available for new selections. Existing companies retain their classification.':'This industry will be available in the company dropdown again.'}</p>
    </ActionEditor>}
  </div>;
}
