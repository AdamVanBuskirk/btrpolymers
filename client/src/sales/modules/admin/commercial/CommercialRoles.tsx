import React, { useCallback, useState } from 'react';
import { Search, Shield, Pencil } from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import { useCommercialAccess, CommercialRole } from '../../../core/auth/CommercialAccessProvider';
import { commercialApi, CommercialUser, RolesResponse, roleLabels } from '../../commercial/commercialApi';
import { ActionEditor, Badge, Empty, LoadError, Status, useRemote } from '../../commercial/commercialShared';
import '../../commercial/commercial.scss';

function RoleEditor({user,data,close,saved}:{user:CommercialUser;data:RolesResponse;close:()=>void;saved:()=>void}) {
  const [role,setRole]=useState<CommercialRole | ''>('');
  const active=!!data.assignments.find(a=>a.user_id===user.id&&a.role_code===role&&a.is_active);
  return <ActionEditor title="Set commercial responsibility" description={user.email} close={close} label={role?(active?'Remove responsibility':'Assign responsibility'):'Save'}
    disabled={!role||(!active&&!user.is_active)}
    submit={async()=>{if(role){await commercialApi.setRole(user.id,role,!active);saved();}}}>
    <label className="commercial-form-field">Responsibility<select required value={role} onChange={e=>setRole(e.target.value as CommercialRole | '')}>
      <option value="">Select responsibility…</option>{data.role_codes.map(code=><option key={code} value={code}>{roleLabels[code]}{data.assignments.some(a=>a.user_id===user.id&&a.role_code===code&&a.is_active)?' (assigned)':''}</option>)}
    </select></label>
    {role==='leadership'&&<p className="commercial-muted">Leadership has access to the full commercial account directory.</p>}
    {role==='ae'&&<p className="commercial-muted">Account Executives are eligible for account ownership. Record-level access will be introduced in a later phase.</p>}
    {role&&<p className="commercial-muted">{active?'Remove this responsibility from the user. Existing account ownership and history are retained.':'Assign this responsibility without changing the user’s platform login role.'}</p>}
  </ActionEditor>;
}
export default function CommercialRoles() {
  const access=useCommercialAccess();
  const load=useCallback((signal:AbortSignal)=>commercialApi.roles(signal),[]);
  const {data,error,reload}=useRemote(load);
  const [search,setSearch]=useState('');
  const [editing,setEditing]=useState<CommercialUser|null>(null);
  const close=()=>setEditing(null);
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!data)return <SalesLoader/>;
  const filtered=data.users.filter(u=>[u.first_name,u.last_name,u.email].filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  return <div className="commercial-page">
    <header className="commercial-heading"><div><h2>Commercial roles</h2><p>Assign sales responsibilities separately from existing platform access.</p></div></header>
    <div className="commercial-panel commercial-role-note"><Shield size={22}/><p>Administrators and Leadership can manage the commercial directory. Only administrators can change responsibilities. Active AEs, Leadership and administrators are eligible for account ownership.</p></div>
    <div className="commercial-toolbar"><label className="commercial-search"><Search size={18}/><input aria-label="Search users" placeholder="Search name or email…" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
    {filtered.length?<div className="commercial-panel commercial-role-table">
      {filtered.map(u=><div key={u.id} className="commercial-role-row">
        <div><strong>{[u.first_name,u.last_name].filter(Boolean).join(' ')||u.email}</strong><p>{u.email}</p><div className="commercial-badges"><Status active={u.is_active}/><Badge tone={u.role==='admin'?'blue':'gray'}>{u.role==='admin'?'Administrator':'Employee'}</Badge></div></div>
        <div className="commercial-badges">{data.assignments.filter(a=>a.user_id===u.id&&a.is_active).map(a=><Badge key={a.role_code} tone="green">{roleLabels[a.role_code]}</Badge>)}{!data.assignments.some(a=>a.user_id===u.id&&a.is_active)&&<span className="commercial-muted">No commercial roles</span>}</div>
        <button className="sales-button-secondary" onClick={()=>setEditing(u)}><Pencil size={16}/>Set responsibility</button>
      </div>)}</div>:<Empty title="No matching users"/>}
    {editing&&<RoleEditor user={editing} data={data} close={close} saved={()=>{close();reload();access.reload();}}/>}
  </div>;
}
