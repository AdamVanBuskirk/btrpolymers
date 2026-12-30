// Source workbook adapter — preserves all source values as strings.
// Intentionally does not interpret legacy rates, dates or financial actuals.
export type Kind='bdr_supplier'|'bdr_customer'|'bdr_targets'|'ae_targets'|'open'|'won'|'ongoing'|'lost';
export type Direction=''|'supplier'|'customer'|'both';
export type Decision='unreviewed'|'keep'|'exclude'|'defer';
export const kinds:{key:Kind;label:string;role:'bdr'|'ae'|'evidence'}[]=[
 {key:'bdr_supplier',label:'Prospect List · Suppliers',role:'bdr'},
 {key:'bdr_customer',label:'Prospect List · Customers',role:'bdr'},
 {key:'bdr_targets',label:'Prospect List · Targets (historical evidence)',role:'evidence'},
 {key:'ae_targets',label:'Opportunities · Targets',role:'ae'},
 {key:'open',label:'Opportunities · New Opportunities',role:'ae'},
 {key:'won',label:'Opportunities · Won Opportunities',role:'ae'},
 {key:'ongoing',label:'Opportunities · Ongoing Opportunities',role:'ae'},
 {key:'lost',label:'Opportunities · Lost Opportunities',role:'ae'}
];
export type LegacyRow={
 key:string;sourceId:string;record:number;kind:Kind;company:string;city:string;state:string;location:string;direction:Direction;
 sourceOwner:string;priority:string;progress:string;disposition:string;material:string;date:string;followUp:string;
 contact:string;mainPhone:string;contactPhone:string;contactEmail:string;notes:string;volume:string;loadFrequency:string;loadWeight:string;
 opportunityType:string;stage:string;probability:string;grade:string;buy:string;freight:string;sell:string;lastAdvance:string;lastAdvanceDate:string;firstLoad:string;statusDate:string;nextAdvance:string;
 proposed:string;accountEvidenceOnly:boolean;warnings:string[];raw:{header:string;value:string}[];
};
export type Source={id:string;label:string;filename:string;kind:Kind;ownerId:string;direction:Direction;rows:LegacyRow[];ignored:number};
const norm=(v:string)=>v.trim().toLowerCase().replace(/\s+/g,' ');
export const normalize=norm;
const clean=(v:string|undefined)=>{const s=(v||'').trim();return /^(?:empty|none|null|#n\/a|#ref!|#value!|#div\/0!)$/i.test(s)?'':s;};
const yes=(s:string)=>/^(yes|true|1|checked)$/i.test(s.trim());
export function readCsv(text:string):string[][]{
 const input=text.replace(/^\uFEFF/,'');
 const records:string[][]=[];let record:string[]=[],value='',quoted=false,closed=false;
 const field=()=>{record.push(value);value='';closed=false;if(record.length>160)throw new Error('Too many columns.');};
 const line=()=>{field();records.push(record);record=[];if(records.length>20000)throw new Error('Maximum 20,000 CSV records per worksheet (including blank rows).');};
 for(let i=0;i<input.length;i++){
  const c=input[i];
  if(quoted){if(c==='"'){if(input[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}else value+=c;}
  else if(c===',')field();
  else if(c==='\r'||c==='\n'){if(c==='\r'&&input[i+1]==='\n')i++;line();}
  else if(c==='"'&&!value&&!closed)quoted=true;
  else if(closed||c==='"')throw new Error('Malformed CSV quotes in record '+(records.length+1)+'.');
  else value+=c;
  if(value.length>50000)throw new Error('A CSV cell exceeds 50,000 characters.');
 }
 if(quoted)throw new Error('CSV has an unclosed quoted field.');
 if(value||record.length||closed)line();
 return records;
}
export const roleOf=(kind:Kind)=>kinds.find(k=>k.key===kind)!.role;
export const isBdr=(kind:Kind)=>roleOf(kind)==='bdr';
export const isOpp=(kind:Kind)=>['open','won','ongoing','lost'].indexOf(kind)!==-1;
const required:Record<Kind,string[]>={
 bdr_supplier:['company','city','state','progress','last call disposition','load frequency'],
 bdr_customer:['company','city','state','progress','last call disposition','monthly capacity'],
 bdr_targets:['company','city','state','prospector','target status'],
 ae_targets:['account','location','stage','next contact attempt'],
 open:['account','facility','type','stage','last advance'],
 won:['account','facility','type','date won'],
 ongoing:['account','facility','type','first load','most recent load'],
 lost:['account','facility','type','date lost']
};
export function inferKind(filename:string):Kind|''{
 const s=norm(filename.replace(/\.csv$/i,''));
 if(/\bnew opportunities\b/.test(s))return 'open';
 if(/\bwon opportunities\b/.test(s))return 'won';
 if(/\bongoing opportunities\b/.test(s))return 'ongoing';
 if(/\blost opportunities\b/.test(s))return 'lost';
 if(/\bsuppliers\b/.test(s))return 'bdr_supplier';
 if(/\bcustomers\b/.test(s))return 'bdr_customer';
 if(s.indexOf('targets')>=0&&s.indexOf('prospect')>=0)return 'bdr_targets';
 if(s.indexOf('targets')>=0&&s.indexOf('opportunities')>=0)return 'ae_targets';
 return '';
}
export function parseSheet(text:string,kind:Kind,sourceId:string,filename:string,label:string):Source{
 const records=readCsv(text);
 const headerIndex=records.slice(0,8).findIndex(r=>required[kind].every(k=>r.map(norm).indexOf(k)!==-1));
 if(headerIndex<0)throw new Error('The header does not match '+kinds.find(k=>k.key===kind)!.label+'. Select the correct worksheet type and export its original headers.');
 const headers=records[headerIndex].map(x=>x.trim()),names=headers.map(norm);
 // Sheet-level "Phone" appears twice on the original prospect tabs:
 // first = company main phone, second = contact direct phone.
 const duplicates=names.filter((n,i)=>!!n&&names.indexOf(n)!==i);
 if(duplicates.some(n=>n!=='phone')||duplicates.length>1)throw new Error('Unexpected duplicate CSV column. Check the source header.');
 const rows:LegacyRow[]=[];let ignored=0;
 const srcOwner=isBdr(kind)?label.replace(/^prospect list\s*[-–—]\s*/i,'').replace(/\b(suppliers|customers)\b.*$/i,'').trim():'';
 for(let recordIndex=headerIndex+1;recordIndex<records.length;recordIndex++){
  const cells=records[recordIndex];
  if(cells.slice(headers.length).some(x=>x.trim()))throw new Error('Unexpected extra cells in CSV record '+(recordIndex+1)+'.');
  const v=(...keys:string[])=>{for(const k of keys){const i=names.indexOf(norm(k));if(i>=0){const value=clean(cells[i]);if(value)return value;}}return '';};
  const company=v('company','account'),city=v('city'),state=v('state'),location=v('facility','location');
  const material=v('material','target material'),notes=v('notes'),contact=isBdr(kind)?v('name'):v('decision maker','contact');
  let mainPhone=v('phone number','phone'),contactPhone=v('decision maker phone');
  if(isBdr(kind)&&names.lastIndexOf('phone')!==names.indexOf('phone'))contactPhone=clean(cells[names.lastIndexOf('phone')]);
  if(!company&&!city&&!state&&!location&&!material&&!notes&&!contact&&!mainPhone){ignored++;continue;}
  if(company.length>300||city.length>300||state.length>300||location.length>300)throw new Error('Company or location exceeds 300 characters in record '+(recordIndex+1)+'.');
  const priority=v('priority'),progress=v('progress'),disposition=v('last call disposition','last contact result'),stage=v('stage','target status');
  const transferred=yes(v('transferred?'))||yes(v('appointment set?','apointment set?'))||/ae taken over/i.test(priority)||/warm transferred|appointment set/i.test(progress);
  const evidence=kind==='bdr_targets'||(isBdr(kind)&&transferred);
  const warnings:string[]=[];
  if(!company)warnings.push('Missing company name.');
  if(isBdr(kind)&&!city&&!state)warnings.push('No facility city/state.');
  if(isBdr(kind)&&!mainPhone&&!evidence)warnings.push('Missing company phone.');
  if(isBdr(kind)&&!evidence&&/on hold|disqualified/i.test(priority))warnings.push('Map the reason and review date before migration; do not reactivate.');
  if(evidence)warnings.push('BDR handoff evidence only. Reconcile with the AE record; never generate another handoff or historical KPI event.');
  if(kind==='open'&&/won|lost/i.test(stage))warnings.push('The New Opportunities tab conflicts with its stage. Resolve status.');
  if(kind==='won')warnings.push('Date Won is not proof of a completed first load. Verify against cieTrade before importing a win.');
  if(kind==='ongoing')warnings.push('Verify first load and current relationship status against cieTrade.');
  if(kind==='lost')warnings.push('Map loss reason and verify loss date before migration.');
  if(isOpp(kind)&&!material)warnings.push('Missing material.');
  if(isOpp(kind)&&!v('type'))warnings.push('Missing opportunity type.');
  if(isOpp(kind)&&v('freight/wh'))warnings.push('Freight/WH is combined. Confirm freight and warehouse components; no automatic double charge.');
  if(isOpp(kind)&&v('probablility within 60 days','probability within 60 days'))warnings.push('Probability is specific to 60 days. Confirm forecast definition before reusing.');
  const direction:Direction=kind==='bdr_supplier'?'supplier':kind==='bdr_customer'?'customer':kind==='bdr_targets'&&norm(v('customer/supplier'))==='supplier'?'supplier':kind==='bdr_targets'&&norm(v('customer/supplier'))==='customer'?'customer':'';
  const proposed=evidence?'Handoff evidence':kind==='ae_targets'?'Open target':isBdr(kind)?(/disqualified/i.test(priority)?'Disqualified lead':/on hold/i.test(priority)?'On hold lead':'Assigned prospect'):kind==='open'?'Open opportunity':kind==='won'?'Won opportunity':kind==='ongoing'?'Ongoing opportunity':'Lost opportunity';
  rows.push({key:sourceId+':'+(recordIndex+1),sourceId,kind,record:recordIndex+1,company,city,state,location,direction,
   sourceOwner:v('prospector')||srcOwner,priority,progress,disposition,material,date:v('date created','date added','last call date','last call','last contact made','last contact'),
   followUp:v('next call date','next call','next contact attempt','next contact'),contact,mainPhone,contactPhone,contactEmail:v('decision maker email','email'),notes,
   volume:v('approx monthly volume','monthly capacity'),loadFrequency:v('load frequency'),loadWeight:v('avg load weight','average load weight'),
   opportunityType:v('type'),stage,probability:v('probablility within 60 days','probability within 60 days'),grade:v('grade'),buy:v('buy price'),freight:v('freight/wh','freight'),sell:v('sell price'),lastAdvance:v('last advance'),lastAdvanceDate:v('last advance date'),firstLoad:v('first load'),statusDate:v('date won','date lost','most recent load'),nextAdvance:v('desired next advance','desired advance'),
   proposed,accountEvidenceOnly:evidence,warnings,raw:headers.map((header,i)=>({header:header||'Column '+(i+1),value:cells[i]||''}))});
  if(rows.length>5000)throw new Error('Maximum 5,000 business rows per migration review.');
 }
 if(!rows.length)throw new Error('No business rows were found on the selected worksheet.');
 return {id:sourceId,label,filename,kind,ownerId:'',direction:'',rows,ignored};
}
export const locationLabel=(r:LegacyRow)=>[r.city,r.state].filter(Boolean).join(', ')||r.location||'Unspecified';
export function csvCell(v:unknown):string{
 const raw=String(v??'');
 // Prevent spreadsheet formula injection when a reviewer opens the export.
 const safe=/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(raw)?"'"+raw:raw;
 return '"'+safe.replace(/"/g,'""')+'"';
}
