import React,{useCallback} from 'react';
import {Routes,Route,Navigate} from 'react-router-dom';
import {Lock} from 'lucide-react';
import SalesLoader from '../../../core/components/SalesLoader';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import {LoadError,useRemote} from '../commercialShared';
import {leadsApi} from './leadApi';
import LeadList from './LeadList';
import LeadCreate from './LeadCreate';
import LeadDetail from './LeadDetail';
import LeadImport from './LeadImport';
import ProjectsPage from '../handoffs/ProjectsPage';
import '../commercial.scss';
import './leads.scss';

function LeadWorkspace(){
  const load=useCallback((signal:AbortSignal)=>leadsApi.options(signal),[]);
  const {data,error,reload}=useRemote(load);
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!data)return <SalesLoader/>;
  return <Routes>
    <Route index element={<LeadList options={data}/>}/>
    <Route path="projects" element={<ProjectsPage/>}/>
    <Route path="new" element={<LeadCreate options={data}/>}/>
    <Route path="import" element={<LeadImport/>}/>
    <Route path=":leadId" element={<LeadDetail options={data}/>}/>
    <Route path="*" element={<Navigate to="/sales/leads" replace/>}/>
  </Routes>;
}
export default function LeadsPage(){
  const {access,loading,error,reload}=useCommercialAccess();
  if(loading)return <SalesLoader/>;
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!access?.can_manage_leads)return <section className="commercial-empty"><Lock size={30}/><h2>Lead access required</h2><p>Lead management is available to administrators, leadership and Demand Generation.</p></section>;
  return <LeadWorkspace/>;
}
