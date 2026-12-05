import React, { useState } from 'react';
import { X } from 'lucide-react';
import { MaterialFamily, MaterialInput } from './materialsTypes';

export interface MaterialFormProps {
  initial?: MaterialInput;
  initialFamilyId?: string;
  families?: MaterialFamily[];
  grade?: boolean;
  onSave: (input: MaterialInput, familyId: string) => Promise<void>;
  onClose: () => void;
}

export default function MaterialFamilyForm({ initial, initialFamilyId, families = [], grade = false, onSave, onClose }: MaterialFormProps) {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [order, setOrder] = useState(String(initial?.sort_order ?? 0));
  const [active, setActive] = useState(initial?.is_active ?? true);
  const [familyId, setFamilyId] = useState(initialFamilyId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = grade ? 'Material Grade' : 'Resin Family';
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const sort_order = Number(order);
    if (!code.trim() || !name.trim() || !order.trim() || !Number.isInteger(sort_order) || sort_order < 0 || sort_order > 2147483647 || (grade && !familyId)) {
      setError('Enter a code, name, valid display order and resin family where required.'); return;
    }
    setBusy(true); setError('');
    try {
      await onSave({ code: code.trim().toUpperCase(), name: name.trim(), description: description.trim(), sort_order, is_active: active }, familyId);
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save material.'); }
    finally { setBusy(false); }
  }
  return <div className="sales-admin-form">
    <div className="sales-admin-form-header"><div><h2>{initial ? 'Edit' : 'Add'} {label}</h2><p>Enter the material classification details.</p></div><button type="button" aria-label="Close form" disabled={busy} className="sales-admin-icon-button" onClick={onClose}><X size={20}/></button></div>
    {error && <div className="sales-admin-error" role="alert">{error}</div>}
    <form onSubmit={submit}>
      {grade && <label>Resin Family<select required disabled={busy} value={familyId} onChange={e => setFamilyId(e.target.value)}><option value="">Select a family</option>{families.map(f => <option key={f.id} value={f.id}>{f.code} — {f.name}{!f.is_active ? ' (Inactive)' : ''}</option>)}</select></label>}
      <div className="sales-admin-form-grid"><label>Code<input required maxLength={30} disabled={busy} value={code} onChange={e => setCode(e.target.value.toUpperCase())}/></label><label>Name<input required maxLength={150} disabled={busy} value={name} onChange={e => setName(e.target.value)}/></label></div>
      <label>Description<textarea maxLength={10000} disabled={busy} value={description} onChange={e => setDescription(e.target.value)}/></label>
      <label>Display Order<input type="number" required min={0} max={2147483647} step={1} disabled={busy} value={order} onChange={e => setOrder(e.target.value)}/></label>
      <label className="sales-admin-checkbox"><input type="checkbox" checked={active} disabled={busy} onChange={e => setActive(e.target.checked)}/> Active</label>
      <div className="sales-admin-form-actions"><button type="button" className="sales-admin-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="sales-admin-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  </div>;
}
