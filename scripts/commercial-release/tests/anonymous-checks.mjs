import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import router from './router.mjs';
import {request,calls} from './mock.mjs';
const paths=['/access','/companies','/leads','/prospecting/queue','/handoffs/queue','/targets/queue','/opportunities/queue','/matching/streams','/analytics/sales','/performance/history','/legacy-migration/readiness'];
for(const path of paths){
 calls.length=0;
 const anonymous=await request(router,'GET',path);
 assert.equal(anonymous.statusCode,401,path);
 assert.equal(anonymous.headers['Cache-Control'],'no-store',path);
 assert.equal(calls.length,0,'Anonymous request reached the database: '+path);
 const inactive=await request(router,'GET',path,{user:{id:randomUUID(),is_active:false,role:'admin'}});
 assert.equal(inactive.statusCode,403,path);
 assert.equal(inactive.headers['Cache-Control'],'no-store',path);
 assert.equal(calls.length,0,'Inactive request reached the database: '+path);
}
console.log('Passed 22 request checks (66 assertions): anonymous and inactive user denied, no-store, no DB calls across every commercial module.');
