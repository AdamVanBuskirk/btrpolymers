import SalesLoader from '../../../core/components/SalesLoader';
import SalesModal from '../../../core/components/SalesModal';
import { Pencil as RowPencil, Trash2 as RowTrash, RotateCcw as RowRestore } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { useTableSort } from './useTableSort';
import { attributesApi } from './attributesApi';
import { AttributeGroup, AttributeValue } from './attributeTypes';
import { MaterialInput } from './materialsTypes';

type Draft = MaterialInput & { kind: 'group' | 'value'; id?: string; selection_type: 'single' | 'multiple'; attribute_group_id: string };
const empty: MaterialInput = { code: '', name: '', description: '', sort_order: 0, is_active: true };
const message = (e: unknown) => e instanceof Error ? e.message : 'Request failed.';

export default function MaterialAttributeManagement() {
  const [groups, setGroups] = useState<AttributeGroup[]>([]);
  const [values, setValues] = useState<AttributeValue[]>([]);
  const [selected, setSelected] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function load() {
    setLoading(true); setError('');
    try {
      const [g, v] = await Promise.all([attributesApi.groups.list(), attributesApi.values.list()]);
      setGroups(g); setValues(v);
      setSelected(old => g.some(x => x.id === old) ? old : (g[0]?.id || ''));
    } catch (e) { setError(message(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  const group = groups.find(g => g.id === selected);
  const matches = (x: MaterialInput) => `${x.code} ${x.name} ${x.description}`.toLowerCase().includes(query.trim().toLowerCase()) && (status === 'all' || x.is_active === (status === 'active'));
  const groupSort = useTableSort<AttributeGroup>({name:g=>g.name, selection:g=>g.selection_type, count:g=>values.filter(v=>v.attribute_group_id===g.id).length, order:g=>g.sort_order, status:g=>g.is_active?'Active':'Inactive'});
  const valueSort = useTableSort<AttributeValue>({code:v=>v.code, name:v=>v.name, order:v=>v.sort_order, status:v=>v.is_active?'Active':'Inactive'});
  const visibleGroups = groups.filter(matches).sort(groupSort.compare);
  const visibleValues = values.filter(v => v.attribute_group_id === selected && matches(v)).sort(valueSort.compare);
  function open(kind: Draft['kind'], record?: AttributeGroup | AttributeValue) {
    setError(''); setNotice('');
    setDraft({ ...empty, ...record, kind, selection_type: record && 'selection_type' in record ? record.selection_type : 'single', attribute_group_id: record && 'attribute_group_id' in record ? record.attribute_group_id : selected });
  }
  async function persist(d: Draft) {
    setBusy(true); setError(''); setNotice('');
    const input = { code: d.code.trim().toUpperCase(), name: d.name.trim(), description: d.description.trim(), sort_order: d.sort_order, is_active: d.is_active };
    try {
      if (d.kind === 'group') {
        const payload = { ...input, selection_type: d.selection_type };
        const saved = d.id ? await attributesApi.groups.update(d.id, payload) : await attributesApi.groups.create(payload);
        setSelected(saved.id);
      } else {
        const payload = { ...input, attribute_group_id: d.attribute_group_id };
        if (d.id) await attributesApi.values.update(d.id, payload); else await attributesApi.values.create(payload);
        setSelected(d.attribute_group_id);
      }
      setDraft(null); setNotice('Attribute saved.'); await load();
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  function toggle(kind: Draft['kind'], record: AttributeGroup | AttributeValue) {
    if (!window.confirm(`${record.is_active ? 'Deactivate' : 'Reactivate'} ${record.name}?`)) return;
    void persist({ ...record, kind, is_active: !record.is_active, selection_type: 'selection_type' in record ? record.selection_type : 'single', attribute_group_id: 'attribute_group_id' in record ? record.attribute_group_id : '' });
  }
  const disabled = busy || loading || !!draft;
  function actions(kind: Draft['kind'], record: AttributeGroup | AttributeValue) {
    return <div className="sales-user-actions"><button className="sales-row-icon" title="Edit" aria-label="Edit" type="button" disabled={disabled} onClick={() => open(kind, record)}><RowPencil size={17}/></button><button type="button" disabled={disabled} className={`sales-row-icon ${record.is_active ? 'danger' : 'restore'}`} title={record.is_active ? 'Deactivate' : 'Reactivate'} aria-label={record.is_active ? 'Deactivate' : 'Reactivate'} onClick={() => toggle(kind, record)}>{record.is_active ? <RowTrash size={17}/> : <RowRestore size={17}/>}</button></div>;
  }
  const statusLabel = (active: boolean) => <span className={`sales-user-status ${active ? 'active' : 'inactive'}`}>{active ? 'Active' : 'Inactive'}</span>;
  function renderForm(draft: Draft) {
    return <SalesModal title={`${draft.id ? 'Edit' : 'Add'} Attribute ${draft.kind === 'group' ? 'Group' : 'Value'}`} size="medium" busy={busy} onClose={()=>setDraft(null)} onSubmit={e=>{e.preventDefault();if(!busy)void persist(draft);}} footer={<><button type="button" className="sales-admin-secondary" disabled={busy} onClick={()=>setDraft(null)}>Cancel</button><button type="submit" className="sales-admin-primary" disabled={busy}>Save</button></>}>{error&&<div className="sales-admin-error" role="alert">{error}</div>}
        <div className="sales-admin-form-grid"><label>Code<input required maxLength={50} disabled={busy} value={draft.code} onChange={e => setDraft({...draft, code:e.target.value.toUpperCase()})}/></label><label>Name<input required maxLength={150} disabled={busy} value={draft.name} onChange={e => setDraft({...draft, name:e.target.value})}/></label></div>
        {draft.kind === 'group' ? <label>Selection type<select disabled={busy} value={draft.selection_type} onChange={e => setDraft({...draft, selection_type:e.target.value === 'multiple' ? 'multiple' : 'single'})}><option value="single">Single</option><option value="multiple">Multiple</option></select></label> : <label>Attribute group<select required disabled={busy || !!draft.id} value={draft.attribute_group_id} onChange={e => setDraft({...draft, attribute_group_id:e.target.value})}>{groups.map(g => <option key={g.id} value={g.id}>{g.name}{g.is_active ? '' : ' (Inactive)'}</option>)}</select></label>}
        <label>Description<textarea maxLength={10000} disabled={busy} value={draft.description} onChange={e => setDraft({...draft, description:e.target.value})}/></label>
        <label>Display order<input type="number" min={0} max={2147483647} step={1} required disabled={busy} value={draft.sort_order} onChange={e => setDraft({...draft, sort_order:e.target.valueAsNumber})}/></label>
        <label className="sales-admin-checkbox"><input type="checkbox" disabled={busy} checked={draft.is_active} onChange={e => setDraft({...draft, is_active:e.target.checked})}/> Active</label>
        </SalesModal>;
  }
  return <section>
    <div className="sales-admin-heading"><div><h2>Material Attributes</h2><p>Configure reusable material characteristics and their values.</p></div><button className="sales-admin-primary" disabled={disabled} onClick={() => open('group')}><Plus size={16}/> Add Group</button></div>
    <div className="sales-admin-stats">{[['Attribute Groups', groups.length], ['Active Groups', groups.filter(g => g.is_active).length], ['Attribute Values', values.length], ['Active Values', values.filter(v => v.is_active).length]].map(([label, count]) => <div className="sales-admin-stat" key={label}><div><span>{label}</span><strong>{count}</strong></div></div>)}</div>
    {error && draft?.kind !== 'value' && <div className="sales-admin-error" role="alert">{error}</div>}
    {notice && <div className="sales-admin-notice" role="status">{notice}</div>}
    {draft?.kind === 'group' && renderForm(draft)}
    <div className="sales-admin-table-card"><div className="sales-admin-filters"><div className="sales-admin-search"><Search size={16}/><input aria-label="Search attributes" placeholder="Search groups and values..." value={query} onChange={e => setQuery(e.target.value)}/></div><select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select><button className="sales-admin-secondary" disabled={disabled} onClick={() => void load()}><RefreshCw size={16}/> Refresh</button></div>
    <div className="sales-admin-table-scroll"><table className="sales-admin-table"><thead><tr>{groupSort.header('name','Group')}{groupSort.header('selection','Selection')}{groupSort.header('count','Values')}{groupSort.header('order','Order')}{groupSort.header('status','Status')}<th>Actions</th></tr></thead><tbody>{visibleGroups.map(g => <tr key={g.id}><td><button className="sales-admin-secondary" aria-pressed={selected === g.id} disabled={!!draft || busy} onClick={() => setSelected(g.id)}>{g.name}{selected === g.id ? ' ✓' : ''}</button><small>{g.code}</small></td><td>{g.selection_type}</td><td>{values.filter(v => v.attribute_group_id === g.id).length}</td><td>{g.sort_order}</td><td>{statusLabel(g.is_active)}</td><td>{actions('group',g)}</td></tr>)}</tbody></table></div>{!visibleGroups.length && <div className="sales-admin-empty">{loading ? <SalesLoader /> : 'No matching attribute groups.'}</div>}</div>
    {group && <div style={{marginTop:24}}><div className="sales-admin-heading"><div><h2>{group.name} — Values</h2><p>{group.is_active ? 'Manage values for this group.' : 'This group is inactive.'}</p></div><button className="sales-admin-primary" disabled={disabled} onClick={() => open('value')}><Plus size={16}/> Add Value</button></div>{draft?.kind === 'value' && renderForm(draft)}<div className="sales-admin-table-card"><div className="sales-admin-table-scroll"><table className="sales-admin-table"><thead><tr>{valueSort.header('code','Code')}{valueSort.header('name','Name')}{valueSort.header('order','Order')}{valueSort.header('status','Status')}<th>Actions</th></tr></thead><tbody>{visibleValues.map(v => <tr key={v.id}><td>{v.code}</td><td><strong>{v.name}</strong><small>{v.description}</small></td><td>{v.sort_order}</td><td>{statusLabel(v.is_active)}</td><td>{actions('value',v)}</td></tr>)}</tbody></table></div>{!visibleValues.length && <div className="sales-admin-empty">No matching values.</div>}</div></div>}
  </section>;
}
