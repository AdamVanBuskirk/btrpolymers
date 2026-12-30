import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import router from './router.mjs';
import {getTable,request,calls,salesDb} from './mock.mjs';
const seed=(table,b)=>{const x={id:uuid(),is_active:true,...b};getTable(table).push(x);return x;};
const user=(role,platform='employee',active=true)=>{const x=seed('sales_users',{first_name:role,last_name:'Synthetic',role:platform,is_active:active});if(platform!=='admin')seed('sales_commercial_user_roles',{user_id:x.id,role_code:role});return x;};
const bdr=user('bdr'),ae=user('ae'),am=user('am'),dg=user('demand_generation'),lead=user('leadership'),admin=user('admin','admin'),inactive=user('ae','employee',false);
const now=new Date(),parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
const field=t=>parts.find(x=>x.type===t).value,today=field('year')+'-'+field('month')+'-'+field('day');
const delta=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const monday=delta(today,-((new Date(today).getUTCDay()+6)%7)),next=delta(monday,7),last=delta(monday,-7);
const rpcs=['sales_commercial_goal_config','sales_commercial_save_goals','sales_commercial_weekly_scorecard','sales_commercial_pipeline_history','sales_commercial_capture_pipeline_manual'];
const orig=salesDb.rpc;let fail=null,checks=0;
salesDb.rpc=async(name,p)=>{
 if(!rpcs.includes(name))return orig(name,p);
 calls.push(['rpc',name,p]);if(fail){const error=fail;fail=null;return {error};}
 return {data:{rpc:name,...p},error:null};
};
async function run(method,path,want,u,query={},body={}){
 const r=await request(router,method,'/performance/'+path,{user:u,query,body});
 assert.equal(r.statusCode,want,method+' '+path+' '+JSON.stringify(r.result));assert.equal(r.headers['Cache-Control'],'no-store');checks++;return r.result;
}
for(const u of [bdr,ae,am,dg,lead,admin,inactive]){
 for(const role of ['bdr','ae']){
  const mine=role==='bdr'?[bdr,dg,lead,admin].includes(u):[ae,lead,admin].includes(u),
   team=role==='bdr'?[dg,lead,admin].includes(u):[lead,admin].includes(u);
  await run('GET','scorecard',mine?200:403,u,{role,scope:'mine',week:monday});
  await run('GET','scorecard',team?200:403,u,{role,scope:'team',week:monday});
 }
 await run('GET','history',[ae,lead,admin].includes(u)?200:403,u,{scope:'mine',start:today,end:today});
 await run('GET','history',[lead,admin].includes(u)?200:403,u,{scope:'team',start:today,end:today});
 await run('POST','history/capture',[lead,admin].includes(u)?200:403,u);
 await run('GET','goals',u===admin?200:403,u,{role:'bdr',week:monday});
 await run('POST','goals',u===admin?201:403,u,{}, {role:'bdr',user_id:null,week:monday,goals:{outbound_calls:50},expected:null});
}
let r=await run('GET','scorecard',200,dg,{role:'bdr',week:last});
assert.deepEqual(r,{rpc:'sales_commercial_weekly_scorecard',p_actor:dg.id,p_role:'bdr',p_scope:'team',p_week:last});
r=await run('GET','scorecard',200,ae,{role:'ae',week:last});
assert.equal(r.p_scope,'mine');assert.equal(r.p_actor,ae.id);
for(const q of [{role:'am'},{role:['ae']},{scope:'any'},{week:'2025-02-30'},{week:delta(monday,1)},{week:next},{week:delta(monday,-371)}])await run('GET','scorecard',400,ae,{role:'ae',week:monday,...q});
r=await run('GET','goals',200,admin,{role:'ae',week:next,user_id:ae.id});
assert.deepEqual(r,{rpc:'sales_commercial_goal_config',p_actor:admin.id,p_role:'ae',p_user:ae.id,p_week:next});
for(const q of [{role:'am'},{week:delta(monday,1)},{week:delta(monday,371)},{user_id:'invalid'},{user_id:['invalid']}])await run('GET','goals',400,admin,{role:'ae',week:monday,...q});
const input={role:'bdr',user_id:bdr.id,week:monday,goals:{outbound_calls:250,target_call_rate:3.25,logged_callback_rate:null},expected:uuid()};
r=await run('POST','goals',201,admin,{},input);
assert.deepEqual(r,{rpc:'sales_commercial_save_goals',p_actor:admin.id,p_role:'bdr',p_user:bdr.id,p_week:monday,p_goals:input.goals,p_expected:input.expected});
await run('POST','goals',201,admin,{}, {...input,user_id:null,goals:{},week:next,expected:null});
await run('POST','goals',201,admin,{}, {...input,goals:{},expected:null});
for(const goals of [[],null,{foo:1},{won:2},{outbound_calls:0},{outbound_calls:1.1},{outbound_calls:1000001},{outbound_calls:'2'},{target_call_rate:100.01},{target_call_rate:.001},{target_call_rate:-4},{target_call_rate:Infinity},JSON.parse('{"__proto__":10}')])await run('POST','goals',400,admin,{}, {...input,goals});
for(const bad of [{...input,user_id:null,goals:{logged_callback_rate:null}},{...input,user_id:'invalid'},{...input,expected:'invalid'},{...input,week:last},{...input,week:delta(monday,1)},{...input,extra:'bad'}])await run('POST','goals',400,admin,{},bad);
const {expected,...noExpected}=input;await run('POST','goals',400,admin,{},noExpected);
for(const q of [{start:'2025-02-30'},{end:delta(today,1)},{start:delta(today,-366)},{start:today,end:delta(today,-1)},{scope:'all'}])await run('GET','history',400,ae,{start:today,end:today,...q});
r=await run('GET','history',200,lead,{scope:'team',start:delta(today,-10),end:today});assert.deepEqual(r,{rpc:'sales_commercial_pipeline_history',p_actor:lead.id,p_scope:'team',p_start:delta(today,-10),p_end:today});
r=await run('POST','history/capture',200,lead);assert.deepEqual(r,{rpc:'sales_commercial_capture_pipeline_manual',p_actor:lead.id});
for(const [code,expected] of [['42501',403],['23514',400],['40001',409],['XX000',500]]){fail={code,message:'private internal DB data'};r=await run('POST','goals',expected,admin,{},input);assert(!JSON.stringify(r).includes('private internal DB data'));}
console.log('Passed '+checks+' mocked performance API permission, validation, argument and error checks.');
