import SalesLoader from '../../../core/components/SalesLoader';
import { Pencil as RowPencil, Trash2 as RowTrash, RotateCcw as RowRestore } from 'lucide-react';
import React, { useEffect, useState, useCallback } from 'react';
import { Image as ImageIcon, Video as VideoIcon, Layers, List, CheckCircle, Archive, Plus, Search, RefreshCw } from 'lucide-react';
import { useTableSort } from './useTableSort';
import { examplesApi, MaterialExample } from './examplesApi';
import './examples.scss';
import { materialsApi } from './materialsApi';
import { MaterialFamily, MaterialGrade, MaterialInput, MaterialStatusFilter } from './materialsTypes';
import MaterialFamilyForm from './MaterialFamilyForm';
import MaterialGradeForm from './MaterialGradeForm';

type Material = MaterialFamily | MaterialGrade;
const isGrade = (m: Material): m is MaterialGrade => 'family_id' in m;
const message = (e: unknown) => e instanceof Error ? e.message : 'Unable to complete request.';
const payload = (m: Material): MaterialInput => ({ code: m.code, name: m.name, description: m.description, sort_order: m.sort_order, is_active: m.is_active });

export function MaterialRecords({ grade = false }: { grade?: boolean }) {
  const [examples,setExamples]=useState<MaterialExample[]>([]);
  const [families, setFamilies] = useState<MaterialFamily[]>([]);
  const [grades, setGrades] = useState<MaterialGrade[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<MaterialStatusFilter>('all');
  const [familyFilter, setFamilyFilter] = useState('');
  const [editing, setEditing] = useState<Material | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const label = grade ? 'Material Grade' : 'Resin Family';
  const records: Material[] = grade ? grades : families;
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [f, g, e] = await Promise.all([materialsApi.families.list(), materialsApi.grades.list(), examplesApi.list()]);
      setExamples(e);
      setFamilies(f); setGrades(g);
    } catch (e) { setError(message(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const familyName = (id: string) => families.find(f => f.id === id);
  const mediaCount=(m:Material,key:'image_count'|'video_count')=>examples.reduce((n,e)=>n+((isGrade(m)?e.grade_id===m.id:grades.some(g=>g.id===e.grade_id&&g.family_id===m.id))?(e[key]??0):0),0);
  const sorting = useTableSort<Material>({
    images:m=>mediaCount(m,'image_count'), videos:m=>mediaCount(m,'video_count'),
    code: m => m.code, name: m => m.name, order: m => m.sort_order,
    status: m => m.is_active ? 'Active' : 'Inactive',
    related: m => isGrade(m) ? familyName(m.family_id)?.code ?? 'Unknown' : grades.filter(g => g.family_id === m.id).length,
  });
  const filtered = records.filter(m => {
    const family = isGrade(m) ? familyName(m.family_id) : undefined;
    return [m.code, m.name, m.description, family?.code, family?.name].join(' ').toLowerCase().includes(query.trim().toLowerCase()) &&
      (status === 'all' || m.is_active === (status === 'active')) &&
      (!grade || !familyFilter || (isGrade(m) && m.family_id === familyFilter));
  }).sort(sorting.compare);
  async function save(input: MaterialInput, familyId: string) {
    setBusy(true); setNotice('');
    try {
      if (grade) {
        const body = { ...input, family_id: familyId };
        const saved = editing ? await materialsApi.grades.update(editing.id, body) : await materialsApi.grades.create(body);
        setGrades(old => [...old.filter(m => m.id !== saved.id), saved]);
      } else {
        const saved = editing ? await materialsApi.families.update(editing.id, input) : await materialsApi.families.create(input);
        setFamilies(old => [...old.filter(m => m.id !== saved.id), saved]);
      }
      setNotice(`${label} saved.`);
    } finally { setBusy(false); }
  }
  async function toggle(m: Material) {
    if (busy || !window.confirm(`${m.is_active ? 'Deactivate' : 'Activate'} ${m.code}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const input = { ...payload(m), is_active: !m.is_active };
      if (isGrade(m)) {
        const saved = await materialsApi.grades.update(m.id, { ...input, family_id: m.family_id });
        setGrades(old => old.map(x => x.id === saved.id ? saved : x));
      } else {
        const saved = await materialsApi.families.update(m.id, input);
        setFamilies(old => old.map(x => x.id === saved.id ? saved : x));
      }
      setNotice(`${m.code} ${m.is_active ? 'deactivated' : 'activated'}.`);
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  const Form = grade ? MaterialGradeForm : MaterialFamilyForm;
  const activeCount = records.filter(m => m.is_active).length;
  const stats = [{label: `Total ${grade ? 'Grades' : 'Families'}`, value: records.length, Icon: Layers}, {label:'Active', value:activeCount, Icon:CheckCircle}, {label:'Inactive', value:records.length-activeCount, Icon:Archive}, {label:grade?'Resin Families':'Total Grades', value:grade?families.length:grades.length, Icon:List}];
  const locked = busy || loading || editing !== undefined;
  return <section>
    <div className="sales-admin-heading"><div><h2>{grade ? 'Material Grades' : 'Resin Families'}</h2><p>{grade ? 'Manage grades within resin families.' : 'Manage the primary material classifications.'}</p></div><button type="button" className="sales-admin-primary" disabled={locked || (grade && !families.length)} onClick={() => {setNotice(''); setEditing(null);}}><Plus size={16}/> Add {grade ? 'Grade' : 'Family'}</button></div>
    <div className="sales-admin-stats">{stats.map(({label,value,Icon}) => <div className="sales-admin-stat" key={label}><div><span>{label}</span><strong>{loading ? '—' : value}</strong></div><Icon size={24}/></div>)}</div>
    {error && <div role="alert" className="sales-admin-error">{error}</div>}
    {notice && <div role="status" className="sales-admin-notice">{notice}</div>}
    {grade && !loading && !families.length && <div className="sales-admin-note">Create a resin family before adding a grade.</div>}
    {editing !== undefined && <Form key={editing?.id ?? 'new'} initial={editing ?? undefined} initialFamilyId={editing && isGrade(editing) ? editing.family_id : familyFilter} families={families} onSave={save} onClose={() => setEditing(undefined)}/>}
    <div className="sales-admin-table-card"><div className="sales-admin-filters">
      <div className="sales-admin-search"><Search size={17}/><input aria-label="Search materials" placeholder={`Search ${grade ? 'grades' : 'families'}…`} value={query} onChange={e => setQuery(e.target.value)}/></div>
      {grade && <select aria-label="Filter by family" value={familyFilter} onChange={e => setFamilyFilter(e.target.value)}><option value="">All families</option>{families.map(f => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}</select>}
      <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value as MaterialStatusFilter)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
      <button type="button" className="sales-admin-secondary" disabled={locked} onClick={() => void load()}><RefreshCw size={16}/> Refresh</button>
    </div>
    {loading ? <SalesLoader /> : !filtered.length ? <div className="sales-admin-empty">No matching materials found.</div> : <div className="sales-admin-table-scroll"><table className="sales-admin-table"><thead><tr>{sorting.header('code','Code')}{sorting.header('name','Name')}{sorting.header('related',grade ? 'Family' : 'Grades')}{sorting.header('images','Images')}{sorting.header('videos','Videos')}{sorting.header('order','Order')}{sorting.header('status','Status')}<th>Actions</th></tr></thead><tbody>{filtered.map(m => {
      const family = isGrade(m) ? familyName(m.family_id) : undefined;
      return <tr key={m.id}><td className="sales-material-code">{m.code}</td><td><strong>{m.name}</strong>{m.description && <small className="sales-material-description" title={m.description}>{m.description}</small>}</td><td>{grade ? <><span className="sales-material-family-code">{family?.code ?? 'Unknown'}</span>{family && !family.is_active && <small>Inactive family</small>}</> : grades.filter(g => g.family_id === m.id).length}</td><td><span className={`sales-media-count ${mediaCount(m,'image_count')?'has-media':''}`}><ImageIcon size={15}/>{mediaCount(m,'image_count')}</span></td><td><span className={`sales-media-count ${mediaCount(m,'video_count')?'has-media':''}`}><VideoIcon size={15}/>{mediaCount(m,'video_count')}</span></td><td>{m.sort_order}</td><td><span className={`sales-user-status ${m.is_active ? 'active' : 'inactive'}`}>{m.is_active ? 'Active' : 'Inactive'}</span></td><td><div className="sales-user-actions"><button className="sales-row-icon" title="Edit" aria-label="Edit" type="button" disabled={locked} onClick={() => {setNotice(''); setEditing(m);}}><RowPencil size={17}/></button><button type="button" className={`sales-row-icon ${m.is_active ? 'danger' : 'restore'}`} title={m.is_active ? 'Deactivate' : 'Activate'} aria-label={m.is_active ? 'Deactivate' : 'Activate'} disabled={locked} onClick={() => void toggle(m)}>{m.is_active ? <RowTrash size={17}/> : <RowRestore size={17}/>}</button></div></td></tr>;
    })}</tbody></table></div>}
    <div className="sales-admin-table-footer">Showing {filtered.length} of {records.length} records</div></div>
  </section>;
}
export default function MaterialFamilyManagement() { return <MaterialRecords/>; }
