// Phase 7A — read-only legacy reconciliation. No write operations.
export type MatchInput={key:string;company:string;city:string;state:string;location:string};
export type Employee={id:string;name:string;roles:string[]};
type Company={id:string;name:string;is_active:boolean};
type Facility={id:string;company_id:string;name:string;city:string;state_region:string;country_code:string;is_active:boolean};
type Account={id:string;company_id:string;facility_id:string|null;is_active:boolean};
type Ownership={account_id:string;owner_user_id:string};
type Lead={id:string;account_id:string;status:string;assigned_bdr_id:string|null};
type RecordState={id:string;account_id:string;status:string;owner_user_id:string};
export interface Directory {
 companies:Company[];facilities:Facility[];accounts:Account[];owners:Ownership[];leads:Lead[];
 handoffs:RecordState[];targets:RecordState[];opportunities:RecordState[];
 employees:Employee[];
}
export type ScopeMatch={
 key:string;comparison_key:string;kind:'new_company'|'company_ambiguous'|'unresolved_location'|'facility_ambiguous'|'new_facility'|'facility_match'|'corporate_match';
 company_id:string|null;facility_id:string|null;account_id:string|null;matched_company:string;matched_facility:string;
 match_count:number;archived:boolean;account_owner_id:string|null;corporate_owner_id:string|null;
 lead:{id:string;status:string;assigned_bdr_id:string|null}|null;
 pipeline:{id:string;kind:'handoff'|'target'|'opportunity';status:string;owner_user_id:string}[];
 notes:string[];
};
export const normalized=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
const stateNames:string[]=['Alabama:AL','Alaska:AK','Arizona:AZ','Arkansas:AR','California:CA','Colorado:CO','Connecticut:CT','Delaware:DE','Florida:FL','Georgia:GA','Hawaii:HI','Idaho:ID','Illinois:IL','Indiana:IN','Iowa:IA','Kansas:KS','Kentucky:KY','Louisiana:LA','Maine:ME','Maryland:MD','Massachusetts:MA','Michigan:MI','Minnesota:MN','Mississippi:MS','Missouri:MO','Montana:MT','Nebraska:NE','Nevada:NV','New Hampshire:NH','New Jersey:NJ','New Mexico:NM','New York:NY','North Carolina:NC','North Dakota:ND','Ohio:OH','Oklahoma:OK','Oregon:OR','Pennsylvania:PA','Rhode Island:RI','South Carolina:SC','South Dakota:SD','Tennessee:TN','Texas:TX','Utah:UT','Vermont:VT','Virginia:VA','Washington:WA','West Virginia:WV','Wisconsin:WI','Wyoming:WY','District of Columbia:DC'];
const states=new Map<string,string>();
for(const item of stateNames){const [n,c]=item.split(':');states.set(normalized(n),c);states.set(normalized(c),c);}
export const usState=(s:string)=>states.get(normalized(s))||'';
export function interpretLocation(r:MatchInput):{city:string;state:string;corporate:boolean}{
 if(r.city||r.state)return {city:normalized(r.city),state:usState(r.state),corporate:false};
 const loc=normalized(r.location);
 // Explicit corporate designation only. "HQ" can be a physical plant.
 if(loc==='corporate'||loc==='corporate account'||loc==='company-wide')return {city:'',state:'',corporate:true};
 const last=r.location.lastIndexOf(',');
 if(last>=0)return {city:normalized(r.location.slice(0,last)),state:usState(r.location.slice(last+1)),corporate:false};
 // Space-separated city and 2-letter state, only if recognized.
 const m=r.location.trim().match(/^(.+)\s+([A-Za-z]{2})$/);
 return m?{city:normalized(m[1]),state:usState(m[2]),corporate:false}:{city:'',state:'',corporate:false};
}
function index<T>(items:T[],key:(item:T)=>string){const m=new Map<string,T[]>();for(const i of items){const k=key(i),a=m.get(k);if(a)a.push(i);else m.set(k,[i]);}return m;}
export function reconcile(rows:MatchInput[],d:Directory):ScopeMatch[]{
 const alias=(s:string)=>normalized(s).replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').replace(/\s+(?:llc|inc|incorporated|corp|corporation|ltd|limited|co|company)$/,'').trim();
 const aliases=index(d.companies,c=>alias(c.name));
 const firms=index(d.companies,c=>normalized(c.name)),plants=index(d.facilities,f=>f.company_id),accounts=index(d.accounts,a=>a.company_id),owners=index(d.owners,o=>o.account_id),leads=index(d.leads,l=>l.account_id);
 const pipelineRows=d.handoffs.map(x=>({...x,kind:'handoff' as const})); 
 const active=index<{id:string;account_id:string;status:string;owner_user_id:string;kind:'handoff'|'target'|'opportunity'}>([
  ...pipelineRows,...d.targets.map(x=>({...x,kind:'target' as const})),...d.opportunities.map(x=>({...x,kind:'opportunity' as const}))
 ],x=>x.account_id);
 return rows.map(r=>{
  const result:ScopeMatch={key:r.key,comparison_key:'',kind:'new_company',company_id:null,facility_id:null,account_id:null,matched_company:'',matched_facility:'',match_count:0,archived:false,account_owner_id:null,corporate_owner_id:null,lead:null,pipeline:[],notes:[]};
  const loc=interpretLocation(r), matches=firms.get(normalized(r.company))||[];
  result.comparison_key=normalized(r.company)+'|'+(loc.corporate?'corporate':loc.city&&loc.state?loc.city+','+loc.state.toLowerCase():normalized([r.city,r.state].filter(Boolean).join(', ')||r.location));
  if(!r.company){result.kind='unresolved_location';result.notes.push('Missing company name.');return result;}
  if(matches.length>1){result.kind='company_ambiguous';result.match_count=matches.length;result.notes.push('Multiple companies share this exact name. Resolve manually.');return result;}
  if(!matches.length){
   if(!loc.corporate&&!(loc.city&&loc.state)){result.kind='unresolved_location';result.notes.push('No exact company match and no unambiguous US city/state or explicit corporate scope.');}
   else result.notes.push('No exact company-name match. Check spelling, aliases and possible duplicates before creating.');
   const similar=alias(r.company)?aliases.get(alias(r.company))||[]:[];
   if(similar.length)result.notes.push('Possible name variants (not matched): '+similar.slice(0,5).map(c=>c.name).join('; ')+(similar.length>5?' and others.':'.'));
   return result;
  }
  const company=matches[0];result.company_id=company.id;result.matched_company=company.name;result.archived=!company.is_active;
  const scopes=accounts.get(company.id)||[];
  const corp=scopes.find(a=>a.facility_id===null);
  result.corporate_owner_id=corp?(owners.get(corp.id)||[])[0]?.owner_user_id||null:null;
  let account:Account|undefined;
  if(loc.corporate){result.kind='corporate_match';result.matched_facility='Corporate';account=corp;}
  else {
   const fmatches=(plants.get(company.id)||[]).filter(f=>
    loc.city&&loc.state?normalized(f.city)===loc.city&&usState(f.state_region)===loc.state&&f.country_code==='US':
    !r.city&&!r.state&&!!r.location.trim()&&normalized(f.name)===normalized(r.location)
   );
   result.match_count=fmatches.length;
   if(fmatches.length>1){result.kind='facility_ambiguous';result.notes.push('More than one facility matches the location.');return result;}
   if(!fmatches.length){
    result.kind=loc.city&&loc.state?'new_facility':'unresolved_location';
    result.notes.push(result.kind==='new_facility'?'Company matched; no exact US facility location. Verify before creating.':'Company matched, but facility scope is unresolved. Confirm corporate or choose a plant manually.');
    return result;
   }
   const f=fmatches[0];result.kind='facility_match';result.facility_id=f.id;result.matched_facility=[f.name,[f.city,f.state_region].filter(Boolean).join(', ')].filter(Boolean).join(' · ');result.archived=result.archived||!f.is_active;
   account=scopes.find(a=>a.facility_id===f.id);
  }
  if(!account){result.notes.push('No commercial account exists for this matched scope.');return result;}
  result.account_id=account.id;result.archived=result.archived||!account.is_active;
  result.account_owner_id=(owners.get(account.id)||[])[0]?.owner_user_id||null;
  const l=(leads.get(account.id)||[])[0];if(l)result.lead={id:l.id,status:l.status,assigned_bdr_id:l.assigned_bdr_id};
  const history=active.get(account.id)||[];
  result.pipeline=history.map(x=>({id:x.id,kind:x.kind,status:x.status,owner_user_id:x.owner_user_id}));
  if(result.archived)result.notes.push('Existing company, facility or account is archived.');
  if(result.lead)result.notes.push('Existing lead: '+result.lead.status.replace(/_/g,' ')+'. Reconcile rather than duplicate.');
  if(history.length)result.notes.push('Existing handoff, target or opportunity history. Reconcile rather than duplicate.');
  return result;
 });
}
