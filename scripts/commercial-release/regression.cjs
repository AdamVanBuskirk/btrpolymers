'use strict';
// Transforms the CURRENT installed source to temporary ESM modules and swaps
// the Express/Supabase boundary for an in-memory test double. No .env loaded.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {stripTypeScriptTypes}=require('node:module');
const testDir=path.join(__dirname,'tests');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../..'));
const map={
 salesCommercial:'router',salesProspecting:'prospecting',salesHandoffs:'handoffs',
 salesTargets:'targets',salesOpportunities:'opportunities',salesMatching:'matching',
 salesAnalytics:'analytics',salesPerformance:'performance',salesLegacyMigration:'salesLegacyMigration',
 salesLegacyProspectImport:'salesLegacyProspectImport',salesLegacyPipelineImport:'salesLegacyPipelineImport',
 commercialLegacyMatch:'commercialLegacyMatch',commercialLegacyProspects:'commercialLegacyProspects',
 commercialLegacyPipeline:'commercialLegacyPipeline',commercialLegacyReadiness:'commercialLegacyReadiness',
 commercialLeadImport:'normalize',salesCommercialAccess:'access',legacyCsv:'legacyCsv',legacyReview:'legacyReview',
 legacyReadiness:'legacyReadiness'
};
const suites=['lead','prospect','handoff','target','opportunity','matching','analytics','performance','legacy','import','pipeline','readiness','anonymous'];
function find(name){
 if(name==='salesCommercialAccess')return path.join(root,'server/middleware',name+'.ts');
 if(name.startsWith('legacy')){
  const dir=path.join(root,'client/src/sales/modules/admin/commercial/legacy');
  if(name==='legacyReadiness'){
   // Accept either of the already-fixed case collision names.
   const matches=fs.readdirSync(dir).filter(f=>/\.ts$/.test(f) && fs.readFileSync(path.join(dir,f),'utf8').includes('export function compareSources'));
   if(matches.length!==1)throw Error('Could not uniquely locate legacy readiness helper');
   return path.join(dir,matches[0]);
  }
  return path.join(dir,name+'.ts');
 }
 return path.join(root,'server/routes',name+'.ts');
}
function transform(src){
 const s=stripTypeScriptTypes(src,{mode:'transform'});
 return s.replace(/(^[ \t]*import[ \t]+[^;]*?\sfrom\s*)(['"])([^'"\r\n]+)\2/gm,(match,prefix,quote,spec)=>{
  let out;
  if(spec==='express'||spec==='../middleware/salesAuth'||spec==='./salesAuth')out='mock';
  else if(spec.startsWith('.')){
   const short=path.posix.basename(spec).replace(/\.ts$/,'');
   out=map[short];
   if(!out)throw Error('Unexpected local test dependency: '+spec);
  }else if(['node:crypto','crypto'].includes(spec))return match;
  else throw Error('Unexpected external test dependency: '+spec);
  return prefix+quote+'./'+out+'.mjs'+quote;
 });
}
function main(){
 if(typeof stripTypeScriptTypes!=='function')throw Error('Run the mock regression suite with Node 24+.');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'btr-commercial-release-'));
 try{
  for(const [name,out] of Object.entries(map)){
   const source=fs.readFileSync(find(name),'utf8');
   fs.writeFileSync(path.join(tmp,out+'.mjs'),transform(source));
  }
  for(const f of fs.readdirSync(testDir).filter(f=>f.endsWith('.mjs')))fs.copyFileSync(path.join(testDir,f),path.join(tmp,f));
  let failures=0;
  for(const suite of suites){
   console.log('RUN '+suite);
   // Only the mocked modules and synthetic fixtures are run. Do not pass
   // the caller's environment (DATABASE_URL / Supabase credentials etc.).
   const env={PATH:process.env.PATH||'',TZ:'America/New_York',NODE_NO_WARNINGS:'1'};
   const result=spawnSync(process.execPath,[suite+'-checks.mjs'],{cwd:tmp,env,stdio:'inherit',timeout:60000});
   if(result.status!==0){failures++;console.error('FAIL '+suite);}
  }
  console.log(suites.length-failures+'/'+suites.length+' synthetic regression suites passed. No live server or database contacted.');
  if(failures)process.exitCode=1;
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
try{main();}catch(e){console.error(e.message);process.exitCode=1;}
