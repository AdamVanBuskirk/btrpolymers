import {salesRequest} from '../../../core/api/salesApi';
export interface SupplierInput {name:string;city:string;state:string;website:string;notes:string;is_active:boolean}
export interface Supplier extends SupplierInput {id:string;created_at:string;example_count?:number}
export const blankSupplier:SupplierInput={name:'',city:'',state:'',website:'',notes:'',is_active:true};
const base='/admin/materials/suppliers';
export const suppliersApi={list:()=>salesRequest<Supplier[]>(base),create:(v:SupplierInput)=>salesRequest<Supplier>(base,{method:'POST',body:JSON.stringify(v)}),update:(id:string,v:SupplierInput)=>salesRequest<Supplier>(`${base}/${id}`,{method:'PATCH',body:JSON.stringify(v)})};
