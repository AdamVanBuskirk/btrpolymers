import React,{useCallback} from 'react';
import {Navigate,Route,Routes} from 'react-router-dom';
import {Lock} from 'lucide-react';
import {useCommercialAccess} from '../../../core/auth/CommercialAccessProvider';
import SalesLoader from '../../../core/components/SalesLoader';
import {LoadError,useRemote} from '../commercialShared';
import {prospectsApi} from './prospectApi';
import ProspectQueue from './ProspectQueue';
import ProspectDetail from './ProspectDetail';
import HandoffsPage from '../handoffs/HandoffsPage';
import '../commercial.scss';
import '../leads/leads.scss';
import './prospects.scss';

function Workspace(){
  const load=useCallback((signal:AbortSignal)=>prospectsApi.options(signal),[]);
  const result=useRemote(load);
  if(result.error)return <LoadError message={result.error} retry={result.reload}/>;
  if(!result.data)return <SalesLoader/>;
  return <Routes>
    <Route index element={<ProspectQueue options={result.data}/>}/>
    <Route path="handoffs/*" element={<HandoffsPage mode="sent"/>}/>
    <Route path=":leadId" element={<ProspectDetail options={result.data} reloadOptions={result.reload}/>}/>
    <Route path="*" element={<Navigate to="/sales/prospects" replace/>}/>
  </Routes>;
}
export default function ProspectsPage(){
  const {access,loading,error,reload}=useCommercialAccess();
  if(loading)return <SalesLoader/>;
  if(error)return <LoadError message={error} retry={reload}/>;
  if(!access?.can_work_prospects&&!access?.can_view_prospect_team)
    return <section className="commercial-empty"><Lock size={30}/><h2>Prospecting access required</h2><p>Prospects are available to assigned BDRs and commercial management.</p></section>;
  return <Workspace/>;
}
