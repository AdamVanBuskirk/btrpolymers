import { randomUUID } from 'node:crypto';
export const tables = new Map();
export const calls = [];
export const getTable = t => {
  if(!tables.has(t)) tables.set(t,[]);
  return tables.get(t);
};
class Query {
  constructor(t){this.t=t;this.filters=[];this.columns='*';this.sort=[];this.method='select';this.one=false;this.optional=false;}
  select(c='*',opts){this.columns=c;this.count=opts?.count;return this;}
  eq(k,v){this.filters.push(x=>x[k]===v);return this;}
  or(v){const f=v.split(',').map(part=>part.split('.eq.'));this.filters.push(x=>f.some(([k,value])=>x[k]===value));return this;}
  gt(k,v){this.filters.push(x=>x[k]>v);return this;}
  neq(k,v){this.filters.push(x=>x[k]!==v);return this;}
  is(k,v){return this.eq(k,v);}
  not(k,op,v){this.filters.push(x=>v===null?x[k]!=null:x[k]!==v);return this;}
  in(k,v){this.filters.push(x=>v.includes(x[k]));return this;}
  contains(k,v){this.filters.push(x=>Array.isArray(x[k])&&v.every(a=>x[k].includes(a)));return this;}
  ilike(k,v){const p=v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/%/g,'.*').replace(/_/g,'.');this.filters.push(x=>new RegExp('^'+p+'$','i').test(x[k]??''));return this;}
  order(k,opt){this.sort.push([k,opt?.ascending!==false]);return this;}
  limit(n){this.hi=n-1;return this;}
  range(a,b){this.lo=a;this.hi=b;return this;}
  single(){this.one=true;return this;}
  maybeSingle(){this.one=true;this.optional=true;return this;}
  insert(v){this.method='insert';this.values=v;return this;}
  update(v){this.method='update';this.values=v;return this;}
  then(resolve,reject){try{resolve(this.run());}catch(e){reject?.(e);}}
  run(){
    calls.push([this.t,this.method]);
    let table=getTable(this.t);
    if(this.t==='sales_commercial_lead_scope_directory'||this.t==='sales_commercial_lead_directory'){
      const scopes=[];
      for(const c of getTable('sales_commercial_companies')){
        const facilities=[null,...getTable('sales_commercial_facilities').filter(f=>f.company_id===c.id)];
        for(const f of facilities){
          const account=getTable('sales_commercial_accounts').find(a=>a.company_id===c.id&&a.facility_id===(f?.id||null));
          const lead=getTable('sales_commercial_leads').find(l=>l.account_id===account?.id);
          scopes.push({scope_key:(f?'facility:'+f.id:'corporate:'+c.id),company_name:c.name,company_id:c.id,industry:c.industry||null,facility_id:f?.id||null,facility_name:f?.name||null,city:f?.city||null,state_region:f?.state_region||null,account_id:account?.id||null,lead_id:lead?.id||null,lead_status:lead?.status||null,scope_active:c.is_active&&(f?.is_active??true)&&(account?.is_active??true),search_text:[c.name,c.industry,c.main_phone,f?.name,f?.city,f?.state_region].filter(Boolean).join(' ')});
        }
      }
      table=this.t.endsWith('scope_directory')?scopes:getTable('sales_commercial_leads').map(l=>{
        const scope=scopes.find(s=>s.account_id===l.account_id);
        const bdr=getTable('sales_users').find(u=>u.id===l.assigned_bdr_id);
        const eligible=bdr?.is_active&&getTable('sales_commercial_user_roles').some(r=>r.user_id===bdr.id&&r.role_code==='bdr'&&r.is_active);
        return {...l,...scope,priority_rank:{low:1,normal:2,high:3}[l.priority],assigned_bdr_eligible:!!eligible,review_due:l.status==='on_hold'&&l.review_on!==null&&l.review_on<=new Date().toISOString().slice(0,10),source_ids:getTable('sales_commercial_lead_origins').filter(o=>o.lead_id===l.id).map(o=>o.source_id),process_ids:getTable('sales_commercial_account_processes').filter(p=>p.account_id===l.account_id&&p.is_active).map(p=>p.process_id)};
      });
    }
    let data=table.filter(r=>this.filters.every(f=>f(r)));
    if(this.method==='insert'){
      const inserted={id:randomUUID(),is_active:true,created_at:new Date().toISOString(),...this.values};
      if(this.t==='sales_commercial_accounts'&&table.some(r=>r.company_id===inserted.company_id&&r.facility_id===inserted.facility_id))return {error:{code:'23505'}};
      if(this.t==='sales_commercial_relationships'&&table.some(r=>r.account_id===inserted.account_id&&r.direction===inserted.direction))return {error:{code:'23505'}};
      table.push(inserted);data=[inserted];
    } else if(this.method==='update'){for(const r of data)Object.assign(r,this.values);}
    data=data.slice();
    for(const [k,asc] of this.sort.slice().reverse())data.sort((a,b)=>((typeof a[k]==='number'&&typeof b[k]==='number'?a[k]-b[k]:String(a[k]??'').localeCompare(String(b[k]??''))))*(asc?1:-1));
    const count=data.length;
    data=data.slice(this.lo??0,this.hi===undefined?undefined:this.hi+1);
    if(this.columns!=='*')data=data.map(r=>Object.fromEntries(this.columns.split(',').map(k=>[k,r[k]])));
    if(this.one)return {data:data[0]??null,error:!data.length&&!this.optional?{code:'PGRST116'}:null};
    return {data,error:null,count};
  }
}
export const salesDb={
  from:t=>new Query(t),
  rpc:async (name,parameters)=>{
    calls.push(['rpc',name,parameters]);
    const p=parameters;
    if(['sales_commercial_log_prospect_activity','sales_commercial_create_prospect_contact','sales_commercial_save_prospect_qualification','sales_commercial_schedule_prospect'].includes(name)){
      const assignment=getTable('sales_commercial_prospect_queue').find(l=>l.id===p.p_lead&&l.assigned_bdr_id===p.p_actor&&l.assignment_id===p.p_assignment);
      if(!assignment)return {error:{code:'42501'}};
      if(p.p_expected_revision===999)return {error:{code:'40001'}};
      return {data:{mock_rpc:name,...p},error:null};
    }
    if(name==='sales_commercial_import_facilities'){
      const source=getTable('sales_commercial_lead_sources')[0];
      return {data:p.p_rows.map(r=>({row_number:r.row_number,status:p.p_apply?'imported':'ready',
        message:'Mock match',plan:{company_id:null,facility_id:null,account_id:null,industry:r.industry,source_id:source.id}})),error:null};
    }
    if(name==='sales_commercial_create_lead'){
      const leads=getTable('sales_commercial_leads'),origins=getTable('sales_commercial_lead_origins');
      if(leads.some(l=>l.account_id===p.p_account_id)||p.p_external_key&&origins.some(o=>o.source_id===p.p_source_id&&o.external_key===p.p_external_key))return{error:{code:'23505'}};
      const l={id:randomUUID(),account_id:p.p_account_id,supplier_interest:p.p_supplier_interest,customer_interest:p.p_customer_interest,priority:p.p_priority,notes:p.p_notes,created_by:p.p_actor_user_id,updated_by:p.p_actor_user_id,status:'available',version:1,assigned_bdr_id:null,reason_id:null,review_on:null,created_at:new Date().toISOString()};
      leads.push(l);
      origins.push({id:randomUUID(),lead_id:l.id,source_id:p.p_source_id,external_key:p.p_external_key,source_reference:p.p_source_reference,created_by:p.p_actor_user_id});
      getTable('sales_commercial_lead_events').push({id:randomUUID(),lead_id:l.id,lead_version:1,event_type:'created',actor_user_id:p.p_actor_user_id,new_status:l.status});
      return{data:{...l},error:null};
    }
    if(name==='sales_commercial_add_lead_origin'){
      const leads=getTable('sales_commercial_leads'),origins=getTable('sales_commercial_lead_origins');
      if(!leads.some(l=>l.id===p.p_lead_id))return{error:{code:'P0002',message:'Lead not found'}};
      const existing=origins.find(o=>o.lead_id===p.p_lead_id&&o.source_id===p.p_source_id&&o.external_key===p.p_external_key);
      if(existing)return{data:{...existing},error:null};
      const origin={id:randomUUID(),lead_id:p.p_lead_id,source_id:p.p_source_id,external_key:p.p_external_key,source_reference:p.p_source_reference,created_by:p.p_actor_user_id};
      origins.push(origin);return{data:origin,error:null};
    }
    if(name==='sales_commercial_edit_lead'||name==='sales_commercial_transition_lead'){
      const l=getTable('sales_commercial_leads').find(l=>l.id===p.p_lead_id);
      if(!l)return{error:{code:'P0002',message:'Lead not found'}};
      if(l.version!==p.p_expected_version)return{error:{code:'40001'}};
      if(name==='sales_commercial_edit_lead'){
        Object.assign(l,{supplier_interest:p.p_supplier_interest,customer_interest:p.p_customer_interest,priority:p.p_priority,notes:p.p_notes,version:l.version+1,updated_by:p.p_actor_user_id});
      }else{
        if(l.status==='disqualified'&&p.p_status!=='available'&&p.p_status!=='disqualified')return{error:{code:'23514',message:'Reopen the disqualified lead before assignment or hold'}};
        if(l.status==='disqualified'&&p.p_status==='available'&&!p.p_note)return{error:{code:'23514',message:'Explain why the disqualified lead is being reopened'}};
        const old={...l};
        if(l.assigned_bdr_id!==p.p_bdr_user_id){
          const assignments=getTable('sales_commercial_lead_assignments');
          for(const a of assignments)if(a.lead_id===l.id&&!a.ended_at){a.ended_at='now';a.ended_by=p.p_actor_user_id;}
          if(p.p_bdr_user_id)assignments.push({id:randomUUID(),lead_id:l.id,bdr_user_id:p.p_bdr_user_id,assigned_by:p.p_actor_user_id,assigned_at:new Date().toISOString(),ended_at:null});
        }
        Object.assign(l,{status:p.p_status,assigned_bdr_id:p.p_bdr_user_id,reason_id:p.p_reason_id,review_on:p.p_review_on,version:l.version+1,updated_by:p.p_actor_user_id});
        getTable('sales_commercial_lead_events').push({id:randomUUID(),lead_id:l.id,lead_version:l.version,event_type:'transition',previous_status:old.status,new_status:l.status,actor_user_id:p.p_actor_user_id,previous_bdr_id:old.assigned_bdr_id,new_bdr_id:l.assigned_bdr_id});
      }
      return{data:{...l},error:null};
    }
    const history=getTable('sales_commercial_account_ownership');
    for(const h of history) if(h.account_id===parameters.p_account_id&&!h.ended_at){h.ended_at='now'; h.ended_by=parameters.p_actor_user_id;}
    if(!parameters.p_owner_user_id)return{data:null,error:null};
    const h={id:randomUUID(),account_id:parameters.p_account_id,owner_user_id:parameters.p_owner_user_id,assigned_by:parameters.p_actor_user_id,ended_at:null,assigned_at:'now'};
    history.push(h);return{data:h,error:null};
  }
};
export const requireIdentity=(req,res,next)=>req.salesUser?next():res.status(401).json({message:'Login required'});
export const requireSalesUser=(req,res,next)=>req.salesUser?.is_active?next():res.status(403).json({message:'Inactive user'});
export function Router(){
 const routes=[];
 const r={routes,use(...fns){routes.push({method:'USE',fns});return r;}};
 for(const method of ['get','put','post','patch','delete'])r[method]=(path,...fns)=>{routes.push({method:method.toUpperCase(),path,fns});return r;};
 return r;
}
export async function request(router,method,path,{user,body={},query={}}={}){
 const req={salesUser:user,params:{},body,query};
 const res={statusCode:200,headers:{},result:undefined,finished:false,setHeader(k,v){this.headers[k]=v;return this;},status(c){this.statusCode=c;return this;},json(d){this.result=d;this.finished=true;return this;}};
 function stack(router,path){
  const fns=[];
  for(const route of router.routes){
   if(route.method==='USE'){
    if(typeof route.fns[0]==='string'){
      const [prefix,nested]=route.fns;
      if(path===prefix||path.startsWith(prefix+'/')){fns.push(...stack(nested,path.slice(prefix.length)||'/'));break;}
    }else fns.push(...route.fns);
    continue;
   }
   if(route.method!==method)continue;
   const keys=[];
   const regex=new RegExp('^'+route.path.replace(/:([A-Za-z]+)/g,(_,key)=>{keys.push(key);return '([^/]+)';})+'$');
   const m=path.match(regex);if(!m)continue;
   keys.forEach((key,i)=>{req.params[key]=m[i+1];});fns.push(...route.fns);break;
  }
  return fns;
 }
 const fns=stack(router,path);
 async function next(){if(!res.finished&&fns.length)await fns.shift()(req,res,next);}
 await next();
 if(!res.finished)throw new Error('No final response');
 return res;
}
