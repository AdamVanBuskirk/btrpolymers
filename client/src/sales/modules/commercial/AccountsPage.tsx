import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Building2, Plus, Search, MapPin, Users, ChevronLeft, ChevronRight } from 'lucide-react';
import SalesLoader from '../../core/components/SalesLoader';
import SalesInteractiveCard from '../../core/components/SalesInteractiveCard';
import { useCommercialAccess } from '../../core/auth/CommercialAccessProvider';
import { commercialApi, RecordStatus } from './commercialApi';
import { Badge, Status, Empty, Denied, LoadError, CompanyEditor, useRemote } from './commercialShared';
import CompanyWorkspace from './CompanyWorkspace';
import './commercial.scss';

const pageSize = 24;
function AccountsIndex() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get('q') || '';
  const status: RecordStatus = params.get('status') === 'inactive' ? 'inactive' : params.get('status') === 'all' ? 'all' : 'active';
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.get('page')) || 1)));
  const [search, setSearch] = useState(q);
  const [adding, setAdding] = useState(false);
  useEffect(()=>setSearch(q),[q]);
  const load = useCallback((signal: AbortSignal) => commercialApi.list(q,status,page,pageSize,signal),[q,status,page]);
  const {data,error,reload} = useRemote(load);
  const filter = (nextSearch: string, nextStatus: RecordStatus, nextPage = 1) =>
    setParams({q:nextSearch,status:nextStatus,page:String(nextPage)});
  const totalPages = Math.max(1, Math.ceil((data?.total || 0)/pageSize));
  return <div className="commercial-page">
    <header className="commercial-heading"><div><h1>Accounts</h1><p>Companies, facilities, contacts and commercial relationships.</p></div>
      <button className="sales-button-primary" onClick={()=>setAdding(true)}><Plus size={18}/>Add company</button>
    </header>
    <form className="commercial-toolbar" onSubmit={e=>{e.preventDefault();filter(search.trim(),status);}}>
      <label className="commercial-search"><Search size={19}/><input aria-label="Search companies" placeholder="Search companies…" maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <button className="sales-button-secondary" type="submit">Search</button>
      <select aria-label="Company status" value={status} onChange={e=>filter(q,e.target.value as RecordStatus)}>
        <option value="active">Active</option><option value="inactive">Archived</option><option value="all">All companies</option>
      </select>
      {q && <button className="commercial-text-button" type="button" onClick={()=>{setSearch('');filter('',status);}}>Clear</button>}
    </form>
    {error ? <LoadError message={error} retry={reload}/> : !data ? <SalesLoader/> : <>
      <div className="commercial-results">{data.total.toLocaleString()} {data.total===1?'company':'companies'}{q && ' matching your search'}</div>
      {data.items.length ? <div className="commercial-card-grid">
        {data.items.map(c=><SalesInteractiveCard to={'/sales/accounts/'+c.id} key={c.id} className="commercial-company-card">
          <div className="commercial-company-title"><div className="commercial-company-symbol"><Building2 size={24}/></div><h2>{c.name}</h2></div>
          <p className="commercial-muted commercial-company-industry">{c.industry || 'Industry not specified'}</p>
          <div className="commercial-badges"><Status active={c.is_active}/>{c.summary.supplier && <Badge tone="green">Supplier</Badge>}{c.summary.customer && <Badge tone="blue">Customer</Badge>}</div>
          <div className="commercial-card-counts"><span><MapPin size={16}/>{c.summary.facilities} {c.summary.facilities===1?'facility':'facilities'}</span><span><Users size={16}/>{c.summary.contacts} {c.summary.contacts===1?'contact':'contacts'}</span></div>
        </SalesInteractiveCard>)}
      </div> : <Empty title="No companies found" message={q?'Try a different search or status.':'Add a company to start building the commercial directory.'} action={!q && status==='active'?'Add company':undefined} onAction={()=>setAdding(true)}/>}
      {(totalPages>1 || page>1) && <div className="commercial-pagination">
        <button className="sales-button-secondary" disabled={page<=1} onClick={()=>filter(q,status,page-1)}><ChevronLeft size={18}/>Previous</button>
        <span>Page {page} of {totalPages}</span>
        <button className="sales-button-secondary" disabled={page>=totalPages} onClick={()=>filter(q,status,page+1)}>Next<ChevronRight size={18}/></button>
      </div>}
    </>}
    {adding && <CompanyEditor title="Add company" save={commercialApi.createCompany} close={()=>setAdding(false)} saved={c=>navigate('/sales/accounts/'+c.id)}/>}
  </div>;
}
function DetailRoute() {
  const {companyId} = useParams();
  return companyId ? <CompanyWorkspace key={companyId} id={companyId}/> : <Navigate to="/sales/accounts" replace/>;
}
export default function AccountsPage() {
  const {access,loading,error,reload} = useCommercialAccess();
  if (loading) return <SalesLoader/>;
  if (error) return <LoadError message={error} retry={reload}/>;
  if (!access?.can_manage_accounts) return <Denied/>;
  return <Routes><Route index element={<AccountsIndex/>}/><Route path=":companyId" element={<DetailRoute/>}/><Route path="*" element={<Navigate to="/sales/accounts" replace/>}/></Routes>;
}
