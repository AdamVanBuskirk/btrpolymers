import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AlertCircle, Building2, CheckCircle2, Lock, Plus } from 'lucide-react';
import SalesLoader from '../../core/components/SalesLoader';
import SalesModal from '../../core/components/SalesModal';
import { SalesApiError } from '../../core/api/salesApi';
import { commercialApi } from './commercialApi';
import type { Company, Industry, Values } from './commercialApi';
import { formatMainPhone, formatMainPhoneInput } from './commercialPhone';

export function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : 'Unable to complete this request.';
}
export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<{load: typeof load; data: T | null; error: string} | null>(null);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => {
    setResult(null); setRevision(v => v + 1);
  }, []);
  useEffect(() => {
    let live = true;
    const abort = new AbortController();
    setResult(null);
    load(abort.signal).then(data => { if (live) setResult({load,data,error:''}); })
      .catch(e => { if (live) setResult({load,data:null,error:errorMessage(e)}); });
    return () => { live = false; abort.abort(); };
  }, [load, revision]);
  return {data:result && result.load===load?result.data:null, error:result && result.load===load?result.error:'', reload};
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return <section className="commercial-empty commercial-error" role="alert"><AlertCircle size={28}/>
    <h2>Unable to load records</h2><p>{message}</p>
    <button type="button" className="sales-button-secondary" onClick={retry}>Try again</button></section>;
}
export function Denied() {
  return <section className="commercial-empty"><Lock size={30}/><h2>Commercial access required</h2>
    <p>Accounts are currently available to leadership and administrators.</p></section>;
}
export function Empty({ title, message, action, onAction }: {
  title: string; message?: string; action?: string; onAction?: () => void;
}) {
  return <div className="commercial-empty"><Building2 size={30}/><h3>{title}</h3>
    {message && <p>{message}</p>}
    {action && onAction && <button type="button" className="sales-button-primary" onClick={onAction}><Plus size={17}/>{action}</button>}
  </div>;
}
export function Status({ active }: { active: boolean }) {
  return <span className={'commercial-badge ' + (active ? 'commercial-badge--green' : 'commercial-badge--gray')}>
    {active ? 'Active' : 'Archived'}
  </span>;
}
export function Badge({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'green' | 'blue' | 'amber' | 'gray' }) {
  return <span className={'commercial-badge commercial-badge--' + tone}>{children}</span>;
}
export function Notice({ children }: { children: React.ReactNode }) {
  return <div className="commercial-notice" role="status"><CheckCircle2 size={18}/><span>{children}</span></div>;
}
export function dateLabel(value: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
}

export type Field = {
  key: string; label: string; max: number; required?: boolean;
  type?: 'text' | 'tel' | 'email' | 'textarea' | 'select' | 'main-phone'; wide?: boolean; default?: string;
  choices?: Array<{value:string; label:string}>;
};
function companyFields(industries: Industry[], current?: string | null): Field[] {
  const choices = industries.filter(i => i.is_active || i.name === current)
    .map(i => ({value:i.name,label:i.name+(i.is_active?'':' (archived)')}));
  // Handle a record loaded immediately before an administrator renamed
  // its industry. Do not silently change or clear its saved value.
  if (current && !choices.some(i=>i.value===current)) choices.push({value:current,label:current+' (refresh to verify)'});
  return [
    {key:'name',label:'Company name',max:200,required:true,wide:true},
    {key:'industry',label:'Industry',max:150,type:'select',choices},
    {key:'website',label:'Website',max:2048},
    {key:'main_phone',label:'Main phone',max:80,type:'main-phone'},
    {key:'notes',label:'Notes',max:10000,type:'textarea',wide:true},
  ];
}
export function CompanyEditor({title,initial,save,close,saved}:{
  title:string; initial?:Company; save:(v:Values)=>Promise<Company>; close:()=>void; saved:(c:Company)=>void;
}) {
  const load=useCallback((signal:AbortSignal)=>commercialApi.industries(signal),[]);
  const {data,error,reload}=useRemote(load);
  if (!data) return <SalesModal title={title} onClose={close} onSubmit={e=>e.preventDefault()}
    footer={<button type="button" className="sales-button-secondary" onClick={close}>Cancel</button>}>
    {error ? <LoadError message={error} retry={reload}/> : <SalesLoader mode="panel"/>}
  </SalesModal>;
  return <RecordEditor title={title} fields={companyFields(data,initial?.industry)} initial={initial} duplicates save={save} close={close} saved={saved}/>;
}
export const facilityFields: Field[] = [
  {key:'name',label:'Facility name',max:200,required:true,wide:true},
  {key:'address_line_1',label:'Street address',max:250,wide:true},
  {key:'address_line_2',label:'Suite / unit',max:250,wide:true},
  {key:'city',label:'City',max:150},
  {key:'state_region',label:'State / region',max:100},
  {key:'postal_code',label:'Postal code',max:40},
  {key:'country_code',label:'Country code (two letters)',max:2,default:'US',required:true},
  {key:'main_phone',label:'Facility phone',max:80,type:'tel'},
  {key:'website',label:'Website',max:2048},
  {key:'notes',label:'Notes',max:10000,type:'textarea',wide:true},
];
export const contactFields: Field[] = [
  {key:'name',label:'Contact name',max:200,required:true,wide:true},
  {key:'job_title',label:'Job title',max:200,wide:true},
  {key:'email',label:'Email',max:320,type:'email',wide:true},
  {key:'direct_phone',label:'Direct phone',max:80,type:'tel'},
  {key:'phone_extension',label:'Extension',max:30},
  {key:'mobile_phone',label:'Mobile phone',max:80,type:'tel'},
  {key:'notes',label:'Notes',max:10000,type:'textarea',wide:true},
];
export const notesFields: Field[] = [{ key:'notes',label:'Notes',max:10000,type:'textarea',wide:true }];

type Duplicate = { id: string; name: string; city?: string; state_region?: string; main_phone?: string; legal_name?: string; website?: string };
function isDuplicate(v: unknown): v is Duplicate {
  return typeof v === 'object' && v !== null && typeof (v as Duplicate).id === 'string'
    && typeof (v as Duplicate).name === 'string';
}
export function RecordEditor<T>({ title, fields, initial, duplicates = false, hideActive = false, save, close, saved }: {
  title: string; fields: Field[]; initial?: object; duplicates?: boolean; hideActive?: boolean;
  save: (values: Values) => Promise<T>; close: () => void; saved: (result: T) => void;
}) {
  const [values, setValues] = useState<Values>(() => {
    const src = (initial || {}) as Record<string, unknown>;
    const result: Values = { is_active: typeof src.is_active === 'boolean' ? src.is_active : true };
    fields.forEach(f => {
      const value=typeof src[f.key] === 'string' ? src[f.key] as string : f.default || '';
      result[f.key] = f.type==='main-phone' ? formatMainPhone(value) : value;
    });
    return result;
  });
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState<Duplicate[]>([]);
  const [override, setOverride] = useState(false);
  const change = (key: string, value: string | boolean) => {
    setValues(previous => ({...previous,[key]:value}));
    setMatches([]); setOverride(false); setError('');
  };
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current || (matches.length && !override)) return;
    saving.current = true; setBusy(true); setError('');
    try {
      const result = await save({ ...values, ...(duplicates && override ? {allow_duplicate:true} : {}) });
      saved(result);
    } catch (err) {
      const details = err instanceof SalesApiError ? err.details : undefined;
      if (duplicates && details?.code === 'POSSIBLE_DUPLICATE' && Array.isArray(details.possible_duplicates)) {
        setMatches(details.possible_duplicates.filter(isDuplicate));
        setOverride(false);
      } else {
        setError(errorMessage(err));
      }
    } finally { saving.current = false; setBusy(false); }
  }
  return <SalesModal title={title} size="large" busy={busy} onClose={close} onSubmit={submit}
    footer={<><button type="button" className="sales-button-secondary" disabled={busy} onClick={close}>Cancel</button>
    <button type="submit" className="sales-button-primary" disabled={busy || (!!matches.length && !override)}>{override ? 'Save anyway' : 'Save'}</button></>}>
    {busy && <SalesLoader mode="panel"/>}
    {error && <div className="sales-error" role="alert">{error}</div>}
    {matches.length > 0 && <section className="commercial-duplicate" role="alert">
      <h3><AlertCircle size={18}/>Possible duplicate</h3>
      <p>Review these existing records before creating or changing this record.</p>
      <ul>{matches.map(match => <li key={match.id}><strong>{match.name}</strong>
        <span>{[match.city,match.state_region,formatMainPhone(match.main_phone || ''),match.website].filter(Boolean).join(' · ')}</span>
      </li>)}</ul>
      <label className="commercial-check"><input type="checkbox" checked={override} onChange={e=>setOverride(e.target.checked)}/>This is a separate record. Continue.</label>
    </section>}
    <div className="commercial-form-grid">{fields.map(f => <label key={f.key} className={f.wide ? 'commercial-wide' : ''}>
      <span>{f.label}{f.required && <span aria-hidden="true"> *</span>}</span>
      {f.type === 'textarea' ? <textarea rows={4} maxLength={f.max} value={String(values[f.key] || '')}
        onChange={e=>change(f.key,e.target.value)}/> : f.type === 'select' ?
      <select required={f.required} value={String(values[f.key] || '')} onChange={e=>change(f.key,e.target.value)}>
        <option value="">Not specified</option>
        {(f.choices || []).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select> : <input type={f.type==='main-phone'?'tel':f.type || 'text'} required={f.required}
          inputMode={f.type==='main-phone'?'tel':undefined} autoComplete={f.type==='main-phone'?'tel-national':undefined}
          placeholder={f.type==='main-phone'?'(330) 555-0123':undefined}
          maxLength={f.max} value={String(values[f.key] || '')}
          onChange={e=>change(f.key,f.type==='main-phone'?formatMainPhoneInput(e.target.value):e.target.value)}/>}
    </label>)}</div>
    {!hideActive && <><label className="commercial-check"><input type="checkbox" checked={values.is_active === true} onChange={e=>change('is_active',e.target.checked)}/>Active record</label>
    {values.is_active === false && <p className="commercial-muted">Archived records and their linked history are retained.</p>}</>}
  </SalesModal>;
}

export function ActionEditor({ title, description, close, submit, children, label='Save', disabled=false }: {
  title: string; description?: string; close: () => void; submit: () => Promise<unknown>;
  children?: React.ReactNode; label?: string; disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  return <SalesModal title={title} description={description} busy={busy} onClose={close}
    onSubmit={async e => {
      e.preventDefault();
      if (saving.current || disabled) return;
      saving.current = true; setBusy(true); setError('');
      try { await submit(); }
      catch (err) { setError(errorMessage(err)); }
      finally { saving.current = false; setBusy(false); }
    }}
    footer={<><button type="button" className="sales-button-secondary" disabled={busy} onClick={close}>Cancel</button>
      <button type="submit" className="sales-button-primary" disabled={busy || disabled}>{label}</button></>}>
    {busy && <SalesLoader mode="panel"/>}
    {error && <p role="alert" className="sales-error">{error}</p>}
    {children}
  </SalesModal>;
}
export function SelectAction({ title, description, choices, fieldLabel, close, submit, label='Save' }: {
  title: string; description?: string; choices: Array<{ value: string; label: string }>; fieldLabel: string;
  close: () => void; submit: (value: string) => Promise<unknown>; label?: string;
}) {
  const [selected, setSelected] = useState('');
  return <ActionEditor title={title} description={description} close={close} submit={()=>submit(selected)}
    disabled={!selected} label={label}>
    <label className="commercial-form-field">{fieldLabel}<select required value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="">Select…</option>{choices.map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select></label>
    {!choices.length && <p className="commercial-muted">No eligible records available.</p>}
  </ActionEditor>;
}
