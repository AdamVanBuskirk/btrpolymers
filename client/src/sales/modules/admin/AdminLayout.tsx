import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Users, Layers, FileText, GraduationCap, Settings, Factory, DollarSign, Shield } from 'lucide-react';
import './admin.scss';
const navigation = [
 {label:'Users',path:'/sales/admin/users',icon:Users},
 {label:'Commercial Roles',path:'/sales/admin/commercial-roles',icon:Shield},
 {label:'Industries',path:'/sales/admin/industries',icon:Factory},
 {label:'Lead Settings',path:'/sales/admin/lead-settings',icon:Settings},
 {label:'Prospecting Settings',path:'/sales/admin/prospecting-settings',icon:Settings},
 {label:'Handoff Settings',path:'/sales/admin/handoff-settings',icon:Settings},
 {label:'Target Settings',path:'/sales/admin/target-settings',icon:Settings},
 {label:'Opportunity Settings',path:'/sales/admin/opportunity-settings',icon:Settings},
 {label:'KPI Goals',path:'/sales/admin/kpi-goals',icon:Settings},
 {label:'Legacy Migration',path:'/sales/admin/legacy-migration',icon:FileText},
 {label:'Materials',path:'/sales/admin/materials',icon:Layers},
 {label:'Suppliers',path:'/sales/admin/suppliers',icon:Factory},
 {label:"Pricing",path:"/sales/admin/pricing",icon:DollarSign},
 {label:"Manufacturing",path:"/sales/admin/manufacturing",icon:Factory},
 {label:"Selling Pathways",path:"/sales/admin/selling-streams",icon:Layers},
 {label:'Training',path:'/sales/admin/training',icon:GraduationCap},
 {label:'Content',path:'/sales/admin/content',icon:FileText},
 {label:'Settings',path:'/sales/admin/settings',icon:Settings},
];
export default function AdminLayout(){return <div className="sales-admin"><div className="sales-page-heading"><h1>Administration</h1><p>Manage users, content and platform settings.</p></div><nav className="sales-admin-nav" aria-label="Administration navigation">{navigation.map(item=>{const Icon=item.icon;return <NavLink key={item.path} to={item.path} className={({isActive})=>isActive?'active':''}><Icon size={18}/>{item.label}</NavLink>;})}</nav><Outlet/></div>;}
