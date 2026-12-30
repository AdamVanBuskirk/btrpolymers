import React,{useCallback,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {Building2,MapPin,Search,Plus,ChevronLeft,ChevronRight,Check} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {SalesBreadcrumbs} from '../../../core/layout/SalesBreadcrumbs';
import {SalesApiError} from '../../../core/api/salesApi';
import {RecordEditor,LoadError,Empty,errorMessage,useRemote,facilityFields} from '../commercialShared';
import type {Field} from '../commercialShared';
import type {Company,Facility} from '../commercialApi';
import {formatMainPhone} from '../commercialPhone';
import {leadsApi,scopeLabel,locationLabel} from './leadApi';
import type {LeadOptions,Scope,LeadMeta} from './leadApi';
import {defaultMeta,MetaFields,LeadBadge} from './leadShared';

function newCompanyScope(c:Company):Scope {
  return {scope_key:'corporate:'+c.id,company_id:c.id,company_name:c.name,industry:c.industry,company_website:c.website||'',company_phone:c.main_phone||'',
    facility_id:null,facility_name:null,city:null,state_region:null,country_code:null,postal_code:null,address_line_1:null,address_line_2:null,facility_phone:null,
    main_phone:c.main_phone||'',account_id:null,lead_id:null,lead_status:null,scope_active:true};
}
function newFacilityScope(company:Scope,f:Facility):Scope {
  return {...company,scope_key:'facility:'+f.id,facility_id:f.id,facility_name:f.name,city:f.city,state_region:f.state_region,country_code:f.country_code,
    postal_code:f.postal_code,address_line_1:f.address_line_1,address_line_2:f.address_line_2,facility_phone:f.main_phone,
    main_phone:f.main_phone||company.company_phone,account_id:null,lead_id:null,lead_status:null,scope_active:true};
}
export default function LeadCreate({options}:{options:LeadOptions}) {
  const navigate=useNavigate();
  const [search,setSearch]=useState('');
  const [q,setQ]=useState('');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<Scope|null>(null);
  const [adding,setAdding]=useState<'company'|'facility'|null>(null);
  const [meta,setMeta]=useState<LeadMeta>(defaultMeta);
  const [source,setSource]=useState('');
  const [reference,setReference]=useState('');
  const [error,setError]=useState('');
  const [existingId,setExistingId]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const load=useCallback((signal:AbortSignal)=>leadsApi.scopes(q,page,signal),[q,page]);
  const scopes=useRemote(load);
  const choose=(s:Scope)=>{setSelected(s);setError('');setExistingId('');};
  const companyFields:Field[]=[
    {key:'name',label:'Company name',max:200,required:true,wide:true},
    {key:'industry',label:'Industry',max:150,type:'select',choices:options.industries.filter(i=>i.is_active).map(i=>({value:i.name,label:i.name}))},
    {key:'website',label:'Website',max:2048},
    {key:'main_phone',label:'Main phone',max:80,type:'main-phone'},
  ];
  const filteredFacilityFields=facilityFields.filter(f=>f.key!=='notes');
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(lock.current||!selected||selected.lead_id||!source||(!meta.supplier_interest&&!meta.customer_interest))return;
    lock.current=true;setBusy(true);setError('');setExistingId('');
    try{
      const result=await leadsApi.create(selected,source,meta,reference);
      navigate('/sales/leads/'+result.id,{replace:true});
    }catch(e){
      setError(errorMessage(e));
      const id=e instanceof SalesApiError?e.details?.existing_lead_id:undefined;
      if(typeof id==='string')setExistingId(id);
    }finally{lock.current=false;setBusy(false);}
  }
  const totalPages=Math.max(1,Math.ceil((scopes.data?.total||0)/20));
  return <div className="commercial-page lead-page">
    <SalesBreadcrumbs items={[{label:'Leads',to:'/sales/leads'},{label:'New lead'}]}/>
    <header className="commercial-heading"><div><h1>Add lead</h1><p>Select the corporate or facility scope, then enter prospecting details.</p></div><Link className="sales-button-secondary" to="/sales/leads">Back to leads</Link></header>
    <div className="lead-create-grid">
      <section className="commercial-panel">
        <div className="commercial-section-heading"><h2>Company / facility</h2><button type="button" className="sales-button-secondary commercial-small-button" disabled={busy} onClick={()=>setAdding('company')}><Plus size={16}/>New company</button></div>
        <form className="lead-filter-top" onSubmit={e=>{e.preventDefault();setQ(search.trim());setPage(1);}}>
          <label className="commercial-search"><Search size={18}/><input aria-label="Search company or facility" placeholder="Search companies or facilities" maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/></label><button className="sales-button-secondary" type="submit">Search</button>
        </form>
        {scopes.error?<LoadError message={scopes.error} retry={scopes.reload}/>:!scopes.data?<SalesLoader mode="panel"/>:scopes.data.items.length===0?<Empty title="No matching companies" message="Try a different name or create a company."/>:
          <div className="lead-scope-list">{scopes.data.items.map(s=><button type="button" disabled={busy} key={s.scope_key} className={'lead-scope-row '+(selected?.scope_key===s.scope_key?'is-selected':'')} onClick={()=>choose(s)}>
            <span className="lead-scope-icon">{s.facility_id?<MapPin size={20}/>:<Building2 size={20}/>}</span><span className="lead-scope-copy"><strong>{s.company_name}</strong><small>{[s.facility_name||'Corporate',locationLabel(s),s.industry].filter(Boolean).join(' · ')}</small><small>{formatMainPhone(s.main_phone||'')}</small></span>
            {s.lead_status&&<LeadBadge status={s.lead_status}/>}
            {selected?.scope_key===s.scope_key&&<Check size={18} className="lead-selected-icon"/>}
          </button>)}</div>}
        {scopes.data&&(page>1||totalPages>1)&&<div className="commercial-pagination"><button type="button" className="sales-button-secondary commercial-small-button" disabled={page<=1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/>Previous</button><span>{page} / {totalPages}</span><button type="button" className="sales-button-secondary commercial-small-button" disabled={page>=totalPages} onClick={()=>setPage(p=>p+1)}>Next<ChevronRight size={16}/></button></div>}
      </section>
      <section className="commercial-panel">
        <div className="commercial-section-heading"><h2>Lead details</h2></div>
        {selected?<div className="lead-selected-scope"><div><strong>{scopeLabel(selected)}</strong><p>{[locationLabel(selected),selected.industry].filter(Boolean).join(' · ')}</p></div>
          <button className="sales-button-secondary commercial-small-button" type="button" disabled={busy} onClick={()=>setAdding('facility')}><Plus size={16}/>New facility</button></div>:
          <p className="commercial-muted">Select a company or facility to continue.</p>}
        {selected?.lead_id?<div className="lead-alert"><strong>This scope already has a lead.</strong><p>Open the existing lead, or create a separate facility if you intend to prospect a different plant.</p><Link className="sales-button-secondary" to={'/sales/leads/'+selected.lead_id}>Open existing lead</Link></div>:
          <form className="lead-form" onSubmit={submit}>
            <fieldset disabled={busy||!selected}>
              <label className="commercial-form-field">Lead source <select required value={source} onChange={e=>setSource(e.target.value)}><option value="">Select source…</option>{options.sources.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
              <label className="commercial-form-field">Source reference (optional)<input className="lead-input" maxLength={2000} placeholder="e.g. directory listing or referral" value={reference} onChange={e=>setReference(e.target.value)}/></label>
              <MetaFields value={meta} onChange={setMeta}/>
            </fieldset>
            {error&&<div className="sales-error" role="alert">{error}{existingId&&<p><Link to={'/sales/leads/'+existingId}>Open existing lead</Link></p>}</div>}
            <div className="commercial-actions"><button className="sales-button-primary" type="submit" disabled={busy||!selected||!source||(!meta.supplier_interest&&!meta.customer_interest)}>Create lead</button>{busy&&<SalesLoader mode="panel"/>}</div>
          </form>}
        <p className="commercial-muted">New company and facility records are saved when created. The lead starts in the available pool.</p>
      </section>
    </div>
    {adding==='company'&&<RecordEditor<Company> title="Add company" fields={companyFields} duplicates hideActive save={leadsApi.company} close={()=>setAdding(null)} saved={c=>{choose(newCompanyScope(c));setAdding(null);scopes.reload();}}/>}
    {adding==='facility'&&selected&&<RecordEditor<Facility> title={'Add facility · '+selected.company_name} fields={filteredFacilityFields} duplicates hideActive save={v=>leadsApi.facility(selected.company_id,v)} close={()=>setAdding(null)} saved={f=>{choose(newFacilityScope(selected,f));setAdding(null);scopes.reload();}}/>}
  </div>;
}
