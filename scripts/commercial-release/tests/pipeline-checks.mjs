import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {parsePipeline,normalizePipeline} from './commercialLegacyPipeline.mjs';
import {getTable,request,salesDb} from './mock.mjs';
import {parseSheet,inferKind} from './legacyCsv.mjs';
import router from './router.mjs';
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
const ae=uuid(),reason=uuid(),admin={id:uuid(),role:'admin',is_active:true},employee={id:ae,role:'employee',is_active:true};
getTable('sales_users').push(admin,employee);getTable('sales_commercial_user_roles').push({user_id:ae,role_code:'ae',is_active:true});
getTable('sales_commercial_opportunity_options').push({id:reason,name:'Sample loss reason',kind:'loss',is_active:true});
const synthetic={
 ae_targets:'Account,Location,Material,Stage,Next Contact Attempt,Notes\nSynthetic Company,"Akron, OH",HDPE,1. Calling Account,12/29/2026,Test',
 open:'Account,Facility,Type,Stage,Last Advance,Last Advance Date,Date Created,Next Contact Attempt,Material,Approx Monthly Volume,Buy Price,Freight/WH,Sell Price,Probablility Within 60 Days,Prospector\nSynthetic Company,"Akron, OH",Program,3. Qualified Account,Sample sent,2026-12-20,2026-12-01,12/29/2026,HDPE,80000,0.10,0.04,0.20,0.7,Synthetic BDR',
 won:'Account,Facility,Type,Date Won,Date Created,Material\nSynthetic Company,"Akron, OH",Program,2026-12-22,2026-12-01,HDPE',
 ongoing:'Account,Facility,Type,First Load,Most Recent Load,Material\nSynthetic Company,"Akron, OH",Program,2026-12-22,2026-12-26,HDPE',
 lost:'Account,Facility,Type,Date Lost,Date Created,Material\nSynthetic Company,"Akron, OH",Program,2026-12-22,2026-12-01,HDPE'
};
const make=(kind)=>{const sheet=parseSheet(synthetic[kind],kind,'s',kind+'.csv','Synthetic '+kind),r=sheet.rows[0];return {key:r.key,kind,worksheet:sheet.label,filename:sheet.filename,record:r.record,raw:r.raw,snapshot_on:'2026-12-29',owner_id:ae,direction:'supplier',scope_mode:'source',city:'',state:'',opportunity_type:'',material:r.material,monthly_lbs:'',buy_price:'',sell_price:'',freight_per_lb:'',warehouse_per_lb:'',probability:'',counterparty_confirmed:false,followup_on:'',use_today:false,created_on:'',first_load_on:'',first_load_reference:'',verified_load:false,loss_on:'',loss_reason_id:'',review_on:'',reviewer_note:'',evidence:[]};};
const n=r=>normalizePipeline(r,'2026-12-29');
const edit=(r,h,v)=>({...r,raw:r.raw.map(c=>c.header===h?{...c,value:v}:c)});
const open=make('open'),target=make('ae_targets'),won=make('won'),ongoing=make('ongoing'),lost=make('lost');
eq(n(open).data.status,'open');eq(n(open).data.opportunity_type,'program');eq(n(open).data.city,'Akron');eq(n(open).data.state,'OH');eq(n(open).data.date_created,'2026-12-01');eq(n(open).data.last_advance_on,'2026-12-20');eq(n(open).data.followup_on,'2026-12-29');eq(n(open).data.probability,null);eq(n(open).data.buy_price,null);eq(n(open).data.freight_per_lb,null);eq(n(open).data.monthly_lbs,null);eq(n(open).data.legacy_values.probability_60_day,'0.7');
eq(n(target).data.status,'target');eq(n(target).data.opportunity_type,null);
eq(!!n({...open,direction:''}).error,true);eq(!!n({...open,owner_id:''}).error,true);eq(!!n(edit(open,'Stage','6. Won Opportunity')).error,true);
eq(!!n({...open,scope_mode:'corporate'}).error,true);eq(n({...open,scope_mode:'corporate',reviewer_note:'Corporate reviewed'}).data.scope,'corporate');
eq(!!n(edit(open,'Next Contact Attempt','1/2')).error,true);eq(n({...edit(open,'Next Contact Attempt','1/2'),use_today:true}).data.followup_on,'2026-12-29');
eq(!!n({...open,buy_price:'0.10',freight_per_lb:'0.04'}).error,true);eq(n({...open,buy_price:'0.10',freight_per_lb:'0.04',warehouse_per_lb:'0'}).data.freight_per_lb,0.04);
eq(!!n({...open,buy_price:'0.1234567'}).error,true);eq(!!n({...open,monthly_lbs:'-1'}).error,true);eq(n({...open,probability:'70'}).data.probability,70);
eq(!!n(won).error,true);eq(!!n(ongoing).error,true);const verified={first_load_on:'2026-12-22',verified_load:true,first_load_reference:'TEST-1'};eq(n({...won,...verified}).data.status,'won');eq(n({...ongoing,...verified}).data.status,'ongoing');
eq(!!n({...won,...verified,first_load_on:'2027-01-01'}).error,true);
eq(!!n(lost).error,true);eq(n({...lost,loss_reason_id:reason,reviewer_note:'Verified loss'}).data.lost_on,'2026-12-22');
eq(n({...lost,loss_reason_id:reason,reviewer_note:'Verified loss'}).data.followup_on,null);
const e={worksheet:'Synthetic BDR targets',filename:'test.csv',record:2,kind:'bdr_targets',raw:[{header:'Company',value:'Synthetic Company'},{header:'City',value:'Akron'},{header:'State',value:'Ohio'},{header:'Target Status',value:'Transferred'},{header:'Prospector',value:'Sample'}]};
eq(n({...open,evidence:[e]}).data.evidence.length,1);eq(!!n({...open,evidence:[{...e,raw:e.raw.map(c=>c.header==='City'?{...c,value:'Cleveland'}:c)}]}).error,true);
for(const bad of [{rows:[]},{rows:[open,open]},{rows:[{...open,unexpected:true}]},{rows:[{...open,kind:'bdr_supplier'}]}]){assert.throws(()=>parsePipeline(bad,false));checks++;}
assert.throws(()=>parsePipeline({rows:[open]},true));checks++;
const old=salesDb.rpc,completed=new Set();let rpcCount=0;
salesDb.rpc=async(name,p)=>{if(name!=='sales_commercial_import_legacy_pipeline')return old(name,p);rpcCount++;assert.equal(p.p_actor,admin.id);return {data:p.p_rows.map(r=>{const plan={fingerprint:'b'.repeat(32)};if(completed.has(r.key))return {key:r.key,status:'already_imported'};if(p.p_apply){assert.deepEqual(r.expected,plan);completed.add(r.key);return {key:r.key,status:'imported'};}return {key:r.key,status:'ready',plan};}),error:null};};
const base='/legacy-migration/pipeline';const run=(method,path,user,body)=>request(router,method,base+path,{user,body});
eq((await run('GET','/options',employee)).statusCode,403);eq((await run('POST','/preview',employee,{rows:[open]})).statusCode,403);eq((await run('POST','/apply',employee,{rows:[open]})).statusCode,403);
eq((await run('GET','/options',admin)).result.reasons.length,1);
const prev=await run('POST','/preview',admin,{rows:[open]});eq(prev.statusCode,200);eq(prev.result.results[0].status,'ready');
eq((await run('POST','/apply',admin,{rows:[open]})).statusCode,400);eq((await run('POST','/apply',admin,{rows:[{...open,expected:prev.result.results[0].plan}]})).result.results[0].status,'imported');eq((await run('POST','/preview',admin,{rows:[open]})).result.results[0].status,'already_imported');eq(rpcCount,3);
console.log('Passed '+checks+' synthetic pipeline assertions.');
