import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import router from './router.mjs';
import {getTable,request,calls,salesDb} from './mock.mjs';
const seed=(table,b)=>{const x={id:id(),is_active:true,...b};getTable(table).push(x);return x;};
const user=(role,platform='employee',active=true)=>{const u=seed('sales_users',{first_name:role,last_name:'Synthetic',role:platform,is_active:active});if(platform!=='admin')seed('sales_commercial_user_roles',{user_id:u.id,role_code:role});return u;};
const bdr=user('bdr'),ae=user('ae'),am=user('am'),dg=user('demand_generation'),manager=user('leadership'),admin=user('admin','admin'),inactive=user('ae','employee',false);
let fail=null,checks=0;const base=salesDb.rpc;
salesDb.rpc=async(name,p)=>{
 if(!name.endsWith('_analytics'))return base(name,p);
 calls.push(['rpc',name,p]);
 if(fail){const error=fail;fail=null;return {error};}
 return {data:{report:name,...p},error:null};
};
async function run(method,path,want,u,query={},body={}) {
 const r=await request(router,method,path,{user:u,query,body});
 assert.equal(r.statusCode,want,path+' '+JSON.stringify(r.result));assert.equal(r.headers['Cache-Control'],'no-store');checks++;return r.result;
}
const get=(path,want,u,query={})=>run('GET','/analytics/'+path,want,u,query);
const dates={start:'2025-12-01',end:'2025-12-07'};
for(const a of [bdr,ae,am,dg,manager,admin,inactive]){
 const prospect=[bdr,dg,manager,admin].includes(a),sale=[ae,manager,admin].includes(a);
 for(const path of ['prospecting','sales','forecast']) {
  const access=path==='prospecting'?prospect:sale,team=path==='prospecting'?[dg,manager,admin].includes(a):[manager,admin].includes(a);
  await get(path,access?200:403,a,path==='forecast'?{}:dates);
  await get(path,team?200:403,a,{scope:'team',...(path==='forecast'?{}:dates)});
 }
}
let r=await get('prospecting',200,bdr,dates);
assert.deepEqual(r,{report:'sales_commercial_prospecting_analytics',p_actor:bdr.id,p_scope:'mine',p_start:dates.start,p_end:dates.end});
r=await get('sales',200,manager,{...dates,stale_days:'14',attention:'leadership',page:'3'});
assert.deepEqual(r,{report:'sales_commercial_sales_analytics',p_actor:manager.id,p_scope:'team',p_start:dates.start,p_end:dates.end,p_stale_days:14,p_attention:'leadership',p_page:3});
r=await get('forecast',200,ae,{category:'unreserved_supply',page:'2'});
assert.deepEqual(r,{report:'sales_commercial_forecast_analytics',p_actor:ae.id,p_scope:'mine',p_category:'unreserved_supply',p_page:2});
for(const q of [{scope:'all'},{scope:['mine']},{start:'2025-02-30'},{start:'0000-01-01'},{end:'2099-01-01'},{start:'2025-12-08'},{start:'2023-12-01'},{end:['2025-12-07']}])await get('prospecting',400,bdr,{...dates,...q});
for(const q of [{stale_days:'0'},{stale_days:'366'},{stale_days:'1.5'},{attention:'bogus'},{page:'0'},{page:'100001'}])await get('sales',400,ae,{...dates,...q});
for(const q of [{category:'both'},{page:'-1'},{page:['1']}])await get('forecast',400,ae,q);
for(const [code,status] of [['42501',403],['23514',400],['XX000',500]]){fail={code,message:'PRIVATE DB INFO'};const v=await get('forecast',status,ae);assert.equal(JSON.stringify(v).includes('PRIVATE DB INFO'),false);}
const opt={name:'My leadership requirement',classification:null,delay_days:2,sort_order:5,is_active:true,leadership_attention:true};
r=await run('POST','/opportunities/config/options/requirement',201,admin,{},opt);
const created=getTable('sales_commercial_opportunity_options').find(x=>x.name===opt.name);assert.equal(created.leadership_attention,true);
await run('PATCH','/opportunities/config/options/'+created.id,200,admin,{}, {...opt,leadership_attention:false});
assert.equal(created.leadership_attention,false);
await run('POST','/opportunities/config/options/activity',400,admin,{}, {...opt,classification:'advance'});
await run('POST','/opportunities/config/options/requirement',403,ae,{},opt);
console.log('Passed '+checks+' mocked analytics API and leadership configuration checks.');
