// UI-only helpers. No workflow status, permissions or cadence is calculated here.
export type RecordTone='neutral'|'green'|'amber'|'red'|'blue';
export function followupTone(due:string):RecordTone{return due==='overdue'?'red':due==='today'||due==='review_due'?'amber':due==='upcoming'?'blue':'neutral';}
export function followupLabel(due:string,scheduled:boolean):string{
 return due==='overdue'?'Overdue':due==='today'?'Due today':due==='review_due'?'Reassessment due':scheduled?'Scheduled':'Not scheduled';
}
export function contactPhoneUri(value:string|null|undefined):string|null{
 const v=(value||'').trim();
 if(!/^\+?[0-9().\s-]+$/.test(v))return null;
 const digits=v.replace(/\D/g,'');
 return digits.length>=7&&digits.length<=15?'tel:'+(v.startsWith('+')?'+':'')+digits:null;
}
export function contactEmailUri(value:string|null|undefined):string|null{
 const v=(value||'').trim();
 return /^[^@\s:<>]+@[^@\s:<>]+\.[^@\s:<>]+$/.test(v)?'mailto:'+encodeURIComponent(v).replace(/%40/g,'@'):null;
}
export function activeRecordTab<T extends string>(requested:T,tabs:readonly {id:T}[],fallback:T):T{return tabs.some(t=>t.id===requested)?requested:fallback;}
