import React from 'react';
import { Badge } from '../commercialShared';
import type { LeadMeta, LeadOptions, LeadRow, LeadStatus, Priority } from './leadApi';
import { priorities, statuses, userName } from './leadApi';

export function LeadBadge({status}:{status:LeadStatus}) {
  return <span className={'lead-state lead-state--'+status}>{statuses[status]}</span>;
}
export function PriorityBadge({priority}:{priority:Priority}) {
  return <span className={'lead-priority lead-priority--'+priority}><span aria-hidden="true"/>{priorities[priority]}</span>;
}
export function DirectionBadges({lead}:{lead:Pick<LeadRow,'supplier_interest'|'customer_interest'>}) {
  return <div className="commercial-badges">{lead.supplier_interest&&<Badge tone="green">Supplier</Badge>}{lead.customer_interest&&<Badge tone="blue">Customer</Badge>}</div>;
}
export function BDRSelect({options,value,onChange,required=true}:{options:LeadOptions;value:string;onChange:(v:string)=>void;required?:boolean}) {
  return <label className="commercial-form-field">BDR<select required={required} value={value} onChange={e=>onChange(e.target.value)}><option value="">Select BDR…</option>
    {options.bdrs.map(b=><option value={b.id} key={b.id}>{userName(options.bdrs,b.id)}</option>)}
  </select>{!options.bdrs.length&&<span className="commercial-muted">No eligible BDRs. An administrator can assign the BDR responsibility in Commercial Roles.</span>}</label>;
}
export function MetaFields({value,onChange}:{value:LeadMeta;onChange:(v:LeadMeta)=>void}) {
  return <div className="lead-fields">
    <fieldset className="lead-direction"><legend>Prospecting interest</legend>
      <label className="commercial-check"><input type="checkbox" checked={value.supplier_interest} onChange={e=>onChange({...value,supplier_interest:e.target.checked})}/>Supplier</label>
      <label className="commercial-check"><input type="checkbox" checked={value.customer_interest} onChange={e=>onChange({...value,customer_interest:e.target.checked})}/>Customer</label>
    </fieldset>
    <div className="commercial-form-grid"><label>Priority<select value={value.priority} onChange={e=>onChange({...value,priority:e.target.value as Priority})}>
      <option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option>
    </select></label><label className="commercial-wide">Notes<textarea rows={4} maxLength={10000} value={value.notes} onChange={e=>onChange({...value,notes:e.target.value})}/></label></div>
  </div>;
}
export const defaultMeta:LeadMeta={supplier_interest:true,customer_interest:false,priority:'normal',notes:''};
