import React from 'react';
import {History} from 'lucide-react';
import './legacy-prospect-snapshot.scss';
export interface LegacyProspectSnapshotData{
 source_worksheet:string;source_filename:string;source_record:number;snapshot_on:string;imported_at:string;
 milestone_rank:number;imported_status:string;contact_action:string;callback_on:string|null;review_on:string|null;
 legacy_values:Record<string,string>;raw_cells:{header:string;value:string}[];reviewer_note:string;
}
const labels:Record<string,string>={priority:'Original priority',progress:'Progress',disposition:'Last disposition',last_call:'Last call',next_call:'Original next call',main_phone:'Company phone',contact:'Contact',contact_phone:'Contact phone',contact_email:'Contact email',title:'Title',decision_maker:'Decision-maker',material:'Material',load_frequency:'Load frequency',load_weight:'Legacy load weight',monthly_capacity:'Legacy monthly capacity',notes:'Notes',website:'Website',business_type:'Business type'};
export default function LegacyProspectSnapshot({snapshot:s}:{snapshot:LegacyProspectSnapshotData}){
 return <section className="commercial-panel legacy-prospect">
  <div className="commercial-section-heading"><h2><History size={17}/> Legacy prospect history</h2><span className="legacy-prospect-badge">Read-only</span></div>
  <p className="commercial-muted">{s.source_worksheet} · CSV record {s.source_record} · As of {s.snapshot_on}</p>
  <p className="commercial-muted">Original spreadsheet history, not counted as new calls or milestones. Confirm these details before relying on them.</p>
  <dl>{['progress','disposition','last_call','next_call','material','contact','notes'].filter(k=>s.legacy_values[k]).map(k=><React.Fragment key={k}><dt>{labels[k]}</dt><dd>{s.legacy_values[k]}</dd></React.Fragment>)}</dl>
  <details><summary>Original worksheet fields</summary><p className="commercial-muted">{s.source_filename} · Imported {new Date(s.imported_at).toLocaleDateString('en-US',{timeZone:'America/New_York'})}</p>
   <dl>{s.raw_cells.filter(c=>c.value.trim()).map((c,i)=><React.Fragment key={i}><dt>{c.header}</dt><dd>{c.value}</dd></React.Fragment>)}{s.reviewer_note&&<><dt>Reviewer note</dt><dd>{s.reviewer_note}</dd></>}</dl>
  </details>
 </section>;
}
