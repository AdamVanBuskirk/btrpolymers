import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import router from './router.mjs';
import {getTable,request,calls,salesDb} from './mock.mjs';
const seed=(table,b)=>{const x={id:uid(),is_active:true,...b};getTable(table).push(x);return x;};
const user=(role,platform='employee')=>{const u=seed('sales_users',{first_name:role,last_name:'Synthetic',role:platform});if(platform!=='admin')seed('sales_commercial_user_roles',{user_id:u.id,role_code:role});return u;};
const ae=user('ae'),other=user('ae'),third=user('ae'),bdr=user('bdr'),am=user('am'),manager=user('leadership'),admin=user('admin','admin');
const S='sales_commercial_matching_streams',A='sales_commercial_matching_allocations',H='sales_commercial_material_allocation_history',R='sales_commercial_matching_rollup';
const stream=(owner,direction,company,lbs,overrides={})=>seed(S,{owner_user_id:owner.id,direction,company_name:company,opportunity_id:uid(),opportunity_version:1,
 search_text:company+' HDPE',eligible:true,monthly_lbs:lbs,available_lbs:lbs,reserved_lbs:0,confirmed_lbs:0,material:'HDPE',grade_id:null,private_contact:'NEVER RETURN',...overrides});
const s=stream(ae,'supplier','Supplier A',200000),c=stream(other,'customer','Customer B',120000),c2=stream(ae,'customer','Customer C',80000),c3=stream(third,'customer','Customer D',100000),
 s2=stream(third,'supplier','Supplier E',100000),archived=stream(other,'supplier','Archived',1000,{eligible:false}),unknown=stream(ae,'supplier','Unknown',null);
const setup=seed('sales_commercial_target_settings',{id:true,target_spread:.06,warehouse_rate:.02});
const flow=seed(A,{supplier_material_id:s.id,customer_material_id:c.id,supplier_owner_id:ae.id,customer_owner_id:other.id,
 supplier_opportunity_id:s.opportunity_id,customer_opportunity_id:c.opportunity_id,supplier:s,customer:c,monthly_lbs:10000,status:'planned',eligible:true,version:1,search_text:'Supplier A Customer B'});
const privateFlow=seed(A,{supplier_owner_id:third.id,customer_owner_id:other.id,supplier_opportunity_id:s2.opportunity_id,customer_opportunity_id:c.opportunity_id,status:'confirmed',version:1,search_text:'Supplier E Customer B'});
for(const a of [flow,privateFlow]){a.owner_ids=[a.supplier_owner_id,a.customer_owner_id];a.opportunity_ids=[a.supplier_opportunity_id,a.customer_opportunity_id];}
seed(H,{allocation_id:flow.id,version:1,actor_user_id:ae.id,actor_name:'Synthetic',change_note:'Test'});
seed(H,{allocation_id:privateFlow.id,version:1,actor_user_id:third.id});
seed(R,{owner_user_id:ae.id,active_count:1,held_count:0,planned_lbs:10000,confirmed_lbs:0,priced_count:1,monthly_gp:600});
seed(R,{owner_user_id:null,active_count:2,held_count:0,planned_lbs:10000,confirmed_lbs:10000,priced_count:2,monthly_gp:1200});

let rpcError=null;
const baseRpc=salesDb.rpc;
salesDb.rpc=async(name,p)=>{
 if(name!=='sales_commercial_save_material_allocation')return baseRpc(name,p);
 calls.push(['rpc',name,p]);
 if(rpcError){const error=rpcError;rpcError=null;return {error};}
 return {data:{id:p.p_id,version:p.p_version+1,status:p.p_status},error:null};
};
let checks=0;
async function run(method,path,expected,u=ae,body={},query={}){
 const r=await request(router,method,'/matching'+path,{user:u,body,query});
 assert.equal(r.statusCode,expected,method+' '+path+' '+JSON.stringify(r.result));assert.equal(r.headers['Cache-Control'],'no-store');checks++;return r.result;
}
for(const u of [bdr,am])for(const path of ['/streams','/allocations','/settings','/summary'])await run('GET',path,403,u);
await run('POST','/allocations',403,bdr);
const shared=await run('GET','/streams',200);
assert.equal(shared.total,3);assert.equal(shared.items.some(x=>x.private_contact),false);assert.equal(shared.items.some(x=>x.id===archived.id),false);
assert.equal((await run('GET','/streams',200,ae,{}, {scope:'mine'})).total,2);
assert.equal((await run('GET','/streams',200,ae,{}, {direction:'customer',scope:'mine'})).total,1);
assert.equal((await run('GET','/streams',200,ae,{}, {direction:'customer',availability:'available'})).total,3);
assert.equal((await run('GET','/streams',200,ae,{}, {availability:'unknown'})).total,1);
assert.equal((await run('GET','/streams',200,ae,{}, {opportunity_id:s.opportunity_id})).total,1);
assert.equal((await run('GET','/streams',200,ae,{}, {exclude_opportunity:s.opportunity_id})).total,2);
assert.equal((await run('GET','/streams',200,ae,{}, {q:'Supplier E'})).total,1);
await run('GET','/streams',400,ae,{}, {direction:'bad'});
await run('GET','/streams',400,ae,{}, {scope:'team'});
await run('GET','/streams',400,ae,{}, {opportunity_id:'invalid'});
await run('GET','/streams',400,ae,{}, {page:'NaN'});
await run('GET','/streams',400,ae,{}, {page_size:'101'});
await run('GET','/streams/'+archived.id,404);
assert.equal((await run('GET','/streams/'+s.id,200)).id,s.id);
assert.equal((await run('GET','/settings',200)).target_spread,.06);
assert.equal((await run('GET','/allocations',200)).total,1);
assert.equal((await run('GET','/allocations',200,other)).total,2);
assert.equal((await run('GET','/allocations',200,manager,{}, {scope:'team'})).total,2);
assert.equal((await run('GET','/allocations',200,admin,{}, {scope:'team',opportunity_id:c.opportunity_id})).total,2);
assert.equal((await run('GET','/allocations',200,ae,{}, {opportunity_id:c.opportunity_id})).total,1);
assert.equal((await run('GET','/allocations',200,ae,{}, {opportunity_id:s2.opportunity_id})).total,0);
await run('GET','/allocations',403,ae,{}, {scope:'team'});
await run('GET','/allocations',400,ae,{}, {status:'bad'});
await run('GET','/allocations/'+privateFlow.id,404);
await run('GET','/allocations/'+privateFlow.id+'/history',404);
assert.equal((await run('GET','/allocations/'+flow.id+'/history',200)).total,1);
assert.equal((await run('GET','/allocations/'+privateFlow.id+'/history',200,manager,{}, {scope:'team'})).total,1);
assert.equal((await run('GET','/summary',200)).monthly_gp,600);
assert.equal((await run('GET','/summary',200,manager,{}, {scope:'team'})).active_count,2);
assert.equal((await run('GET','/summary',200,third)).active_count,0);
await run('GET','/summary',403,ae,{}, {scope:'team'});

const input={id:uid(),action:'create',version:0,supplier_material_id:s.id,customer_material_id:c.id,supplier_version:1,customer_version:1,
 monthly_lbs:120000,status:'planned',buy_price:.10,sell_price:.20,freight_per_lb:.02,through_warehouse:true,warehouse_per_lb:.02,compatibility_note:'',notes:'Synthetic',change_note:'Matched'};
await run('POST','/allocations',201,ae,input);
let rpc=calls.at(-1);assert.equal(rpc[1],'sales_commercial_save_material_allocation');assert.equal(rpc[2].p_actor,ae.id);assert.equal(rpc[2].p_monthly_lbs,120000);assert.equal(rpc[2].p_warehouse,.02);
for(const [key,value] of [['action','invalid'],['version',1],['supplier_version',0],['customer_version','1'],['monthly_lbs',0],['monthly_lbs',null],['monthly_lbs',.0001],['buy_price',101],['sell_price',.1234567],['freight_per_lb',-.01],['warehouse_per_lb',null],['through_warehouse','true'],['status','released'],['change_note',''],['supplier_material_id','invalid'],['customer_material_id',s.id],['compatibility_note','a'.repeat(2001)]])await run('POST','/allocations',400,ae,{...input,[key]:value});
await run('POST','/allocations',400,ae,{...input,p_actor:other.id});
await run('POST','/allocations',400,ae,{...input,through_warehouse:false});
await run('POST','/allocations',400,ae,{...input,status:'confirmed',freight_per_lb:null});
await run('POST','/allocations',201,ae,{...input,buy_price:null,sell_price:null,freight_per_lb:null}); // planned unknown rates
await run('POST','/allocations',201,other,{...input,status:'confirmed'});
const update={...input,id:flow.id,action:'update',version:1};
await run('POST','/allocations',200,ae,update);
await run('POST','/allocations',400,ae,{...update,version:0});
await run('POST','/allocations',200,ae,{...update,action:'release',status:'released',monthly_lbs:null,supplier_version:0,customer_version:0});
rpc=calls.at(-1);assert.equal(rpc[2].p_action,'release');assert.equal(rpc[2].p_supplier_version,null);
for(const [code,status,message] of [['40001',409],['40P01',409],['23505',409],['42501',403],['P0002',404],['23514',400,'Allocation exceeds available supplier or customer pounds'],['23514',400,'Explain material compatibility before matching different or unspecified grades']]){
 rpcError={code,message};const response=await run('POST','/allocations',status,ae,input);if(message)assert.equal(response.message,message);
}
console.log('Passed '+checks+' mocked matching API checks (database RPC effects not simulated).');
