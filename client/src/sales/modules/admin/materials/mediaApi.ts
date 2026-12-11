import { supabase } from '../../../../Core/supabase';
import { salesRequest, SalesApiError } from '../../../core/api/salesApi';
export interface MaterialMedia { id:string; example_id:string; original_filename:string; media_type:'image'|'video'; mime_type:string|null; size_bytes:number|null; external_url?:string|null; embed_provider?:'youtube'|'vimeo'|null; caption:string; sort_order:number; is_primary:boolean; signed_url:string|null; }
const path=(id:string)=>`/admin/materials/examples/${encodeURIComponent(id)}/media`;
export const mediaApi={
 link:(id:string,url:string,media_type:'image'|'video',caption:string)=>salesRequest<MaterialMedia>(`${path(id)}/link`,{method:'POST',body:JSON.stringify({url,media_type,caption})}),
 list:(id:string)=>salesRequest<MaterialMedia[]>(path(id)),
 update:(id:string,m:string,caption:string,sort_order:number)=>salesRequest<MaterialMedia>(`${path(id)}/${m}`,{method:'PATCH',body:JSON.stringify({caption,sort_order})}),
 primary:(id:string,m:string)=>salesRequest(`${path(id)}/${m}/primary`,{method:'PUT'}),
 remove:(id:string,m:string)=>salesRequest<void>(`${path(id)}/${m}`,{method:'DELETE'}),
 async upload(id:string,file:File,progress:(n:number)=>void):Promise<MaterialMedia>{
 const {data}=await supabase.auth.getSession();const token=data.session?.access_token;if(!token)throw new SalesApiError('Please log in again.',401);
 return new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('POST',`/api/sales${path(id)}?filename=${encodeURIComponent(file.name)}`);x.setRequestHeader('Authorization',`Bearer ${token}`);x.setRequestHeader('Content-Type',file.type);x.timeout=300000;x.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(e.loaded/e.total*100));};x.onload=()=>{let body:any;try{body=JSON.parse(x.responseText);}catch{body={};}if(x.status>=200&&x.status<300)resolve(body);else reject(new SalesApiError(body.message||body.error||`Upload failed (${x.status})`,x.status));};x.onerror=()=>reject(new Error('Network error during upload.'));x.ontimeout=()=>reject(new Error('Upload timed out.'));x.onabort=()=>reject(new Error('Upload canceled.'));x.send(file);});
 }
};
