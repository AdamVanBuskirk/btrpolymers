import React, { useState } from 'react';
import { Layers, List, Tags, BookOpen, Package } from 'lucide-react';
import MaterialFamilyManagement from './MaterialFamilyManagement';
import MaterialGradeManagement from './MaterialGradeManagement';
import MaterialAttributeManagement from './MaterialAttributeManagement';
import MaterialKnowledgeManagement from './MaterialKnowledgeManagement';
import MaterialExampleManagement from './MaterialExampleManagement';
import MaterialIdentificationManagement from './MaterialIdentificationManagement';
import './materials.scss';

const tabs = [
  { id: 'families', label: 'Resin Families', icon: Layers },
  { id: 'grades', label: 'Material Grades', icon: List },
  { id: 'attributes', label: 'Attributes', icon: Tags },
  { id: 'knowledge', label: 'Knowledge', icon: BookOpen },
  { id: 'examples', label: 'Examples', icon: Package },
  { id: 'identification', label: 'Identification', icon: List },
] as const;
type Tab = typeof tabs[number]['id'];
export default function MaterialManagement() {
  const [activeTab, setActiveTab] = useState<Tab>('families');
  return <div className="sales-material-management">
    <div className="sales-admin-heading"><div><h2>Material Administration</h2><p>Manage resin families, material grades and material classifications.</p></div></div>
    <nav className="sales-material-tabs" aria-label="Material administration">
      {tabs.map(({id,label,icon:Icon}) => <button key={id} type="button" className={activeTab === id ? 'active' : ''} aria-pressed={activeTab === id} onClick={() => { if (activeTab === 'examples' && id !== 'examples' && document.querySelector('[data-example-dirty="true"]') && !window.confirm('Discard unsaved example changes?')) return; if (activeTab !== 'knowledge' || id === 'knowledge' || !document.querySelector('[data-knowledge-dirty="true"]') || window.confirm('Discard unsaved knowledge changes?')) setActiveTab(id); }}><Icon size={17}/>{label}</button>)}
    </nav>
    {activeTab === 'families' && <MaterialFamilyManagement/>}
    {activeTab === 'grades' && <MaterialGradeManagement/>}
    {activeTab === 'knowledge' && <MaterialKnowledgeManagement/>}
    {activeTab === 'examples' && <MaterialExampleManagement/>}
    {activeTab === 'identification' && <MaterialIdentificationManagement/>}
    {activeTab === 'attributes' && <MaterialAttributeManagement/>}
  </div>;
}
