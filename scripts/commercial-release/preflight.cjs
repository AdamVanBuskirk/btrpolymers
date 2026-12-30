// Phase 9 release gate. No DB access, secrets, writes to application source, or deployment.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const manifest = require('./manifest.json');
const rootDefault = path.resolve(__dirname, '../..');
const normalize = p => p.split(path.sep).join('/');
const exists = p => fs.existsSync(p);
function listFiles(root) {
  if (!exists(root)) return [];
  return fs.readdirSync(root, {withFileTypes:true}).flatMap(e => {
    if (['node_modules','.git','build','dist','coverage'].includes(e.name) || e.isSymbolicLink()) return [];
    const p = path.join(root,e.name);
    return e.isDirectory() ? listFiles(p) : e.isFile() ? [p] : [];
  });
}
// Exact spelling even on a case-insensitive macOS volume.
function exact(root, relative) {
  let p=root;
  for(const part of normalize(relative).split('/').filter(Boolean)){
    if(!exists(p) || !fs.statSync(p).isDirectory() || !fs.readdirSync(p).includes(part))return false;
    p=path.join(p,part);
  }
  return exists(p);
}
function importsOf(source) {
  // Deliberately only a static relative-import check; the actual TS build is authoritative.
  const re=/\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"]([.][.\/]?\/[^'"\r\n]+|\.\/[^'"\r\n]+)['"]/g;
  return Array.from(source.matchAll(re), m=>m[1]);
}
function candidatePaths(rel) {
  const extensions=['.ts','.tsx','.js','.jsx','.mjs','.cjs','.json','.scss','.css','.svg','.png','.webp','.gif','.jpg','.jpeg'];
  const ext=path.extname(rel);
  if(extensions.includes(ext))return [rel,...(ext==='.js'?[rel.slice(0,-3)+'.ts',rel.slice(0,-3)+'.tsx']:[])];
  return [rel,...extensions.map(e=>rel+e),...['.ts','.tsx','.js','.jsx','.json'].map(e=>path.join(rel,'index'+e))];
}
function inspect(root,m=manifest) {
  const errors=[],warnings=[],notes=[];
  for (const file of m.requiredFiles) if(!exact(root,file))errors.push('Missing or incorrectly cased required file: '+file);
  for(const file of m.migrationFiles) if(!exact(root,file))warnings.push('Migration file absent locally (verify applied in Supabase): '+file);
  const sourceDirs=['client/src/sales','server/routes','server/middleware'];
  const files=sourceDirs.flatMap(dir=>listFiles(path.join(root,dir)));
  const groups=new Map();
  for(const f of files.filter(f=>/\.[jt]sx?$/.test(f) && !/\.d\.ts$/.test(f))){
    const rel=normalize(path.relative(root,f));
    // Competing .ts/.tsx and .js/.jsx stems are ambiguous, including case-only changes.
    const key=rel.replace(/\.[jt]sx?$/,'').toLowerCase();
    const arr=groups.get(key)||[];arr.push(rel);groups.set(key,arr);
  }
  for(const arr of groups.values())if(arr.length>1)errors.push('Ambiguous module stem (rename one and update imports): '+arr.join(' ; '));
  // Check commercial code plus the Sales app wiring; also check relative imports in
  // other sales source files. No credentials or source lines are printed.
  for(const f of files.filter(f=>/\.[jt]sx?$/.test(f) && !/\.d\.ts$/.test(f))){
    const source=fs.readFileSync(f,'utf8');
    const rel=normalize(path.relative(root,f));
    for(const spec of new Set(importsOf(source))){
      const target=path.relative(root,path.resolve(path.dirname(f),spec));
      if(target.startsWith('..'+path.sep)||path.isAbsolute(target))continue;
      if(!candidatePaths(target).some(p=>exact(root,p)))errors.push('Unresolved relative import: '+rel+' -> '+spec);
    }
  }
  const legacyDir=path.join(root,'client/src/sales/modules/admin/commercial/legacy');
  if(exists(legacyDir)){
    // Accept the user's existing local rename, whether they renamed the helper or the component.
    const legacy=listFiles(legacyDir),components=legacy.filter(f=>/\.tsx$/.test(f) && fs.readFileSync(f,'utf8').includes('compareSources') && fs.readFileSync(f,'utf8').includes('ReadinessResponse'));
    const helpers=legacy.filter(f=>/\.ts$/.test(f) && fs.readFileSync(f,'utf8').includes('export function compareSources'));
    if(components.length!==1||helpers.length!==1)errors.push('Legacy readiness component/helper missing or ambiguous. Preserve the earlier filename correction.');
  }
  // A service-role key must never be included in the browser bundle.
  // Inspect names/markers only; never print values or environment-file contents.
  const clientDir=path.join(root,'client');
  const envFiles=exists(clientDir)?fs.readdirSync(clientDir).filter(n=>/^\.env(?:\..+)?$/.test(n)&&!/(example|sample|template)$/i.test(n)).map(n=>path.join(clientDir,n)):[];
  const browserFiles=listFiles(path.join(clientDir,'src')).filter(p=>/\.[jt]sx?$/.test(p));
  for(const f of [...envFiles,...browserFiles]){
    if(!fs.statSync(f).isFile())continue;
    const content=fs.readFileSync(f,'utf8');
    if(/\b(?:REACT_APP_|VITE_|NEXT_PUBLIC_)?SUPABASE_SERVICE_ROLE_KEY\b|\bsb_secret_[A-Za-z0-9_-]{10,}/i.test(content))
      errors.push('Possible Supabase privileged credential in browser source/config: '+normalize(path.relative(root,f))+' (inspect privately; do not paste credentials).');
  }
  for(const pkg of ['client','server']){
    const p=path.join(root,pkg,'package.json');if(!exists(p))errors.push('Missing '+pkg+'/package.json (run at repository root).');
    else try{const json=JSON.parse(fs.readFileSync(p,'utf8'));if(!json.scripts?.build && pkg==='client')errors.push('client/package.json has no build script.');}catch{errors.push('Invalid '+pkg+'/package.json.');}
  }
  notes.push(files.length+' sales source files inspected; '+m.requiredFiles.length+' required phase files expected.');
  return {errors,warnings,notes};
}
function build(root,which){
  const cwd=path.join(root,which);const pkg=JSON.parse(fs.readFileSync(path.join(cwd,'package.json'),'utf8'));
  const npm=process.platform==='win32'?'npm.cmd':'npm';
  if(pkg.scripts?.build)return spawnSync(npm,['run','build'],{cwd,stdio:'inherit',shell:process.platform==='win32'}).status===0;
  // Some existing Express projects use TypeScript without an npm build script.
  const ts=path.join(cwd,'node_modules','typescript','bin','tsc');
  if(which==='server'&&exists(ts)&&exists(path.join(cwd,'tsconfig.json'))){
    console.log('Server has no build script; checking with its installed TypeScript compiler (--noEmit).');
    return spawnSync(process.execPath,[ts,'--noEmit'],{cwd,stdio:'inherit'}).status===0;
  }
  console.error('No supported '+which+' build command found. Run your usual build manually.');
  return false;
}
async function probe(base,fetchImpl=fetch, m=manifest) {
  const url=new URL(base);
  if(url.username||url.password||url.search||url.hash||!['http:','https:'].includes(url.protocol)|| (url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw Error('Use an HTTPS origin, or HTTP localhost, with no credentials, query or hash.');
  if(url.pathname!=='/')throw Error('Pass the site/API origin only (no path).');
  const results=[];
  for(const route of m.probes){
    try{
      const res=await fetchImpl(url.origin+'/api/sales'+route,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(10000)});
      const json=/application\/json/i.test(res.headers.get('content-type')||'');
      const noStore=/\bno-store\b/i.test(res.headers.get('cache-control')||'');
      // Do not read or print potentially sensitive response bodies even on failure.
      if(res.body) await res.body.cancel();
      results.push({route,ok:res.status===401&&json&&noStore,status:res.status,json,noStore});
    }catch{results.push({route,ok:false,status:'unreachable',json:false,noStore:false});}
  }
  return results;
}
function parseArgs(a){
  const result={root:rootDefault,build:false,api:null};
  for(let i=0;i<a.length;i++){
    const v=a[i];if(v==='--build')result.build=true;
    else if(v==='--root'||v==='--api'){const value=a[++i];if(!value||value.startsWith('--'))throw Error(v+' requires a value');result[v.slice(2)]=value;}
    else if(v==='--help')result.help=true;else throw Error('Unknown option: '+v);
  }
  return result;
}
async function main(){
  const opts=parseArgs(process.argv.slice(2));
  if(opts.help){console.log('node scripts/commercial-release/preflight.cjs [--build] [--api https://your-site] [--root /project]');return;}
  const root=path.resolve(opts.root);
  console.log('BTR commercial Phase 9 — release preflight');
  const r=inspect(root);
  r.notes.forEach(n=>console.log('INFO '+n));r.warnings.forEach(n=>console.warn('WARN '+n));r.errors.forEach(n=>console.error('FAIL '+n));
  let failed=r.errors.length>0;
  if(!failed&&opts.build){for(const which of ['server','client']){console.log('BUILD '+which);if(!build(root,which)){failed=true;console.error('FAIL '+which+' build');}else console.log('PASS '+which+' build');}}
  else console.log('NOT RUN: server/client builds'+(failed?' (fix source errors first)':' (use --build)'));
  if(opts.api){for(const p of await probe(opts.api)){console.log((p.ok?'PASS ':'FAIL ')+p.route+' '+p.status+' JSON='+p.json+' no-store='+p.noStore);if(!p.ok)failed=true;}}
  else console.log('NOT RUN: anonymous API smoke probes (use --api)');
  console.log('Manual gates still required: read-only SQL audit, authenticated role checks, migration reconciliation and release approval.');
  console.log(failed?'STOP: resolve failures before deploying.':'PASS: requested automated checks only.');
  process.exitCode=failed?1:0;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={inspect,probe,parseArgs,importsOf,exact};
