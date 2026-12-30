import React from 'react';
import {Link,useLocation} from 'react-router-dom';
import {ChevronRight,Home} from 'lucide-react';
import './sales-discovery.scss';
export type Crumb={label:string;to?:string};
export function SalesBreadcrumbs({items}:{items:Crumb[]}){
 return <nav className="sales-breadcrumbs" aria-label="Breadcrumb"><ol><li><Link to="/sales" aria-label="Sales dashboard"><Home size={15}/><span>Sales</span></Link></li>{items.map((item,i)=><li key={i}><ChevronRight size={14} aria-hidden="true"/>{i===items.length-1?<span aria-current="page">{item.label}</span>:item.to?<Link to={item.to}>{item.label}</Link>:<span>{item.label}</span>}</li>)}</ol></nav>;
}
const labels:Record<string,string>={accounts:'Accounts',leads:'Leads','lead-settings':'Lead Settings','prospecting-settings':'Prospecting Settings','handoff-settings':'Handoff Settings','target-settings':'Target Settings','opportunity-settings':'Opportunity Settings','kpi-goals':'KPI Goals','legacy-migration':'Legacy Migration','commercial-roles':'Commercial Roles',industries:'Industries',materials:'Material Library',manufacturing:'Manufacturing','selling-streams':'Selling Pathways',pricing:'Pricing Calculator',prospects:'Prospects',targets:'Targets',opportunities:'Opportunities',analytics:'Analytics',training:'Training Catalog','mock-calls':'Mock Calls',videos:'Videos',images:'Images',resources:'Text Resources',practice:'Interactive Practice',admin:'Administration',users:'Users',suppliers:'Suppliers',content:'Content',settings:'Settings'};
export function LayoutBreadcrumbs(){const {pathname}=useLocation();const parts=pathname.split('/').filter(Boolean).slice(1);if(!parts.length)return null; if(parts.length>1&&['materials','manufacturing','selling-streams','accounts','leads','prospects','targets','opportunities'].includes(parts[0]))return null;return <SalesBreadcrumbs items={parts.map((p,i)=>({label:labels[p]||'Details',to:'/sales/'+parts.slice(0,i+1).join('/')}))}/>;}
