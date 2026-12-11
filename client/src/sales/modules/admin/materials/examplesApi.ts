import { salesRequest } from '../../../core/api/salesApi';
export interface ExampleInput {
 supplier_id?:string|null; grade_id:string; title:string; description:string; identification_notes:string; purchasing_notes:string; selling_notes:string; quality_notes:string; status:'draft'|'published'; is_active:boolean; sort_order:number; attribute_value_ids:string[];
}
export interface MaterialExample extends ExampleInput { id:string; created_at:string; updated_at:string; image_count?:number; video_count?:number; }
const base='/admin/materials/examples';
export const examplesApi={list:()=>salesRequest<MaterialExample[]>(base),create:(input:ExampleInput)=>salesRequest<MaterialExample>(base,{method:'POST',body:JSON.stringify(input)}),update:(id:string,input:ExampleInput)=>salesRequest<MaterialExample>(`${base}/${id}`,{method:'PATCH',body:JSON.stringify(input)})};
