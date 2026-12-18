import { supabase } from '../../../../Core/supabase';
import { salesRequest } from '../../../core/api/salesApi';
export type RecordData = Record<string, string | number | boolean | null>;
export type Catalog = Record<string, RecordData[]>;
const base='/admin/manufacturing';
export const manufacturingApi={catalog:()=>salesRequest<Catalog>(`${base}/catalog`),save:(resource:string,key:string,input:RecordData)=>salesRequest<RecordData>(`${base}/${resource}${key?'/'+key:''}`,{method:key?'PATCH':'POST',body:JSON.stringify(input)}),remove:(resource:string,key:string)=>salesRequest<void>(`${base}/${resource}/${key}`,{method:'DELETE'})};

export async function uploadManufacturingImage(file:File, metadata:Record<string,string>):Promise<RecordData>{
 const {data}=await supabase.auth.getSession(); const token=data.session?.access_token;
 if(!token)throw new Error('Please log in again.');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10*1024*1024||!file.size)throw new Error('Choose a JPEG, PNG or WebP image up to 10 MB.');
 const response=await fetch(`/api/sales/admin/manufacturing/media/upload?${new URLSearchParams(Object.entries(metadata).filter(([key,value])=>key!=='source_url'||!!value))}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':file.type},body:file});
 const body=await response.json().catch(()=>({})); if(!response.ok)throw new Error(body.message||`Upload failed (${response.status})`);return body;
}
