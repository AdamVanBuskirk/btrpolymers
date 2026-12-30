'use strict';
const {inspect,probe,parseArgs,importsOf,exact}=require('../preflight.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'btr-preflight-test-'));
const save=(file,content)=>{const p=path.join(root,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,content);};
(async()=>{
 try{
  const m={requiredFiles:['client/src/sales/SalesApp.tsx'],migrationFiles:['database/migrations/020_sales_commercial_foundation.sql'],probes:['/commercial/access']};
  save('client/package.json','{"scripts":{"build":"example"}}');
  save('server/package.json','{"scripts":{"build":"example"}}');
  save('client/src/sales/SalesApp.tsx',"import Page from './Page';\nimport './styles.scss';");
  save('client/src/sales/Page.tsx','export default function Page(){}');
  save('client/src/sales/styles.scss','');
  assert.equal(inspect(root,m).errors.length,0);
  assert.equal(inspect(root,m).warnings.length,1);
  save('database/migrations/020_sales_commercial_foundation.sql','-- fixture');
  assert.equal(inspect(root,m).warnings.length,0);
  save('client/.env.local','REACT_APP_SUPABASE_SERVICE_ROLE_KEY=synthetic-test-only');
  assert(inspect(root,m).errors.some(e=>e.includes('Possible Supabase privileged credential')&&!e.includes('synthetic-test-only')));
  fs.unlinkSync(path.join(root,'client/.env.local'));
  assert.equal(exact(root,'client/src/sales/page.tsx'),false);
  save('client/src/sales/SalesApp.tsx',"import Page from './page';");
  assert(inspect(root,m).errors.some(e=>e.includes('Unresolved relative import')));
  save('client/src/sales/SalesApp.tsx',"import Page from './Page';");
  save('client/src/sales/Page.ts','export default {}');
  assert(inspect(root,m).errors.some(e=>e.includes('Ambiguous module stem')));
  fs.unlinkSync(path.join(root,'client/src/sales/Page.ts'));
  assert.equal(inspect(root,m).errors.length,0);
  fs.unlinkSync(path.join(root,'client/src/sales/SalesApp.tsx'));
  assert(inspect(root,m).errors.some(e=>e.includes('required file')));
  assert.deepEqual(importsOf("import A from './A';\nimport '../styles/a.scss';\nconst x=require('./x');\nimport('./lazy')"),['./A','../styles/a.scss','./x','./lazy']);
  assert.equal(parseArgs(['--build','--api','https://example.test']).build,true);
  assert.throws(()=>parseArgs(['--api']));
  const respond=(status,headers)=>async(url,options)=>{
   assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');assert(!options.headers.Authorization);
   assert(url.endsWith('/api/sales/commercial/access'));
   return new Response(null,{status,headers});
  };
  assert.equal((await probe('https://example.test',respond(401,{'content-type':'application/json','cache-control':'no-store'}),m))[0].ok,true);
  assert.equal((await probe('https://example.test',respond(401,{'content-type':'application/json'}),m))[0].ok,false);
  assert.equal((await probe('https://example.test',respond(200,{'content-type':'text/html'}),m))[0].ok,false);
  assert.equal((await probe('https://example.test',respond(302,{'location':'https://other.test'}),m))[0].ok,false);
  await assert.rejects(probe('http://example.test',async()=>{},m));
  await assert.rejects(probe('https://example.test/path',async()=>{},m));
  console.log('PASS: preflight fixture, import and casing checks, missing file, missing migration, anonymous probe status/JSON/cache, redirect, URL and CLI validation.');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
