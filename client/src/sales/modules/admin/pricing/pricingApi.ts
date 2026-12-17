import { salesRequest } from '../../../core/api/salesApi';
export type Basis = 'unspecified'|'pickup'|'delivered';
export interface ProfileInput {grade_id:string;name:string;description:string;sort_order:number;is_active:boolean;attribute_value_ids:string[];example_ids:string[];}
export interface GuidanceInput {effective_date:string;buy_low:number|null;buy_high:number|null;sell_low:number|null;sell_high:number|null;price_basis:Basis;notes:string;}
export interface ObservationInput {source_type:'transaction'|'market_benchmark'|'supplier_quote'|'customer_quote';side:'buy'|'sell';observed_date:string;price_dollars_per_lb:number;weight_lbs:number|null;price_basis:Basis;source_reference:string;external_system:string|null;external_record_id:string|null;notes:string;}
export interface Guidance extends GuidanceInput {id:string;created_at:string;}
export interface Observation extends ObservationInput {id:string;}
export interface Profile extends ProfileInput {id:string;current_guidance:Guidance|null;}
export interface Detail extends Profile {guidance:Guidance[];observations:Observation[];}
const base='/admin/pricing/profiles';
const write=<T>(path:string,method:string,input:unknown)=>salesRequest<T>(path,{method,body:JSON.stringify(input)});
export const pricingApi={list:()=>salesRequest<Profile[]>(base),detail:(id:string)=>salesRequest<Detail>(`${base}/${id}`),save:(id:string,input:ProfileInput)=>write<Profile>(id?`${base}/${id}`:base,id?'PATCH':'POST',input),guidance:(id:string,gid:string,input:GuidanceInput)=>write<Guidance>(`${base}/${id}/guidance${gid?`/${gid}`:""}`,gid?"PATCH":"POST",input),remove:(id:string,kind:"profile"|"guidance"|"observations",rid:string="")=>salesRequest<void>(`${base}/${id}${kind==="profile"?"":`/${kind}/${rid}`}`,{method:"DELETE"}),observation:(id:string,oid:string,input:ObservationInput)=>write<Observation>(`${base}/${id}/observations${oid?`/${oid}`:''}`,oid?'PATCH':'POST',input)};
