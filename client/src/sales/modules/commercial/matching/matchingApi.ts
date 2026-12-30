import {salesRequest} from '../../../core/api/salesApi';
import type {Page} from '../prospects/prospectApi';

export type Direction='supplier'|'customer';
export type AllocationStatus='planned'|'confirmed'|'released';
export interface Stream {
 id:string;source_material_id:string;opportunity_id:string;direction:Direction;material:string;grade_id:string|null;grade_name:string|null;
 packaging:string;quality:string;monthly_lbs:number|null;side_price:number|null;needs_counterparty:boolean;is_active:boolean;average_load_lbs:number|null;
 load_frequency:string;owner_user_id:string;owner_name:string;company_id:string;company_name:string;facility_name:string|null;city:string|null;state_region:string|null;
 opportunity_status:string;scope_active:boolean;opportunity_version:number;eligible:boolean;reserved_lbs:number;confirmed_lbs:number;available_lbs:number|null;
}
export interface Allocation {
 id:string;supplier_material_id:string;customer_material_id:string;monthly_lbs:number;status:AllocationStatus;buy_price:number|null;sell_price:number|null;freight_per_lb:number|null;
 through_warehouse:boolean;warehouse_per_lb:number;compatibility_note:string;notes:string;release_reason:string;version:number;created_at:string;updated_at:string;released_at:string|null;
 supplier_opportunity_id:string;customer_opportunity_id:string;supplier_owner_id:string;customer_owner_id:string;supplier:Stream;customer:Stream;eligible:boolean;
 monthly_revenue:number|null;spread_per_lb:number|null;monthly_gp:number|null;
}
export interface AllocationInput {
 id:string;action:'create'|'update'|'release';version:number;supplier_material_id:string;customer_material_id:string;supplier_version:number;customer_version:number;
 monthly_lbs:number|null;status:AllocationStatus;buy_price:number|null;sell_price:number|null;freight_per_lb:number|null;through_warehouse:boolean;warehouse_per_lb:number;
 compatibility_note:string;notes:string;change_note:string;
}
export interface AllocationEvent {id:string;allocation_id:string;version:number;actor_user_id:string;actor_name:string;action:'create'|'update'|'release';before_data:AllocationInput|null;after_data:AllocationInput;change_note:string;occurred_at:string}
export interface AllocationSummary {active_count:number;held_count:number;planned_lbs:number;confirmed_lbs:number;priced_count:number;monthly_gp:number|null}
export interface MatchingSettings {target_spread:number;warehouse_rate:number}
const base='/commercial/matching';
const get=<T,>(url:string,signal?:AbortSignal)=>salesRequest<T>(base+url,{signal});
export const matchingApi={
 streams:(query:string,signal?:AbortSignal)=>get<Page<Stream>>('/streams?'+query,signal),
 stream:(id:string,signal?:AbortSignal)=>get<Stream>('/streams/'+encodeURIComponent(id),signal),
 allocations:(query:string,signal?:AbortSignal)=>get<Page<Allocation>>('/allocations?'+query,signal),
 allocation:(id:string,scope:string,signal?:AbortSignal)=>get<Allocation>('/allocations/'+encodeURIComponent(id)+'?scope='+encodeURIComponent(scope),signal),
 history:(id:string,scope:string,page:number,signal?:AbortSignal)=>get<Page<AllocationEvent>>('/allocations/'+encodeURIComponent(id)+'/history?scope='+encodeURIComponent(scope)+'&page='+page,signal),
 summary:(scope:string,signal?:AbortSignal)=>get<AllocationSummary>('/summary?scope='+encodeURIComponent(scope),signal),
 settings:(signal?:AbortSignal)=>get<MatchingSettings>('/settings',signal),
 save:(input:AllocationInput)=>salesRequest<{id:string;version:number;status:AllocationStatus}>(base+'/allocations',{method:'POST',body:JSON.stringify(input)})
};
export const streamName=(s:Stream)=>s.material||s.grade_name||'Unspecified material';
export const streamLocation=(s:Stream)=>[s.facility_name||'Corporate',s.city,s.state_region].filter(Boolean).join(' · ');
export const compatible=(s:Stream,c:Stream)=>s.grade_id||c.grade_id?!!s.grade_id&&s.grade_id===c.grade_id:!!s.material.trim()&&s.material.trim().toLowerCase()===c.material.trim().toLowerCase();
export const allocationSpread=(buy:number|null,sell:number|null,freight:number|null,warehouse:number)=>buy===null||sell===null||freight===null?null:Number((sell-buy-freight-warehouse).toFixed(6));
export function maxAllocation(s:Stream,c:Stream,existing=0){return s.available_lbs===null||c.available_lbs===null?null:Math.max(0,Number((Math.min(s.available_lbs,c.available_lbs)+existing).toFixed(3)));}
export const validDecimal=(n:number|null,min:number,max:number,precision:number)=>n!==null&&Number.isFinite(n)&&n>=min&&n<=max&&Number(n.toFixed(precision))===n;
export const allocationLabels:Record<AllocationStatus,string>={planned:'Planned',confirmed:'Confirmed',released:'Released'};
